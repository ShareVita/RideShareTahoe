import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  createUnauthorizedResponse,
  ensureProfileComplete,
} from '@/lib/supabase/auth';
import { z } from 'zod';
import { sendConversationMessage } from '@/lib/supabase/conversations';
import { formatDateLabel, formatDayLabel, formatTimeLabel } from '@/lib/dateFormat';

const invitationSchema = z.object({
  ride_id: z.uuid(),
  passenger_id: z.uuid(),
  pickup_location: z.string().min(3).max(100),
  pickup_time: z.iso.datetime({ offset: true }),
  driver_notes: z.string().max(500).optional(),
});

/**
 * Sends a ride invitation from a driver to a specific passenger and notifies the passenger via messages.
 */
export async function POST(request: NextRequest) {
  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);

    if (authError || !user) {
      return createUnauthorizedResponse(authError);
    }

    const profileError = await ensureProfileComplete(supabase, user.id, 'inviting a rider');
    if (profileError) return profileError;

    const json = await request.json();
    const body = invitationSchema.parse(json);

    if (body.passenger_id === user.id) {
      return NextResponse.json({ error: 'You cannot invite yourself' }, { status: 400 });
    }

    const { data: passenger, error: passengerError } = await supabase
      .from('profiles')
      .select('deleted_at')
      .eq('id', body.passenger_id)
      .maybeSingle();
    if (passengerError || !passenger || passenger.deleted_at) {
      return NextResponse.json(
        { error: 'This member is no longer available for invitations' },
        { status: 410 }
      );
    }

    const { data: ride, error: rideError } = await supabase
      .from('rides')
      .select(
        'poster_id, status, title, start_location, end_location, departure_date, departure_time'
      )
      .eq('id', body.ride_id)
      .single();

    if (rideError || !ride) {
      return NextResponse.json({ error: 'Ride not found' }, { status: 404 });
    }

    if (ride.poster_id !== user.id) {
      return NextResponse.json(
        { error: 'Only the driver for this ride can invite riders' },
        { status: 403 }
      );
    }

    if (ride.status !== 'active') {
      return NextResponse.json({ error: 'Ride is no longer active' }, { status: 400 });
    }

    const { data: existingBooking, error: existingBookingError } = await supabase
      .from('trip_bookings')
      .select('id, status')
      .eq('ride_id', body.ride_id)
      .eq('passenger_id', body.passenger_id)
      .maybeSingle();

    if (existingBookingError) {
      console.error('Error checking existing booking', existingBookingError);
      return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }

    if (existingBooking && existingBooking.status !== 'cancelled') {
      return NextResponse.json(
        { error: 'This rider already has a booking or invitation for this ride' },
        { status: 400 }
      );
    }

    const invitation = {
      pickup_location: body.pickup_location,
      pickup_time: new Date(body.pickup_time).toISOString(),
      status: 'invited',
      driver_notes: body.driver_notes ?? null,
    };
    // A rider has one booking row per ride, so a declined request or cancelled invitation is
    // reopened as this invitation, the same way a rider's new request reopens it.
    const { data: booking, error: insertError } = existingBooking
      ? await supabase
          .from('trip_bookings')
          .update(invitation)
          .eq('id', existingBooking.id)
          .select()
          .single()
      : await supabase
          .from('trip_bookings')
          .insert({
            ride_id: body.ride_id,
            driver_id: user.id,
            passenger_id: body.passenger_id,
            ...invitation,
          })
          .select()
          .single();

    if (insertError) {
      const capacityConflict =
        insertError.code === 'P0001' && insertError.message === 'No seats available';
      return NextResponse.json(
        { error: insertError.message },
        { status: capacityConflict ? 409 : 500 }
      );
    }

    try {
      const { data: driverProfile } = await supabase
        .from('profiles')
        .select('first_name, last_name')
        .eq('id', user.id)
        .maybeSingle();

      const driverName = driverProfile
        ? `${driverProfile.first_name ?? 'Driver'} ${driverProfile.last_name ?? ''}`.trim()
        : 'Driver';

      const rideLabel = ride.title
        ? `${ride.title}`
        : `${ride.start_location} → ${ride.end_location}`;

      const noteSuffix = body.driver_notes ? ` Note: "${body.driver_notes}".` : '';

      const when = `${formatDateLabel(ride.departure_date) ?? ride.departure_date} at ${formatTimeLabel(ride.departure_time) ?? ride.departure_time}`;
      const content = `${driverName} invited you to join the ride (${rideLabel}) on ${when}.${noteSuffix}`;

      await sendConversationMessage({
        supabase,
        senderId: user.id,
        recipientId: body.passenger_id,
        rideId: body.ride_id,
        content,
        emailHeadline: `${driverProfile?.first_name?.trim() || 'A driver'} invited you on their ride for ${formatDayLabel(ride.departure_date) ?? ride.departure_date}`,
      });
    } catch (conversationError: unknown) {
      console.error('Unable to notify passenger about invitation', conversationError);
    }

    return NextResponse.json(booking);
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }
    console.error('Error creating invitation', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}
