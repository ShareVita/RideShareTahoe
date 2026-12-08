import type { SupabaseClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import type { Database } from '@/types/database.types';
import { getAuthenticatedUser, createUnauthorizedResponse } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/server';
import { sendConversationMessage } from '@/lib/supabase/conversations';
import { formatDayLabel, hasDeparted } from '@/lib/dateFormat';

/** Bookings a rider is still counting on. */
const OPEN_BOOKINGS = ['pending', 'invited', 'confirmed'];

/**
 * Deletes the driver's ride post. If the ride hasn't left, every seat,
 * request and invitation on it is cancelled and each rider gets a message,
 * which also emails them, so nobody waits for a ride that isn't coming.
 * A ride that already left keeps its bookings as trip history.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ rideId: string }> }
) {
  const { rideId } = await params;
  const { user, authError, supabase } = await getAuthenticatedUser(request);
  if (authError || !user) return createUnauthorizedResponse(authError);

  try {
    return await deleteRide(supabase, user.id, rideId);
  } catch (error) {
    console.error('Error deleting ride', error);
    return NextResponse.json({ error: 'Could not delete the ride' }, { status: 500 });
  }
}

async function deleteRide(supabase: SupabaseClient<Database>, userId: string, rideId: string) {
  const { data: ride, error: rideError } = await supabase
    .from('rides')
    .select(
      'id, poster_id, status, title, start_location, end_location, departure_date, departure_time'
    )
    .eq('id', rideId)
    .maybeSingle();
  if (rideError) throw rideError;
  if (!ride || ride.poster_id !== userId) {
    return NextResponse.json({ error: 'Ride not found' }, { status: 404 });
  }

  const { error: updateError } = await supabase
    .from('rides')
    .update({ status: 'inactive' })
    .eq('id', rideId)
    .eq('poster_id', userId);
  if (updateError) throw updateError;

  if (hasDeparted(ride)) return NextResponse.json({ ridersNotified: 0 });

  // Members can't cancel a confirmed seat, so the server closes them all on the driver's behalf.
  const { data: cancelled, error: cancelError } = await createAdminClient()
    .from('trip_bookings')
    .update({ status: 'cancelled', confirmed_at: null })
    .eq('ride_id', rideId)
    .in('status', OPEN_BOOKINGS)
    .select('passenger_id');
  if (cancelError) throw cancelError;

  const { data: driver } = await supabase
    .from('profiles')
    .select('first_name')
    .eq('id', userId)
    .maybeSingle();
  const driverName = driver?.first_name?.trim() || 'Your driver';
  const rideLabel = ride.title || `${ride.start_location} → ${ride.end_location}`;
  const day = formatDayLabel(ride.departure_date) ?? 'the ride';

  // One message per rider, even one with several bookings on this ride.
  const riders = Array.from(new Set((cancelled ?? []).map((booking) => booking.passenger_id)));
  const results = await Promise.allSettled(
    riders.map((riderId) =>
      sendConversationMessage({
        supabase,
        senderId: userId,
        recipientId: riderId,
        rideId,
        content: `I cancelled ${rideLabel} on ${day}, so your seat or request for it is cancelled too. Sorry for the change.`,
        emailHeadline: `${driverName} cancelled the ride on ${day}`,
      })
    )
  );
  for (const result of results) {
    if (result.status === 'rejected') {
      console.error('Could not tell a rider their ride was cancelled', result.reason);
    }
  }

  return NextResponse.json({
    ridersNotified: results.filter((result) => result.status === 'fulfilled').length,
  });
}
