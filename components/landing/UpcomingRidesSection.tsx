import Link from 'next/link';
import { formatDayLabel, formatTimeLabel } from '@/lib/dateFormat';
import type { PublicRide } from '@/libs/rides/publicRides';
import { POST_TYPE_BADGES, RoutePlace } from '@/components/rides/PublicRideList';

const SHOWN = 4;

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** One line on what the board needs most: riders see open seats, drivers see who needs a ride. */
function boardSummary(drivers: number, passengers: number) {
  const seats = `${count(drivers, 'driver has', 'drivers have')} open seats`;
  const riders = `${count(passengers, 'person is', 'people are')} looking for a ride`;
  if (drivers > 0 && passengers > 0) return `${seats}, and ${riders}.`;
  if (drivers > 0) return `${seats}.`;
  return `${riders}. Driving up with empty seats? Post your trip and they can find you.`;
}

/**
 * The next few public ride posts, right under the hero, so visitors see real
 * dates and resorts before reading about the site. Renders nothing when the
 * board is empty or could not load.
 */
export default function UpcomingRidesSection({ rides }: { rides: PublicRide[] }) {
  if (rides.length === 0) return null;
  const passengers = rides.filter((ride) => ride.postingType === 'passenger').length;
  const drivers = rides.length - passengers;

  return (
    <section className="bg-white px-6 py-16" aria-labelledby="upcoming-heading">
      <div className="max-w-3xl mx-auto">
        <h2 id="upcoming-heading" className="text-3xl font-bold text-slate-900">
          On the ride board
        </h2>
        <p className="mt-2 text-lg text-slate-600">{boardSummary(drivers, passengers)}</p>

        <ul className="mt-6 divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white shadow-sm">
          {rides.slice(0, SHOWN).map((ride) => {
            const badge = POST_TYPE_BADGES[ride.postingType];
            const seats =
              ride.postingType !== 'passenger' && ride.seatsAvailable
                ? count(ride.seatsAvailable, 'seat', 'seats')
                : null;
            return (
              <li key={ride.id} className="px-5 py-4">
                <p className="text-sm text-slate-500">
                  {formatDayLabel(ride.departureDate)} · {formatTimeLabel(ride.departureTime)}
                </p>
                <p className="mt-1 text-lg font-semibold text-slate-900 break-words">
                  <RoutePlace place={ride.from} label="Pickup" />{' '}
                  <span aria-hidden="true">→{'\u00a0'}</span>
                  <span className="sr-only">to</span>
                  <RoutePlace place={ride.to} label="Destination" />
                </p>
                <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-slate-600">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                  {seats && <span>{seats}</span>}
                </p>
              </li>
            );
          })}
        </ul>

        <div className="mt-6 flex flex-col sm:flex-row gap-3">
          <Link
            href="/rides/find"
            className="inline-flex min-h-11 items-center justify-center rounded-2xl bg-slate-950 px-8 py-3 font-semibold text-white"
          >
            {rides.length > SHOWN ? `See all ${rides.length} upcoming trips` : 'See trip details'}
          </Link>
          {passengers > 0 && (
            <Link
              href="/rides/post"
              className="inline-flex min-h-11 items-center justify-center rounded-2xl border border-slate-300 px-8 py-3 font-semibold text-slate-900"
            >
              Post your trip
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
