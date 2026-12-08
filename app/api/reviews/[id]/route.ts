import { getAuthenticatedUser, createUnauthorizedResponse } from '@/lib/supabase/auth';
import { NextRequest, NextResponse } from 'next/server';
import type { TablesUpdate } from '@/types/database.types';

/**
 * Retrieves a detailed review by ID.
 */
export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);

    if (authError || !user) {
      return createUnauthorizedResponse(authError);
    }

    const { id } = await params;

    const { data: review, error } = await supabase
      .from('reviews')
      .select(
        `
        *,
        reviewer:profiles!reviews_reviewer_id_fkey(first_name, last_name, profile_photo_url),
        reviewee:profiles!reviews_reviewee_id_fkey(first_name, last_name, profile_photo_url),
        booking:trip_bookings(id, ride:rides(start_location, end_location, departure_date, departure_time))
      `
      )
      .eq('id', id)
      .single();

    if (error) throw error;

    return NextResponse.json({ review });
  } catch (error) {
    console.error('Error fetching review:', error);
    return NextResponse.json(
      { error: 'Failed to fetch review' },
      {
        status: 500,
      }
    );
  }
}

/**
 * Updates an existing review.
 * Only allows updates by the original reviewer.
 */
export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        {
          status: 401,
        }
      );
    }

    const { id } = await params;
    const { rating, comment } = await request.json();

    // Validate input
    if (rating !== undefined && (!Number.isInteger(rating) || rating < 1 || rating > 5)) {
      return NextResponse.json(
        {
          error: 'Rating must be between 1 and 5',
        },
        { status: 400 }
      );
    }

    if (
      comment !== undefined &&
      (typeof comment !== 'string' || comment.trim().split(/\s+/).filter(Boolean).length < 5)
    ) {
      return NextResponse.json(
        {
          error: 'Comment must be at least 5 words',
        },
        { status: 400 }
      );
    }

    // Get current review to check ownership
    const { data: currentReview, error: fetchError } = await supabase
      .from('reviews')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError) throw fetchError;

    // Check if user owns this review
    if (currentReview.reviewer_id !== user.id) {
      return NextResponse.json(
        {
          error: 'You can only update your own reviews',
        },
        { status: 403 }
      );
    }

    // Prepare update data
    const updateData: TablesUpdate<'reviews'> = {};
    if (rating !== undefined) updateData.rating = rating;
    if (comment !== undefined) updateData.comment = comment.trim();

    // Update the review
    const { data: review, error: updateError } = await supabase
      .from('reviews')
      .update(updateData)
      .eq('id', id)
      .select(
        `
        *,
        reviewer:profiles!reviews_reviewer_id_fkey(first_name, last_name, profile_photo_url),
        reviewee:profiles!reviews_reviewee_id_fkey(first_name, last_name, profile_photo_url),
        booking:trip_bookings(id, ride:rides(start_location, end_location, departure_date, departure_time))
      `
      )
      .single();

    if (updateError) throw updateError;

    return NextResponse.json({ review });
  } catch (error) {
    console.error('Error updating review:', error);
    return NextResponse.json(
      { error: 'Failed to update review' },
      {
        status: 500,
      }
    );
  }
}

/**
 * Deletes a review.
 * Only allows deletion by the original reviewer.
 */
export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);
    if (authError || !user) {
      return NextResponse.json(
        { error: 'Unauthorized' },
        {
          status: 401,
        }
      );
    }

    const { id } = await params;

    // Get current review to check ownership
    const { data: currentReview, error: fetchError } = await supabase
      .from('reviews')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError) throw fetchError;

    // Check if user owns this review
    if (currentReview.reviewer_id !== user.id) {
      return NextResponse.json(
        {
          error: 'You can only delete your own reviews',
        },
        { status: 403 }
      );
    }

    // Delete the review
    const { error: deleteError } = await supabase.from('reviews').delete().eq('id', id);

    if (deleteError) throw deleteError;

    return NextResponse.json({ message: 'Review deleted successfully' });
  } catch (error) {
    console.error('Error deleting review:', error);
    return NextResponse.json(
      { error: 'Failed to delete review' },
      {
        status: 500,
      }
    );
  }
}
