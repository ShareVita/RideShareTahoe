import type { Metadata } from 'next';
import { refresh } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/server';
import { formatDayLabel, tahoeDate } from '@/lib/dateFormat';
import { isApprovalToken } from '@/libs/newsletter/weekly';
import { primaryButton, secondaryButton } from '@/components/ui/buttonStyles';

export const metadata: Metadata = {
  title: 'Approve the weekly email | RideShareTahoe',
  robots: { index: false, follow: false },
  // The link carries the approval token, so never send it on to another site.
  referrer: 'no-referrer',
};

export const dynamic = 'force-dynamic';

/** Approves or cancels an issue that hasn't gone out. The token in the form is checked again here. */
async function setApproval(formData: FormData) {
  'use server';
  const issueDate = String(formData.get('issue') ?? '');
  if (!isApprovalToken(issueDate, String(formData.get('token') ?? ''))) return;
  if (issueDate < tahoeDate()) return;
  const { error } = await createAdminClient()
    .from('newsletter_issues')
    .update({ approved_at: formData.get('approve') === 'yes' ? new Date().toISOString() : null })
    .eq('issue_date', issueDate)
    .is('sent_at', null);
  if (error) throw error;
  refresh();
}

/**
 * Where the button in Wednesday's preview email lands. Opening the link changes
 * nothing, because mail apps open links to scan them; only the button approves.
 */
export default async function ApproveNewsletterPage({
  searchParams,
}: {
  searchParams: Promise<{ issue?: string | string[]; token?: string | string[] }>;
}) {
  const params = await searchParams;
  const issueDate = typeof params.issue === 'string' ? params.issue : '';
  const token = typeof params.token === 'string' ? params.token : '';
  const valid = isApprovalToken(issueDate, token);

  const { data: issue, error } = valid
    ? await createAdminClient()
        .from('newsletter_issues')
        .select('approved_at, sent_at')
        .eq('issue_date', issueDate)
        .maybeSingle()
    : { data: null, error: null };
  if (error) throw error;

  const day = formatDayLabel(issueDate);
  const form = (approve: boolean, label: string, style: string) => (
    <form action={setApproval}>
      <input type="hidden" name="issue" value={issueDate} />
      <input type="hidden" name="token" value={token} />
      <input type="hidden" name="approve" value={approve ? 'yes' : 'no'} />
      <button type="submit" className={style}>
        {label}
      </button>
    </form>
  );

  let body;
  if (!valid || !issue) {
    body = (
      <p>
        This link isn’t working. Open it from the most recent preview email, or reply to that email
        and we’ll sort it out.
      </p>
    );
  } else if (issue.sent_at) {
    body = <p>The {day} email has already gone out to members.</p>;
  } else if (issueDate < tahoeDate()) {
    body = <p>The {day} email wasn’t sent. Next Wednesday’s preview starts a new one.</p>;
  } else if (issue.approved_at) {
    body = (
      <>
        <p className="mb-2 font-semibold" role="status">
          Approved.
        </p>
        <p className="mb-6">
          It goes to members around 3 pm Pacific on {day}. Snow, roads and rides refresh when it
          sends. Changed your mind? Cancel it and nothing goes out this week.
        </p>
        {form(false, 'Cancel this week’s email', secondaryButton)}
      </>
    );
  } else {
    body = (
      <>
        <p className="mb-6">
          The {day} email goes to members around 3 pm Pacific, with the snow, roads and rides
          refreshed when it sends. If you don’t approve it, nothing goes out this week.
        </p>
        {form(true, 'Approve Thursday’s email', primaryButton)}
      </>
    );
  }

  return (
    <section className="mx-auto max-w-lg px-6 py-16" aria-label="Weekly email approval">
      <h1 className="mb-4 text-2xl font-bold">Weekly email</h1>
      {body}
    </section>
  );
}
