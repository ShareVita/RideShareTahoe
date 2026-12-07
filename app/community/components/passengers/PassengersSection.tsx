'use client';

import React, { useState, useRef, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import type { CommunitySupabaseClient } from '@/libs/community/ridesData';
import { fetchPassengerRides } from '@/libs/community/ridesData';
import { PassengerPostCard } from '../passengers-posts/PassengerPostCard';
import { PaginationControls } from '../PaginationControls';
import { LocationFilters, readStoredLocationFilters } from '../LocationFilters';
import { PassengersLoading } from './PassengersLoading';
import { SectionEmpty } from '../common/SectionEmpty';
import { SectionError } from '../common/SectionError';
import { PASSENGERS_PAGE_SIZE } from '../../constants';
import type { RidePostType, ProfileType, LocationFilterType } from '../../types';
import PostDetailModal from '@/app/community/components/PostDetailModal';

/** Keeps this list's location filters for the visit, so Back from a profile restores them. */
const FILTERS_KEY = 'community-filters:passengers';

interface PassengersSectionProps {
  user: { id: string } | null;
  supabase: CommunitySupabaseClient;
  // eslint-disable-next-line no-unused-vars
  openMessageModal: (recipient: ProfileType, ridePost: RidePostType) => void;
  initialPage?: number;
  pageSize?: number;
}

/**
 * PassengersSection component displays a paginated list of passenger ride requests.
 * It relies on the shared Supabase client and server-side pagination/filters.
 */
export function PassengersSection({
  user,
  supabase,
  openMessageModal,
  initialPage = 1,
  pageSize = PASSENGERS_PAGE_SIZE,
}: Readonly<PassengersSectionProps>) {
  const tabRef = useRef<HTMLDivElement>(null);
  const [selectedPost, setSelectedPost] = useState<RidePostType | null>(null);

  const [currentPage, setCurrentPage] = useState(initialPage);

  // Start with the filters applied earlier this visit, so Back from a profile keeps them.
  const [departureFilter, setDepartureFilter] = useState<LocationFilterType | null>(
    () => readStoredLocationFilters(FILTERS_KEY).departure
  );
  const [destinationFilter, setDestinationFilter] = useState<LocationFilterType | null>(
    () => readStoredLocationFilters(FILTERS_KEY).destination
  );

  // Keyed by page and filters, so a slow response for an old page or filter is never shown.
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: [
      'community-rides',
      'passenger',
      user?.id ?? null,
      currentPage,
      pageSize,
      departureFilter,
      destinationFilter,
    ],
    // Refetch each time the list opens, so a request posted a moment ago shows up.
    staleTime: 0,
    queryFn: async () => {
      try {
        return await fetchPassengerRides(supabase, user, {
          page: currentPage,
          pageSize,
          departureFilter,
          destinationFilter,
        });
      } catch (err) {
        console.error('Error loading passenger rides:', err);
        throw err;
      }
    },
  });
  const rides = data?.rides ?? [];
  const totalCount = data?.totalCount ?? 0;
  const hasMore = data?.hasMore ?? false;
  const loading = isPending;
  const error = isError ? 'Failed to load passenger requests. Please try again later.' : null;

  const ridesFoundLabel = useMemo(() => {
    const base = `${totalCount} ${totalCount === 1 ? 'request' : 'requests'} available`;
    if (departureFilter || destinationFilter) {
      return `${base} matching filters`;
    }
    return base;
  }, [totalCount, departureFilter, destinationFilter]);

  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const hasFilters = Boolean(departureFilter || destinationFilter);

  return (
    <div ref={tabRef} className="space-y-6">
      <LocationFilters
        onDepartureFilterChange={(filter) => {
          setDepartureFilter(filter);
          setCurrentPage(1);
        }}
        onDestinationFilterChange={(filter) => {
          setDestinationFilter(filter);
          setCurrentPage(1);
        }}
        storageKey={FILTERS_KEY}
        ridesFoundLabel={loading ? 'Loading requests...' : error ? undefined : ridesFoundLabel}
      />

      {loading ? (
        <PassengersLoading />
      ) : error ? (
        <SectionError
          title="Passengers Looking for Rides"
          message={error}
          onRetry={() => void refetch()}
        />
      ) : rides.length === 0 ? (
        <SectionEmpty
          title="Passengers Looking for Rides"
          message={
            hasFilters ? 'No requests match your filters' : 'No passengers looking right now'
          }
          subMessage={
            hasFilters
              ? 'Try a different location, increase the radius, or clear your filters.'
              : 'Be the first to request a ride!'
          }
          icon="👋"
          actionLabel={hasFilters ? undefined : 'Request a Ride'}
          actionLink={hasFilters ? undefined : '/rides/post'}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 md:auto-rows-fr gap-6">
          {rides.map((post) => (
            <PassengerPostCard
              key={post.id}
              post={post}
              currentUserId={user?.id}
              onMessage={openMessageModal}
              onViewDetails={() => setSelectedPost(post)}
            />
          ))}
        </div>
      )}

      {!loading && !error && totalCount > 0 && (
        <PaginationControls
          currentPage={currentPage}
          totalPages={totalPages}
          hasMore={hasMore}
          onPageChange={(newPage) => {
            setCurrentPage(newPage);
            tabRef.current?.scrollIntoView({ behavior: 'smooth' });
          }}
        />
      )}

      {selectedPost && (
        <PostDetailModal
          isOpen={!!selectedPost}
          onClose={() => setSelectedPost(null)}
          post={selectedPost}
          currentUserId={user?.id ?? ''}
          onMessage={openMessageModal}
        />
      )}
    </div>
  );
}
