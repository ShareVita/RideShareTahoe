import { render, screen } from '@testing-library/react';
import { RidePostActions } from './RidePostActions';
import { useMyBookingStatus } from '@/hooks/useMyBookingStatus';
import type { RidePostType } from '../../types';

jest.mock('@/hooks/useMyBookingStatus', () => ({ useMyBookingStatus: jest.fn() }));

const post = {
  id: 'ride-1',
  posting_type: 'driver',
  owner: { id: 'driver-1', first_name: 'Dana', last_name: 'D' },
} as unknown as RidePostType;

const renderActions = (showBookingButton: boolean) =>
  render(
    <RidePostActions
      post={post}
      isOwner={false}
      onMessage={jest.fn()}
      onOpenBooking={jest.fn()}
      showBookingButton={showBookingButton}
    />
  );

describe('RidePostActions', () => {
  it('offers Request when the rider has not asked for a seat', () => {
    (useMyBookingStatus as jest.Mock).mockReturnValue(undefined);
    renderActions(true);
    expect(screen.getByRole('button', { name: 'Request' })).toBeInTheDocument();
  });

  it('shows a sent request instead of offering Request again', () => {
    (useMyBookingStatus as jest.Mock).mockReturnValue('pending');
    renderActions(true);
    expect(screen.getByText('Requested')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Request' })).not.toBeInTheDocument();
  });

  it('keeps showing a confirmed seat after the ride fills up', () => {
    (useMyBookingStatus as jest.Mock).mockReturnValue('confirmed');
    renderActions(false);
    expect(screen.getByText('Confirmed')).toBeInTheDocument();
  });
});
