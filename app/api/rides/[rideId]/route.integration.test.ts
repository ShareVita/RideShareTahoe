/** @jest-environment node */
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import type { Database } from '@/types/database.types';
import { DELETE } from './route';

// Requests carry a Bearer token, so the cookie store is empty.
jest.mock('next/headers', () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));
// The cancellation message emails the rider; no real email leaves a test.
jest.mock('@/libs/resend', () => ({ sendEmail: jest.fn().mockResolvedValue({ id: 'test' }) }));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('Destructive integration fixtures require a disposable local Supabase');
}
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const password = 'LocalIntegrationPassword123!';
const users: Record<'driver' | 'rider' | 'other', { id: string; token: string }> = {} as never;

async function createUser(label: keyof typeof users) {
  const email = `ride-delete-${label}-${Date.now()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  await admin.from('profiles').update({ first_name: label }).eq('id', data.user.id);
  // A separate client, so the admin client keeps its service role.
  const member = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: session, error: signInError } = await member.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  users[label] = { id: data.user.id, token: session.session!.access_token };
}

/** A driver post with a confirmed rider, leaving `daysFromNow` days from today. */
async function rideWithConfirmedRider(daysFromNow: number) {
  const date = new Date(Date.now() + daysFromNow * 86_400_000).toISOString().slice(0, 10);
  const { data: ride, error } = await admin
    .from('rides')
    .insert({
      poster_id: users.driver.id,
      posting_type: 'driver',
      title: 'Saturday at Palisades',
      start_location: 'San Francisco',
      end_location: 'Palisades Tahoe',
      departure_date: date,
      departure_time: '06:00:00',
      status: 'active',
      total_seats: 3,
    })
    .select('id')
    .single();
  if (error) throw error;
  const { error: bookingError } = await admin.from('trip_bookings').insert({
    ride_id: ride.id,
    driver_id: users.driver.id,
    passenger_id: users.rider.id,
    status: 'confirmed',
    confirmed_at: new Date().toISOString(),
  });
  if (bookingError) throw bookingError;
  return ride.id;
}

const remove = (rideId: string, as: keyof typeof users) =>
  DELETE(
    new NextRequest(`http://localhost/api/rides/${rideId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${users[as].token}` },
    }),
    { params: Promise.resolve({ rideId }) }
  );

async function state(rideId: string) {
  const [{ data: ride }, { data: booking }, { count: messages }] = await Promise.all([
    admin.from('rides').select('status').eq('id', rideId).single(),
    admin.from('trip_bookings').select('status').eq('ride_id', rideId).single(),
    admin
      .from('messages')
      .select('id', { count: 'exact', head: true })
      .eq('ride_id', rideId)
      .eq('recipient_id', users.rider.id),
  ]);
  return { ride: ride?.status, booking: booking?.status, messages };
}

describe('DELETE /api/rides/[rideId]', () => {
  beforeAll(async () => {
    await createUser('driver');
    await createUser('rider');
    await createUser('other');
  });

  afterAll(async () => {
    await Promise.all(Object.values(users).map(({ id }) => admin.auth.admin.deleteUser(id)));
  });

  it('cancels the seats on an upcoming ride and tells each rider', async () => {
    const rideId = await rideWithConfirmedRider(3);
    const response = await remove(rideId, 'driver');
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ridersNotified: 1 });
    expect(await state(rideId)).toEqual({ ride: 'inactive', booking: 'cancelled', messages: 1 });
  });

  it('keeps a past trip’s bookings as history', async () => {
    const rideId = await rideWithConfirmedRider(-3);
    const response = await remove(rideId, 'driver');
    expect(await response.json()).toEqual({ ridersNotified: 0 });
    expect(await state(rideId)).toEqual({ ride: 'inactive', booking: 'confirmed', messages: 0 });
  });

  it('refuses anyone but the driver', async () => {
    const rideId = await rideWithConfirmedRider(3);
    expect((await remove(rideId, 'other')).status).toBe(404);
    expect((await remove(rideId, 'rider')).status).toBe(404);
    expect(await state(rideId)).toEqual({ ride: 'active', booking: 'confirmed', messages: 0 });
  });
});
