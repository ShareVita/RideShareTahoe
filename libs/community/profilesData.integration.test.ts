/**
 * @jest-environment node
 */
/**
 * Integration test: Find ski buddies against a real local Supabase. Checks the ranking,
 * what each member has in common with the viewer, the filters, who is left out (hidden,
 * banned, blocked), and that deleting an account clears its ski style.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { fetchSkiBuddies, type SkiBuddyFilters } from '@/libs/community/profilesData';
import type { SkiBuddy } from '@/libs/community/skiStyle';
import type { Database } from '@/types/database.types';

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL || 'http://127.0.0.1:54321';
const PUBLISHABLE_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || '';
const SERVICE_ROLE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
const PASSWORD = 'TestPassword123!';

const describeIntegration = process.env.RUN_INTEGRATION_TESTS === 'true' ? describe : describe.skip;

type ProfileUpdate = Database['public']['Tables']['profiles']['Update'];

const SF = { city: 'San Francisco', state: 'CA', display_lat: 37.77, display_lng: -122.42 };
const OAKLAND = { city: 'Oakland', state: 'CA', display_lat: 37.8, display_lng: -122.27 };
const BERKELEY = { city: 'Berkeley', state: 'CA', display_lat: 37.87, display_lng: -122.27 };
const TRUCKEE = { city: 'Truckee', state: 'CA', display_lat: 39.33, display_lng: -120.18 };
const SACRAMENTO = { city: 'Sacramento', state: 'CA', display_lat: 38.58, display_lng: -121.49 };

// The viewer snowboards Palisades and Sugar Bowl on weekends with an Ikon pass, from SF.
const members: Record<string, ProfileUpdate> = {
  viewer: {
    ...SF,
    ski_sport: 'snowboard',
    ski_mountains: ['Palisades Tahoe', 'Sugar Bowl'],
    ski_pass: 'ikon',
    ski_days: 'weekends',
  },
  // Shares both mountains, weekends, Ikon and snowboarding, and lives 8 miles away.
  maya: {
    ...OAKLAND,
    ski_sport: 'snowboard',
    ski_level: 'advanced',
    ski_mountains: ['Palisades Tahoe', 'Sugar Bowl'],
    ski_pass: 'ikon',
    ski_days: 'weekends',
  },
  // Shares one mountain and Ikon; does both, so snowboarding is shared; skis weekdays.
  luis: {
    ...TRUCKEE,
    ski_sport: 'both',
    ski_mountains: ['Sugar Bowl'],
    ski_pass: 'ikon',
    ski_days: 'weekdays',
  },
  // Shares weekends and lives nearby, nothing else.
  jordan: {
    ...SF,
    ski_sport: 'ski',
    ski_mountains: ['Northstar'],
    ski_pass: 'epic',
    ski_days: 'weekends',
  },
  // Shares nothing, but has a ski style, so comes before a member without one.
  styledFar: {
    ...SACRAMENTO,
    ski_sport: 'ski',
    ski_mountains: ['Heavenly'],
    ski_pass: 'epic',
    ski_days: 'weekdays',
  },
  // No ski style; nearby versus far away.
  nearNoStyle: { ...BERKELEY },
  farNoStyle: { ...SACRAMENTO },
  // Would rank first, but each is left out for a different reason.
  hidden: {
    ...OAKLAND,
    ski_sport: 'snowboard',
    ski_mountains: ['Palisades Tahoe', 'Sugar Bowl'],
    ski_days: 'weekends',
    show_in_buddies: false,
  },
  banned: {
    ...OAKLAND,
    ski_sport: 'snowboard',
    ski_mountains: ['Palisades Tahoe', 'Sugar Bowl'],
    is_banned: true,
  },
  blocked: {
    ...OAKLAND,
    ski_sport: 'snowboard',
    ski_mountains: ['Palisades Tahoe', 'Sugar Bowl'],
  },
};

describeIntegration('Find ski buddies', () => {
  const admin = createClient<Database>(SUPABASE_URL, SERVICE_ROLE_KEY, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const ids: Record<string, string> = {};
  let viewer: SupabaseClient<Database>;

  /** Every test member the viewer gets back, in ranked order, across all pages. */
  async function ranked(filters: Partial<SkiBuddyFilters> = {}): Promise<SkiBuddy[]> {
    const all: SkiBuddy[] = [];
    for (let page = 1; ; page += 1) {
      const { buddies } = await fetchSkiBuddies(
        viewer,
        { mountain: null, near: false, weekends: false, ...filters },
        page,
        50
      );
      all.push(...buddies);
      if (buddies.length < 50) break;
    }
    const ours = new Set(Object.values(ids));
    return all.filter((buddy) => ours.has(buddy.id));
  }
  const names = (buddies: SkiBuddy[]) =>
    buddies.map((buddy) => Object.keys(ids).find((key) => ids[key] === buddy.id));

  beforeAll(async () => {
    const stamp = Date.now();
    for (const [key, profile] of Object.entries(members)) {
      const { data, error } = await admin.auth.admin.createUser({
        email: `buddies-${key}-${stamp}@example.com`,
        password: PASSWORD,
        email_confirm: true,
      });
      if (error) throw error;
      ids[key] = data.user.id;
      const { error: updateError } = await admin
        .from('profiles')
        .update({ first_name: key, last_name: 'Test', ...profile })
        .eq('id', data.user.id);
      if (updateError) throw updateError;
    }
    const { error: blockError } = await admin
      .from('user_blocks')
      .insert({ blocker_id: ids.viewer, blocked_id: ids.blocked });
    if (blockError) throw blockError;

    const { data: session, error: signInError } = await createClient(
      SUPABASE_URL,
      PUBLISHABLE_KEY
    ).auth.signInWithPassword({
      email: `buddies-viewer-${stamp}@example.com`,
      password: PASSWORD,
    });
    if (signInError) throw signInError;
    viewer = createClient<Database>(SUPABASE_URL, PUBLISHABLE_KEY, {
      global: { headers: { Authorization: `Bearer ${session.session!.access_token}` } },
      auth: { persistSession: false },
    });
  });

  afterAll(async () => {
    for (const id of Object.values(ids)) await admin.auth.admin.deleteUser(id);
  });

  it('ranks members by what they share with the viewer, and says what that is', async () => {
    const buddies = await ranked();
    expect(names(buddies)).toEqual([
      'maya',
      'luis',
      'jordan',
      'nearNoStyle',
      'styledFar',
      'farNoStyle',
    ]);

    const [maya, luis, jordan, nearNoStyle] = buddies;
    expect(maya).toMatchObject({
      shared_mountains: ['Palisades Tahoe', 'Sugar Bowl'],
      shared_sport: 'snowboard',
      shared_days: 'weekends',
      shared_pass: 'ikon',
      nearby: true,
    });
    // "Both" shares the viewer's sport; weekdays don't match weekends; Truckee isn't near SF.
    expect(luis).toMatchObject({
      shared_mountains: ['Sugar Bowl'],
      shared_sport: 'snowboard',
      shared_days: null,
      shared_pass: 'ikon',
      nearby: false,
    });
    // Epic and Ikon aren't a shared pass.
    expect(jordan).toMatchObject({
      shared_mountains: [],
      shared_sport: null,
      shared_days: 'weekends',
      shared_pass: null,
      nearby: true,
    });
    expect(nearNoStyle).toMatchObject({ shared_mountains: [], nearby: true });
  });

  it('filters by mountain, by distance and by weekend skiers', async () => {
    expect(names(await ranked({ mountain: 'Sugar Bowl' }))).toEqual(['maya', 'luis']);
    expect(names(await ranked({ near: true }))).toEqual(['maya', 'jordan', 'nearNoStyle']);
    expect(names(await ranked({ weekends: true }))).toEqual(['maya', 'jordan']);
    expect(names(await ranked({ mountain: 'Sugar Bowl', near: true }))).toEqual(['maya']);
  });

  it('rejects mountains outside the list', async () => {
    const { error } = await viewer
      .from('profiles')
      .update({ ski_mountains: ['Vail'] })
      .eq('id', ids.viewer);
    expect(error?.code).toBe('23514');
  });

  it('clears the ski style when a member deletes their account', async () => {
    const { error } = await admin.auth.admin.deleteUser(ids.maya);
    if (error) throw error;
    const { data } = await admin
      .from('profiles')
      .select('deleted_at, ski_sport, ski_level, ski_mountains, ski_pass, ski_days, ski_ride_role')
      .eq('id', ids.maya)
      .single();
    expect(data).toEqual({
      deleted_at: expect.any(String),
      ski_sport: null,
      ski_level: null,
      ski_mountains: null,
      ski_pass: null,
      ski_days: null,
      ski_ride_role: null,
    });
    expect(names(await ranked())).not.toContain('maya');
  });
});
