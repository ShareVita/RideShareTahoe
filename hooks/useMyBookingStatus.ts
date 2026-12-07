import { useQuery } from '@tanstack/react-query';
import { useUser } from '@/components/providers/SupabaseUserProvider';
import { createClient } from '@/lib/supabase/client';
import type { TripBookingStatus } from '@/app/community/types';

export const MY_BOOKINGS_QUERY_KEY = 'my-open-bookings';

/**
 * Returns the signed-in rider's open booking status for a ride (pending, confirmed, or invited),
 * so a ride card can show a sent request instead of offering Request again.
 * Every card shares one query of the rider's open bookings.
 */
export function useMyBookingStatus(rideId: string): TripBookingStatus | undefined {
  const { user } = useUser();

  const { data } = useQuery({
    queryKey: [MY_BOOKINGS_QUERY_KEY, user?.id],
    enabled: !!user,
    // Refetch on each mount so a request cancelled in My Trips clears from the cards.
    staleTime: 0,
    queryFn: async () => {
      const { data, error } = await createClient()
        .from('trip_bookings')
        .select('ride_id, status')
        .eq('passenger_id', user!.id)
        .in('status', ['pending', 'confirmed', 'invited']);
      if (error) throw error;
      return data;
    },
  });

  return data?.find((booking) => booking.ride_id === rideId)?.status as
    | TripBookingStatus
    | undefined;
}
