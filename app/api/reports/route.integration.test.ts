/** @jest-environment node */
import { createClient } from '@supabase/supabase-js';
import { NextRequest } from 'next/server';
import type { Database } from '@/types/database.types';
import { sendEmail } from '@/libs/resend';
import { POST } from './route';

// Requests carry a Bearer token, so the cookie store is empty.
jest.mock('next/headers', () => ({
  cookies: async () => ({ getAll: () => [], set: () => {} }),
}));
// No real email leaves a test.
jest.mock('@/libs/resend', () => ({ sendEmail: jest.fn().mockResolvedValue({ id: 'test' }) }));
const mockedSendEmail = sendEmail as jest.Mock;

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
if (!['localhost', '127.0.0.1'].includes(new URL(url).hostname)) {
  throw new Error('Destructive integration fixtures require a disposable local Supabase');
}
const admin = createClient<Database>(url, process.env.SUPABASE_SERVICE_ROLE_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
});

const password = 'LocalIntegrationPassword123!';
const users: Record<'reporter' | 'reported', { id: string; email: string; token: string }> =
  {} as never;

async function createUser(label: keyof typeof users, firstName: string) {
  const email = `report-${label}-${Date.now()}@example.test`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (error) throw error;
  await admin
    .from('profiles')
    .update({ first_name: firstName, last_name: 'Tester' })
    .eq('id', data.user.id);
  // A separate client, so the admin client keeps its service role.
  const member = createClient<Database>(url, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: session, error: signInError } = await member.auth.signInWithPassword({
    email,
    password,
  });
  if (signInError) throw signInError;
  users[label] = { id: data.user.id, email, token: session.session!.access_token };
}

const report = (body: Record<string, unknown>) =>
  POST(
    new NextRequest('http://localhost/api/reports', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${users.reporter.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    })
  );

const reportsFiled = async () => {
  const { count } = await admin
    .from('reports')
    .select('id', { count: 'exact', head: true })
    .eq('reporter_id', users.reporter.id);
  return count;
};

describe('POST /api/reports', () => {
  beforeAll(async () => {
    await createUser('reporter', 'Riley');
    // A name with markup, to check the alert escapes what members type.
    await createUser('reported', 'Dana <b>');
  });

  beforeEach(() => mockedSendEmail.mockClear());

  afterAll(async () => {
    await Promise.all(Object.values(users).map(({ id }) => admin.auth.admin.deleteUser(id)));
  });

  it('saves the report and emails it to the support inbox', async () => {
    const response = await report({
      reported_id: users.reported.id,
      reason: 'harassment',
      details: 'Kept messaging after I said no <script>',
    });

    expect(response.status).toBe(201);
    const { data: saved } = await admin
      .from('reports')
      .select('reason, details, status')
      .eq('reporter_id', users.reporter.id)
      .single();
    expect(saved).toEqual({
      reason: 'harassment',
      details: 'Kept messaging after I said no <script>',
      status: 'pending',
    });

    expect(mockedSendEmail).toHaveBeenCalledTimes(1);
    const email = mockedSendEmail.mock.calls[0][0];
    expect(email.to).toEqual(['support@ridesharetahoe.com']);
    expect(email.replyTo).toBe(users.reporter.email);
    expect(email.subject).toBe('New report about Dana <b> Tester');
    expect(email.text).toContain('Reason: Harassment or Bullying');
    expect(email.text).toContain(`/profile/${users.reported.id}`);
    expect(email.html).toContain('Dana &lt;b&gt; Tester');
    expect(email.html).toContain('said no &lt;script&gt;');
    expect(email.html).not.toContain('<script>');
  });

  it('sends the alert to every inbox in REPORT_ALERT_EMAILS instead of support', async () => {
    process.env.REPORT_ALERT_EMAILS = ' owner@example.test, team@example.test ,';
    try {
      const response = await report({ reported_id: users.reported.id, reason: 'safety' });
      expect(response.status).toBe(201);
      expect(mockedSendEmail.mock.calls[0][0].to).toEqual([
        'owner@example.test',
        'team@example.test',
      ]);
    } finally {
      delete process.env.REPORT_ALERT_EMAILS;
    }
  });

  it('keeps the report when the email fails', async () => {
    mockedSendEmail.mockRejectedValueOnce(new Error('daily_quota_exceeded'));
    const before = await reportsFiled();

    const response = await report({ reported_id: users.reported.id, reason: 'spam' });

    expect(response.status).toBe(201);
    expect(await reportsFiled()).toBe(before! + 1);
  });

  it('refuses unknown reasons and self-reports without saving or emailing', async () => {
    const before = await reportsFiled();

    expect((await report({ reported_id: users.reported.id, reason: 'boring' })).status).toBe(400);
    expect((await report({ reported_id: users.reporter.id, reason: 'spam' })).status).toBe(400);

    expect(await reportsFiled()).toBe(before);
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });
});
