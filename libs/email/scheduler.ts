import { createAdminClient } from '@/lib/supabase/server';
import { sendEmail, EmailType } from './sendEmail';
import { EmailPayload } from './templates';

export interface ScheduledEmail {
  id: number;
  user_id: string;
  email_type: string;
  run_after: string;
  payload: EmailPayload;
  picked_at: string | null;
  status: 'pending' | 'sent' | 'cancelled';
  created_at: string;
}

/**
 * How late a scheduled email may still go out. Later than this, the moment it
 * was written for has passed (a "3 days after you joined" note sent months
 * later, after sending was switched off), so it is cancelled instead.
 */
export const MAX_SCHEDULED_EMAIL_LATENESS_MS = 2 * 24 * 60 * 60 * 1000;

/**
 * Process scheduled emails that are due to be sent
 */
export async function processScheduledEmails(): Promise<{
  processed: number;
  expired: number;
  errors: Array<{ id: number; error: string }>;
}> {
  const supabase = createAdminClient();
  const errors: Array<{ id: number; error: string }> = [];
  let processed = 0;

  try {
    // Check if the scheduled_emails table exists
    const { error: tableCheckError } = await supabase
      .from('scheduled_emails')
      .select('id')
      .limit(1);

    if (tableCheckError?.message.includes('Could not find the table')) {
      console.log('Scheduled emails table does not exist yet. Skipping processing.');
      return { processed: 0, expired: 0, errors: [] };
    }

    const { count: expired, error: expireError } = await supabase
      .from('scheduled_emails')
      .update({ status: 'cancelled' }, { count: 'exact' })
      .eq('status', 'pending')
      .is('picked_at', null)
      .lt('run_after', new Date(Date.now() - MAX_SCHEDULED_EMAIL_LATENESS_MS).toISOString());
    if (expireError) {
      throw new Error(`Failed to cancel overdue scheduled emails: ${expireError.message}`);
    }

    // Get due scheduled emails that haven't been picked up yet
    const { data: scheduledEmails, error: fetchError } = await supabase
      .from('scheduled_emails')
      .select('*')
      .lte('run_after', new Date().toISOString())
      .is('picked_at', null)
      .eq('status', 'pending')
      .order('run_after', { ascending: true })
      .limit(100); // Process in batches

    if (fetchError) {
      throw new Error(`Failed to fetch scheduled emails: ${fetchError.message}`);
    }

    if (!scheduledEmails || scheduledEmails.length === 0) {
      console.log('No scheduled emails to process');
      return { processed: 0, expired: expired ?? 0, errors: [] };
    }

    console.log(`Processing ${scheduledEmails.length} scheduled emails`);

    // Process each scheduled email
    for (const scheduledEmail of scheduledEmails) {
      let accepted = false;
      try {
        // Mark as picked up to prevent duplicate processing
        const { data: claimed, error: pickupError } = await supabase
          .from('scheduled_emails')
          .update({ picked_at: new Date().toISOString() })
          .eq('id', scheduledEmail.id)
          .eq('status', 'pending')
          .is('picked_at', null)
          .select('id')
          .maybeSingle();

        if (pickupError) {
          console.error(`Failed to mark email ${scheduledEmail.id} as picked up:`, pickupError);
          errors.push({ id: scheduledEmail.id, error: pickupError.message });
          continue;
        }
        if (!claimed) continue;

        // Get user email from user_private_info (parallel queries for efficiency)
        const [{ data: profile }, { data: privateInfo }] = await Promise.all([
          supabase.from('profiles').select('first_name').eq('id', scheduledEmail.user_id).single(),
          supabase
            .from('user_private_info')
            .select('email')
            .eq('id', scheduledEmail.user_id)
            .single(),
        ]);

        if (!profile || !privateInfo?.email) {
          throw new Error('User not found or missing email');
        }

        const user = { first_name: profile.first_name, email: privateInfo.email };

        // Send the email
        const event = await sendEmail({
          userId: scheduledEmail.user_id,
          to: user.email,
          emailType: scheduledEmail.email_type as EmailType,
          // The templates greet {{userName}}; signup schedules these with an empty payload.
          payload: {
            userName: user.first_name || 'there',
            ...(scheduledEmail.payload as EmailPayload),
          },
        });
        accepted = true;

        const { error: completionError } = await supabase
          .from('scheduled_emails')
          .update({ status: event.status === 'skipped' ? 'cancelled' : 'sent' })
          .eq('id', scheduledEmail.id);
        if (completionError) throw new Error(completionError.message);

        processed++;
        console.log(
          `Successfully processed scheduled email ${scheduledEmail.id} (${scheduledEmail.email_type})`
        );
      } catch (error) {
        // Do not retry a provider-accepted send after a completion-write failure.
        // Manual reconciliation: inspect email_events.external_message_id and
        // Resend's delivery record. Mark this schedule sent if accepted (cancelled
        // for an opt-out). Clear picked_at only after confirming no send occurred.
        // A hard-crashed claim also needs this check; elapsed time alone is unsafe.
        if (!accepted) {
          const { error: releaseError } = await supabase
            .from('scheduled_emails')
            .update({ picked_at: null })
            .eq('id', scheduledEmail.id)
            .eq('status', 'pending');
          if (releaseError)
            errors.push({
              id: scheduledEmail.id,
              error: `Failed to release claim: ${releaseError.message}`,
            });
        }
        console.error(`Error processing scheduled email ${scheduledEmail.id}:`, error);
        errors.push({
          id: scheduledEmail.id,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return { processed, expired: expired ?? 0, errors };
  } catch (error) {
    console.error('Error in processScheduledEmails:', error);
    throw error;
  }
}

/**
 * Schedule a meeting reminder email
 */
export async function scheduleMeetingReminder({
  userId,
  meetingId,
  meetingTitle,
  startsAt,
  payload = {},
}: {
  userId: string;
  meetingId: string;
  meetingTitle: string;
  startsAt: Date;
  payload?: EmailPayload;
}): Promise<void> {
  const reminderTime = new Date(startsAt);
  reminderTime.setDate(reminderTime.getDate() - 1); // 1 day before

  const supabase = createAdminClient();
  const { error } = await supabase.from('scheduled_emails').insert({
    user_id: userId,
    email_type: 'meeting_reminder',
    run_after: reminderTime.toISOString(),
    payload: {
      meetingId,
      meetingTitle,
      startsAt: startsAt.toISOString(),
      ...payload,
    },
  });

  if (error) {
    throw new Error(`Failed to schedule meeting reminder: ${error.message}`);
  }

  console.log(`Meeting reminder scheduled for user ${userId} at ${reminderTime.toISOString()}`);
}

/**
 * Schedule nurture email for 3 days after signup
 */
export async function scheduleNurtureEmail(userId: string): Promise<void> {
  const nurtureTime = new Date();
  nurtureTime.setDate(nurtureTime.getDate() + 3);

  const supabase = createAdminClient();
  const { error } = await supabase.from('scheduled_emails').insert({
    user_id: userId,
    email_type: 'nurture_day3',
    run_after: nurtureTime.toISOString(),
    payload: {},
  });

  if (error) {
    throw new Error(`Failed to schedule nurture email: ${error.message}`);
  }

  console.log(`Nurture email scheduled for user ${userId} at ${nurtureTime.toISOString()}`);
}

/**
 * Schedule community growth email for 30 days after signup
 */
export async function scheduleCommunityGrowthEmail(userId: string): Promise<void> {
  const growthEmailTime = new Date();
  growthEmailTime.setDate(growthEmailTime.getDate() + 30);

  const supabase = createAdminClient();
  const { error } = await supabase.from('scheduled_emails').insert({
    user_id: userId,
    email_type: 'community_growth_day30',
    run_after: growthEmailTime.toISOString(),
    payload: {},
  });

  if (error) {
    throw new Error(`Failed to schedule community growth email: ${error.message}`);
  }

  console.log(
    `Community growth email scheduled for user ${userId} at ${growthEmailTime.toISOString()}`
  );
}

/**
 * Get scheduled emails for a user
 */
export async function getUserScheduledEmails(userId: string): Promise<ScheduledEmail[]> {
  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from('scheduled_emails')
    .select('*')
    .eq('user_id', userId)
    .order('run_after', { ascending: true });

  if (error) {
    throw new Error(`Failed to get scheduled emails: ${error.message}`);
  }

  return (data || []) as ScheduledEmail[];
}

/**
 * Cancel scheduled emails for a user
 */
export async function cancelUserScheduledEmails(userId: string, emailType?: string): Promise<void> {
  const supabase = createAdminClient();

  let query = supabase.from('scheduled_emails').delete().eq('user_id', userId);

  if (emailType) {
    query = query.eq('email_type', emailType);
  }

  const { error } = await query;

  if (error) {
    throw new Error(`Failed to cancel scheduled emails: ${error.message}`);
  }

  console.log(`Cancelled scheduled emails for user ${userId}${emailType ? ` (${emailType})` : ''}`);
}
