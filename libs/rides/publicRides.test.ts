import {
  fetchPublicUpcomingRides,
  fetchPublicRecentRides,
  recentTripWindow,
  toPosterLabel,
  toPublicPlace,
  toPublicRide,
  tripDirection,
} from './publicRides';
import {
  matchesPublicRideFilters,
  parsePublicRideFilters,
  resortsOnBoard,
  weekendWindow,
} from './publicRideFilters';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';

describe('public ride directory mapping', () => {
  it('hides street addresses and keeps the town', () => {
    expect(toPublicPlace('123 Main St, Oakland, CA 94610')).toBe('Oakland');
    expect(toPublicPlace('Rockridge BART, Oakland')).toBe('Oakland');
    expect(toPublicPlace('500 Main St, Apt 2, Truckee, CA')).toBe('Truckee');
    expect(toPublicPlace('Unit 5, 1200 Main Street, Incline Village, NV')).toBe('Incline Village');
    expect(toPublicPlace('  san francisco , CA')).toBe('San Francisco');
  });

  it.each([
    ['Palisades Tahoe', 'Palisades Tahoe'],
    ['Squaw Valley', 'Palisades Tahoe'],
    ['Northstar California, Truckee, CA', 'Northstar'],
    ['Heavenly', 'Heavenly'],
    ['Kirkwood Mountain Resort', 'Kirkwood'],
    ['Mt. Rose', 'Mt. Rose'],
    ['Sierra at Tahoe', 'Sierra-at-Tahoe'],
  ])('names the ski resort: %s', (input, expected) => {
    expect(toPublicPlace(input)).toBe(expected);
  });

  it.each([
    ['Mountain View, CA', 'Mountain View'],
    ['Walnut Creek', 'Walnut Creek'],
    ['Truckee CA', 'Truckee'],
    ['South Lake', 'South Lake Tahoe'],
    ['South San Francisco', 'South San Francisco'],
    ['East Palo Alto, CA', 'East Palo Alto'],
    ['Reno-Tahoe International Airport RNO', 'Reno-Tahoe Airport'],
    ['Lake Tahoe', 'Lake Tahoe'],
  ])('names the town or region without a street: %s', (input, expected) => {
    expect(toPublicPlace(input)).toBe(expected);
  });

  it.each([
    '123 Main St',
    'Meet at my apartment',
    '123 Main St, Apt 2',
    'Unit 7, Oakland Avenue',
    'San Francisco Blvd',
    '42 Truckee Way',
    'Unknown Town, CA',
    'Secret cove or sand beach',
    '',
  ])('never exposes unverified freeform pickup text: %s', (input) => {
    expect(toPublicPlace(input)).toBe('Location shared after sign-in');
  });

  it('exposes only the first name, even when a surname is available', () => {
    const profile = { id: 'a', first_name: '  Kaia  ', last_name: 'Colban' };
    expect(toPosterLabel(profile)).toBe('Kaia');
    expect(toPosterLabel({ id: 'a', first_name: 'Maya' })).toBe('Maya');
    expect(toPosterLabel({ id: 'a', first_name: ' ' })).toBe('Community member');
    expect(toPosterLabel(undefined)).toBe('Community member');
  });

  it('exposes trip facts only', () => {
    const ride = toPublicRide(
      {
        id: 'ride-1',
        poster_id: 'user-1',
        posting_type: 'driver',
        start_location: '500 Market St, San Francisco, CA',
        end_location: 'Northstar California, Truckee, CA',
        departure_date: '2026-12-13',
        departure_time: '06:00:00',
        is_round_trip: true,
        return_date: '2026-12-14',
        available_seats: 2,
        total_seats: 3,
        price_per_seat: 25,
        car_type: 'SUV',
        has_awd: true,
      },
      { id: 'user-1', first_name: 'Chris' }
    );

    expect(ride).toEqual({
      id: 'ride-1',
      postingType: 'driver',
      from: 'San Francisco',
      to: 'Northstar',
      departureDate: '2026-12-13',
      departureTime: '06:00:00',
      isRoundTrip: true,
      returnDate: '2026-12-14',
      seatsAvailable: 2,
      pricePerSeat: 25,
      carType: 'SUV',
      hasAwd: true,
      posterLabel: 'Chris',
    });
    expect(ride).not.toHaveProperty('poster_id');
  });

  it('builds a past-trip window that ends yesterday', () => {
    expect(recentTripWindow(new Date('2026-10-05T12:00:00Z'), 365)).toEqual({
      from: '2025-10-05',
      to: '2026-10-04',
    });
  });

  it('does not put today into the recent window when UTC is already tomorrow', () => {
    expect(recentTripWindow(new Date('2026-10-05T01:00:00Z'), 7)).toEqual({
      from: '2026-09-27',
      to: '2026-10-03',
    });
  });

  it.each([fetchPublicUpcomingRides, fetchPublicRecentRides])(
    'does not advertise deleted posters, including completed history',
    async (fetchRides) => {
      const ride = { posting_type: 'driver', start_location: 'Truckee', end_location: 'Reno' };
      const ridesQuery = {
        select: jest.fn().mockReturnThis(),
        eq: jest.fn().mockReturnThis(),
        in: jest.fn().mockReturnThis(),
        gte: jest.fn().mockReturnThis(),
        or: jest.fn().mockReturnThis(),
        lte: jest.fn().mockReturnThis(),
        order: jest.fn().mockReturnThis(),
        limit: jest.fn().mockResolvedValue({
          data: [
            { ...ride, id: 'live-ride', poster_id: 'live' },
            { ...ride, id: 'deleted-ride', poster_id: 'deleted' },
          ],
          error: null,
        }),
      };
      const profilesQuery = {
        select: jest.fn().mockReturnThis(),
        in: jest.fn().mockResolvedValue({
          data: [
            { id: 'live', first_name: 'Live', last_name: null, deleted_at: null },
            {
              id: 'deleted',
              first_name: 'Deleted member',
              last_name: null,
              deleted_at: '2026-10-08T00:00:00Z',
            },
          ],
          error: null,
        }),
      };
      const client = {
        from: (table: string) => (table === 'rides' ? ridesQuery : profilesQuery),
      } as unknown as SupabaseClient<Database>;
      expect((await fetchRides(client)).map((r) => r.id)).toEqual(['live-ride']);
    }
  );
});

describe('Find a Ride filters', () => {
  // Built from real ride text, so the filters are tested against the public place names.
  const ride = (id: string, start: string, end: string, date: string) =>
    toPublicRide(
      {
        id,
        poster_id: 'user-1',
        posting_type: 'passenger',
        start_location: start,
        end_location: end,
        departure_date: date,
        departure_time: '06:00:00',
        is_round_trip: false,
        return_date: null,
        available_seats: null,
        total_seats: null,
        price_per_seat: null,
        car_type: null,
        has_awd: false,
      },
      undefined
    );

  it.each([
    ['San Francisco', 'Sierra at tahoe', 'to-tahoe'],
    ['Santa Clara', 'Palisades', 'to-tahoe'],
    ['Meet at my apartment', 'Kirkwood', 'to-tahoe'],
    ['San Francisco', 'Reno', 'to-tahoe'],
    ['lake tahoe', 'san francisco', 'from-tahoe'],
    ['Sierra at tahoe', 'San Francisco', 'from-tahoe'],
    ['South Lake Tahoe', 'Kirkwood', null],
    ['Oakland', 'San Jose', null],
  ])('%s to %s heads %s', (start, end, expected) => {
    expect(tripDirection(ride('r', start, end, '2026-12-12'))).toBe(expected);
  });

  it.each([
    // Monday: the coming Friday to Sunday, then the one after.
    ['2026-12-07T18:00:00Z', 'this-weekend', { from: '2026-12-11', to: '2026-12-13' }],
    ['2026-12-07T18:00:00Z', 'next-weekend', { from: '2026-12-18', to: '2026-12-20' }],
    // Saturday: this weekend starts today, not on the Friday that has passed.
    ['2026-12-12T18:00:00Z', 'this-weekend', { from: '2026-12-12', to: '2026-12-13' }],
    ['2026-12-12T18:00:00Z', 'next-weekend', { from: '2026-12-18', to: '2026-12-20' }],
    // 11:30 PM Sunday in Tahoe is already Monday in UTC; it is still this weekend's last day.
    ['2026-12-14T07:30:00Z', 'this-weekend', { from: '2026-12-13', to: '2026-12-13' }],
    // A weekend that crosses into the new year.
    ['2026-12-30T18:00:00Z', 'this-weekend', { from: '2027-01-01', to: '2027-01-03' }],
  ] as const)('on %s, %s is %o', (now, choice, expected) => {
    expect(weekendWindow(choice, new Date(now))).toEqual(expected);
  });

  it('combines direction, weekend and resort, matching a resort at either end', () => {
    const rides = [
      ride('up-sat', 'San Francisco', 'Sierra at tahoe', '2026-12-12'),
      ride('home-sat', 'Sierra at tahoe', 'San Francisco', '2026-12-12'),
      ride('up-next', 'Santa Clara', 'Palisades', '2026-12-19'),
      ride('up-weekday', 'San Jose/Santa Clara', 'South Lake Tahoe', '2026-12-23'),
    ];
    const monday = new Date('2026-12-07T18:00:00Z');
    const ids = (query: Record<string, string>) =>
      rides
        .filter((r) => matchesPublicRideFilters(r, parsePublicRideFilters(query), monday))
        .map((r) => r.id);

    expect(ids({ dir: 'to-tahoe' })).toEqual(['up-sat', 'up-next', 'up-weekday']);
    expect(ids({ when: 'this-weekend' })).toEqual(['up-sat', 'home-sat']);
    expect(ids({ resort: 'Sierra-at-Tahoe' })).toEqual(['up-sat', 'home-sat']);
    expect(ids({ dir: 'from-tahoe', resort: 'Sierra-at-Tahoe' })).toEqual(['home-sat']);
    expect(ids({ dir: 'to-tahoe', when: 'next-weekend' })).toEqual(['up-next']);
    // Edited or stale links show the whole board instead of an empty one.
    expect(ids({ dir: 'sideways', when: 'someday', resort: 'Vail' })).toHaveLength(4);
    expect(resortsOnBoard(rides)).toEqual(['Palisades Tahoe', 'Sierra-at-Tahoe']);
  });
});
