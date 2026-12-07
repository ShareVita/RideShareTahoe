import Link from 'next/link';
import { withNextPath } from '@/lib/authRedirect';
import { formatDateLabel, formatTimeLabel } from '@/lib/dateFormat';
import { PUBLIC_PLACE_HIDDEN, type PublicRide } from '@/libs/rides/publicRides';

export const POST_TYPE_BADGES: Record<
  PublicRide['postingType'],
  { label: string; className: string }
> = {
  driver: { label: 'Driver offering seats', className: 'bg-emerald-100 text-emerald-800' },
  passenger: { label: 'Passenger looking for a ride', className: 'bg-sky-100 text-sky-800' },
  flexible: { label: 'Flexible: can drive or ride', className: 'bg-amber-100 text-amber-800' },
};

type ListMode = 'upcoming' | 'past';

/** A place in the route, or a quiet note when the member's text is kept private until sign-in. */
export function RoutePlace({ place, label }: { place: string; label: 'Pickup' | 'Destination' }) {
  if (place !== PUBLIC_PLACE_HIDDEN) return <>{place}</>;
  return (
    <span className="text-base font-normal italic text-slate-500 dark:text-slate-400">
      {label} shared after sign-in
    </span>
  );
}

/** After sign-in, land on the Community list that shows this kind of post. */
const SIGN_IN_TO_MESSAGE: Record<PublicRide['postingType'], string> = {
  driver: withNextPath('/login', '/community'),
  passenger: withNextPath('/login', '/community?view=passenger-rides'),
  flexible: withNextPath('/login', '/community'),
};

function PublicRideCard({ ride, mode }: { ride: PublicRide; mode: ListMode }) {
  const badge = POST_TYPE_BADGES[ride.postingType];
  const seats =
    ride.seatsAvailable !== null
      ? `${ride.seatsAvailable} ${ride.seatsAvailable === 1 ? 'seat' : 'seats'}`
      : null;
  const costShare =
    ride.postingType === 'driver'
      ? ride.pricePerSeat
        ? `$${ride.pricePerSeat} per seat toward gas`
        : 'Cost share arranged in chat'
      : 'Happy to chip in for gas';

  return (
    <li
      className={`border rounded-2xl p-6 flex flex-col h-full min-w-0 ${
        mode === 'past'
          ? 'bg-slate-50 border-slate-200 dark:bg-slate-900/60 dark:border-slate-800'
          : 'bg-white border-slate-200 shadow-sm dark:bg-slate-900 dark:border-slate-800'
      }`}
    >
      <div className="space-y-2">
        <span className={`text-xs font-semibold px-3 py-1 rounded-full ${badge.className}`}>
          {badge.label}
        </span>
        <span className="block min-h-10 text-sm text-slate-500 dark:text-slate-400">
          {mode === 'past' ? 'Past trip · ' : ''}
          {formatDateLabel(ride.departureDate)} · {formatTimeLabel(ride.departureTime)}
          {ride.isRoundTrip && ride.returnDate
            ? ` · returns ${formatDateLabel(ride.returnDate)}`
            : ''}
        </span>
      </div>

      <p className="mt-4 min-h-14 text-lg font-semibold text-slate-900 dark:text-white break-words">
        <RoutePlace place={ride.from} label="Pickup" />{' '}
        {/* The no-break space keeps the arrow on the destination's line when the route wraps. */}
        <span aria-hidden="true">→{'\u00a0'}</span>
        <span className="sr-only">to</span>
        <RoutePlace place={ride.to} label="Destination" />
      </p>

      <dl className="mt-3 space-y-1 text-sm text-slate-700 dark:text-slate-300 grow">
        <div className="min-h-5">
          <dt className="sr-only">Seats</dt>
          <dd>{seats}</dd>
        </div>
        <div>
          <dt className="sr-only">Cost share</dt>
          <dd>{costShare}</dd>
        </div>
        <div className="min-h-5 break-words">
          <dt className="sr-only">Car</dt>
          <dd>
            {ride.carType}
            {ride.carType && ride.hasAwd && !/\b(?:AWD|4WD|FWD|RWD)\b/i.test(ride.carType)
              ? ' · AWD/4WD'
              : ''}
          </dd>
        </div>
      </dl>

      <div className="mt-4 pt-4 border-t border-slate-100 dark:border-slate-800 grid grid-cols-2 items-center gap-4">
        <p className="text-sm text-slate-500 dark:text-slate-400">Posted by {ride.posterLabel}</p>
        {mode === 'upcoming' ? (
          <Link
            href={SIGN_IN_TO_MESSAGE[ride.postingType]}
            className="flex min-h-11 items-center text-sm font-semibold text-slate-900 dark:text-white underline underline-offset-4"
          >
            Sign in to message
          </Link>
        ) : (
          <Link
            href="/rides/post"
            className="flex min-h-11 items-center text-sm font-semibold text-slate-900 dark:text-white underline underline-offset-4"
          >
            Post a ride like this
          </Link>
        )}
      </div>
    </li>
  );
}

/**
 * Read-only directory of upcoming ride posts for visitors who are not signed in.
 * Trip facts are public so people can see the community is real before joining.
 * Profiles, photos and messaging stay behind sign-in.
 */
export default function PublicRideList({
  rides,
  mode = 'upcoming',
  showEmptyState = true,
}: {
  rides: PublicRide[];
  mode?: ListMode;
  showEmptyState?: boolean;
}) {
  if (rides.length === 0 && !showEmptyState) return null;
  if (rides.length === 0) {
    return (
      <div className="bg-slate-50 dark:bg-slate-900 border border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-10 text-center">
        <p className="text-lg font-semibold text-slate-900 dark:text-white">
          No upcoming rides posted right now
        </p>
        <p className="mt-2 text-slate-600 dark:text-slate-400">
          Be the first this week: post a ride or a request, and neighbors heading the same way will
          find you.
        </p>
        <Link
          href="/rides/post"
          className="mt-6 inline-flex rounded-2xl bg-slate-950 text-white dark:bg-white dark:text-slate-950 px-8 py-3 font-semibold"
        >
          Post a Ride
        </Link>
      </div>
    );
  }

  return (
    <ul className="grid grid-cols-1 md:grid-cols-2 auto-rows-fr gap-5">
      {rides.map((ride) => (
        <PublicRideCard key={ride.id} ride={ride} mode={mode} />
      ))}
    </ul>
  );
}
