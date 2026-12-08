'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { fetchSkiBuddies, type SkiBuddyFilters } from '@/libs/community/profilesData';
import type { CommunitySupabaseClient } from '@/libs/community/profilesData';
import { hasSkiStyle, SKI_MOUNTAINS, type SkiBuddy } from '@/libs/community/skiStyle';
import { useUserProfile } from '@/hooks/useProfile';
import MemberCard from './MemberCard';
import { PaginationControls } from '../PaginationControls';
import { MembersLoading } from './MembersLoading';
import { SectionError } from '../common/SectionError';
import { MEMBERS_PAGE_SIZE } from '../../constants';

/** Keeps the filters and page for the visit, so Back from a profile returns to the same list. */
const STORAGE_KEY = 'community-filters:buddies';
const NO_FILTERS: SkiBuddyFilters = { mountain: null, near: false, weekends: false };
const EDIT_SKI_STYLE = `/profile/edit?next=${encodeURIComponent('/community?view=buddies')}#ski-style`;

interface Saved extends SkiBuddyFilters {
  page: number;
}

function readSaved(): Saved {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? 'null');
    return {
      mountain: SKI_MOUNTAINS.includes(saved?.mountain) ? saved.mountain : null,
      near: saved?.near === true,
      weekends: saved?.weekends === true,
      page: Number.isInteger(saved?.page) && saved.page > 0 ? saved.page : 1,
    };
  } catch {
    return { ...NO_FILTERS, page: 1 };
  }
}

const chipClass = (selected: boolean) =>
  `inline-flex min-h-11 shrink-0 items-center whitespace-nowrap rounded-full border px-4 text-sm font-medium transition-colors ${
    selected
      ? 'border-blue-600 bg-blue-600 text-white'
      : 'border-gray-300 bg-white text-gray-800 hover:border-blue-500 dark:border-slate-600 dark:bg-slate-900 dark:text-slate-100'
  }`;

interface CommunityMembersListProps {
  supabase: CommunitySupabaseClient;
  // eslint-disable-next-line no-unused-vars
  onSayHi: (buddy: SkiBuddy) => void;
  pageSize?: number;
}

/**
 * Find ski buddies: members ranked by the mountains, days, pass, sport and area they share
 * with the reader, with filters for a mountain, members near them, and weekend skiers.
 */
export default function CommunityMembersList({
  supabase,
  onSayHi,
  pageSize = MEMBERS_PAGE_SIZE,
}: Readonly<CommunityMembersListProps>) {
  const listRef = useRef<HTMLDivElement>(null);
  const [saved, setSaved] = useState<Saved>(readSaved);
  const { page, ...filters } = saved;
  const { data: me } = useUserProfile();

  const update = (next: Saved) => {
    setSaved(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // The list still works; it just won't survive Back.
    }
  };
  // Any filter change starts again at page 1.
  const setFilters = (change: Partial<SkiBuddyFilters>) => update({ ...saved, ...change, page: 1 });

  // Keyed by filters and page, so a slow response for an earlier choice is never shown.
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['ski-buddies', filters, page, pageSize],
    staleTime: 0,
    queryFn: () => fetchSkiBuddies(supabase, filters, page, pageSize),
  });
  const buddies = data?.buddies ?? [];
  const totalCount = data?.totalCount ?? 0;
  const totalPages = Math.ceil(totalCount / pageSize);
  const filtered = filters.mountain !== null || filters.near || filters.weekends;
  const hasHome = me?.display_lat != null && me?.display_lng != null;

  return (
    <div ref={listRef} className="space-y-5">
      <div>
        <h2 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-slate-50">
          Find ski buddies
        </h2>
        <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
          People who share your mountains, days and area come first.
        </p>
      </div>

      {me && !hasSkiStyle(me) && (
        <div className="flex flex-col gap-3 rounded-xl border border-blue-200 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between dark:border-blue-900 dark:bg-blue-950/40">
          <p className="text-sm text-gray-800 dark:text-slate-200">
            Add your mountains and when you ski, so the right people show up here and can find you.
          </p>
          <Link
            href={EDIT_SKI_STYLE}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
          >
            Add your ski style
          </Link>
        </div>
      )}
      {me && me.show_in_buddies === false && (
        <p className="text-sm text-gray-600 dark:text-slate-400">
          You&apos;re hidden from this list.{' '}
          <Link href={EDIT_SKI_STYLE} className="font-medium text-blue-700 underline">
            Change this in your profile
          </Link>
          .
        </p>
      )}

      <div className="space-y-2">
        <div
          role="group"
          aria-label="Mountain"
          // One row per group that scrolls sideways on phones, like Find a Ride's filters.
          className="-mx-3 flex gap-2 overflow-x-auto px-3 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 [&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            aria-pressed={filters.mountain === null}
            onClick={() => setFilters({ mountain: null })}
            className={chipClass(filters.mountain === null)}
          >
            All mountains
          </button>
          {SKI_MOUNTAINS.map((mountain) => (
            <button
              key={mountain}
              type="button"
              aria-pressed={filters.mountain === mountain}
              onClick={() => setFilters({ mountain })}
              className={chipClass(filters.mountain === mountain)}
            >
              {mountain}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap gap-2">
          {hasHome && (
            <button
              type="button"
              aria-pressed={filters.near}
              onClick={() => setFilters({ near: !filters.near })}
              className={chipClass(filters.near)}
            >
              Near me
            </button>
          )}
          <button
            type="button"
            aria-pressed={filters.weekends}
            onClick={() => setFilters({ weekends: !filters.weekends })}
            className={chipClass(filters.weekends)}
          >
            Weekends
          </button>
        </div>
      </div>

      {isPending && <MembersLoading />}

      {isError && (
        <SectionError
          title="Find ski buddies"
          message="Couldn't load members. Please try again."
          onRetry={() => void refetch()}
        />
      )}

      {!isPending && !isError && (
        <p role="status" className="text-sm text-gray-600 dark:text-slate-400">
          {totalCount} {totalCount === 1 ? 'member' : 'members'}
          {filters.near && ' within 25 miles'}
        </p>
      )}

      {!isPending && !isError && buddies.length === 0 && (
        <div className="rounded-xl border border-gray-200 bg-white p-6 dark:border-slate-700 dark:bg-slate-900">
          <p className="font-semibold text-gray-900 dark:text-slate-50">No one matches yet</p>
          <p className="mt-1 text-sm text-gray-600 dark:text-slate-400">
            {filtered
              ? 'Few members have added their ski style so far. Try fewer filters.'
              : 'Check back soon as more members join.'}
          </p>
          {filtered && (
            <button
              type="button"
              onClick={() => setFilters(NO_FILTERS)}
              className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-gray-300 px-4 text-sm font-medium text-gray-800 hover:border-blue-500 dark:border-slate-600 dark:text-slate-100"
            >
              Clear filters
            </button>
          )}
        </div>
      )}

      {!isPending && !isError && buddies.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-6">
            {buddies.map((buddy) => (
              <MemberCard key={buddy.id} buddy={buddy} onSayHi={onSayHi} />
            ))}
          </div>
          <PaginationControls
            currentPage={page}
            totalPages={totalPages}
            hasMore={page < totalPages}
            onPageChange={(newPage) => {
              update({ ...saved, page: newPage });
              listRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
          />
        </>
      )}
    </div>
  );
}
