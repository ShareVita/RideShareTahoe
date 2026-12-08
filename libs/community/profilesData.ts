import type { createClient } from '@/lib/supabase/client';
import type { SkiBuddy } from './skiStyle';

export type CommunitySupabaseClient = ReturnType<typeof createClient>;

export interface SkiBuddyFilters {
  mountain: string | null;
  near: boolean;
  weekends: boolean;
}

/**
 * Fetches one page of members, those with the most in common with the signed-in
 * member first. The database ranks the whole community and returns only the page.
 */
export const fetchSkiBuddies = async (
  supabase: CommunitySupabaseClient,
  filters: SkiBuddyFilters,
  page: number,
  pageSize: number
): Promise<{ buddies: SkiBuddy[]; totalCount: number }> => {
  const { data, error } = await supabase.rpc('find_ski_buddies', {
    ...(filters.mountain ? { p_mountain: filters.mountain } : {}),
    p_near: filters.near,
    p_weekends: filters.weekends,
    p_offset: (page - 1) * pageSize,
    p_limit: pageSize,
  });
  if (error) throw error;
  const buddies = data ?? [];
  return { buddies, totalCount: buddies[0]?.total_count ?? 0 };
};
