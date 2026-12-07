/**
 * Call-to-action styles for links and buttons on the public pages: one filled style for the
 * main action and one outlined style for the alternative, both 48 px tall, full width on phones.
 * Dark sections, like the home page hero, use the sky-blue variants instead.
 */
const base =
  'inline-flex min-h-12 w-full sm:w-auto items-center justify-center rounded-2xl px-8 text-base font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4';

export const primaryButton = `${base} bg-slate-950 text-white hover:bg-slate-800 focus-visible:outline-slate-950`;

export const secondaryButton = `${base} border border-slate-300 bg-white text-slate-900 hover:bg-slate-50 focus-visible:outline-slate-950`;

export const primaryButtonOnDark = `${base} bg-sky-300 text-slate-950 hover:bg-sky-200 focus-visible:outline-white`;

export const secondaryButtonOnDark = `${base} border border-white/40 bg-white/10 text-white backdrop-blur-md hover:bg-white/15 focus-visible:outline-white`;
