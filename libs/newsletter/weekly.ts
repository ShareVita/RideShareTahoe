import { createHash, timingSafeEqual } from 'node:crypto';
import type { CreateBatchEmailOptions } from 'resend';
import { createAdminClient } from '@/lib/supabase/server';
import { tahoeDate } from '@/lib/dateFormat';
import { getAppUrl } from '@/libs/email/helpers';
import { getUnsubscribeUrls, signEmailLink } from '@/libs/email/preferences';
import { fetchPublicUpcomingRides } from '@/libs/rides/publicRides';
import { sendBatch } from '@/libs/resend';
import { renderNewsletter, type NewsletterContent } from './render';
import { fetchChainControls } from './roads';
import { fetchResortSnow } from './snow';

type AdminClient = ReturnType<typeof createAdminClient>;

/** Replies go to the admin inbox, which forwards to Kaia. */
const FROM = 'Kaia at RideShareTahoe <admin@ridesharetahoe.com>';
/** Resend's batch limit. */
const BATCH_SIZE = 100;
const RIDE_DAYS = 10;
const PAGE_SIZE = 1000;

const addDays = (date: string, days: number) => {
  const day = new Date(`${date}T12:00:00Z`);
  day.setUTCDate(day.getUTCDate() + days);
  return day.toISOString().slice(0, 10);
};

/** The first Thursday after today in Tahoe: the issue a Wednesday preview is for. */
export function upcomingIssueDate(now = new Date()): string {
  const today = tahoeDate(now);
  const weekday = new Date(`${today}T12:00:00Z`).getUTCDay();
  return addDays(today, (4 - weekday + 7) % 7 || 7);
}

const approvalToken = (issueDate: string) => signEmailLink(`newsletter-approve:v1:${issueDate}`);

export function approvalUrl(issueDate: string): string {
  return `${getAppUrl()}/newsletter/approve?issue=${issueDate}&token=${approvalToken(issueDate)}`;
}

export function isApprovalToken(issueDate: string, token: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(issueDate)) return false;
  const expected = Buffer.from(approvalToken(issueDate));
  const actual = Buffer.from(token);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}

/** Snow, roads and rides as of `now`. Snow or roads are null when their source can't be read. */
export async function gatherNewsletterContent(
  supabase: AdminClient,
  issueDate: string,
  now = new Date()
): Promise<NewsletterContent> {
  const [snow, roads, upcoming] = await Promise.all([
    fetchResortSnow(now),
    fetchChainControls(),
    fetchPublicUpcomingRides(supabase, 200),
  ]);
  const lastDay = addDays(tahoeDate(now), RIDE_DAYS);
  const soon = upcoming.filter((ride) => ride.departureDate <= lastDay);
  return {
    issueDate,
    asOf: now,
    snow,
    roads,
    rides: soon.filter(
      (ride) => ride.postingType !== 'passenger' && (ride.seatsAvailable ?? 1) > 0
    ),
    ridersLooking: soon.filter((ride) => ride.postingType === 'passenger').length,
  };
}

/** Members who should get this issue and haven't yet, most recently signed in first. */
export async function loadRecipients(supabase: AdminClient, issueDate: string) {
  const recipients = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .rpc('newsletter_recipients', { p_issue_date: issueDate })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    recipients.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  // A send cut short, such as by Resend's daily limit, still reaches the active members.
  return recipients.sort((a, b) =>
    (b.last_sign_in_at ?? '').localeCompare(a.last_sign_in_at ?? '')
  );
}

function unsubscribeHeaders(oneClickUrl: string) {
  return {
    'List-Unsubscribe': `<${oneClickUrl}>`,
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
  };
}

/**
 * Wednesday: emails Kaia this Thursday's issue as it stands now, with a link
 * that approves it. Without her approval, Thursday sends nothing.
 */
export async function sendNewsletterPreview(now = new Date()) {
  const to = process.env.NEWSLETTER_PREVIEW_EMAIL?.trim();
  if (!to) throw new Error('NEWSLETTER_PREVIEW_EMAIL is not set');
  const supabase = createAdminClient();
  const issueDate = upcomingIssueDate(now);

  const { data: issue, error } = await supabase
    .from('newsletter_issues')
    .select('preview_sent_at')
    .eq('issue_date', issueDate)
    .maybeSingle();
  if (error) throw error;
  if (issue?.preview_sent_at) return { issueDate, previewSent: false };

  const [content, recipients] = await Promise.all([
    gatherNewsletterContent(supabase, issueDate, now),
    loadRecipients(supabase, issueDate),
  ]);
  const appUrl = getAppUrl();
  const email = renderNewsletter(
    content,
    { firstName: null, unsubscribeUrl: `${appUrl}/unsubscribe` },
    appUrl,
    { approveUrl: approvalUrl(issueDate), recipientCount: recipients.length }
  );
  await sendBatch(
    [{ from: FROM, to, subject: `Preview: ${email.subject}`, html: email.html, text: email.text }],
    `newsletter-preview/${issueDate}`
  );

  const { error: saveError } = await supabase
    .from('newsletter_issues')
    .upsert({ issue_date: issueDate, preview_sent_at: now.toISOString() });
  if (saveError) throw saveError;
  return { issueDate, previewSent: true, recipients: recipients.length };
}

export interface NewsletterSendResult {
  issueDate: string;
  status: 'not_approved' | 'already_sent' | 'sent' | 'stopped';
  sent: number;
  failed: number;
  error?: string;
}

/**
 * Thursday: sends today's issue to every member who should get it, if Kaia
 * approved it. Each member's copy is logged in email_events before it is
 * sent, so a second run skips them; a batch Resend refuses is logged as
 * failed and stops the run, and running again retries those members.
 */
export async function sendWeeklyNewsletter(now = new Date()): Promise<NewsletterSendResult> {
  const supabase = createAdminClient();
  const issueDate = tahoeDate(now);
  const result: NewsletterSendResult = { issueDate, status: 'sent', sent: 0, failed: 0 };

  const { data: issue, error } = await supabase
    .from('newsletter_issues')
    .select('approved_at, sent_at')
    .eq('issue_date', issueDate)
    .maybeSingle();
  if (error) throw error;
  if (!issue?.approved_at) return { ...result, status: 'not_approved' };
  if (issue.sent_at) return { ...result, status: 'already_sent' };

  const [content, recipients] = await Promise.all([
    gatherNewsletterContent(supabase, issueDate, now),
    loadRecipients(supabase, issueDate),
  ]);
  const appUrl = getAppUrl();

  for (let start = 0; start < recipients.length; start += BATCH_SIZE) {
    const batch = recipients.slice(start, start + BATCH_SIZE);
    const emails: CreateBatchEmailOptions[] = batch.map((member) => {
      const unsubscribe = getUnsubscribeUrls(member.id);
      const email = renderNewsletter(
        content,
        { firstName: member.first_name, unsubscribeUrl: unsubscribe.page },
        appUrl
      );
      return {
        from: FROM,
        to: member.email,
        subject: email.subject,
        html: email.html,
        text: email.text,
        headers: unsubscribeHeaders(unsubscribe.oneClick),
      };
    });
    const events = batch.map((member, index) => ({
      user_id: member.id,
      email_type: 'weekly_newsletter',
      to_email: member.email,
      subject: emails[index].subject,
      payload: { issueDate },
    }));

    const { data: logged, error: logError } = await supabase
      .from('email_events')
      .insert(events.map((event) => ({ ...event, status: 'queued' })))
      .select('id, user_id');
    if (logError) throw logError;
    const eventIds = new Map(logged.map((event) => [event.user_id, event.id]));

    // The same members always get the same key, so a retry Resend already sent returns its first answer.
    const key = createHash('sha256')
      .update(batch.map((member) => member.id).join(','))
      .digest('base64url');
    let outcome: { ids: (string | null)[]; rejected: Map<number, string> };
    try {
      outcome = await sendBatch(emails, `weekly-newsletter/${issueDate}/${key}`);
    } catch (sendError) {
      const message = sendError instanceof Error ? sendError.message : String(sendError);
      await supabase
        .from('email_events')
        .update({ status: 'failed', error: message })
        .in('id', [...eventIds.values()]);
      return { ...result, status: 'stopped', failed: result.failed + batch.length, error: message };
    }

    const { error: updateError } = await supabase.from('email_events').upsert(
      events.map((event, index) => ({
        ...event,
        id: eventIds.get(event.user_id),
        status: outcome.ids[index] ? 'sent' : 'failed',
        external_message_id: outcome.ids[index],
        error: outcome.rejected.get(index) ?? null,
      }))
    );
    if (updateError) console.error('Newsletter sent but not logged:', updateError);
    result.sent += outcome.ids.filter(Boolean).length;
    result.failed += outcome.rejected.size;
  }

  const { error: saveError } = await supabase
    .from('newsletter_issues')
    .update({ sent_at: new Date().toISOString() })
    .eq('issue_date', issueDate);
  if (saveError) throw saveError;
  return result;
}
