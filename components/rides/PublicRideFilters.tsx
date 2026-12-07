import Link from 'next/link';
import type { PublicRide } from '@/libs/rides/publicRides';
import {
  matchesPublicRideFilters,
  publicRideFilterQuery,
  resortsOnBoard,
  weekendWindow,
  type PublicRideFilters as Filters,
  type WeekendChoice,
} from '@/libs/rides/publicRideFilters';

const PATH = '/rides/find';

/** "Dec 11–13", or "Dec 31–Jan 2" when the weekend crosses a month. */
function weekendLabel(choice: WeekendChoice, now: Date): string {
  const { from, to } = weekendWindow(choice, now);
  const format = (iso: string, options: Intl.DateTimeFormatOptions) =>
    new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-US', { timeZone: 'UTC', ...options });
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const start = format(from, { month: 'short', day: 'numeric' });
  if (from === to) return start;
  return `${start}–${format(to, sameMonth ? { day: 'numeric' } : { month: 'short', day: 'numeric' })}`;
}

interface Option {
  label: string;
  detail?: string;
  filters: Filters;
}

function Chip({ option, selected, count }: { option: Option; selected: boolean; count: number }) {
  const base =
    'inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-sm font-medium';
  const muted = selected ? 'text-white/75' : 'text-slate-500';
  // One spoken name, "This weekend, Dec 11–13, 10 posts"; the visible pieces are laid out apart.
  const name = [option.label, option.detail, `${count} ${count === 1 ? 'post' : 'posts'}`]
    .filter(Boolean)
    .join(', ');
  const content = (
    <span aria-hidden="true" className="contents">
      <span>{option.label}</span>
      {option.detail && <span className={muted}>{option.detail}</span>}
      <span className={`tabular-nums ${muted}`}>{count}</span>
    </span>
  );

  // An option that would empty the board is shown but not offered, so it never leads nowhere.
  if (count === 0 && !selected) {
    return (
      <span
        role="link"
        aria-disabled="true"
        aria-label={name}
        className={`${base} border-slate-200 text-slate-400`}
      >
        {content}
      </span>
    );
  }

  return (
    <Link
      href={`${PATH}${publicRideFilterQuery(option.filters)}`}
      scroll={false}
      aria-current={selected ? 'true' : undefined}
      aria-label={name}
      className={`${base} transition-colors ${
        selected
          ? 'border-slate-950 bg-slate-950 text-white'
          : 'border-slate-300 text-slate-800 hover:border-slate-900'
      }`}
    >
      {content}
    </Link>
  );
}

/**
 * Narrow the public board by direction, weekend and resort. Each choice is a link, so the
 * filters work without JavaScript, can be shared, and survive Back. Counts show how many posts
 * each choice would leave, given the other filters.
 */
export default function PublicRideFilters({
  rides,
  filters,
  now = new Date(),
}: {
  rides: PublicRide[];
  filters: Filters;
  now?: Date;
}) {
  const count = (next: Filters) =>
    rides.filter((ride) => matchesPublicRideFilters(ride, next, now)).length;
  const resorts = resortsOnBoard(rides);
  if (filters.resort && !resorts.includes(filters.resort)) resorts.push(filters.resort);

  const groups: { label: string; key: keyof Filters; options: Option[] }[] = [
    {
      label: 'Direction',
      key: 'direction',
      options: [
        { label: 'To Tahoe', filters: { ...filters, direction: 'to-tahoe' } },
        { label: 'From Tahoe', filters: { ...filters, direction: 'from-tahoe' } },
      ],
    },
    {
      label: 'When',
      key: 'when',
      options: [
        {
          label: 'This weekend',
          detail: weekendLabel('this-weekend', now),
          filters: { ...filters, when: 'this-weekend' },
        },
        {
          label: 'Next weekend',
          detail: weekendLabel('next-weekend', now),
          filters: { ...filters, when: 'next-weekend' },
        },
      ],
    },
    {
      label: 'Resort',
      key: 'resort',
      options: resorts.map((resort) => ({ label: resort, filters: { ...filters, resort } })),
    },
  ];

  const active = Object.keys(filters).length > 0;
  const shown = count(filters);
  // Named in the summary, because on a phone a selected chip can sit off-screen in its row.
  const activeLabels = groups.flatMap(({ key, options }) =>
    options.filter((option) => filters[key] && option.filters[key] === filters[key])
  );

  return (
    <section aria-label="Filter rides" className="px-6 pb-10">
      <div className="max-w-5xl mx-auto space-y-2 sm:space-y-3">
        {groups
          .filter((group) => group.options.length > 0)
          .map((group) => {
            const withoutGroup: Filters = { ...filters, [group.key]: undefined };
            return (
              <div
                key={group.key}
                role="group"
                aria-label={group.label}
                // On phones each group is one row that scrolls sideways, edge to edge, so the
                // filters stay about 150 px tall instead of wrapping to 500.
                className="-mx-6 flex items-center gap-2 overflow-x-auto px-6 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 [&::-webkit-scrollbar]:hidden"
              >
                <span className="w-20 shrink-0 text-sm font-semibold text-slate-900 dark:text-white">
                  {group.label}
                </span>
                <Chip
                  option={{ label: 'Any', filters: withoutGroup }}
                  selected={filters[group.key] === undefined}
                  count={count(withoutGroup)}
                />
                {group.options.map((option) => (
                  <Chip
                    key={option.label}
                    option={option}
                    selected={filters[group.key] === option.filters[group.key]}
                    count={count(option.filters)}
                  />
                ))}
              </div>
            );
          })}
        {active && (
          <p className="flex flex-wrap items-center gap-x-4 text-sm text-slate-600 dark:text-slate-400">
            <span aria-live="polite">
              Showing {shown} of {rides.length} upcoming {rides.length === 1 ? 'post' : 'posts'}:{' '}
              {activeLabels.map((option) => option.label).join(' · ')}
            </span>
            <Link
              href={PATH}
              scroll={false}
              className="inline-flex min-h-11 items-center font-semibold text-slate-900 dark:text-white underline underline-offset-4"
            >
              Clear filters
            </Link>
          </p>
        )}
      </div>
    </section>
  );
}
