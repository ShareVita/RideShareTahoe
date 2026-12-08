import { tahoeDate } from '@/lib/dateFormat';

/** Resort base areas, for the National Weather Service forecast grid. */
export const RESORT_POINTS = [
  { resort: 'Palisades Tahoe', lat: 39.197, lng: -120.2357 },
  { resort: 'Northstar', lat: 39.2746, lng: -120.121 },
  { resort: 'Sugar Bowl', lat: 39.3044, lng: -120.335 },
  { resort: 'Mt. Rose', lat: 39.3149, lng: -119.8854 },
  { resort: 'Heavenly', lat: 38.9353, lng: -119.94 },
  { resort: 'Kirkwood', lat: 38.685, lng: -120.0652 },
  { resort: 'Sierra-at-Tahoe', lat: 38.799, lng: -120.08 },
] as const;

export interface ResortSnow {
  resort: string;
  /** Forecast snowfall over the next 7 Tahoe days, in inches. */
  inches: number;
  /** The Tahoe date (YYYY-MM-DD) with the most snow, or null when none is forecast. */
  snowiestDay: string | null;
}

interface GridValue {
  validTime: string;
  value: number | null;
}

const MM_PER_UNIT: Record<string, number> = {
  'wmoUnit:mm': 1,
  'wmoUnit:cm': 10,
  'wmoUnit:m': 1000,
};

/**
 * Sums a forecast grid's `snowfallAmount` into the 7 Tahoe days starting `today`.
 * Each period counts toward the Tahoe date it starts on, so a period starting
 * at 04:00 UTC belongs to the evening before.
 */
export function summarizeSnowfall(
  resort: string,
  snowfall: { uom: string; values: GridValue[] },
  today: Date
): ResortSnow {
  const mmPerUnit = MM_PER_UNIT[snowfall.uom];
  if (!mmPerUnit) throw new Error(`Unexpected snowfall unit ${snowfall.uom}`);
  const days: string[] = [];
  for (let offset = 0; offset < 7; offset++) {
    days.push(tahoeDate(new Date(today.getTime() + offset * 86_400_000)));
  }

  const inchesByDay = new Map(days.map((day) => [day, 0]));
  for (const { validTime, value } of snowfall.values) {
    const day = tahoeDate(new Date(validTime.split('/')[0]));
    if (value && inchesByDay.has(day)) {
      inchesByDay.set(day, inchesByDay.get(day)! + (value * mmPerUnit) / 25.4);
    }
  }

  let snowiestDay: string | null = null;
  let total = 0;
  for (const [day, inches] of inchesByDay) {
    total += inches;
    if (inches > 0 && (snowiestDay === null || inches > inchesByDay.get(snowiestDay)!)) {
      snowiestDay = day;
    }
  }
  return { resort, inches: total, snowiestDay };
}

async function fetchJson(url: string) {
  const response = await fetch(url, {
    // weather.gov asks every client to identify itself.
    headers: {
      'User-Agent': 'RideShareTahoe (support@ridesharetahoe.com)',
      Accept: 'application/geo+json',
    },
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

/**
 * The 7-day snow forecast for each resort, snowiest first. A resort whose
 * forecast can't be read is left out; null means none could be read.
 */
export async function fetchResortSnow(today = new Date()): Promise<ResortSnow[] | null> {
  const results = await Promise.allSettled(
    RESORT_POINTS.map(async ({ resort, lat, lng }) => {
      const point = await fetchJson(`https://api.weather.gov/points/${lat},${lng}`);
      const grid = await fetchJson(point.properties.forecastGridData);
      return summarizeSnowfall(resort, grid.properties.snowfallAmount, today);
    })
  );
  const snow = results.flatMap((result) => {
    if (result.status === 'fulfilled') return [result.value];
    console.error('Snow forecast unavailable:', result.reason);
    return [];
  });
  return snow.length > 0 ? snow.sort((a, b) => b.inches - a.inches) : null;
}
