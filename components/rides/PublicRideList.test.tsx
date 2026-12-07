import { render, screen } from '@testing-library/react';
import PublicRideList from './PublicRideList';
import type { PublicRide } from '@/libs/rides/publicRides';

const baseRide: PublicRide = {
  id: 'ride',
  postingType: 'driver',
  from: 'Truckee',
  to: 'Tahoe City',
  departureDate: '2026-12-20',
  departureTime: '08:00',
  isRoundTrip: false,
  returnDate: null,
  seatsAvailable: 2,
  pricePerSeat: 10,
  carType: 'Old SUV',
  hasAwd: true,
  posterLabel: 'Alex',
};

it.each([
  ['Subaru Outback - AWD', 'Subaru Outback - AWD'],
  ['Jeep Wrangler - 4WD', 'Jeep Wrangler - 4WD'],
  ['Old SUV', 'Old SUV · AWD/4WD'],
  ['Honda Civic - FWD', 'Honda Civic - FWD'],
  ['Pickup - RWD', 'Pickup - RWD'],
])('renders drivetrain accurately for %s', (carType, expected) => {
  render(<PublicRideList rides={[{ ...baseRide, carType }]} />);
  expect(screen.getByText(expected, { selector: 'dd' })).toBeInTheDocument();
});

it.each([
  ['driver', '/community'],
  ['passenger', '/community?view=passenger-rides'],
] as const)('returns visitors to the %s list after signing in to message', (postingType, next) => {
  render(<PublicRideList rides={[{ ...baseRide, postingType }]} />);
  const link = screen.getByRole('link', { name: 'Sign in to message' });
  expect(new URL(link.getAttribute('href')!, 'https://x.test').searchParams.get('next')).toBe(next);
});
