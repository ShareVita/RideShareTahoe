'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import MessageModal from '@/components/MessageModal';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import { useCommunityRides } from '@/app/community/hooks/useCommunityRides';
import { useMessageModal } from '@/app/community/hooks/useMessageModal';
import { useRideActions } from '@/app/community/hooks/useRideActions';
import { RidesTab } from '@/app/community/components/FindRidesTab';
import FindPassengersTab from '@/app/community/components/FindPassengersTab';
import { MyPostsTab } from '@/app/community/components/MyPostsTab';
import CommunityMembersList from '@/app/community/components/members/CommunityMembersList';
import MyTripsView from '@/components/trips/MyTripsView';
import { BlockedUsersProvider } from '@/contexts/BlockedUsersContext';
import { useUnreadMessages } from '@/hooks/useUnreadMessages';
import { starterMessage } from '@/libs/community/skiStyle';

const TAB_IDS = ['driver-rides', 'passenger-rides', 'buddies', 'my-posts', 'my-trips'];

/**
 * The main community page.
 * Displays tabs for finding rides, drivers, and managing user's own posts and trips.
 * Handles initial data fetching and network status monitoring.
 */
export default function CommunityPage() {
  const supabase = createClient();
  const { user, isLoading: authLoading } = useProtectedRoute();
  const { dataLoading, myRides, setMyRides } = useCommunityRides(supabase, user);
  const { messageModal, openMessageModal, closeMessageModal } = useMessageModal();
  const { deletePost, deletingPost } = useRideActions(supabase, user, setMyRides);
  const { unreadCount, hasUnreadMessages } = useUnreadMessages();

  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<string>(() => {
    const view = searchParams.get('view');
    return view && TAB_IDS.includes(view) ? view : 'driver-rides';
  });

  // Keep the tab in the address, so Back from a profile or ride returns to it.
  const selectTab = (tabId: string) => {
    setActiveTab(tabId);
    window.history.replaceState(
      null,
      '',
      tabId === 'driver-rides' ? '/community' : `/community?view=${tabId}`
    );
  };

  if (authLoading || dataLoading) {
    return (
      <div className="min-h-screen bg-linear-to-br from-slate-50 via-blue-50 to-sky-100 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-linear-to-br from-slate-50 via-blue-50 to-sky-100 flex items-center justify-center">
        <p className="text-xl text-red-500">Authentication failed. Please log in.</p>
      </div>
    );
  }

  return (
    <BlockedUsersProvider>
      <div className="min-h-screen bg-linear-to-br from-slate-50 via-blue-50 to-sky-100 dark:from-slate-950 dark:via-slate-900 dark:to-blue-950 transition-colors duration-300">
        <div className="max-w-7xl mx-auto py-4 sm:py-8 px-3 sm:px-4">
          {/* Header */}
          <div className="mb-6 sm:mb-8">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center">
              <div>
                <h1 className="text-2xl sm:text-4xl font-bold text-slate-900 dark:text-white mb-2">
                  Community Rides
                </h1>
                <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300">
                  Find a ride or offer one to your neighbors
                </p>
              </div>
            </div>
          </div>

          {/* Tabs */}
          <div className="mb-6 sm:mb-8">
            {/* Below tablet width: the two ride tabs on the first row, the other three below. */}
            <div className="grid grid-cols-6 md:grid-cols-5 bg-white/60 dark:bg-slate-900/60 rounded-xl p-2 md:p-1 shadow-md border border-white/20 dark:border-slate-700/30 gap-2 md:gap-0 backdrop-blur-md">
              {[
                { id: 'driver-rides', label: 'Drivers', icon: '🚗' },
                {
                  id: 'passenger-rides',
                  label: 'Passengers',
                  icon: '👋',
                },
                { id: 'buddies', label: 'Ski buddies', shortLabel: 'Buddies', icon: '🎿' },
                {
                  id: 'my-posts',
                  label: 'My Posts',
                  icon: '📝',
                },
                {
                  id: 'my-trips',
                  label: 'My Trips',
                  icon: '✈️',
                },
              ].map((tab, index) => (
                <button
                  key={tab.id}
                  onClick={() => selectTab(tab.id)}
                  aria-pressed={activeTab === tab.id}
                  className={`${index < 2 ? 'col-span-3' : 'col-span-2'} md:col-span-1 w-full py-3 px-2 sm:px-4 rounded-lg font-medium transition-all duration-200 text-sm sm:text-base ${
                    activeTab === tab.id
                      ? 'bg-linear-to-r from-blue-500 to-cyan-400 text-white shadow-md'
                      : 'text-gray-600 dark:text-gray-300 hover:text-gray-900 dark:hover:text-white hover:bg-white/50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <span className="mr-2">{tab.icon}</span>
                  {tab.shortLabel ? (
                    // The full label wraps in the narrower tabs below laptop width.
                    <>
                      <span className="lg:hidden">{tab.shortLabel}</span>
                      <span className="hidden lg:inline">{tab.label}</span>
                    </>
                  ) : (
                    tab.label
                  )}
                </button>
              ))}
            </div>
          </div>
          <div className="mb-6 sm:mb-8">
            <Link
              href="/messages"
              className="w-full inline-flex items-center justify-center gap-2 rounded-xl px-5 py-3 font-medium text-sm sm:text-base bg-linear-to-r from-blue-500 to-cyan-400 text-white shadow-lg shadow-blue-500/30 transition hover:translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500"
            >
              <span>💬</span>
              <span>Messages</span>
              {hasUnreadMessages && (
                <span className="min-w-6 rounded-full bg-white px-2 py-0.5 text-xs font-semibold text-blue-700">
                  {unreadCount > 99 ? '99+' : unreadCount}
                  <span className="sr-only"> unread</span>
                </span>
              )}
            </Link>
          </div>

          {/* Rides Section - Shows all ride posts */}
          {activeTab === 'driver-rides' && (
            <RidesTab user={user} supabase={supabase} openMessageModal={openMessageModal} />
          )}

          {activeTab === 'passenger-rides' && (
            <FindPassengersTab
              user={user}
              supabase={supabase}
              openMessageModal={openMessageModal}
            />
          )}

          {activeTab === 'buddies' && (
            <CommunityMembersList
              supabase={supabase}
              onSayHi={(buddy) => openMessageModal(buddy, null, starterMessage(buddy))}
            />
          )}

          {activeTab === 'my-posts' && (
            <MyPostsTab
              myRides={myRides}
              user={user}
              openMessageModal={openMessageModal}
              deletePost={deletePost}
              deletingPost={deletingPost}
            />
          )}

          {activeTab === 'my-trips' && (
            <MyTripsView user={user} supabase={supabase} onMessage={openMessageModal} />
          )}

          <MessageModal
            // A new recipient or starter line starts a fresh draft.
            key={`${messageModal.recipient?.id}:${messageModal.initialMessage ?? ''}`}
            isOpen={messageModal.isOpen}
            onClose={closeMessageModal}
            recipient={
              messageModal.recipient
                ? {
                    id: messageModal.recipient.id,
                    first_name: messageModal.recipient.first_name ?? 'User',
                  }
                : null
            }
            ridePost={messageModal.ridePost ?? null}
            initialMessage={messageModal.initialMessage}
          />
        </div>
      </div>
    </BlockedUsersProvider>
  );
}
