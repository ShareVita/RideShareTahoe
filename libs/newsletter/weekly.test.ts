/** @jest-environment node */
import { approvalUrl, isApprovalToken, upcomingIssueDate } from './weekly';

jest.mock('@/lib/supabase/server', () => ({ createAdminClient: jest.fn() }));
jest.mock('@/libs/resend', () => ({ sendBatch: jest.fn() }));

describe('weekly newsletter schedule and approval', () => {
  const original = process.env.EMAIL_UNSUBSCRIBE_SECRET;
  beforeAll(() => {
    process.env.EMAIL_UNSUBSCRIBE_SECRET = 'a-local-test-secret-that-is-long-enough';
  });
  afterAll(() => {
    process.env.EMAIL_UNSUBSCRIBE_SECRET = original;
  });

  it('previews the coming Thursday, using the Tahoe date rather than UTC', () => {
    // 3 pm Wednesday in Tahoe.
    expect(upcomingIssueDate(new Date('2026-12-09T23:00:00Z'))).toBe('2026-12-10');
    // 5 pm Wednesday in Tahoe, already Thursday in UTC.
    expect(upcomingIssueDate(new Date('2026-12-10T01:00:00Z'))).toBe('2026-12-10');
    // On a Thursday, the next issue is a week out.
    expect(upcomingIssueDate(new Date('2026-12-10T23:00:00Z'))).toBe('2026-12-17');
  });

  it('accepts an approval link only for the issue it was made for', () => {
    const token = new URL(approvalUrl('2026-12-10')).searchParams.get('token')!;
    expect(isApprovalToken('2026-12-10', token)).toBe(true);
    expect(isApprovalToken('2026-12-17', token)).toBe(false);
    expect(isApprovalToken('2026-12-10', `${token}x`)).toBe(false);
    expect(isApprovalToken('2026-12-10', '')).toBe(false);
  });
});
