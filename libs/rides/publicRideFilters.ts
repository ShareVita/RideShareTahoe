import { tahoeDate } from '@/lib/dateFormat';
import { RESORT_NAMES, tripDirection, type PublicRide, type TripDirection } from './publicRides';

export type WeekendChoice = 'this-weekend' | 'next-weekend';

/** Find a Ride's filters, read from the page's query string. Unset means "any". */
export interface PublicRideFilters {
  direction?: TripDirection;
  when?: WeekendChoice;
  resort?: string;
}

type SearchParams = Record<string, string | string[] | undefined>;

const one = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Unknown values are ignored, so an old or edited link still shows the board. */
export function parsePublicRideFilters(params: SearchParams): PublicRideFilters {
  const dir = one(params.dir);
  const when = one(params.when);
  const resort = one(params.resort);
  return {
    ...(dir === 'to-tahoe' || dir === 'from-tahoe' ? { direction: dir } : {}),
    ...(when === 'this-weekend' || when === 'next-weekend' ? { when } : {}),
    ...(resort && RESORT_NAMES.includes(resort) ? { resort } : {}),
  };
}

/** The query string for a set of filters, in a fixed order. */
export function publicRideFilterQuery(filters: PublicRideFilters): string {
  const params = new URLSearchParams();
  if (filters.direction) params.set('dir', filters.direction);
  if (filters.when) params.set('when', filters.when);
  if (filters.resort) params.set('resort', filters.resort);
  const query = params.toString();
  return query ? `?${query}` : '';
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().split('T')[0];
}

/**
 * The Friday to Sunday dates of this weekend or next, in Tahoe time. On a Saturday or Sunday,
 * "this weekend" starts today.
 */
export function weekendWindow(
  choice: WeekendChoice,
  now = new Date()
): { from: string; to: string } {
  const today = tahoeDate(now);
  const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
  const sunday = addDays(today, ((7 - weekday) % 7) + (choice === 'next-weekend' ? 7 : 0));
  const friday = addDays(sunday, -2);
  return { from: friday < today ? today : friday, to: sunday };
}

export function matchesPublicRideFilters(
  ride: PublicRide,
  filters: PublicRideFilters,
  now = new Date()
): boolean {
  if (filters.direction && tripDirection(ride) !== filters.direction) return false;
  if (filters.resort && ride.from !== filters.resort && ride.to !== filters.resort) return false;
  if (filters.when) {
    const { from, to } = weekendWindow(filters.when, now);
    if (ride.departureDate < from || ride.departureDate > to) return false;
  }
  return true;
}

/** Resorts named at either end of any post, in the usual resort order. */
export function resortsOnBoard(rides: PublicRide[]): string[] {
  return RESORT_NAMES.filter((resort) =>
    rides.some((ride) => ride.from === resort || ride.to === resort)
  );
}
