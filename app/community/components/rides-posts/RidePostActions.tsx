'use client';

import Link from 'next/link';
import type { RidePostType, ProfileType, TripBookingStatus } from '@/app/community/types';
import { useMyBookingStatus } from '@/hooks/useMyBookingStatus';

const BOOKING_STATUS_LABELS: Partial<Record<TripBookingStatus, { label: string; styles: string }>> =
  {
    pending: {
      label: 'Requested',
      styles:
        'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-700 dark:bg-amber-900/20 dark:text-amber-300',
    },
    confirmed: {
      label: 'Confirmed',
      styles:
        'border-green-300 bg-green-50 text-green-800 dark:border-green-700 dark:bg-green-900/20 dark:text-green-300',
    },
    invited: {
      label: 'Invited',
      styles:
        'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-700 dark:bg-indigo-900/20 dark:text-indigo-300',
    },
  };

interface RidePostActionsProps {
  post: RidePostType;
  isOwner: boolean;
  // eslint-disable-next-line no-unused-vars
  onMessage: (recipient: ProfileType, post: RidePostType) => void;
  // eslint-disable-next-line no-unused-vars
  onDelete?: (postId: string) => void;
  deleting?: boolean;
  onOpenBooking: () => void;
  showBookingButton: boolean;
}

export function RidePostActions({
  post,
  isOwner,
  onMessage,
  onDelete,
  deleting,
  onOpenBooking,
  showBookingButton,
}: Readonly<RidePostActionsProps>) {
  const bookingStatus = useMyBookingStatus(post.id);

  return (
    // Two columns on phones, with an odd last button (usually View Profile) on its own row.
    <div className="mt-auto pt-4 border-t border-gray-100 dark:border-slate-800 grid grid-cols-2 gap-2 sm:flex sm:flex-row [&>*:last-child:nth-child(odd)]:col-span-2">
      {isOwner ? (
        <>
          <Link
            href={`/rides/edit/${post.id}`}
            className="bg-gray-600 text-white min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-gray-700 transition-colors text-center flex-1 flex items-center justify-center"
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
        <>
          {/* Primary action: Message */}
          {post.owner && (
            <button
              onClick={() => post.owner && onMessage(post.owner, post)}
              className="bg-blue-600 text-white min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-blue-700 transition-colors flex-1"
            >
              Message
            </button>
          )}
          {/* Conversion action: Request, or the rider's request once sent */}
          {bookingStatus && BOOKING_STATUS_LABELS[bookingStatus] ? (
            <p
              className={`min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium flex-1 flex items-center justify-center border ${BOOKING_STATUS_LABELS[bookingStatus].styles}`}
            >
              {BOOKING_STATUS_LABELS[bookingStatus].label}
            </p>
          ) : (
            showBookingButton && (
              <button
                onClick={onOpenBooking}
                className="bg-green-600 text-white min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-green-700 transition-colors flex-1"
              >
                Request
              </button>
            )
          )}
          {/* Secondary action: View Profile */}
          {post.owner && (
            <Link
              href={`/profile/${post.owner.id}`}
              className="border-2 border-blue-600 text-blue-600 dark:border-blue-400 dark:text-blue-400 bg-transparent min-h-11 px-4 py-2.5 rounded-lg text-sm font-medium hover:bg-blue-50 dark:hover:bg-blue-900/20 transition-colors text-center flex-1 flex items-center justify-center"
            >
              View Profile
            </Link>
          )}
        </>
      )}
    </div>
  );
}
