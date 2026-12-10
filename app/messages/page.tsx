'use client';

import { FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/client';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { validateUUID } from '@/libs/validation';
import { hasDeparted, TAHOE_TIME_ZONE } from '@/lib/dateFormat';

import ReportModal from '@/components/ReportModal';
import toast from 'react-hot-toast';

interface Participant {
  id: string;
  first_name: string | null;
  last_name: string | null;
  profile_photo_url?: string | null;
  deleted_at?: string | null;
}

interface Ride {
  id: string;
  title?: string | null;
  start_location: string;
  end_location: string;
  departure_date: string;
  departure_time: string;
}

interface Conversation {
  id: string;
  participant1_id: string;
  participant2_id: string;
  participant1?: Participant | null;
  participant2?: Participant | null;
  ride?: Ride | null;
  last_message_at?: string | null;
}

interface Message {
  id: string;
  sender_id: string;
  recipient_id: string;
  content: string;
  created_at: string | null;
  is_read?: boolean | null;
}

interface BookingRequest {
  id: string;
  ride_id: string;
  driver_id: string;
  passenger_id: string;
  status: 'pending' | 'invited' | 'confirmed';
  pickup_location?: string | null;
  pickup_time?: string | null;
  driver?: Participant | null;
  passenger?: Participant | null;
  booking_id?: string | null;
}

/**
 * Safely constructs a PostgREST .or() filter string with validated UUID parameters.
 * This prevents injection attacks by validating that all IDs are proper UUIDs before interpolation.
 *
 * @param userId - The authenticated user's ID (must be a valid UUID)
 * @param otherId - The other participant's ID (must be a valid UUID)
 * @param field1 - The first field name for the filter (e.g., 'sender_id', 'driver_id')
 * @param field2 - The second field name for the filter (e.g., 'recipient_id', 'passenger_id')
 * @returns A validated filter string safe for use in .or()
 * @throws Error if either ID fails UUID validation
 */
function buildSafeOrFilter(
  userId: string,
  otherId: string,
  field1: string,
  field2: string
): string {
  // Validate both IDs are proper UUIDs before using them in the query
  validateUUID(userId, 'userId');
  validateUUID(otherId, 'otherId');

  // After validation, we can safely interpolate the UUIDs
  return `and(${field1}.eq.${userId},${field2}.eq.${otherId}),and(${field1}.eq.${otherId},${field2}.eq.${userId})`;
}

/**
 * Displays the authenticated user's messaging dashboard, including conversations and the thread view.
 */
export default function MessagesPage() {
  const supabase = createClient();
  const { user, isLoading: authLoading } = useProtectedRoute();
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [selectedConversationId, setSelectedConversationId] = useState<null | string>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const messageInput = selectedConversationId ? (drafts[selectedConversationId] ?? '') : '';
  const [isSending, setIsSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const messageScrollRef = useRef<HTMLDivElement>(null);
  const followLatest = useRef(true);
  const conversationListRef = useRef<HTMLElement>(null);
  const conversationPanelRef = useRef<HTMLElement>(null);
  // Set when the member chose the conversation, by tapping it or through an
  // email link, rather than the page opening the most recent one on its own.
  const revealConversation = useRef(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [bookingRequests, setBookingRequests] = useState<BookingRequest[]>([]);
  const [bookingRequestsLoading, setBookingRequestsLoading] = useState(false);
  const [bookingActionLoadingIds, setBookingActionLoadingIds] = useState<string[]>([]);

  const currentConversation = useMemo(() => {
    return conversations.find((conversation) => conversation.id === selectedConversationId) ?? null;
  }, [conversations, selectedConversationId]);

  const otherParticipant = useMemo<Participant | null>(() => {
    if (!currentConversation || !user) {
      return null;
    }

    if (currentConversation.participant1_id === user.id) {
      return currentConversation.participant2 ?? null;
    }

    return currentConversation.participant1 ?? null;
  }, [currentConversation, user]);

  const otherParticipantName = useMemo(() => {
    if (!otherParticipant) {
      return 'Conversation';
    }
    return (
      `${otherParticipant.first_name ?? ''} ${otherParticipant.last_name ?? ''}`.trim() ||
      'Community member'
    );
  }, [otherParticipant]);

  const hasActiveOrPendingTrip = !!otherParticipant && !otherParticipant.deleted_at;

  const loadConversations = useCallback(async () => {
    if (!user) {
      return;
    }

    setConversationsLoading(true);
    setFetchError(null);

    try {
      // Validate user ID before using it in the query
      validateUUID(user.id, 'user.id');

      const { data, error } = await supabase
        .from('conversations')
        .select(
          `
          *,
          participant1:profiles!conversations_participant1_id_fkey(id, first_name, last_name, profile_photo_url, deleted_at),
          participant2:profiles!conversations_participant2_id_fkey(id, first_name, last_name, profile_photo_url, deleted_at),
          ride:rides(id, title, start_location, end_location, departure_date, departure_time)
        `
        )
        .or(`participant1_id.eq.${user.id},participant2_id.eq.${user.id}`)
        .order('last_message_at', { ascending: false });

      if (error) {
        throw error;
      }

      const safeData = Array.isArray(data) ? data : [];
      setConversations(safeData);
      // Notification emails link to /messages?conversation=<id>; open that
      // thread when it belongs to this member, otherwise the most recent one.
      const linkedId = new URLSearchParams(window.location.search).get('conversation');
      const linked = safeData.find((conversation) => conversation.id === linkedId);
      if (linked) revealConversation.current = true;
      setSelectedConversationId((previous) => previous ?? linked?.id ?? safeData[0]?.id ?? null);
    } catch (error) {
      console.error('Unable to load conversations', error);
      setFetchError('Unable to load conversations right now.');
    } finally {
      setConversationsLoading(false);
    }
  }, [supabase, user]);

  const loadMessages = useCallback(async () => {
    if (!currentConversation || !user) {
      setMessages([]);
      return;
    }

    const otherId =
      currentConversation.participant1_id === user.id
        ? currentConversation.participant2_id
        : currentConversation.participant1_id;

    if (!otherId) {
      setMessages([]);
      return;
    }

    setMessagesLoading(true);

    try {
      // Build a safe filter with validated UUIDs
      const filter = buildSafeOrFilter(user.id, otherId, 'sender_id', 'recipient_id');

      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(filter)
        .eq('conversation_id', currentConversation.id)
        .order('created_at', { ascending: true });

      if (error) {
        throw error;
      }

      setMessages(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error('Unable to load messages', error);
      setMessages([]);
    } finally {
      setMessagesLoading(false);
    }
  }, [currentConversation, supabase, user]);

  const fetchBookingRequests = useCallback(async () => {
    if (!currentConversation || !user) {
      setBookingRequests([]);
      return;
    }

    const otherId =
      currentConversation.participant1_id === user.id
        ? currentConversation.participant2_id
        : currentConversation.participant1_id;

    if (!otherId) {
      setBookingRequests([]);
      return;
    }

    setBookingRequestsLoading(true);

    try {
      // Build a safe filter with validated UUIDs
      const filter = buildSafeOrFilter(user.id, otherId, 'driver_id', 'passenger_id');

      let requestQuery = supabase
        .from('trip_bookings')
        .select(
          `id, ride_id, status, pickup_location, pickup_time, driver_id, passenger_id,
          driver:profiles!trip_bookings_driver_id_fkey(id, first_name, last_name),
          passenger:profiles!trip_bookings_passenger_id_fkey(id, first_name, last_name)`
        )
        .or(filter)
        // Confirmed bookings stay listed so both people can see the request went through.
        .in('status', ['pending', 'invited', 'confirmed']);

      if (currentConversation.ride?.id) {
        requestQuery = requestQuery.eq('ride_id', currentConversation.ride.id);
      } else {
        requestQuery = requestQuery.is('ride_id', null);
      }

      const { data, error } = await requestQuery.order('created_at', { ascending: false });

      if (error) {
        throw error;
      }

      setBookingRequests(
        Array.isArray(data)
          ? data
              .filter((item) => ['pending', 'invited', 'confirmed'].includes(item.status))
              .map<BookingRequest>((item) => {
                const bookingIdFromRow = (item as { booking_id?: string | null }).booking_id;
                return {
                  ...item,
                  status: item.status as BookingRequest['status'],
                  booking_id: bookingIdFromRow ?? item.id ?? null,
                  driver: Array.isArray(item.driver)
                    ? (item.driver[0] ?? null)
                    : (item.driver ?? null),
                  passenger: Array.isArray(item.passenger)
                    ? (item.passenger[0] ?? null)
                    : (item.passenger ?? null),
                };
              })
          : []
      );
    } catch (error) {
      console.error('Unable to load booking requests', error);
      setBookingRequests([]);
    } finally {
      setBookingRequestsLoading(false);
    }
  }, [currentConversation, supabase, user]);

  useEffect(() => {
    if (!user || authLoading) {
      return;
    }
    loadConversations();
  }, [authLoading, loadConversations, user]);

  useEffect(() => {
    loadMessages();
  }, [loadMessages]);

  useEffect(() => {
    followLatest.current = true;
    setSendError(null);
  }, [selectedConversationId]);

  // On phones the chat sits below the list, often off screen; bring it up so
  // the messages and any seat request show. Side by side, it's already in view.
  const scrollToConversation = useCallback(() => {
    const list = conversationListRef.current;
    const panel = conversationPanelRef.current;
    if (!list || !panel) return false;
    if (panel.offsetTop > list.offsetTop) panel.scrollIntoView({ block: 'start' });
    return true;
  }, []);

  useEffect(() => {
    if (revealConversation.current && scrollToConversation()) {
      revealConversation.current = false;
    }
  }, [selectedConversationId, scrollToConversation]);

  useEffect(() => {
    const scroll = messageScrollRef.current;
    if (scroll && followLatest.current) {
      scroll.scrollTop = scroll.scrollHeight;
    }
  }, [messages, selectedConversationId]);

  useEffect(() => {
    fetchBookingRequests();
  }, [fetchBookingRequests]);

  const markMessagesAsRead = useCallback(async () => {
    if (!currentConversation || !user) {
      return;
    }

    const unreadMessages = messages.filter((m) => !m.is_read && m.sender_id !== user.id);

    if (unreadMessages.length === 0) {
      return;
    }

    // Optimistically mark as read locally to prevent loop
    setMessages((prev) => prev.map((m) => (m.sender_id === user.id ? m : { ...m, is_read: true })));

    const { error } = await supabase
      .from('messages')
      .update({ is_read: true })
      .eq('conversation_id', currentConversation.id)
      .eq('recipient_id', user.id)
      .eq('is_read', false);

    if (error) {
      console.error('Error marking messages as read:', error);
    }
  }, [currentConversation, supabase, messages, user]);

  useEffect(() => {
    if (user && messages.some((m) => !m.is_read && m.sender_id !== user.id)) {
      markMessagesAsRead();
    }
  }, [markMessagesAsRead, messages, user]);

  useEffect(() => {
    if (!currentConversation) {
      return;
    }

    const channel = supabase.channel('messages-page');
    const listener = channel.on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      () => {
        loadMessages();
      }
    );
    const subscription = listener.subscribe();

    return () => {
      subscription?.unsubscribe?.();
      supabase.removeChannel(channel);
    };
  }, [currentConversation, supabase, loadMessages]);

  const handleSendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (
      isSending ||
      !hasActiveOrPendingTrip ||
      !messageInput.trim() ||
      !user ||
      !currentConversation ||
      !otherParticipant
    ) {
      return;
    }

    const content = messageInput.trim();
    const conversationId = currentConversation.id;
    const tempId = `local-${Date.now()}`;
    setIsSending(true);
    setSendError(null);
    followLatest.current = true;

    // Optimistic update
    setMessages((existing) => [
      ...existing,
      {
        id: tempId,
        sender_id: user.id,
        recipient_id: otherParticipant?.id ?? '',
        content: content,
        created_at: new Date().toISOString(),
      },
    ]);
    setDrafts((existing) => ({ ...existing, [conversationId]: '' }));

    try {
      const response = await fetch('/api/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recipient_id: otherParticipant?.id,
          content: content,
          ride_post_id: currentConversation.ride?.id, // Pass ride_id to associate message
        }),
      });

      if (!response.ok) {
        throw new Error('Failed to send message');
      }

      // Refresh messages to get the real ID and any other updates
      await loadMessages();
    } catch (error) {
      console.error('Error sending message:', error);
      setMessages((existing) => existing.filter((message) => message.id !== tempId));
      setDrafts((existing) => ({ ...existing, [conversationId]: messageInput }));
      setSendError(
        'Your message was not confirmed as sent. Your draft has been restored. Check the thread before trying again.'
      );
    } finally {
      setIsSending(false);
    }
  };

  const handleBookingAction = useCallback(
    async (bookingId: string, action: 'approve' | 'deny' | 'cancel') => {
      if (!bookingId) {
        console.error('Booking ID is required to update booking request');
        return;
      }

      setBookingActionLoadingIds((prev) => [...prev, bookingId]);

      try {
        const response = await fetch(`/api/trips/bookings/${bookingId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action }),
        });

        const payload = await response.json();

        if (!response.ok) {
          const failureMessage = payload.error || 'Unable to update booking request';
          throw new Error(failureMessage);
        }

        await fetchBookingRequests();
        await loadMessages();
        if (action === 'cancel') {
          toast.success('Ride request canceled.');
        }
      } catch (error) {
        if (error instanceof Error) {
          toast.error(error.message);
        }
        console.error('Error responding to booking request:', error);
      } finally {
        setBookingActionLoadingIds((prev) => prev.filter((id) => id !== bookingId));
      }
    },
    [fetchBookingRequests, loadMessages]
  );

  if (authLoading) {
    return (
      <div className="min-h-screen w-full flex items-center justify-center bg-linear-to-br from-blue-50 via-white to-purple-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950">
        <div className="space-y-3 text-center">
          <div className="mx-auto h-10 w-10 rounded-full border-4 border-blue-600 border-b-transparent animate-spin" />
          <p className="text-lg font-semibold text-gray-700 dark:text-gray-300">Loading...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-linear-to-br from-blue-50 via-white to-purple-50 dark:from-slate-950 dark:via-slate-900 dark:to-slate-950 transition-colors duration-300">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6 lg:flex-row lg:gap-8 lg:px-8">
        <aside
          ref={conversationListRef}
          className="w-full space-y-4 rounded-3xl bg-white/80 dark:bg-slate-900/80 p-5 shadow-xl lg:w-80 border border-white/20 dark:border-slate-800"
        >
          <header>
            <h2 className="text-xl font-semibold text-gray-900 dark:text-white">Conversations</h2>
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {(() => {
                if (conversations.length === 0 && !conversationsLoading) {
                  return 'Start a conversation to stay in touch.';
                }
                const pluralSuffix = conversations.length === 1 ? '' : 's';
                return `${conversations.length} conversation${pluralSuffix}`;
              })()}
            </p>
          </header>

          {conversationsLoading && (
            <div className="text-sm text-gray-500 dark:text-gray-400">Loading conversations...</div>
          )}

          {fetchError && <div className="text-sm text-red-600 dark:text-red-400">{fetchError}</div>}

          <div className="flex flex-col gap-3">
            <div className="flex flex-col gap-3 max-h-[55vh] overflow-y-auto pr-1">
              {conversations.map((conversation) => {
                const other =
                  conversation.participant1_id === user?.id
                    ? conversation.participant2
                    : conversation.participant1;

                return (
                  <button
                    key={conversation.id}
                    type="button"
                    disabled={isSending}
                    onClick={() => {
                      // The page opens the latest conversation by itself, so tapping
                      // it changes nothing but should still bring the chat up.
                      if (conversation.id === selectedConversationId) {
                        scrollToConversation();
                        return;
                      }
                      revealConversation.current = true;
                      setSelectedConversationId(conversation.id);
                    }}
                    className={`text-left rounded-2xl border px-4 py-3 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500
                    ${
                      conversation.id === selectedConversationId
                        ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20 dark:border-blue-500'
                        : 'border-transparent bg-white dark:bg-slate-800 hover:border-blue-100 dark:hover:border-slate-700 hover:bg-blue-50/60 dark:hover:bg-slate-800/80'
                    }`}
                  >
                    <h3 className="font-semibold text-gray-900 dark:text-white">
                      {other
                        ? `${other.first_name ?? ''} ${other.last_name ?? ''}`.trim() ||
                          'Community member'
                        : 'Conversation'}
                    </h3>
                    <p className="text-sm text-gray-500 dark:text-gray-400 truncate">
                      {conversation.ride?.title ||
                        (conversation.ride
                          ? `${conversation.ride.start_location} to ${conversation.ride.end_location}`
                          : 'Direct message')}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </aside>

        <section
          ref={conversationPanelRef}
          // Lands below the fixed site header.
          className="min-w-0 flex-1 scroll-mt-20 space-y-6 rounded-3xl bg-white/80 dark:bg-slate-900/80 p-6 shadow-xl border border-white/20 dark:border-slate-800"
        >
          {currentConversation ? (
            <>
              <header className="flex flex-col gap-4 border-b border-gray-100 dark:border-slate-800 pb-4">
                <div className="flex justify-between items-start gap-4">
                  <div className="space-y-3">
                    <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
                      Conversation
                    </p>
                    <div className="space-y-1">
                      <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
                        {otherParticipantName}
                      </h1>
                      <p className="text-sm text-gray-500 dark:text-gray-400">
                        {currentConversation.ride?.title ||
                          (currentConversation.ride
                            ? `${currentConversation.ride.start_location} to ${currentConversation.ride.end_location}`
                            : 'Direct message')}
                      </p>
                    </div>
                  </div>
                  {otherParticipant && (
                    <div className="flex shrink-0 flex-col items-end">
                      <a
                        href={`/profile/${otherParticipant.id}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex min-h-11 items-center whitespace-nowrap text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300"
                      >
                        View Profile
                      </a>
                      <button
                        onClick={() => setIsReportModalOpen(true)}
                        className="inline-flex min-h-11 items-center text-sm font-medium text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 hover:underline"
                      >
                        Report
                      </button>
                    </div>
                  )}
                </div>

                {/* Requests belong to a ride. A direct message only shows the block if one exists. */}
                {(currentConversation.ride || bookingRequests.length > 0) && (
                  <div className="space-y-2 pb-4 w-full">
                    <div className="space-y-2 w-full">
                      <div className="flex flex-col gap-2 w-full">
                        <h2 className="text-sm font-semibold text-gray-500 dark:text-gray-400">
                          Ride requests
                        </h2>
                      </div>

                      {bookingRequestsLoading && (
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          Loading ride requests…
                        </p>
                      )}
                      {!bookingRequestsLoading && bookingRequests.length > 0 && (
                        <div className="space-y-3">
                          {bookingRequests.map((request) => {
                            const bookingId = request.id ?? request.booking_id;
                            const isUserDriver = request.driver_id === user?.id;
                            const expired =
                              request.status !== 'confirmed' &&
                              !!currentConversation.ride &&
                              hasDeparted(currentConversation.ride);
                            const canAct =
                              !expired &&
                              (isUserDriver
                                ? request.status === 'pending'
                                : request.status === 'invited');
                            const canCancelRequest =
                              !expired && !isUserDriver && request.status === 'pending';
                            const otherPersonName = isUserDriver
                              ? `${request.passenger?.first_name ?? 'Passenger'} ${request.passenger?.last_name ?? ''}`.trim()
                              : `${request.driver?.first_name ?? 'Driver'} ${request.driver?.last_name ?? ''}`.trim();
                            // Pickups are Tahoe-local, whatever the viewer's time zone.
                            const pickupTime = request.pickup_time
                              ? new Date(request.pickup_time).toLocaleString('en-US', {
                                  weekday: 'short',
                                  month: 'short',
                                  day: 'numeric',
                                  hour: 'numeric',
                                  minute: '2-digit',
                                  timeZone: TAHOE_TIME_ZONE,
                                  timeZoneName: 'short',
                                })
                              : 'Time TBD';
                            const statusLabel = expired
                              ? request.status === 'invited'
                                ? 'Invitation expired'
                                : 'Request expired'
                              : {
                                  pending: isUserDriver ? 'Wants a seat' : 'Waiting for the driver',
                                  invited: isUserDriver ? 'Invited' : 'Invited you',
                                  confirmed: 'Confirmed',
                                }[request.status];
                            const actionInProgress = bookingId
                              ? bookingActionLoadingIds.includes(bookingId)
                              : false;

                            return (
                              <div
                                key={
                                  bookingId ??
                                  request.ride_id ??
                                  `${request.driver_id}-${request.passenger_id}`
                                }
                                className="w-fit max-w-full rounded-2xl border border-gray-200 dark:border-slate-700 bg-white/80 dark:bg-slate-900/60 p-4 shadow-sm"
                              >
                                <div className="flex items-center">
                                  <p className="text-sm font-semibold text-gray-900 dark:text-white">
                                    {otherPersonName || 'Passenger'} • {statusLabel}
                                  </p>
                                </div>
                                <p className="mt-1 text-sm text-gray-600 dark:text-gray-300">
                                  Pickup: {request.pickup_location ?? 'TBD'} · {pickupTime}
                                </p>
                                {canAct && bookingId && (
                                  <div className="mt-3 flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleBookingAction(bookingId, 'approve')}
                                      disabled={actionInProgress}
                                      className="flex-1 rounded-2xl border border-blue-400 bg-blue-50 min-h-11 px-3 py-2 text-sm font-semibold text-blue-600 transition disabled:opacity-70"
                                    >
                                      {isUserDriver ? 'Approve' : 'Accept'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleBookingAction(bookingId, 'deny')}
                                      disabled={actionInProgress}
                                      className="flex-1 rounded-2xl border border-red-400 bg-red-50 min-h-11 px-3 py-2 text-sm font-semibold text-red-600 transition disabled:opacity-70"
                                    >
                                      Decline
                                    </button>
                                  </div>
                                )}
                                {canCancelRequest && bookingId && (
                                  <div className="mt-3">
                                    <button
                                      type="button"
                                      onClick={() => handleBookingAction(bookingId, 'cancel')}
                                      disabled={actionInProgress}
                                      className="min-h-11 w-full rounded-2xl border border-gray-300 bg-gray-50 px-3 py-2 text-sm font-semibold text-gray-600 transition disabled:opacity-70"
                                    >
                                      Cancel request
                                    </button>
                                  </div>
                                )}
                                {!bookingId && (
                                  <p className="mt-2 text-xs text-red-600">
                                    Booking ID missing for this request.
                                  </p>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                      {!bookingRequestsLoading && bookingRequests.length === 0 && (
                        <p className="text-sm text-gray-500 dark:text-gray-400">
                          No open ride requests.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </header>

              <div className="flex flex-col gap-4" aria-live="polite">
                {messagesLoading && (
                  <p className="text-sm text-gray-500 dark:text-gray-400">Loading messages…</p>
                )}
                {!messagesLoading && messages.length === 0 && (
                  <p className="text-sm text-gray-500 dark:text-gray-400">No messages yet</p>
                )}

                <div
                  ref={messageScrollRef}
                  onScroll={(event) => {
                    const scroll = event.currentTarget;
                    followLatest.current =
                      scroll.scrollHeight - scroll.scrollTop - scroll.clientHeight < 80;
                  }}
                  className="flex max-h-[55vh] min-h-[180px] flex-col gap-3 overflow-y-auto px-1 sm:max-h-[420px] lg:max-h-[480px]"
                >
                  {messages.map((message) => {
                    const isCurrentUser = message.sender_id === user?.id;
                    return (
                      <div
                        key={message.id}
                        className={`message-bubble max-w-[90%] sm:max-w-[80%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm
                          ${
                            isCurrentUser
                              ? 'self-end bg-blue-600 text-white'
                              : 'self-start bg-white dark:bg-slate-800 text-gray-900 dark:text-gray-100'
                          }`}
                      >
                        <p className="break-words">{message.content}</p>
                        <p
                          className={`mt-2 text-xs ${isCurrentUser ? 'text-white/80' : 'text-gray-500 dark:text-gray-400'}`}
                        >
                          {message.created_at
                            ? new Date(message.created_at).toLocaleString([], {
                                year: 'numeric',
                                month: 'short',
                                day: 'numeric',
                                hour: 'numeric',
                                minute: '2-digit',
                              })
                            : 'Date unavailable'}
                          {message.id.startsWith('local-') && ' · Sending…'}
                        </p>
                      </div>
                    );
                  })}
                </div>
              </div>

              {sendError && (
                <p role="alert" className="text-sm text-red-600 dark:text-red-400">
                  {sendError}
                </p>
              )}
              {otherParticipant?.deleted_at && (
                <p className="mt-4 text-sm text-gray-500">
                  This member deleted their account. Your conversation history is retained, but new
                  messages cannot be sent.
                </p>
              )}
              <form
                className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end"
                onSubmit={handleSendMessage}
              >
                <textarea
                  rows={2}
                  aria-label="Message"
                  className="flex-1 min-h-[120px] rounded-2xl border border-gray-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-4 py-3 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100 dark:focus:ring-blue-900 text-gray-900 dark:text-white placeholder-gray-500 dark:placeholder-gray-400"
                  placeholder="Type your message..."
                  value={messageInput}
                  onChange={(event) =>
                    setDrafts((existing) => ({
                      ...existing,
                      [currentConversation.id]: event.target.value,
                    }))
                  }
                  disabled={isSending || !hasActiveOrPendingTrip}
                />
                <button
                  type="submit"
                  className="w-full rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
                  disabled={
                    isSending ||
                    !messageInput.trim() ||
                    !hasActiveOrPendingTrip ||
                    !otherParticipant
                  }
                >
                  {isSending ? 'Sending…' : 'Send'}
                </button>
              </form>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center space-y-3 py-12">
              <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">
                {conversations.length === 0 && !conversationsLoading
                  ? 'No conversations yet'
                  : 'Select a conversation'}
              </h1>
              <p className="text-center text-sm text-gray-500 dark:text-gray-400">
                {conversations.length === 0 && !conversationsLoading
                  ? 'Post a ride or request one, then message someone to coordinate your trip.'
                  : 'Pick a conversation from the list to open the thread.'}
              </p>
              {conversations.length === 0 && !conversationsLoading && (
                <div className="flex flex-col items-center gap-3 sm:flex-row">
                  <Link
                    href="/rides/post"
                    className="rounded-2xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                  >
                    Post or request a ride
                  </Link>
                  <Link
                    href="/rides/find"
                    className="rounded-2xl border border-blue-600 px-5 py-3 text-sm font-semibold text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-slate-800"
                  >
                    Browse rides
                  </Link>
                </div>
              )}
            </div>
          )}
        </section>

        {otherParticipant && (
          <ReportModal
            isOpen={isReportModalOpen}
            onClose={() => setIsReportModalOpen(false)}
            reportedUserId={otherParticipant.id}
            reportedUserName={otherParticipantName}
          />
        )}
      </div>
    </div>
  );
}
