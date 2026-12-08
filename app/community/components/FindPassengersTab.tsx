'use client';

import React from 'react';
import { PassengersSection } from './passengers/PassengersSection';
import type { RidePostType, ProfileType } from '../types';
import type { CommunitySupabaseClient } from '@/libs/community/ridesData';

interface PassengersTabProps {
  user: { id: string } | null;
  supabase: CommunitySupabaseClient;
  // eslint-disable-next-line no-unused-vars
  openMessageModal: (recipient: ProfileType, ridePost: RidePostType) => void;
  initialPage?: number;
  pageSize?: number;
}

/**
 * FindPassengersTab shows passengers' ride requests.
 */
export default function FindPassengersTab({
  user,
  supabase,
  openMessageModal,
  initialPage,
  pageSize,
}: Readonly<PassengersTabProps>) {
  return (
    <section>
      <PassengersSection
        user={user}
        supabase={supabase}
        openMessageModal={openMessageModal}
        initialPage={initialPage}
        pageSize={pageSize}
      />
    </section>
  );
}
