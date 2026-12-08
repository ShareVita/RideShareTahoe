import type { NextRequest } from 'next/server';
import { PATCH } from './route';
import { getAuthenticatedUser, ensureProfileComplete } from '@/lib/supabase/auth';
import { sendConversationMessage } from '@/lib/supabase/conversations';

jest.mock('@/lib/supabase/auth', () => ({
  getAuthenticatedUser: jest.fn(),
  createUnauthorizedResponse: jest.fn(),
  ensureProfileComplete: jest.fn(),
}));
jest.mock('@/lib/supabase/conversations', () => ({ sendConversationMessage: jest.fn() }));

describe('PATCH /api/trips/bookings/[bookingId]', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (ensureProfileComplete as jest.Mock).mockResolvedValue(null);
  });

  function setup(
    status = 'pending',
    role = 'driver',
    result = {
      data: { id: 'booking-1' } as { id: string } | null,
      error: null as { code: string; message: string } | null,
    },
    ride: Record<string, string> = {}
  ) {
    const booking = {
      id: 'booking-1',
      driver_id: 'driver',
      passenger_id: 'passenger',
      status,
      ride_id: 'ride-1',
      pickup_location: 'Downtown',
      pickup_time: '2025-12-25T17:15:00Z',
      ride: { title: 'Mountain Run', available_seats: 0, ...ride },
      passenger: { first_name: 'Rider', last_name: 'Guest' },
      driver: { first_name: 'Driver', last_name: 'Test' },
    };
    const mutation = {
      eq: jest.fn(),
      select: jest.fn(),
      maybeSingle: jest.fn().mockResolvedValue(result),
    };
    mutation.eq.mockReturnValue(mutation);
    mutation.select.mockReturnValue(mutation);
    const supabase = {
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: jest.fn(() => ({
            maybeSingle: jest.fn().mockResolvedValue({ data: booking, error: null }),
          })),
        })),
        update: jest.fn(() => mutation),
      })),
    };
    (getAuthenticatedUser as jest.Mock).mockResolvedValue({ user: { id: role }, supabase });
    return { mutation };
  }

  async function act(action: string, bookingId = 'booking-1') {
    return PATCH(
      {
        url: 'https://example.com/api/trips/bookings/booking-1',
        json: async () => ({ action }),
      } as NextRequest,
      { params: Promise.resolve({ bookingId }) }
    );
  }

  // Pickup is 9:15 AM Thursday, Dec 25 in Tahoe.
  it.each([
    ['pending', 'driver', 'approve', 'confirmed', 'confirmed', 'Driver confirmed your seat'],
    [
      'pending',
      'driver',
      'deny',
      'cancelled',
      'declined the request',
      'Driver declined your seat request',
    ],
    [
      'pending',
      'passenger',
      'cancel',
      'cancelled',
      'cancelled my request',
      'Rider cancelled their seat request',
    ],
    [
      'invited',
      'passenger',
      'approve',
      'confirmed',
      'accepted the invite',
      'Rider accepted your invitation',
    ],
    [
      'invited',
      'passenger',
      'deny',
      'cancelled',
      'declined the invitation',
      'Rider declined your invitation',
    ],
    [
      'invited',
      'driver',
      'deny',
      'cancelled',
      'cancelled the invitation',
      'Driver cancelled your invitation',
    ],
  ])(
    'handles %s %s %s and notifies only after success',
    async (status, role, action, next, message, headline) => {
      const { mutation } = setup(status, role);
      const response = await act(action);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ success: true, status: next });
      expect(mutation.eq).toHaveBeenCalledWith('status', status);
      expect(sendConversationMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          recipientId: role === 'driver' ? 'passenger' : 'driver',
          content: expect.stringContaining(message),
          emailHeadline: `${headline} for Thu, Dec 25`,
        })
      );
      if (action === 'approve') {
        expect((sendConversationMessage as jest.Mock).mock.calls[0][0].content).toContain(
          'Dec 25, 2025, 9:15 AM'
        );
      }
    }
  );

  it('uses the URL fallback when params are empty', async () => {
    const { mutation } = setup();
    expect((await act('approve', '')).status).toBe(200);
    expect(mutation.eq).toHaveBeenCalledWith('id', 'booking-1');
  });

  it('returns capacity conflict without success notification', async () => {
    setup('pending', 'driver', {
      data: null,
      error: { code: 'P0001', message: 'No seats available' },
    });
    const response = await act('approve');
    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: 'No seats available' });
    expect(sendConversationMessage).not.toHaveBeenCalled();
  });

  // Now is 8:00 AM PST on Dec 8; 07:30 left half an hour ago and 08:30 hasn't
  // left yet. Read as UTC, or by date alone, both would look the same.
  it.each([
    ['07:30:00', 400],
    ['08:30:00', 200],
  ])('treats a request on a ride leaving at %s as expired: %i', async (time, code) => {
    const now = jest.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-08T16:00:00Z'));
    const { mutation } = setup('pending', 'driver', undefined, {
      departure_date: '2026-12-08',
      departure_time: time,
    });
    const response = await act('approve');
    now.mockRestore();
    expect(response.status).toBe(code);
    if (code === 400) {
      expect(await response.json()).toEqual({ error: 'This ride has already left' });
      expect(mutation.maybeSingle).not.toHaveBeenCalled();
      expect(sendConversationMessage).not.toHaveBeenCalled();
    }
  });

  it.each(['approve', 'deny', 'cancel'])(
    'rejects stale %s without success notification',
    async (action) => {
      setup('pending', action === 'cancel' ? 'passenger' : 'driver', { data: null, error: null });
      const response = await act(action);
      expect(response.status).toBe(409);
      expect(await response.json()).toEqual({
        error: expect.stringContaining('Booking status changed'),
      });
      expect(sendConversationMessage).not.toHaveBeenCalled();
    }
  );
});
