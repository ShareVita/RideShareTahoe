import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import '@testing-library/jest-dom';
import { createClient } from '@/lib/supabase/client';
// Import the hook so we can cast the mock
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import MessagesPage from './page';

// Mocks
jest.mock('@/hooks/useProtectedRoute', () => ({
  useProtectedRoute: jest.fn(),
}));

jest.mock('@/libs/validation', () => ({
  validateUUID: jest.fn((uuid: string, fieldName: string) => {
    // Mock implementation that validates UUIDs like the real function
    const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (!uuidRegex.test(uuid)) {
      throw new Error(`${fieldName} must be a valid UUID`);
    }
    return true;
  }),
}));

jest.mock('@/lib/supabase/client', () => ({
  createClient: jest.fn(() => ({
    from: jest.fn(() => ({
      select: jest.fn(() => ({
        or: jest.fn(() => ({
          order: jest.fn(),
        })),
        limit: jest.fn(), // Keep for old test compatibility, though new code uses .or().order()
      })),
    })),
    channel: jest.fn(() => ({
      on: jest.fn(() => ({
        subscribe: jest.fn(() => ({
          unsubscribe: jest.fn(),
        })),
      })),
    })),
    removeChannel: jest.fn(),
  })),
}));

type MockUpdateResult = { error: null };
type MockUpdateChain = Promise<MockUpdateResult> & {
  eq: jest.Mock<MockUpdateChain, []>;
};

const createUpdateChain = (): MockUpdateChain => {
  const updateResult = Promise.resolve<MockUpdateResult>({ error: null }) as MockUpdateChain;
  updateResult.eq = jest.fn(() => updateResult);
  return updateResult;
};

// Cast the mocked hooks
const mockedUseProtectedRoute = useProtectedRoute as jest.Mock;
const mockedCreateClient = createClient as jest.Mock;
let clientStub: { from: jest.Mock; channel: jest.Mock; removeChannel: jest.Mock };

describe('MessagesPage', () => {
  beforeEach(() => {
    jest.clearAllMocks();

    // Reset the mock chain implementation before each test
    // This default mock handles the .or().order() chain
    const mockOrderImpl = jest.fn().mockResolvedValue({ data: [], error: null });
    const mockEqImpl = jest.fn().mockReturnValue({ order: mockOrderImpl });
    const mockOrImpl = jest.fn().mockReturnValue({ order: mockOrderImpl, eq: mockEqImpl });
    const mockSelectImpl = jest.fn().mockReturnValue({
      or: mockOrImpl,
      limit: jest.fn().mockResolvedValue({ data: [], error: null }),
    });
    // Create a shared client stub so `createClient()` returns the same object
    clientStub = {
      from: jest.fn(),
      channel: jest.fn(() => ({
        on: jest.fn(() => ({
          subscribe: jest.fn(() => ({ unsubscribe: jest.fn() })),
        })),
      })),
      removeChannel: jest.fn(),
    };

    mockedCreateClient.mockReturnValue(clientStub);

    clientStub.from.mockReturnValue({
      select: mockSelectImpl,
      update: jest.fn(() => createUpdateChain()),
    });

    // Default to an authenticated user, as this is the component's primary state
    mockedUseProtectedRoute.mockReturnValue({
      user: { id: '00000000-0000-4000-8000-000000000099' },
      isLoading: false,
    });
  });

  it('shows the main loading spinner while authenticating', () => {
    // Override default auth mock for this test
    mockedUseProtectedRoute.mockReturnValue({
      user: null,
      isLoading: true, // This maps to `authLoading` in the component
    });

    render(<MessagesPage />);

    expect(screen.getByText('Loading...')).toBeInTheDocument();
    const spinner = screen.getByText('Loading...').previousElementSibling;
    expect(spinner).toHaveClass('animate-spin');
  });

  /*
   * NOTE: The test 'shows "Please sign in" message' has been removed.
   * The new implementation uses `useProtectedRoute`, which handles
   * redirection if the user is not authenticated. The component
   * itself no longer renders a "Please sign in" state.
   */

  it('shows "No conversations yet" when logged in but fetch returns empty', async () => {
    // Set up the specific user for this test
    mockedUseProtectedRoute.mockReturnValue({
      user: { id: '00000000-0000-4000-8000-000000000003' },
      isLoading: false,
    });

    // The default `mockOrderImpl` from beforeEach already returns { data: [] }
    // so no need to re-mock `supabase.from`

    render(<MessagesPage />);

    expect(screen.getByRole('heading', { name: /conversations/i })).toBeInTheDocument();

    // Wait for the "No conversations yet" message to appear after loading
    await waitFor(() => {
      expect(screen.getByText('No conversations yet')).toBeInTheDocument();
    });

    expect(
      screen.getByText('Post a ride or request one, then message someone to coordinate your trip.')
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Post or request a ride' })).toHaveAttribute(
      'href',
      '/rides/post'
    );
    expect(screen.getByRole('link', { name: 'Browse rides' })).toHaveAttribute(
      'href',
      '/rides/find'
    );
    expect(
      screen.queryByRole('heading', { name: /select a conversation/i })
    ).not.toBeInTheDocument();
  });

  it('fetches and displays conversations, then loads messages for the first one', async () => {
    const mockUser = { id: '00000000-0000-4000-8000-000000000001', email: 'user@test.com' };
    const mockConversations = [
      {
        id: 'convo-1',
        participant1_id: '00000000-0000-4000-8000-000000000001',
        participant2_id: '00000000-0000-4000-8000-000000000002',
        participant1: {
          id: '00000000-0000-4000-8000-000000000001',
          first_name: 'Test',
          last_name: 'User',
          profile_photo_url: 'test.png',
        },
        participant2: {
          id: '00000000-0000-4000-8000-000000000002',
          first_name: 'Jane',
          last_name: 'Doe',
          profile_photo_url: 'jane.png',
        },
        ride: {
          id: 'ride-1',
          title: 'Needs a Dog Sitter',
          start_location: 'A',
          end_location: 'B',
          departure_date: '2023-10-27',
        },
        last_message_at: new Date().toISOString(),
      },
    ];
    const mockMessages = [
      {
        id: 'msg-1',
        sender_id: '00000000-0000-4000-8000-000000000002',
        recipient_id: '00000000-0000-4000-8000-000000000001',
        content: 'Hello there!',
        created_at: '2023-10-27T10:00:00Z',
      },
      {
        id: 'msg-2',
        sender_id: '00000000-0000-4000-8000-000000000001',
        recipient_id: '00000000-0000-4000-8000-000000000002',
        content: 'Hi!',
        created_at: '2023-10-27T10:01:00Z',
      },
    ];

    const mockBookingRequests = [
      {
        id: 'booking-1',
        ride_id: 'ride-1',
        driver_id: mockUser.id,
        passenger_id: '00000000-0000-4000-8000-000000000002',
        status: 'pending',
        pickup_location: 'Downtown',
        pickup_time: '2025-12-01T10:00:00Z',
        driver: { first_name: 'Test', last_name: 'User' },
        passenger: { first_name: 'Jane', last_name: 'Doe' },
      },
      {
        id: 'booking-2',
        ride_id: 'ride-1',
        driver_id: mockUser.id,
        passenger_id: '00000000-0000-4000-8000-000000000003',
        status: 'confirmed',
        pickup_location: 'Truckee',
        pickup_time: '2025-12-01T16:00:00Z',
        driver: { first_name: 'Test', last_name: 'User' },
        passenger: { first_name: 'Sam', last_name: 'Lee' },
      },
    ];

    // Set up the authenticated user
    mockedUseProtectedRoute.mockReturnValue({
      user: mockUser,
      isLoading: false,
    });

    // Mock for 'conversations' table: select().or().order()
    const convoOrder = jest.fn().mockResolvedValue({ data: mockConversations, error: null });
    const convoOr = jest.fn().mockReturnValue({ order: convoOrder });
    const convoSelect = jest.fn().mockReturnValue({ or: convoOr });

    // Mock for 'messages' table: select().or().eq().order()
    const msgOrder = jest.fn().mockResolvedValue({ data: mockMessages, error: null });
    const msgEq = jest.fn().mockReturnValue({ order: msgOrder });
    const msgOr = jest.fn().mockReturnValue({ eq: msgEq });
    const msgSelect = jest.fn().mockReturnValue({ or: msgOr });

    const bookingOrder = jest.fn().mockResolvedValue({ data: mockBookingRequests, error: null });
    const bookingEq = jest.fn().mockReturnValue({ order: bookingOrder });
    const bookingIs = jest.fn().mockReturnValue({ order: bookingOrder });
    const bookingIn = jest.fn().mockReturnValue({ eq: bookingEq, is: bookingIs });
    const bookingOr = jest.fn().mockReturnValue({ in: bookingIn });
    const bookingSelect = jest.fn().mockReturnValue({ or: bookingOr });

    clientStub.from.mockImplementation((tableName: string) => {
      if (tableName === 'conversations') {
        return { select: convoSelect, update: jest.fn(() => createUpdateChain()) };
      }
      if (tableName === 'messages') {
        return { select: msgSelect, update: jest.fn(() => createUpdateChain()) };
      }
      if (tableName === 'trip_bookings') {
        return { select: bookingSelect };
      }
      return { select: jest.fn(), update: jest.fn(() => createUpdateChain()) };
    });

    // Phone width: requests must not hide behind a toggle.
    window.innerWidth = 390;
    render(<MessagesPage />);

    await waitFor(() => {
      expect(bookingOrder).toHaveBeenCalled();
    });

    // --- 1. Check Sidebar ---
    const sidebar = screen.getByRole('heading', { name: /conversations/i }).closest('aside');
    expect(sidebar).toBeInTheDocument();

    await waitFor(() => {
      if (sidebar) {
        // Find the conversation item
        expect(within(sidebar).getByRole('heading', { name: 'Jane Doe' })).toBeInTheDocument();
        expect(within(sidebar).getByText('Needs a Dog Sitter')).toBeInTheDocument();
      }
    });

    // --- 2. Check Main Thread ---
    // Wait for the message input to appear, confirming a conversation is selected and messaging is enabled
    await waitFor(() => {
      expect(screen.getByPlaceholderText(/type your message/i)).toBeInTheDocument();
    });

    const mainContent = screen.getByPlaceholderText(/type your message/i).closest('section');
    expect(mainContent).toBeInTheDocument();

    await waitFor(() => {
      if (!mainContent) {
        throw new Error('Main content should be rendered');
      }
      // Check header
      expect(within(mainContent).getByRole('heading', { name: 'Jane Doe' })).toBeInTheDocument();
      // Check messages
      expect(within(mainContent).getByText('Hello there!')).toBeInTheDocument();
      expect(within(mainContent).getByText('Hi!')).toBeInTheDocument();
    });

    // Pickup shows in Tahoe time: 10:00 UTC is 2:00 AM Pacific, whatever the viewer's zone.
    expect(screen.getByText(/Jane Doe\s*•\s*Wants a seat/)).toBeInTheDocument();
    expect(screen.getByText(/Pickup: Downtown · Mon, Dec 1, 2:00\sAM PST/)).toBeInTheDocument();
    // An approved rider stays listed, with nothing left to act on.
    expect(screen.getByText(/Sam Lee\s*•\s*Confirmed/)).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: /Approve/i })).toHaveLength(1);

    // --- 3. Check Message Styling ---
    // Find *your* message
    const userMessage = screen.getByText('Hi!').closest('.message-bubble');
    expect(userMessage).toHaveClass('bg-blue-600 text-white');

    // Find the *other participant's* message
    const otherMessage = screen.getByText('Hello there!').closest('.message-bubble');
    expect(otherMessage).toHaveClass('bg-white text-gray-900');
    expect(within(otherMessage as HTMLElement).getByText(/2023/)).toHaveClass('text-gray-500');
  });

  it('opens the conversation an email links to, not the most recent one', async () => {
    const userId = '00000000-0000-4000-8000-000000000099';
    const conversations = ['Jane', 'Bob', 'Cara'].map((name, index) => ({
      id: `conversation-${index}`,
      participant1_id: userId,
      participant2_id: `00000000-0000-4000-8000-00000000000${index + 1}`,
      participant2: {
        id: `00000000-0000-4000-8000-00000000000${index + 1}`,
        first_name: name,
        last_name: 'Test',
      },
    }));
    clientStub.from.mockImplementation((table: string) => {
      const query: Record<string, jest.Mock> = {
        select: jest.fn(() => query),
        or: jest.fn(() => query),
        eq: jest.fn(() => query),
        in: jest.fn(() => query),
        is: jest.fn(() => query),
        order: jest.fn().mockResolvedValue({
          data: table === 'conversations' ? conversations : [],
          error: null,
        }),
        update: jest.fn(() => createUpdateChain()),
      };
      return query;
    });
    window.history.pushState({}, '', '/messages?conversation=conversation-1');
    try {
      render(<MessagesPage />);
      const thread = (await screen.findByRole('textbox', { name: 'Message' })).closest('section');
      expect(
        within(thread as HTMLElement).getByRole('heading', { name: 'Bob Test' })
      ).toBeVisible();
    } finally {
      window.history.pushState({}, '', '/');
    }
  });

  it.each(['http', 'network'])(
    'restores the draft and removes the optimistic bubble after a %s failure',
    async (failure) => {
      const userId = '00000000-0000-4000-8000-000000000099';
      const conversations = ['Jane', 'Bob'].map((name, index) => ({
        id: `conversation-${index}`,
        participant1_id: userId,
        participant2_id: '00000000-0000-4000-8000-000000000002',
        participant2: {
          id: '00000000-0000-4000-8000-000000000002',
          first_name: name,
          last_name: 'Test',
        },
      }));
      clientStub.from.mockImplementation((table: string) => {
        const query: Record<string, jest.Mock> = {
          select: jest.fn(() => query),
          or: jest.fn(() => query),
          eq: jest.fn(() => query),
          in: jest.fn(() => query),
          is: jest.fn(() => query),
          order: jest.fn().mockResolvedValue({
            data: table === 'conversations' ? conversations : [],
            error: null,
          }),
          update: jest.fn(() => createUpdateChain()),
        };
        return query;
      });
      const originalFetch = globalThis.fetch;
      // Type-only callback parameter names are not runtime variables.
      // eslint-disable-next-line no-unused-vars
      let resolveSend!: (_value: { ok: boolean }) => void;
      // eslint-disable-next-line no-unused-vars
      let rejectSend!: (_reason: Error) => void;
      globalThis.fetch = jest.fn(
        () =>
          new Promise((resolve, reject) => {
            resolveSend = resolve;
            rejectSend = reject;
          })
      ) as jest.Mock;
      const errorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
      try {
        render(<MessagesPage />);
        const input = await screen.findByRole('textbox', { name: 'Message' });
        await waitFor(() =>
          expect(screen.queryByText('Loading messages…')).not.toBeInTheDocument()
        );
        fireEvent.change(input, { target: { value: '  Meet at the station?  ' } });
        fireEvent.click(screen.getByRole('button', { name: 'Send' }));
        expect(screen.getByText('Meet at the station?')).toBeInTheDocument();
        expect(input).toBeDisabled();
        expect(screen.getByRole('button', { name: /Bob Test/ })).toBeDisabled();
        expect(screen.getAllByText(/Sending…/)).toHaveLength(2);
        await act(async () => {
          if (failure === 'http') resolveSend({ ok: false });
          else rejectSend(new Error('Network disconnected'));
        });
        expect(
          screen.queryByText('Meet at the station?', { selector: 'p' })
        ).not.toBeInTheDocument();
        expect(input).toHaveValue('  Meet at the station?  ');
        expect(screen.getByRole('alert')).toHaveTextContent('not confirmed as sent');
        expect(screen.getByRole('button', { name: 'Send' })).toBeEnabled();

        fireEvent.click(screen.getByRole('button', { name: /Bob Test/ }));
        expect(input).toHaveValue('');
        fireEvent.change(input, { target: { value: 'Separate draft for Bob' } });
        fireEvent.click(screen.getByRole('button', { name: /Jane Test/ }));
        expect(input).toHaveValue('  Meet at the station?  ');
      } finally {
        globalThis.fetch = originalFetch;
        errorSpy.mockRestore();
      }
    }
  );
});
