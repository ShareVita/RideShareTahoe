import { skiStyleLabels, type SkiStyle } from '@/libs/community/skiStyle';

interface SkiStyleChipsProps {
  readonly style: Partial<SkiStyle>;
  readonly className?: string;
}

/** A member's ski style as chips: mountains in blue, then sport and level, days, pass and role. */
export default function SkiStyleChips({ style, className = '' }: SkiStyleChipsProps) {
  const { mountains, details } = skiStyleLabels(style);
  if (mountains.length === 0 && details.length === 0) return null;
  return (
    <ul aria-label="Ski style" className={`flex flex-wrap gap-1.5 ${className}`}>
      {mountains.map((mountain) => (
        <li
          key={mountain}
          className="rounded-full bg-blue-50 px-2.5 py-0.5 text-xs font-medium text-blue-800 dark:bg-blue-900/40 dark:text-blue-200"
        >
          {mountain}
        </li>
      ))}
      {details.map((detail) => (
        <li
          key={detail}
          className="rounded-full bg-gray-100 px-2.5 py-0.5 text-xs font-medium text-gray-700 dark:bg-slate-800 dark:text-slate-300"
        >
          {detail}
        </li>
      ))}
    </ul>
  );
}
