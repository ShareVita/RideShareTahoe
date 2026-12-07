'use client';

import { use, useState } from 'react';
import LEGAL from '@/lib/legal';

type Status = 'ready' | 'saving' | 'done' | 'invalid' | 'error';

export default function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  const { token } = use(searchParams);
  const linkToken = typeof token === 'string' ? token : '';
  const [status, setStatus] = useState<Status>('ready');

  const unsubscribe = async () => {
    setStatus('saving');
    try {
      const response = await fetch(
        `/api/email/unsubscribe?token=${encodeURIComponent(linkToken)}`,
        { method: 'POST' }
      );
      // 400 means the link itself is bad, so trying again cannot help.
      setStatus(response.ok ? 'done' : response.status === 400 ? 'invalid' : 'error');
    } catch {
      setStatus('error');
    }
  };

  const support = (
    <a
      href={`mailto:${LEGAL.contact.support}?subject=Unsubscribe`}
      className="font-semibold text-blue-700 underline underline-offset-2"
    >
      {LEGAL.contact.support}
    </a>
  );

  return (
    <section className="mx-auto max-w-lg px-6 py-16" aria-label="Email preferences">
      <h1 className="text-2xl font-bold mb-4">Email preferences</h1>
      {status === 'done' ? (
        <div role="status">
          <p className="mb-3 font-semibold">You’re unsubscribed.</p>
          <p>
            We won’t send you community updates or other promotional emails. You’ll still get emails
            about your account, trips and messages.
          </p>
        </div>
      ) : !linkToken || status === 'invalid' ? (
        <div role={status === 'invalid' ? 'alert' : undefined}>
          <p className="mb-4">
            {linkToken
              ? 'This unsubscribe link isn’t working. It may have been cut off when it was copied.'
              : 'To stop promotional emails, use the Unsubscribe link at the bottom of any RideShareTahoe email. It works without signing in.'}
          </p>
          <p>
            {linkToken
              ? 'Open the link from a recent RideShareTahoe email, or email '
              : 'Or email '}
            {support} and we’ll turn them off for you.
          </p>
        </div>
      ) : (
        <>
          <p className="mb-6">
            Stop receiving RideShareTahoe community updates and promotional emails. You’ll still
            receive account, trip and message notifications.
          </p>
          {status === 'error' && (
            <p role="alert" className="mb-4 text-red-600">
              We couldn’t save your choice just now. Please try again in a few minutes.
            </p>
          )}
          <button
            onClick={unsubscribe}
            disabled={status === 'saving'}
            className="rounded-lg bg-blue-600 px-5 py-3 font-semibold text-white hover:bg-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50"
          >
            {status === 'saving' ? 'Saving…' : 'Unsubscribe from promotional emails'}
          </button>
        </>
      )}
    </section>
  );
}
