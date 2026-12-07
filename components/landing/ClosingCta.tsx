import Link from 'next/link';
import { primaryButton, secondaryButton } from '@/components/ui/buttonStyles';

/**
 * Props for the ClosingCta component.
 */
type ClosingCtaProps = {
  /** Title used for the final CTA block. */
  title: string;
  /** Supporting copy shown below the title. */
  subtitle?: string;
  /** Primary action data with label and link. */
  primary: {
    label: string;
    href: string;
  };
  /** Optional secondary action data with label and link. */
  secondary?: {
    label: string;
    href: string;
  };
};

/**
 * Renders the closing CTA section that encourages visitors to act.
 */
export default function ClosingCta({ title, subtitle, primary, secondary }: ClosingCtaProps) {
  return (
    <section className="bg-white dark:bg-slate-950 py-20">
      <div className="max-w-6xl mx-auto px-6 lg:px-8 text-center">
        <h2 className="text-4xl sm:text-5xl font-black text-slate-900 dark:text-white">{title}</h2>

        {subtitle ? (
          <p className="mt-4 text-lg text-slate-600 dark:text-slate-300 max-w-3xl mx-auto">
            {subtitle}
          </p>
        ) : null}

        <div className="mt-10 flex flex-col sm:flex-row items-center justify-center gap-4">
          <Link href={primary.href} className={primaryButton}>
            {primary.label}
          </Link>

          {secondary ? (
            <Link href={secondary.href} className={secondaryButton}>
              {secondary.label}
            </Link>
          ) : null}
        </div>
      </div>
    </section>
  );
}
