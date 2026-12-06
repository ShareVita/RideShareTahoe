/** @jest-environment node */
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database.types';
import { sendEmail as sendThroughResend } from '@/libs/resend';
import { processScheduledEmails } from './scheduler';

jest.mock('@/libs/resend', () => ({
  sendEmail: jest.fn().mockResolvedValue({ id: 'resend-test-id' }),
}));

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('Destructive integration fixtures require a disposable local Supabase');
}
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const DAY = 24 * 60 * 60 * 1000;
const email = `scheduled-${Date.now()}@example.test`;
let userId: string;

beforeAll(async () => {
  process.env.EMAIL_UNSUBSCRIBE_SECRET ??= 'local-integration-unsubscribe-secret-0123456789';
  const { data, error } = await admin.auth.admin.createUser({ email, email_confirm: true });
  if (error) throw error;
  userId = data.user.id;
  const { error: profileError } = await admin
    .from('profiles')
    .update({ first_name: 'Riley' })
    .eq('id', userId);
  if (profileError) throw profileError;
});

afterAll(async () => {
  if (userId) await admin.auth.admin.deleteUser(userId);
});

it('cancels emails that are days overdue instead of sending them, and greets the reader by name', async () => {
  const now = Date.now();
  const { data: rows, error } = await admin
    .from('scheduled_emails')
    .insert([
      // Due 3 days ago, as when sending was switched off: too late to be a "day 3" note.
      {
        user_id: userId,
        email_type: 'nurture_day3',
        run_after: new Date(now - 3 * DAY).toISOString(),
        payload: {},
      },
      // Due a day ago, as after one missed daily run: still sent.
      {
        user_id: userId,
        email_type: 'community_growth_day30',
        run_after: new Date(now - 1 * DAY).toISOString(),
        payload: {},
      },
    ])
    .select('id, email_type');
  if (error) throw error;

  await processScheduledEmails();

  const { data: after } = await admin
    .from('scheduled_emails')
    .select('email_type, status')
    .in(
      'id',
      rows!.map((row) => row.id)
    );
  expect(Object.fromEntries(after!.map((row) => [row.email_type, row.status]))).toEqual({
    nurture_day3: 'cancelled',
    community_growth_day30: 'sent',
  });

  const sentToUser = (sendThroughResend as jest.Mock).mock.calls
    .map(([options]) => options)
    .filter((options) => options.to === email);
  expect(sentToUser).toHaveLength(1);
  expect(sentToUser[0].html).toContain('Hey Riley!');
});
