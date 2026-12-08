import { NextRequest, NextResponse } from 'next/server';
import { getAuthenticatedUser, createUnauthorizedResponse } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/server';
import { checkSupabaseRateLimit } from '@/libs/rateLimit';
import { isValidUUID } from '@/libs/validation';

/**
 * Lists the members the current user blocked, with names, so they can unblock them.
 * A block hides the blocked member's profile from the blocker, so names come from the admin client,
 * limited to the caller's own blocks.
 * GET /api/users/block
 */
export async function GET(request: NextRequest) {
  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);

    if (authError || !user) {
      return createUnauthorizedResponse(authError);
    }

    const { data: blocks, error: blocksError } = await supabase
      .from('user_blocks')
      .select('blocked_id, created_at')
      .eq('blocker_id', user.id)
      .order('created_at', { ascending: false });

    if (blocksError) throw blocksError;
    if (!blocks || blocks.length === 0) {
      return NextResponse.json({ blocked: [] });
    }

    const { data: profiles, error: profilesError } = await createAdminClient()
      .from('profiles')
      .select('id, first_name, last_name')
      .in(
        'id',
        blocks.map((block) => block.blocked_id)
      );

    if (profilesError) throw profilesError;

    const names = new Map(
      (profiles ?? []).map((profile) => [
        profile.id,
        `${profile.first_name ?? ''} ${profile.last_name ?? ''}`.trim() || 'Community member',
      ])
    );

    return NextResponse.json({
      blocked: blocks.map((block) => ({
        id: block.blocked_id,
        name: names.get(block.blocked_id) ?? 'Community member',
      })),
    });
  } catch (error: unknown) {
    console.error('Error listing blocked users:', error);
    return NextResponse.json({ error: 'Failed to load blocked members' }, { status: 500 });
  }
}

/**
 * Block another user. Creates a two-way mirror block preventing messaging and profile viewing.
 * Rate limited to 10 block actions per hour per user.
 * POST /api/users/block
 * Body: { blocked_id: UUID }
 */
export async function POST(request: NextRequest) {
  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);

    if (authError || !user) {
      return createUnauthorizedResponse(authError);
    }

    // Rate limit: 10 block actions per hour per user
    const rateLimitCheck = await checkSupabaseRateLimit(
      createAdminClient(),
      user.id,
      'user-block',
      {
        maxRequests: 10,
        windowSeconds: 3600,
        message: 'Too many block actions. Please try again later.',
      }
    );

    if (!rateLimitCheck.success) {
      return NextResponse.json(
        { error: rateLimitCheck.error?.message || 'Rate limit exceeded' },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateLimitCheck.error?.retryAfter || 3600),
          },
        }
      );
    }

    const { blocked_id } = await request.json();

    if (!blocked_id || typeof blocked_id !== 'string') {
      return NextResponse.json({ error: 'blocked_id is required' }, { status: 400 });
    }

    if (!isValidUUID(blocked_id)) {
      return NextResponse.json({ error: 'Invalid blocked_id format' }, { status: 400 });
    }

    if (blocked_id === user.id) {
      return NextResponse.json({ error: 'You cannot block yourself' }, { status: 400 });
    }

    // Verify the blocked user exists
    const { data: blockedProfile, error: blockedError } = await supabase
      .from('profiles')
      .select('id')
      .eq('id', blocked_id)
      .maybeSingle();

    if (blockedError || !blockedProfile) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 });
    }

    // Create the block
    const { data: block, error: blockError } = await supabase
      .from('user_blocks')
      .insert({
        blocker_id: user.id,
        blocked_id: blocked_id,
      })
      .select()
      .single();

    if (blockError) {
      // If it's a unique constraint violation, the user is already blocked
      if (blockError.code === '23505') {
        return NextResponse.json({ error: 'User is already blocked' }, { status: 409 });
      }
      throw blockError;
    }

    return NextResponse.json({ success: true, block }, { status: 201 });
  } catch (error: unknown) {
    console.error('Error blocking user:', error);
    return NextResponse.json({ error: 'Failed to block user' }, { status: 500 });
  }
}
