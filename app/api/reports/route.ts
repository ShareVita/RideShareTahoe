import { NextRequest, NextResponse } from 'next/server';
import config from '@/config';
import { getAuthenticatedUser, createUnauthorizedResponse } from '@/lib/supabase/auth';
import { createAdminClient } from '@/lib/supabase/server';
import { getAppUrl } from '@/libs/email/helpers';
import { checkSupabaseRateLimit } from '@/libs/rateLimit';
import { REPORT_DETAILS_MAX_LENGTH, REPORT_REASONS, type ReportReason } from '@/libs/reports';
import { sendEmail } from '@/libs/resend';
import { isValidUUID } from '@/libs/validation';

const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (character) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!
  );

// The repo is public, so personal inboxes live in REPORT_ALERT_EMAILS (comma-separated), not here.
const reportAlertRecipients = () => {
  const configured = (process.env.REPORT_ALERT_EMAILS ?? '')
    .split(',')
    .map((email) => email.trim())
    .filter(Boolean);
  return configured.length > 0 ? configured : [config.resend.supportEmail];
};

const fullName = (profile?: { first_name: string | null; last_name: string | null } | null) =>
  `${profile?.first_name ?? ''} ${profile?.last_name ?? ''}`.trim() || 'A member';

/**
 * Files a report about another member and emails it to REPORT_ALERT_EMAILS (default: the support
 * inbox). The report saves even when the email fails.
 * Rate limited to 5 reports per hour per member, which also protects the daily email quota.
 * POST /api/reports
 * Body: { reported_id: UUID, reason: ReportReason, details?: string }
 */
export async function POST(request: NextRequest) {
  try {
    const { user, authError, supabase } = await getAuthenticatedUser(request);

    if (authError || !user) {
      return createUnauthorizedResponse(authError);
    }

    const { reported_id, reason, details } = await request.json();

    if (typeof reported_id !== 'string' || !isValidUUID(reported_id)) {
      return NextResponse.json({ error: 'Invalid member' }, { status: 400 });
    }
    if (reported_id === user.id) {
      return NextResponse.json({ error: 'You cannot report yourself' }, { status: 400 });
    }
    if (typeof reason !== 'string' || !Object.hasOwn(REPORT_REASONS, reason)) {
      return NextResponse.json({ error: 'Please select a reason' }, { status: 400 });
    }
    const trimmedDetails = typeof details === 'string' ? details.trim() : '';
    if (trimmedDetails.length > REPORT_DETAILS_MAX_LENGTH) {
      return NextResponse.json(
        { error: `Details must be ${REPORT_DETAILS_MAX_LENGTH} characters or fewer` },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const rateLimitCheck = await checkSupabaseRateLimit(admin, user.id, 'user-report', {
      maxRequests: 5,
      windowSeconds: 3600,
      message: 'Too many reports. Please try again later.',
    });
    if (!rateLimitCheck.success) {
      return NextResponse.json(
        { error: rateLimitCheck.error?.message || 'Rate limit exceeded' },
        {
          status: 429,
          headers: { 'Retry-After': String(rateLimitCheck.error?.retryAfter || 3600) },
        }
      );
    }

    // The admin client reads names, since a block hides the reported member's profile.
    const { data: profiles, error: profilesError } = await admin
      .from('profiles')
      .select('id, first_name, last_name')
      .in('id', [user.id, reported_id]);
    if (profilesError) throw profilesError;
    const reportedProfile = profiles?.find((profile) => profile.id === reported_id);
    if (!reportedProfile) {
      return NextResponse.json({ error: 'Member not found' }, { status: 404 });
    }

    // The member's own client, so row-level security still checks who is reporting.
    const { data: report, error: insertError } = await supabase
      .from('reports')
      .insert({
        reporter_id: user.id,
        reported_id,
        reason,
        details: trimmedDetails || null,
      })
      .select('id')
      .single();
    if (insertError) throw insertError;

    const reporterName = fullName(profiles?.find((profile) => profile.id === user.id));
    const reportedName = fullName(reportedProfile);
    const reasonLabel = REPORT_REASONS[reason as ReportReason];
    const appUrl = getAppUrl();
    const reportedUrl = `${appUrl}/profile/${reported_id}`;
    const reporterUrl = `${appUrl}/profile/${user.id}`;
    const detailsText = trimmedDetails || 'None given';

    try {
      await sendEmail({
        to: reportAlertRecipients(),
        replyTo: user.email,
        subject: `New report about ${reportedName}`,
        text: [
          `${reporterName} reported ${reportedName}.`,
          '',
          `Reason: ${reasonLabel}`,
          `Details: ${detailsText}`,
          '',
          `${reportedName}'s profile: ${reportedUrl}`,
          `${reporterName}'s profile: ${reporterUrl}`,
          '',
          `Reply to this email to write to ${reporterName}. ${reportedName} is not told who reported them.`,
          `Report ID: ${report.id}`,
        ].join('\n'),
        html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif; font-size: 15px; line-height: 1.5; color: #111827; max-width: 560px;">
  <p><strong>${escapeHtml(reporterName)}</strong> reported <strong>${escapeHtml(reportedName)}</strong>.</p>
  <p>Reason: ${escapeHtml(reasonLabel)}</p>
  <p style="white-space: pre-wrap;">Details: ${escapeHtml(detailsText)}</p>
  <p><a href="${reportedUrl}">${escapeHtml(reportedName)}'s profile</a><br><a href="${reporterUrl}">${escapeHtml(reporterName)}'s profile</a></p>
  <p style="color: #6b7280; font-size: 13px;">Reply to this email to write to ${escapeHtml(reporterName)}. ${escapeHtml(reportedName)} is not told who reported them.<br>Report ID: ${report.id}</p>
</div>`,
      });
    } catch (emailError) {
      console.error('Report saved, but the alert email failed:', report.id, emailError);
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error: unknown) {
    console.error('Error filing report:', error);
    return NextResponse.json({ error: 'Failed to submit report' }, { status: 500 });
  }
}
