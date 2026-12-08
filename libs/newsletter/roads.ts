/** Caltrans routes into Tahoe resorts, in the order the email lists them. */
export const TAHOE_ROUTES = ['I-80', 'US-50', 'SR-89', 'SR-88', 'SR-28', 'SR-267'] as const;

// District 3 covers I-80, US-50, SR-89, SR-28 and SR-267; District 10 covers SR-88 to Kirkwood.
const FEEDS = [
  'https://cwwp2.dot.ca.gov/data/d3/cc/ccStatusD03.json',
  'https://cwwp2.dot.ca.gov/data/d10/cc/ccStatusD10.json',
];

export interface RouteStatus {
  route: (typeof TAHOE_ROUTES)[number];
  /** "R-1", "R-2", "R-3" or "Closed"; null when no controls are up. */
  control: string | null;
  /** Where the worst control is, as Caltrans names it, such as "Kingvale to Donner Lake". */
  where: string | null;
}

interface ChainControl {
  location: { route: string; locationName: string; latitude: string };
  inService?: string;
  statusData: { status: string };
}

/**
 * SR-89 also runs south to Monitor Pass, often closed all winter, and north
 * past Sierraville. Only Picketts Junction to Truckee leads to the resorts.
 */
const SKI_STRETCH: Partial<Record<RouteStatus['route'], [south: number, north: number]>> = {
  'SR-89': [38.775, 39.35],
};

function onSkiStretch(control: ChainControl): boolean {
  const stretch = SKI_STRETCH[control.location.route as RouteStatus['route']];
  const latitude = Number(control.location.latitude);
  return !stretch || (latitude >= stretch[0] && latitude <= stretch[1]);
}

const SEVERITY: Record<string, number> = { 'R-0': 0, 'R-1': 1, 'R-2': 2, 'R-3': 3 };

function severity(status: string): number {
  // Anything else Caltrans reports, such as "ROAD CLOSED", is worse than R-3.
  return SEVERITY[status] ?? 4;
}

// District 10 names places in capitals ("RED LAKE CREEK - CARSON PASS"); District 3 doesn't.
const placeName = (text: string) =>
  (text === text.toUpperCase()
    ? text.toLowerCase().replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
    : text
  ).replace(/ - /g, ' to ');

/** The worst chain control on each Tahoe route. */
export function summarizeChainControls(controls: ChainControl[]): RouteStatus[] {
  return TAHOE_ROUTES.map((route) => {
    const worst = controls
      .filter((c) => c.location.route === route && c.inService !== 'false' && onSkiStretch(c))
      .reduce<ChainControl | null>(
        (top, c) =>
          !top || severity(c.statusData.status) > severity(top.statusData.status) ? c : top,
        null
      );
    if (!worst || severity(worst.statusData.status) === 0)
      return { route, control: null, where: null };
    const status = worst.statusData.status;
    return {
      route,
      control: status in SEVERITY ? status : 'Closed',
      where: placeName(worst.location.locationName),
    };
  });
}

/** Chain controls on the Tahoe routes right now, or null when Caltrans can't be read. */
export async function fetchChainControls(): Promise<RouteStatus[] | null> {
  try {
    const feeds = await Promise.all(
      FEEDS.map(async (url) => {
        const response = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        const body = (await response.json()) as { data: { cc: ChainControl }[] };
        return body.data.map((entry) => entry.cc);
      })
    );
    return summarizeChainControls(feeds.flat());
  } catch (error) {
    console.error('Chain controls unavailable:', error);
    return null;
  }
}
