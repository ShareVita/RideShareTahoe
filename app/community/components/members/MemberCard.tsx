'use client';

import React from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useIsBlocked } from '@/hooks/useIsBlocked';
import SkiStyleChips from '@/components/SkiStyleChips';
import { hasSkiStyle, inCommon, type SkiBuddy } from '@/libs/community/skiStyle';

interface MemberCardProps {
  readonly buddy: SkiBuddy;
  // eslint-disable-next-line no-unused-vars
  readonly onSayHi: (buddy: SkiBuddy) => void;
}

export default function MemberCard({ buddy, onSayHi }: Readonly<MemberCardProps>) {
  const { isBlocked } = useIsBlocked(buddy.id);

  // Hide cards for blocked users (defense in depth - RLS should also filter these)
  if (isBlocked) {
    return null;
  }

  const name = `${buddy.first_name} ${buddy.last_name}`.trim();
  const shared = inCommon(buddy);

  return (
    <div className="flex h-full flex-col rounded-xl border border-gray-200 bg-white p-4 shadow-sm sm:p-5 dark:border-slate-700 dark:bg-slate-900">
      <Link
        href={`/profile/${buddy.id}`}
        className="flex min-h-11 items-center gap-3 rounded-lg hover:opacity-90"
      >
        {buddy.profile_photo_url ? (
          <Image
            src={buddy.profile_photo_url}
            alt=""
            width={48}
            height={48}
            className="h-12 w-12 shrink-0 rounded-full object-cover"
            unoptimized
          />
        ) : (
          <div
            aria-hidden="true"
            className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-sky-500 to-emerald-500 text-xl font-bold text-white"
          >
            {buddy.first_name[0]}
          </div>
        )}
        <div className="min-w-0">
          <h3 className="truncate text-base font-semibold text-gray-900 dark:text-slate-50">
            {name}
          </h3>
          <p className="truncate text-sm text-gray-600 dark:text-slate-400">
            {buddy.city}
            {buddy.state ? `, ${buddy.state}` : ''}
          </p>
        </div>
      </Link>

      {hasSkiStyle(buddy) ? (
        <SkiStyleChips style={buddy} className="mt-3" />
      ) : (
        <p className="mt-3 text-sm italic text-gray-500 dark:text-slate-400">
          No ski style added yet
        </p>
      )}

      {buddy.bio && (
        <p className="mt-3 line-clamp-2 text-sm text-gray-600 dark:text-slate-400">{buddy.bio}</p>
      )}

      {shared.length > 0 && (
        <p className="mt-3 text-sm text-emerald-700 dark:text-emerald-400">
          In common: {shared.join(', ')}
        </p>
      )}

      <div className="mt-auto flex gap-2 pt-4">
        <button
          type="button"
          onClick={() => onSayHi(buddy)}
          aria-label={`Say hi to ${buddy.first_name}`}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white hover:bg-blue-700"
        >
          Say hi
        </button>
        <Link
          href={`/profile/${buddy.id}`}
          aria-label={`View ${buddy.first_name}'s profile`}
          className="inline-flex min-h-11 flex-1 items-center justify-center rounded-lg border border-gray-300 px-4 text-sm font-semibold text-gray-800 hover:border-blue-500 dark:border-slate-600 dark:text-slate-100"
        >
          Profile
        </Link>
      </div>
    </div>
  );
}
