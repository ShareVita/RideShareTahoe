import type { SupabaseClient } from '@supabase/supabase-js';
import { NextRequest, NextResponse } from 'next/server';
import {
  getAuthenticatedUser,
  createUnauthorizedResponse,
  ensureProfileComplete,
} from '@/lib/supabase/auth';
import { sendConversationMessage } from '@/lib/supabase/conversations';
import { z } from 'zod';
import type { Database } from '@/types/database.types';
import { formatDayLabel, hasDeparted, TAHOE_TIME_ZONE, tahoeDate } from '@/lib/dateFormat';

const bookingActionSchema = z.object({
  action: z.enum(['approve', 'deny', 'cancel']),
});

type TripBookingRow = Database['public']['Tables']['trip_bookings']['Row'];
type RideRow = Database['public']['Tables']['rides']['Row'];
type ProfileRow = Database['public']['Tables']['profiles']['Row'];
type BookingRide = Pick<
  RideRow,
  'id' | 'title' | 'start_location' | 'end_location' | 'departure_date' | 'departure_time'
>;
type BookingProfile = Pick<ProfileRow, 'id' | 'first_name' | 'last_name'>;
type BookingWithRelations = TripBookingRow & {
  ride?: BookingRide | null;
  driver?: BookingProfile | null;
  passenger?: BookingProfile | null;
};

/**
 * Allows the recipient of a booking request or invitation to approve or deny it directly from messages.
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ bookingId: string }> }
) {
  const url = new URL(request.url);
  const pathSegments = url.pathname.split('/').filter(Boolean);
  // Fallback to the final segment in the URL when Next fails to populate params.
  const fallbackBookingId =
    pathSegments.length > 3 ? pathSegments[pathSegments.length - 1] : undefined;
  const { bookingId: paramBookingId } = await params;
  const bookingId = ((paramBookingId ?? '').trim() || (fallbackBookingId ?? '')).trim();

  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);

    if (authError || !user) {
      return createUnauthorizedResponse(authError);
    }

    const profileError = await ensureProfileComplete(
      supabase,
      user.id,
      'responding to a booking request'
    );
    if (profileError) return profileError;

    if (!bookingId) {
      return NextResponse.json({ error: 'Booking ID is required' }, { status: 400 });
    }

    const body = bookingActionSchema.parse(await request.json());

    const booking = await fetchBooking(supabase, bookingId);
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found' }, { status: 404 });
    }

    const userRole = getUserRole(booking, user.id);
    if (userRole === 'none') {
      return NextResponse.json({ error: 'Not authorized to modify this booking' }, { status: 403 });
    }

    const actionType = getActionType(body.action, booking, userRole);
    if (actionType === 'invalid') {
      return NextResponse.json(
        { error: 'Invalid action for the current booking state' },
        { status: 400 }
      );
    }

    // Open requests and invitations expire when the ride leaves. Answering one
    // late would only email the other person about a trip that already happened.
    if (booking.ride && hasDeparted(booking.ride)) {
      return NextResponse.json({ error: 'This ride has already left' }, { status: 400 });
    }

    const nextStatus = body.action === 'approve' ? 'confirmed' : 'cancelled';

    // The database owns capacity accounting; only mutate the state we authorized above.
    const { data: updatedBooking, error: updateError } = await supabase
      .from('trip_bookings')
      .update({
        status: nextStatus,
        confirmed_at: nextStatus === 'confirmed' ? new Date().toISOString() : null,
      })
      .eq('id', bookingId)
      .eq('status', booking.status)
      .select('id')
      .maybeSingle();
    if (updateError) {
      if (updateError.code === 'P0001' && updateError.message === 'No seats available') {
        return NextResponse.json({ error: 'No seats available' }, { status: 409 });
      }
      throw updateError;
    }
    if (!updatedBooking) {
      return NextResponse.json(
        { error: 'Booking status changed; please refresh and try again' },
        { status: 409 }
      );
    }

    const { content, emailHeadline } = buildBookingMessage({
      booking,
      userRole,
      action: body.action,
    });

    try {
      const recipientId = userRole === 'driver' ? booking.passenger_id : booking.driver_id;
      await sendConversationMessage({
        supabase,
        senderId: user.id,
        recipientId,
        rideId: booking.ride_id,
        content,
        emailHeadline,
      });
    } catch (conversationError: unknown) {
      console.error('Error notifying participant about booking response', conversationError);
    }

    return NextResponse.json({ success: true, status: nextStatus });
  } catch (error: unknown) {
    if (error instanceof z.ZodError) {
      return NextResponse.json({ error: error.issues }, { status: 400 });
    }

    console.error('Error updating booking status', error);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}

/**
 * Fetches the booking and related entities.
 */
async function fetchBooking(
  supabase: SupabaseClient<Database>,
  bookingId: string
): Promise<BookingWithRelations | null> {
  const { data: booking, error } = await supabase
    .from('trip_bookings')
    .select(
      `*,
      ride:rides(id, title, start_location, end_location, departure_date, departure_time),
      driver:profiles!trip_bookings_driver_id_fkey(id, first_name, last_name),
      passenger:profiles!trip_bookings_passenger_id_fkey(id, first_name, last_name)`
    )
    .eq('id', bookingId)
    .maybeSingle();
  if (error || !booking) return null;
  return booking as BookingWithRelations;
}

/**
 * Determines the user's role in the booking.
 */
function getUserRole(
  booking: BookingWithRelations,
  userId: string
): 'driver' | 'passenger' | 'none' {
  if (booking.driver_id === userId) return 'driver';
  if (booking.passenger_id === userId) return 'passenger';
  return 'none';
}

/**
 * Determines if the action is valid for the current booking state and user role.
 *
 * Valid combinations:
 * - Driver can approve/deny pending bookings (passenger requested to join)
 * - Driver can deny invited bookings (driver cancels their own invitation)
 * - Passenger can approve/deny invited bookings (driver invited passenger)
 * - Passenger can cancel pending bookings (passenger cancels their own request)
 */
function getActionType(
  action: 'approve' | 'deny' | 'cancel',
  booking: BookingWithRelations,
  userRole: 'driver' | 'passenger' | 'none'
): 'approve' | 'deny' | 'cancel' | 'invalid' {
  const status = booking.status;
  if (action === 'approve') {
    if (
      (userRole === 'driver' && status === 'pending') ||
      (userRole === 'passenger' && status === 'invited')
    ) {
      return 'approve';
    }
  }
  if (action === 'deny') {
    if (
      (userRole === 'driver' && (status === 'pending' || status === 'invited')) ||
      (userRole === 'passenger' && status === 'invited')
    ) {
      return 'deny';
    }
  }
  if (action === 'cancel') {
    if (userRole === 'passenger' && status === 'pending') {
      return 'cancel';
    }
  }
  return 'invalid';
}

/**
 * Builds the chat message for a booking change, and the line the other
 * person's email leads with (also its subject).
 */
function buildBookingMessage({
  booking,
  userRole,
  action,
}: {
  booking: BookingWithRelations;
  userRole: 'driver' | 'passenger';
  action: 'approve' | 'deny' | 'cancel';
}): { content: string; emailHeadline: string } {
  const rideLabel = booking.ride
    ? booking.ride.title || `${booking.ride.start_location} → ${booking.ride.end_location}`
    : 'the trip';

  const pickupTime = booking.pickup_time
    ? new Date(booking.pickup_time).toLocaleString('en-US', {
        dateStyle: 'medium',
        timeStyle: 'short',
        // Servers run in UTC; pickups are Tahoe-local.
        timeZone: TAHOE_TIME_ZONE,
      })
    : '';
  const day =
    formatDayLabel(
      booking.pickup_time ? tahoeDate(new Date(booking.pickup_time)) : booking.ride?.departure_date
    ) ?? 'the ride';

  const passengerName = booking.passenger
    ? `${booking.passenger.first_name ?? ''} ${booking.passenger.last_name ?? ''}`.trim()
    : 'Passenger';
  const driverName = booking.driver
    ? `${booking.driver.first_name ?? ''} ${booking.driver.last_name ?? ''}`.trim()
    : 'Driver';
  const passengerFirstName = booking.passenger?.first_name?.trim() || 'Your rider';
  const driverFirstName = booking.driver?.first_name?.trim() || 'Your driver';

  if (userRole === 'driver') {
    if (action === 'approve') {
      return {
        content: `I confirmed ${passengerName} for ${rideLabel}. Pickup: ${booking.pickup_location ?? 'TBD'} ${pickupTime}`,
        emailHeadline: `${driverFirstName} confirmed your seat for ${day}`,
      };
    }
    if (action === 'deny') {
      // Driver denying a passenger request (pending) vs canceling their own invitation (invited)
      if (booking.status === 'invited') {
        return {
          content: `I cancelled the invitation to ${passengerName} for ${rideLabel}.`,
          emailHeadline: `${driverFirstName} cancelled your invitation for ${day}`,
        };
      }
      return {
        content: `I declined the request from ${passengerName} for ${rideLabel}.`,
        emailHeadline: `${driverFirstName} declined your seat request for ${day}`,
      };
    }
  } else if (action === 'cancel') {
    return {
      content: `I cancelled my request for ${rideLabel}. Pickup: ${booking.pickup_location ?? 'TBD'} ${pickupTime}`,
      emailHeadline: `${passengerFirstName} cancelled their seat request for ${day}`,
    };
  } else if (action === 'approve') {
    return {
      content: `I accepted the invite from ${driverName} for ${rideLabel}. Pickup: ${booking.pickup_location ?? 'TBD'} ${pickupTime}`,
      emailHeadline: `${passengerFirstName} accepted your invitation for ${day}`,
    };
  } else if (action === 'deny') {
    return {
      content: `I declined the invitation from ${driverName} for ${rideLabel}.`,
      emailHeadline: `${passengerFirstName} declined your invitation for ${day}`,
    };
  }
  return { content: '', emailHeadline: '' };
}
