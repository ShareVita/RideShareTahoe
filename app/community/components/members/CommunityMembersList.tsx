'use client';

import React, { useState, useRef } from 'react';
import { useQuery } from '@tanstack/react-query';
import { fetchProfiles } from '@/libs/community/profilesData';
import MemberCard from './MemberCard';
import { PaginationControls } from '../PaginationControls';
import { MembersLoading } from './MembersLoading';
import { SectionEmpty } from '../common/SectionEmpty';
import { SectionError } from '../common/SectionError';
import { MEMBERS_PAGE_SIZE } from '../../constants';
import type { ProfileType } from '../../types';
import type { CommunitySupabaseClient } from '@/libs/community/profilesData';

interface CommunityMembersListProps {
  supabase: CommunitySupabaseClient;
  initialPage?: number;
  pageSize?: number;
}

/**
 * CommunityMembersList displays a paginated list of all community members.
 * Shows under both the "Passengers" and "Drivers" tabs.
 */
export default function CommunityMembersList({
  supabase,
  initialPage = 1,
  pageSize = MEMBERS_PAGE_SIZE,
}: Readonly<CommunityMembersListProps>) {
  const listRef = useRef<HTMLDivElement>(null);
  const [currentPage, setCurrentPage] = useState(initialPage);

  // Keyed by page, so a slow response for an earlier page is never shown.
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ['community-members', currentPage, pageSize],
    staleTime: 0,
    queryFn: async () => {
      try {
        return await fetchProfiles(supabase, currentPage, pageSize);
      } catch (err) {
        console.error('Error loading members:', err);
        throw err;
      }
    },
  });
  const members: ProfileType[] = data?.profiles ?? [];
  const totalCount = data?.totalCount ?? 0;
  const loading = isPending;
  const error = isError ? 'Failed to load community members. Please try again later.' : null;

  const totalPages = Math.ceil(totalCount / pageSize);

  return (
    <div ref={listRef}>
      {/* Section Header */}
      <div className="flex items-center mb-6">
        <h3 className="text-xl sm:text-2xl font-bold text-gray-900 dark:text-slate-50 flex items-center">
          <span className="mr-2">👋</span>
          <span>Community Members</span>
        </h3>
      </div>

      {loading && <MembersLoading />}

      {error && (
        <SectionError title="Community Members" message={error} onRetry={() => void refetch()} />
      )}

      {!loading && !error && members.length === 0 && (
        <SectionEmpty
          title="Community Members"
          message="No Members Found"
          subMessage="Check back later for new community members!"
          icon="👋"
        />
      )}

      {!loading && !error && members.length > 0 && (
        <div className="space-y-6">
          <div className="flex justify-between items-center">
            <p className="text-sm text-gray-600 dark:text-slate-400">
              {totalCount} {totalCount === 1 ? 'member' : 'members'} found
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {members.map((member) => (
              <MemberCard key={member.id} profile={member} />
            ))}
          </div>

          <PaginationControls
            currentPage={currentPage}
            totalPages={totalPages}
            hasMore={currentPage < totalPages}
            onPageChange={(newPage) => {
              setCurrentPage(newPage);
              listRef.current?.scrollIntoView({ behavior: 'smooth' });
            }}
          />
        </div>
      )}
    </div>
  );
}
