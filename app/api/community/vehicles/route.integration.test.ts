/**
 * @jest-environment node
 */
/**
 * Vehicles API against a running local app and local Supabase: a member adds,
 * lists, updates and deletes a car, and another member can't change or delete it.
 *
 * CI's database-only run does not start Next, so these report as skipped there.
 * Run locally with the app on NEXT_PUBLIC_APP_URL (default http://localhost:3000):
 *   RUN_HTTP_INTEGRATION_TESTS=true npm run test:integration
 */
import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const APP_URL = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
const PASSWORD = 'TestPassword123!';

const describeHttp =
  process.env.RUN_INTEGRATION_TESTS === 'true' && process.env.RUN_HTTP_INTEGRATION_TESTS === 'true'
    ? describe
    : describe.skip;

describeHttp('Vehicles API Integration Test', () => {
  const options = { auth: { autoRefreshToken: false, persistSession: false } };
  const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, options);
  const userIds: string[] = [];
  let ownerToken: string;
  let otherToken: string;
  let vehicleId: string;

  // Creates a confirmed member with a first name (the API requires a started
  // profile before adding a car) and returns a session token for them.
  const member = async (firstName: string) => {
    const email = `vehicles-${firstName.toLowerCase()}-${Date.now()}@example.com`;
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: PASSWORD,
      email_confirm: true,
    });
    if (error) throw error;
    userIds.push(data.user.id);
    const { error: profileError } = await admin
      .from('profiles')
      .update({ first_name: firstName })
      .eq('id', data.user.id);
    if (profileError) throw profileError;
    const client = createClient(SUPABASE_URL, PUBLISHABLE_KEY, options);
    const { data: signIn, error: signInError } = await client.auth.signInWithPassword({
      email,
      password: PASSWORD,
    });
    if (signInError) throw signInError;
    return signIn.session.access_token;
  };

  const api = (token: string, path = '', init: RequestInit = {}) =>
    fetch(`${APP_URL}/api/community/vehicles${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        ...init.headers,
      },
    });

  beforeAll(async () => {
    if (!['localhost', '127.0.0.1'].includes(new URL(APP_URL).hostname)) {
      throw new Error('Vehicle API fixtures require a local app');
    }
    expect((await fetch(APP_URL)).status).toBeLessThan(500);
    ownerToken = await member('Owner');
    otherToken = await member('Other');
  });

  afterAll(async () => {
    if (userIds.length) await admin.from('vehicles').delete().in('owner_id', userIds);
    for (const id of userIds) await admin.auth.admin.deleteUser(id);
  });

  it('rejects a car without a make', async () => {
    const response = await api(ownerToken, '', {
      method: 'POST',
      body: JSON.stringify({ make: '', model: 'Outback' }),
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe('Validation failed');
  });

  it('adds a car and lists it for its owner only', async () => {
    const response = await api(ownerToken, '', {
      method: 'POST',
      body: JSON.stringify({
        make: 'Subaru',
        model: 'Outback',
        year: 2023,
        color: 'Green',
        drivetrain: 'AWD',
      }),
    });
    expect(response.status).toBe(200);
    const { vehicle } = await response.json();
    expect(vehicle).toMatchObject({ make: 'Subaru', drivetrain: 'AWD' });
    vehicleId = vehicle.id;

    const mine = await (await api(ownerToken)).json();
    expect(mine.vehicles.map((v: { id: string }) => v.id)).toContain(vehicleId);
    const theirs = await (await api(otherToken)).json();
    expect(theirs.vehicles.map((v: { id: string }) => v.id)).not.toContain(vehicleId);
  });

  it("does not let another member change or delete someone's car", async () => {
    const update = await api(otherToken, `/${vehicleId}`, {
      method: 'PUT',
      body: JSON.stringify({
        make: 'Hacked',
        model: 'Outback',
        year: 2023,
        color: 'Green',
        drivetrain: 'RWD',
      }),
    });
    expect(update.status).toBe(403);
    const remove = await api(otherToken, `/${vehicleId}`, { method: 'DELETE' });
    expect(remove.status).toBe(403);

    const { data } = await admin.from('vehicles').select('make').eq('id', vehicleId).single();
    expect(data?.make).toBe('Subaru');
  });

  it('lets the owner update and then delete the car', async () => {
    const update = await api(ownerToken, `/${vehicleId}`, {
      method: 'PUT',
      body: JSON.stringify({
        make: 'Toyota',
        model: '4Runner',
        year: 2021,
        color: 'Silver',
        drivetrain: '4WD',
      }),
    });
    expect(update.status).toBe(200);
    expect((await update.json()).vehicle).toMatchObject({ make: 'Toyota', drivetrain: '4WD' });

    const remove = await api(ownerToken, `/${vehicleId}`, { method: 'DELETE' });
    expect(remove.status).toBe(200);
    const { data } = await admin.from('vehicles').select('id').eq('id', vehicleId);
    expect(data).toEqual([]);
  });
});
