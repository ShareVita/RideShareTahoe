'use client';

import { useEffect, useState } from 'react';
import BlockModal from '@/components/BlockModal';

interface BlockedMember {
  id: string;
  name: string;
}

/**
 * Lists the members the current user blocked, each with an Unblock button.
 * Renders nothing until there is someone to show.
 */
export default function BlockedMembers() {
  const [members, setMembers] = useState<BlockedMember[]>([]);
  const [unblocking, setUnblocking] = useState<BlockedMember | null>(null);

  useEffect(() => {
    fetch('/api/users/block')
      .then((response) => (response.ok ? response.json() : { blocked: [] }))
      .then((data: { blocked?: BlockedMember[] }) => setMembers(data.blocked ?? []))
      .catch((error) => console.error('Error loading blocked members:', error));
  }, []);

  if (members.length === 0) return null;

  return (
    <section className="rounded-3xl bg-white dark:bg-slate-900 p-6 shadow-xl shadow-blue-100/70 dark:shadow-none border border-white/20 dark:border-slate-800">
      <h3 className="text-xl font-semibold text-gray-900 dark:text-white">Blocked members</h3>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
        You and these members can&apos;t see each other&apos;s profiles or rides, or message each
        other.
      </p>
      <ul className="mt-4 divide-y divide-gray-100 dark:divide-slate-800">
        {members.map((member) => (
          <li key={member.id} className="flex items-center justify-between gap-3 py-2">
            <span className="text-gray-900 dark:text-gray-100">{member.name}</span>
            <button
              type="button"
              onClick={() => setUnblocking(member)}
              className="min-h-11 rounded-lg border border-gray-300 dark:border-slate-600 px-4 text-sm font-medium text-gray-800 dark:text-gray-100 hover:bg-gray-50 dark:hover:bg-slate-800 transition-colors"
            >
              Unblock
            </button>
          </li>
        ))}
      </ul>
      {unblocking && (
        <BlockModal
          isOpen
          onClose={() => setUnblocking(null)}
          targetUserId={unblocking.id}
          targetUserName={unblocking.name}
          isCurrentlyBlocked
          onBlockStateChanged={() =>
            setMembers((current) => current.filter((member) => member.id !== unblocking.id))
          }
        />
      )}
    </section>
  );
}
