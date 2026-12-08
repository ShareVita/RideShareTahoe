import type { Database } from '@/types/database.types';

/** The optional ski style on a profile. Values match the profiles CHECK constraints. */
export interface SkiStyle {
  ski_sport: string | null;
  ski_level: string | null;
  ski_mountains: string[] | null;
  ski_pass: string | null;
  ski_days: string | null;
  ski_ride_role: string | null;
}

export type SkiBuddy = Database['public']['Functions']['find_ski_buddies']['Returns'][number];

export const SKI_MOUNTAINS = [
  'Palisades Tahoe',
  'Northstar',
  'Sugar Bowl',
  'Mt. Rose',
  'Heavenly',
  'Kirkwood',
  'Sierra-at-Tahoe',
] as const;

type Options = ReadonlyArray<{ value: string; label: string }>;

export const SKI_SPORTS: Options = [
  { value: 'ski', label: 'Ski' },
  { value: 'snowboard', label: 'Snowboard' },
  { value: 'both', label: 'Both' },
];
export const SKI_LEVELS: Options = [
  { value: 'beginner', label: 'Beginner' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
  { value: 'expert', label: 'Expert' },
];
export const SKI_PASSES: Options = [
  { value: 'epic', label: 'Epic' },
  { value: 'ikon', label: 'Ikon' },
  { value: 'other', label: 'Other' },
  { value: 'none', label: 'None' },
];
export const SKI_DAYS: Options = [
  { value: 'weekends', label: 'Weekends' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'flexible', label: 'Flexible' },
];
export const SKI_RIDE_ROLES: Options = [
  { value: 'drive', label: 'Drive' },
  { value: 'ride', label: 'Ride' },
  { value: 'either', label: 'Either' },
];

const SPORT_LABEL: Record<string, string> = {
  ski: 'Ski',
  snowboard: 'Snowboard',
  both: 'Ski and snowboard',
};
const DAYS_LABEL: Record<string, string> = {
  weekends: 'Weekends',
  weekdays: 'Weekdays',
  flexible: 'Flexible days',
};
const PASS_LABEL: Record<string, string> = {
  epic: 'Epic pass',
  ikon: 'Ikon pass',
  other: 'Other pass',
  none: 'No pass',
};
const ROLE_LABEL: Record<string, string> = {
  drive: 'Usually drives',
  ride: 'Usually rides',
  either: 'Drives or rides',
};

/** True when a member has filled in any part of their ski style. Takes any profile shape. */
export function hasSkiStyle(profile: object | null | undefined): boolean {
  if (!profile) return false;
  const style = profile as Partial<Record<keyof SkiStyle, unknown>>;
  return Boolean(
    style.ski_sport ||
    style.ski_level ||
    (Array.isArray(style.ski_mountains) && style.ski_mountains.length > 0) ||
    style.ski_pass ||
    style.ski_days ||
    style.ski_ride_role
  );
}

/** Short labels for a member's ski style, such as "Snowboard, advanced" and "Ikon pass". */
export function skiStyleLabels(style: Partial<SkiStyle>): {
  mountains: string[];
  details: string[];
} {
  const sport = style.ski_sport ? SPORT_LABEL[style.ski_sport] : null;
  const level = SKI_LEVELS.find((option) => option.value === style.ski_level)?.label ?? null;
  return {
    mountains: style.ski_mountains ?? [],
    details: [
      sport && level ? `${sport}, ${level.toLowerCase()}` : (sport ?? level),
      style.ski_days ? DAYS_LABEL[style.ski_days] : null,
      style.ski_pass ? PASS_LABEL[style.ski_pass] : null,
      style.ski_ride_role ? ROLE_LABEL[style.ski_ride_role] : null,
    ].filter((label): label is string => Boolean(label)),
  };
}

const SHARED_SPORT: Record<string, string> = {
  ski: 'skiing',
  snowboard: 'snowboarding',
  both: 'skiing and snowboarding',
};

/** What the member shares with the reader, in the order the list ranks it. */
export function inCommon(buddy: SkiBuddy): string[] {
  return [
    ...buddy.shared_mountains,
    buddy.shared_days,
    buddy.shared_pass ? PASS_LABEL[buddy.shared_pass] : null,
    buddy.shared_sport ? SHARED_SPORT[buddy.shared_sport] : null,
    buddy.nearby ? 'near you' : null,
  ].filter((item): item is string => Boolean(item));
}

/** A first message the member can edit before sending. */
export function starterMessage(buddy: SkiBuddy): string {
  const name = buddy.first_name.trim();
  const mountains = buddy.shared_mountains;
  const where =
    mountains.length > 1
      ? `${mountains.slice(0, -1).join(', ')} and ${mountains[mountains.length - 1]}`
      : mountains[0];
  const when = buddy.shared_days ? ` on ${buddy.shared_days}` : '';
  const why = where
    ? `I saw we both ride ${where}${when}.`
    : buddy.nearby
      ? 'I saw you live near me.'
      : 'I found you on RideShareTahoe.';
  return `Hi${name ? ` ${name}` : ' there'}! ${why} Want to carpool up sometime?`;
}
