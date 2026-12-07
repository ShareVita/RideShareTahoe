'use client';

import { usePathname } from 'next/navigation';
import React, { useState, useCallback } from 'react';
import { useUser } from '@/components/providers/SupabaseUserProvider';
import { useQueryClient } from '@tanstack/react-query';
import type { Review } from '@/hooks/useReviews';
import Footer from './Footer';
import Header from './Header';
import LoggedInNav from './LoggedInNav';
import ReviewBanner from './ReviewBanner';
import ReviewModal from './ReviewModal';
import ProfileGuard from './ProfileGuard';

interface PendingReview {
  meeting_id: string;
  booking_id: string;
  other_participant_name: string;
  meeting_title: string;
  [key: string]: unknown;
}

/**
 * Main application layout that wraps the content with Header/LoggedInNav and Footer.
 * Handles the display of the ReviewBanner and ReviewModal for logged-in users.
 */
const AppLayout = ({ children }: { children: React.ReactNode }) => {
  // NOTE: intentionally not gating this subtree on `loading`. Doing so made the
  // server response for every route render only "Loading...", so crawlers saw no
  // page content. `user` is null until auth resolves, which renders the same
  // logged-out chrome the server would render anyway.
  const { user } = useUser();
  const [mounted, setMounted] = useState(false);
  const [isReviewModalOpen, setIsReviewModalOpen] = useState(false);
  const [selectedReview, setSelectedReview] = useState<PendingReview | null>(null);
  const [reviewVersion, setReviewVersion] = useState(0);
  const queryClient = useQueryClient();
  const pathname = usePathname();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  // Don't show header/footer on auth pages
  const isAuthPage = pathname === '/login';

  const handleReviewClick = useCallback((review: PendingReview) => {
    setSelectedReview(review);
    setIsReviewModalOpen(true);
  }, []);

  const handleReviewSubmitted = useCallback(
    (review: Review) => {
      setReviewVersion((version) => version + 1);
      void queryClient.invalidateQueries({ queryKey: ['reviews', review.reviewee_id] });
    },
    [queryClient]
  );

  const handleCloseReviewModal = useCallback(() => {
    setIsReviewModalOpen(false);
    setSelectedReview(null);
  }, []);

  return (
    <div className="min-h-screen w-full bg-white dark:bg-slate-950 flex flex-col transition-colors duration-300">
      {/* Show appropriate header based on authentication status */}
      {!isAuthPage && (user ? <LoggedInNav /> : <Header transparent={pathname === '/'} />)}

      {/* Main content. Pad for the fixed header only where one renders below it:
          not on the home page (its header overlays the hero) or the login page (no header). */}
      <main
        className={`flex-1 w-full bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-50 ${pathname === '/' || isAuthPage ? '' : 'pt-16'}`}
      >
        {/* Show review banner for logged-in users */}
        {mounted && user && !isAuthPage && (
          <div className="container mx-auto px-4 pt-4 empty:hidden">
            <ReviewBanner refreshVersion={reviewVersion} onReviewClick={handleReviewClick} />
          </div>
        )}
        <ProfileGuard>{children}</ProfileGuard>
      </main>

      {/* Show footer on all pages except auth pages */}
      {!isAuthPage && <Footer />}

      {/* Review Modal */}
      <ReviewModal
        isOpen={isReviewModalOpen}
        onClose={handleCloseReviewModal}
        pendingReview={selectedReview}
        onReviewSubmitted={handleReviewSubmitted}
      />
    </div>
  );
};

export default AppLayout;
