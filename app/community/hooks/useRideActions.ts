import React, { useCallback, useState } from 'react';
import { toast } from 'react-hot-toast';
import type { CommunityUser, RidePostType } from '../types';

/**
 * Provides a helper for deleting ride posts created by the current user.
 *
 * @param user - Currently signed-in community user, if any.
 * @param setMyRides - State setter that keeps the local ride list in sync with Supabase.
 */
export const useRideActions = (
  user: CommunityUser | null,
  setMyRides: React.Dispatch<React.SetStateAction<RidePostType[]>>
) => {
  const [deletingPost, setDeletingPost] = useState<string | null>(null);

  const deletePost = useCallback(
    async (postId: string) => {
      if (
        !user ||
        !confirm(
          'Delete this post? Anyone with a seat or a request on it will get a message that the ride is cancelled. Your conversations stay in Messages.'
        )
      ) {
        return;
      }

      try {
        setDeletingPost(postId);
        const response = await fetch(`/api/rides/${postId}`, { method: 'DELETE' });
        if (!response.ok) throw new Error(`Deleting the post answered ${response.status}`);
        const { ridersNotified } = (await response.json()) as { ridersNotified: number };

        setMyRides((posts) => posts.filter((post) => post.id !== postId));
        toast.success(
          ridersNotified === 0
            ? 'Post deleted.'
            : `Post deleted. ${ridersNotified === 1 ? 'Your rider' : `Your ${ridersNotified} riders`} got a message that it's cancelled.`
        );
      } catch (error) {
        console.error('Error deleting post:', error);
        toast.error('Couldn’t delete the post. Please try again.');
      } finally {
        setDeletingPost(null);
      }
    },
    [setMyRides, user]
  );

  return { deletePost, deletingPost };
};
