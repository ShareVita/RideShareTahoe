import Link from 'next/link';
import Image from 'next/image';
import { useState } from 'react';
import type { RidePostType, ProfileType } from '@/app/community/types';
import InviteToRideModal from '@/components/trips/InviteToRideModal';
import { useProfileCompletionPrompt } from '@/hooks/useProfileCompletionPrompt';
import { useUserProfile } from '@/hooks/useProfile';
import { formatDateLabel, formatTimeLabel } from '@/lib/dateFormat';
import { sanitizeLocation } from '@/libs/sanitize/location';

interface PassengerPostCardProps {
  post: RidePostType;
  currentUserId?: string;
  // eslint-disable-next-line no-unused-vars
  onMessage: (recipient: ProfileType, post: RidePostType) => void;
  // eslint-disable-next-line no-unused-vars
  onDelete?: (postId: string) => void;
  deleting?: boolean;
  onViewDetails: () => void;
}

/**
 * Displays ride metadata and action buttons for a single passenger post.
 *
 * @param props - The data to show and callbacks for messaging or hiding a post.
 */

export function PassengerPostCard({
  post,
  currentUserId,
  onMessage,
  onDelete,
  deleting,
  onViewDetails,
}: Readonly<PassengerPostCardProps>) {
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const isOwner = currentUserId === post.poster_id;

  const sanitizedStartLocation = sanitizeLocation(post.start_location);
  const sanitizedEndLocation = sanitizeLocation(post.end_location);
  const badgeStyles = 'bg-green-100 text-green-800';
  const badgeLabel = '👋 Passenger';
  const departureDateLabel = formatDateLabel(post.departure_date);
  const departureTimeLabel = formatTimeLabel(post.departure_time);
  const returnDateLabel = formatDateLabel(post.return_date);

  const { data: profile } = useUserProfile();
  const { showProfileCompletionPrompt, profileCompletionModal } = useProfileCompletionPrompt({
    toastMessage: 'Please finish your profile before contacting other riders.',
    closeRedirect: null,
  });

  const handleRestrictedAction = (action: () => void) => {
    if (!profile?.first_name) {
      showProfileCompletionPrompt();
      return;
    }
    action();
  };

  // Add direction info if round trip
  let directionLabel = '';
  // If we have a return date merged in, it's a full combined round trip display
  const isCombinedRoundTrip = post.is_round_trip && post.return_date;

  if (post.is_round_trip && !isCombinedRoundTrip && post.trip_direction) {
    directionLabel = post.trip_direction === 'departure' ? '🛫 Outbound' : '🔙 Return';
  } else if (isCombinedRoundTrip) {
    directionLabel = '🔄 Round';
  }

  const cardBackground = 'bg-white dark:bg-slate-900';

  return (
    <div
      className={`${cardBackground} rounded-xl p-4 sm:p-6 shadow-md hover:shadow-xl transition-all duration-300 transform hover:-translate-y-1 border border-gray-200 dark:border-slate-800 flex flex-col h-full`}
    >
      {/* Header */}
      <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 gap-y-2 mb-4">
        <div className="min-w-0 min-h-20">
          <h3 className="text-base sm:text-lg font-semibold text-gray-900 dark:text-white line-clamp-1">
            {post.title || 'Untitled Ride Request'}
          </h3>
          <div className="flex flex-wrap items-center gap-2 mt-1 min-h-6">
            <span
              className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${badgeStyles}`}
            >
              {badgeLabel}
            </span>
            {directionLabel && (
              <span
                className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${isCombinedRoundTrip ? 'bg-indigo-100 text-indigo-800' : 'bg-orange-100 text-orange-800'}`}
              >
                {directionLabel}
              </span>
            )}
          </div>
        </div>
        {isOwner && (
          <span
            className={`text-xs px-2 py-1 rounded-full ${
              post.status === 'active'
                ? 'bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-300'
                : 'bg-gray-100 text-gray-600 dark:bg-slate-800 dark:text-gray-400'
            }`}
          >
            {post.status}
          </span>
        )}
        <div className="col-span-2 min-h-9 text-xs text-gray-500 dark:text-gray-400">
          {departureDateLabel ?? 'Date TBD'}
          {departureTimeLabel && ` · ${departureTimeLabel}`}
          {isCombinedRoundTrip && returnDateLabel && (
            <span className="block mt-0.5">Return: {returnDateLabel}</span>
          )}
        </div>
      </div>

      {/* Route */}
      <div className="mb-4 grow">
        <div className="flex items-center text-sm text-gray-700 dark:text-gray-300 mb-2">
          <span className="font-medium w-12 text-gray-500 dark:text-gray-400">From:</span>
          <span className="truncate flex-1">{sanitizedStartLocation}</span>
        </div>
        <div className="flex items-center text-sm text-gray-700 dark:text-gray-300">
          <span className="font-medium w-12 text-gray-500 dark:text-gray-400">To:</span>
          <span className="truncate flex-1">{sanitizedEndLocation}</span>
        </div>
      </div>

      {/* View Details link */}
      <div className="mb-2">
        <button
          onClick={onViewDetails}
          className="-my-3 inline-flex min-h-11 items-center gap-1 text-sm font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300 transition-colors group"
          aria-label={`View full ride details for trip from ${post.start_location} to ${post.end_location}`}
        >
          View Details
          <span className="group-hover:translate-x-0.5 transition-transform">&rarr;</span>
        </button>
      </div>

      {/* Owner Info (if not owner) */}
      {!isOwner && post.owner && (
        <div className="mb-4 pt-4 border-t border-gray-100 dark:border-slate-800">
          {/* One link for photo and name: a 44 px target and a single Tab stop. */}
          <Link
            href={`/profile/${post.owner.id}`}
            className="group inline-flex min-h-11 items-center gap-3 text-sm"
          >
            {post.owner.profile_photo_url ? (
              <Image
                src={post.owner.profile_photo_url}
                alt=""
                width={32}
                height={32}
                className="w-8 h-8 shrink-0 rounded-full object-cover group-hover:opacity-90 transition-opacity"
                unoptimized
              />
            ) : (
              <span
                aria-hidden="true"
                className="w-8 h-8 shrink-0 bg-gray-200 dark:bg-slate-700 rounded-full flex items-center justify-center text-xs"
              >
                👤
              </span>
            )}
            <span className="font-medium text-gray-900 dark:text-white group-hover:underline">
              {post.owner.first_name} {post.owner.last_name}
            </span>
          </Link>
        </div>
      )}

      {/* Actions */}
      <div className="mt-auto pt-4 border-t border-gray-100 dark:border-slate-800 flex flex-col sm:flex-row gap-2">
        {isOwner ? (
          <>
            <Link
              href={`/rides/edit/${post.id}`}
              className="bg-gray-600 text-white min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-700 transition-colors text-center flex-1"
            >
              Edit
            </Link>
            {onDelete && (
              <button
                onClick={() => onDelete(post.id)}
                disabled={deleting}
                className={`bg-red-600 text-white min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-red-700 transition-colors flex-1 ${
                  deleting ? 'opacity-50 cursor-not-allowed' : ''
                }`}
              >
                {deleting ? '...' : 'Delete'}
              </button>
            )}
          </>
        ) : (
          post.owner && (
            <>
              {/* Primary action: Message */}
              <button
                onClick={() =>
                  handleRestrictedAction(() => post.owner && onMessage(post.owner, post))
                }
                className="bg-blue-600 text-white min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex-1"
              >
                Message
              </button>

              {/* Conversion action: Invite */}
              <button
                onClick={() => handleRestrictedAction(() => setIsInviteModalOpen(true))}
                className="bg-indigo-600 text-white min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-indigo-700 transition-colors flex-1"
              >
                Invite
              </button>

              {/* Secondary action: View Profile */}
              <Link
                href={`/profile/${post.owner.id}`}
                className="border-2 border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400 bg-transparent min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors text-center flex-1"
              >
                View Profile
              </Link>
            </>
          )
        )}
      </div>

      {post.owner && currentUserId && (
        <InviteToRideModal
          isOpen={isInviteModalOpen}
          onClose={() => setIsInviteModalOpen(false)}
          passengerId={post.owner.id}
          passengerName={post.owner.first_name || 'Passenger'}
          user={{ id: currentUserId }}
        />
      )}

      {profileCompletionModal}
    </div>
  );
}
