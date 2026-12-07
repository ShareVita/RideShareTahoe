import { render, screen } from '@testing-library/react';
import UpcomingRidesSection from './UpcomingRidesSection';
import type { PublicRide } from '@/libs/rides/publicRides';

const ride = (id: string, postingType: PublicRide['postingType']): PublicRide => ({
  id,
  postingType,
  from: 'Oakland',
  to: 'Northstar',
  departureDate: '2026-12-12',
  departureTime: '07:00',
  isRoundTrip: false,
  returnDate: null,
  seatsAvailable: postingType === 'passenger' ? null : 3,
  pricePerSeat: null,
  carType: null,
  hasAwd: false,
  posterLabel: 'Alex',
});

it('invites drivers when only passengers have posted, and shows the next four', () => {
  const rides = ['a', 'b', 'c', 'd', 'e'].map((id) => ride(id, 'passenger'));
  render(<UpcomingRidesSection rides={rides} />);
  expect(screen.getByText(/^5 people are looking for a ride\. Driving up/)).toBeInTheDocument();
  expect(screen.getAllByRole('listitem')).toHaveLength(4);
  expect(screen.getByRole('link', { name: 'See all 5 upcoming trips' })).toHaveAttribute(
    'href',
    '/rides/find'
  );
  expect(screen.getByRole('link', { name: 'Post your trip' })).toBeInTheDocument();
});

it('counts flexible posts as drivers with seats', () => {
  render(<UpcomingRidesSection rides={[ride('a', 'driver'), ride('b', 'flexible')]} />);
  expect(screen.getByText('2 drivers have open seats.')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Post your trip' })).not.toBeInTheDocument();
});

it('leaves the home page section out when nothing is posted', () => {
  const { container } = render(<UpcomingRidesSection rides={[]} />);
  expect(container).toBeEmptyDOMElement();
});
