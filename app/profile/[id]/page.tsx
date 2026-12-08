'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { formatLocation, formatPronouns } from '@/libs/utils';
import SkiStyleChips from '@/components/SkiStyleChips';
import { hasSkiStyle } from '@/libs/community/skiStyle';
import { socialHref } from '@/libs/socialLinks';
import { useProtectedRoute } from '@/hooks/useProtectedRoute';
import UserReviews from '@/components/UserReviews';
import ReviewModal from '@/components/ReviewModal';
import ReportModal from '@/components/ReportModal';
import MessageModal from '@/components/MessageModal';
import BlockModal from '@/components/BlockModal';
import VehicleDisplay from '@/components/vehicles/VehicleDisplay';
import { useIsBlocked } from '@/hooks/useIsBlocked';
import type { Database } from '@/types/database.types';

type Profile = Database['public']['Tables']['profiles']['Row'];
type ProfileSocials = Database['public']['Tables']['profile_socials']['Row'];

interface PendingReview {
  meeting_id: string;
  booking_id: string;
  other_participant_name: string;
  meeting_title: string;
  [key: string]: unknown;
}

/**
 * Public profile view page - requires authentication to view.
 * Users can see other users' profiles and their own profile.
 */
export default function PublicProfilePage() {
  const params = useParams();
  const router = useRouter();
  const profileId = Array.isArray(params.id) ? params.id[0] : params.id;
  const { user: currentUser, isLoading: authLoading } = useProtectedRoute();

  const [profile, setProfile] = useState<Profile | null>(null);
  const [socials, setSocials] = useState<ProfileSocials | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showReviewButton, setShowReviewButton] = useState(false);

  const [pendingReviewForModal, setPendingReviewForModal] = useState<PendingReview | null>(null);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [isMessageModalOpen, setIsMessageModalOpen] = useState(false);
  const [isBlockModalOpen, setIsBlockModalOpen] = useState(false);
  const [blockedByViewer, setBlockedByViewer] = useState<{ id: string; name: string } | null>(null);
  const {
    isBlocked: isUserBlocked,
    loading: checkingBlockStatus,
    refetch: refetchBlockStatus,
  } = useIsBlocked(profileId);

  const loadProfile = useCallback(async () => {
    if (!profileId) return;

    try {
      const supabase = createClient();

      const { data: profileData, error: profileError } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', profileId)
        .maybeSingle();

      if (profileError) throw profileError;

      if (!profileData) {
        // A block hides the profile both ways. If this viewer made the block, offer the way back.
        const response = await fetch('/api/users/block');
        const { blocked = [] }: { blocked?: { id: string; name: string }[] } = response.ok
          ? await response.json()
          : {};
        setBlockedByViewer(blocked.find((member) => member.id === profileId) ?? null);
        setProfile(null);
        return;
      }

      setBlockedByViewer(null);
      setProfile(profileData);

      // Fetch socials separately - failure to fetch (RLS block) simply means no socials to show
      const { data: socialsData, error: socialsError } = await supabase
        .from('profile_socials')
        .select('*')
        .eq('user_id', profileId)
        .maybeSingle();

      if (socialsError) {
        console.error('Failed to fetch socials for profile:', socialsError);
        setSocials(null);
      } else if (socialsData) {
        setSocials(socialsData);
      } else {
        setSocials(null); // Explicitly clear if not found/no access
      }
    } catch (err) {
      console.error('Error loading profile:', err);
      setError('Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, [profileId]);

  const checkPendingReviews = useCallback(async () => {
    if (!profileId) return;
    try {
      const response = await fetch('/api/reviews/pending');
      if (response.ok) {
        const data = await response.json();
        const pendingReview = data.pendingReviews.find(
          (review: PendingReview) => review.other_participant_id === profileId
        );
        if (pendingReview) {
          setShowReviewButton(true);
          setPendingReviewForModal(pendingReview);
        }
      }
    } catch (err) {
      console.error('Error checking pending reviews:', err);
    }
  }, [profileId]);

  useEffect(() => {
    loadProfile();
    checkPendingReviews();
  }, [loadProfile, checkPendingReviews]);

  const profilePronouns = useMemo(() => {
    if (!profile?.pronouns || profile.pronouns === 'prefer not to answer') {
      return null;
    }

    return formatPronouns(profile.pronouns);
  }, [profile]);

  // Many members typed a handle rather than a link; socialHref turns it into one.
  const socialLinks = [
    {
      label: '📘 Facebook',
      href: socialHref('facebook', socials?.facebook_url),
      className:
        'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 hover:bg-blue-200 dark:hover:bg-blue-900/60',
    },
    {
      label: '📷 Instagram',
      href: socialHref('instagram', socials?.instagram_url),
      className:
        'bg-pink-100 text-pink-700 dark:bg-pink-900/40 dark:text-pink-300 hover:bg-pink-200 dark:hover:bg-pink-900/60',
    },
    {
      label: '💼 LinkedIn',
      href: socialHref('linkedin', socials?.linkedin_url),
      className:
        'bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-200 hover:bg-blue-200 dark:hover:bg-blue-900/60',
    },
    {
      label: '🏠 Airbnb',
      href: socialHref('airbnb', socials?.airbnb_url),
      className:
        'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300 hover:bg-red-200 dark:hover:bg-red-900/60',
    },
  ].filter((link): link is typeof link & { href: string } => link.href !== null);

  if (authLoading || loading) {
    return (
      <div className="min-h-screen w-full bg-linear-to-br from-blue-50 via-white to-purple-50 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-gray-600">Loading profile...</p>
        </div>
      </div>
    );
  }

  if (!currentUser) {
    return null; // useProtectedRoute handles redirect
  }

  if (error) {
    return (
      <div className="min-h-screen w-full bg-linear-to-br from-blue-50 via-white to-purple-50 flex items-center justify-center">
        <div className="max-w-md mx-auto p-6 text-center space-y-4">
          <h2 className="text-2xl font-bold text-red-600">Error</h2>
          <p className="text-gray-600">{error}</p>
          <div className="flex gap-2 justify-center">
            <button
              onClick={() => globalThis.location.reload()}
              className="bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
            >
              Try Again
            </button>
            <Link
              href="/community"
              className="bg-gray-600 text-white px-6 py-2 rounded-lg hover:bg-gray-700"
            >
              Back to Community
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (!profile && blockedByViewer) {
    return (
      <div className="min-h-screen w-full bg-linear-to-br from-blue-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-900 dark:to-gray-800 flex items-center justify-center">
        <div className="max-w-md mx-auto p-6 text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white">
            You blocked {blockedByViewer.name}
          </h2>
          <p className="text-gray-600 dark:text-gray-300">
            You can&apos;t see each other&apos;s profiles or rides, or message each other.
          </p>
          <div className="flex gap-2 justify-center">
            <button
              type="button"
              onClick={() => setIsBlockModalOpen(true)}
              className="min-h-11 rounded-lg border border-gray-300 dark:border-gray-600 px-6 font-medium text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700"
            >
              Unblock
            </button>
            <Link
              href="/community"
              className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-6 font-medium text-white hover:bg-blue-700"
            >
              Back to Community
            </Link>
          </div>
        </div>
        <BlockModal
          isOpen={isBlockModalOpen}
          onClose={() => setIsBlockModalOpen(false)}
          targetUserId={blockedByViewer.id}
          targetUserName={blockedByViewer.name}
          isCurrentlyBlocked
          onBlockStateChanged={() => {
            setIsBlockModalOpen(false);
            refetchBlockStatus();
            loadProfile();
          }}
        />
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen w-full bg-linear-to-br from-blue-50 via-white to-purple-50 flex items-center justify-center">
        <div className="max-w-md mx-auto p-6 text-center space-y-4">
          <h2 className="text-2xl font-bold text-gray-900">Profile Not Found</h2>
          <p className="text-gray-600">
            This profile doesn&apos;t exist or is no longer available.
          </p>
          <Link
            href="/community"
            className="inline-block bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700"
          >
            Back to Community
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-linear-to-br from-blue-50 via-white to-purple-50 dark:from-gray-900 dark:via-gray-900 dark:to-gray-800">
      <div className="max-w-4xl mx-auto py-8 px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-6">
          <Link
            href="/community"
            className="inline-flex items-center text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 mb-4"
          >
            <span className="mr-2">←</span> Back to Community
          </Link>
        </div>

        {/* Profile Card */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 sm:p-8 mb-6 transition-colors">
          {/* Profile Header */}
          <div className="flex flex-col sm:flex-row items-center sm:items-start space-y-4 sm:space-y-0 sm:space-x-6 mb-6">
            {/* Profile Photo */}
            {profile.profile_photo_url ? (
              <Image
                src={profile.profile_photo_url}
                alt={`${profile.first_name}'s profile`}
                width={128}
                height={128}
                className="w-24 h-24 sm:w-32 sm:h-32 rounded-full object-cover border-4 border-blue-100 dark:border-blue-900"
                unoptimized
              />
            ) : (
              <div className="w-24 h-24 sm:w-32 sm:h-32 bg-linear-to-br from-blue-100 to-purple-100 dark:from-blue-900 dark:to-purple-900 rounded-full flex items-center justify-center text-4xl border-4 border-blue-100 dark:border-blue-900">
                👤
              </div>
            )}

            {/* Profile Info */}
            <div className="flex-1 text-center sm:text-left">
              <h1 className="text-3xl font-bold text-gray-900 dark:text-white mb-2">
                {profile.first_name} {profile.last_name}
                {profilePronouns && ` (${profilePronouns})`}
              </h1>
              <div className="flex items-center justify-center sm:justify-start space-x-2 mb-3">
                <span className="text-lg text-gray-600 dark:text-gray-300">Community Member</span>
              </div>

              {/* Location */}
              {profile.city && (
                <div className="flex items-center justify-center sm:justify-start text-gray-600 dark:text-gray-400 mb-4">
                  <span className="mr-2">📍</span>
                  <span>
                    {(() => {
                      const formattedLocation = formatLocation({
                        city: profile.city,
                        state: profile.state,
                      });
                      if (!formattedLocation) return null;
                      return (
                        <>
                          {formattedLocation.city}
                          {formattedLocation.state && `, ${formattedLocation.state}`}
                        </>
                      );
                    })()}
                  </span>
                </div>
              )}

              {/* Review Button */}
              {showReviewButton && (
                <button
                  onClick={() => setIsReviewModalOpen(true)}
                  className="bg-amber-500 text-white px-6 py-2 rounded-lg hover:bg-amber-600 transition-colors"
                >
                  ⭐ Leave a Review
                </button>
              )}

              {/* Action Buttons for Other Users */}
              {profile.deleted_at && (
                <p className="mt-3 text-sm text-gray-500">
                  This account has been deleted. Shared trip and review history is retained.
                </p>
              )}
              {currentUser.id !== profile.id && !profile.deleted_at && (
                <div className="mt-2 flex flex-col items-center gap-1 sm:items-start">
                  {/* Only show Message button if not blocked */}
                  {!isUserBlocked && (
                    <button
                      onClick={() => setIsMessageModalOpen(true)}
                      className="inline-flex min-h-11 items-center rounded-lg bg-blue-600 px-6 font-medium text-white hover:bg-blue-700 transition-colors"
                    >
                      💬 Message
                    </button>
                  )}
                  {/* Safety actions stay one tap away but quieter than Message. */}
                  <div className="flex items-center text-sm">
                    <button
                      onClick={() => setIsBlockModalOpen(true)}
                      disabled={checkingBlockStatus}
                      className={`min-h-11 rounded-lg font-medium transition-colors disabled:opacity-50 ${
                        isUserBlocked
                          ? 'border border-gray-300 dark:border-gray-600 px-5 text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-gray-700'
                          : 'px-3 text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white'
                      }`}
                    >
                      {isUserBlocked ? 'Unblock' : 'Block'}
                    </button>
                    {/* Only show Report button if not blocked */}
                    {!isUserBlocked && (
                      <>
                        <span aria-hidden="true" className="text-gray-300 dark:text-gray-600">
                          ·
                        </span>
                        <button
                          onClick={() => setIsReportModalOpen(true)}
                          className="min-h-11 rounded-lg px-3 font-medium text-gray-600 dark:text-gray-400 hover:text-red-700 dark:hover:text-red-400 transition-colors"
                          title="Report User"
                        >
                          Report
                        </button>
                      </>
                    )}
                  </div>
                </div>
              )}

              {currentUser.id === profile.id && (
                <Link
                  href="/profile/edit"
                  className="inline-block bg-blue-600 text-white px-6 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  ✏️ Edit Profile
                </Link>
              )}
            </div>
          </div>

          {/* Bio */}
          {profile.bio && (
            <div className="mb-6 p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
              <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">About</h3>
              <p className="text-gray-700 dark:text-gray-300 whitespace-pre-wrap">{profile.bio}</p>
            </div>
          )}

          {hasSkiStyle(profile) && (
            <div className="mb-6 p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
              <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-2">Ski style</h3>
              <SkiStyleChips style={profile} />
            </div>
          )}

          {/* Vehicles */}
          <VehicleDisplay userId={profile.id} />

          {/* Social Links */}
          {socialLinks.length > 0 && (
            <div className="mb-6 p-4 bg-gray-50 dark:bg-gray-700/50 rounded-lg">
              <h3 className="font-semibold text-gray-900 dark:text-gray-100 mb-3">Social Links</h3>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {socialLinks.map((link) => (
                  <a
                    key={link.label}
                    href={link.href}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`flex items-center justify-center p-3 rounded-lg transition-colors ${link.className}`}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Reviews Section */}
        <div className="bg-white dark:bg-gray-800 rounded-xl shadow-lg p-6 sm:p-8 transition-colors">
          <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-4 flex items-center">
            <span className="mr-2">⭐</span> Reviews
          </h2>
          <UserReviews profileId={profile.id} showAll={true} />
        </div>
      </div>

      {/* Review Modal */}
      {pendingReviewForModal && (
        <ReviewModal
          isOpen={isReviewModalOpen}
          onClose={() => setIsReviewModalOpen(false)}
          pendingReview={pendingReviewForModal}
          onReviewSubmitted={() => {
            setShowReviewButton(false);
            setIsReviewModalOpen(false);
            // Refresh profile data to show updated reviews
            loadProfile();
          }}
        />
      )}

      {/* Message Modal */}
      <MessageModal
        isOpen={isMessageModalOpen}
        onClose={() => setIsMessageModalOpen(false)}
        recipient={profile ? { id: profile.id, first_name: profile.first_name ?? 'Member' } : null}
        ridePost={null}
      />

      {/* Block Modal */}
      {profile && (
        <BlockModal
          isOpen={isBlockModalOpen}
          onClose={() => setIsBlockModalOpen(false)}
          targetUserId={profile.id}
          targetUserName={`${profile.first_name} ${profile.last_name}`}
          isCurrentlyBlocked={isUserBlocked}
          onBlockStateChanged={() => {
            setIsBlockModalOpen(false);
            // If blocking (not unblocking), redirect away since interaction is no longer possible
            if (!isUserBlocked) {
              router.push('/community');
            } else {
              // If unblocking, just refresh the block status and profile
              refetchBlockStatus();
              loadProfile();
            }
          }}
        />
      )}

      {/* Report Modal */}
      {profile && (
        <ReportModal
          isOpen={isReportModalOpen}
          onClose={() => setIsReportModalOpen(false)}
          reportedUserId={profile.id}
          reportedUserName={`${profile.first_name} ${profile.last_name}`}
        />
      )}
    </div>
  );
}
