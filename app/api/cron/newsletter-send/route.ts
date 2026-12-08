import { NextRequest, NextResponse } from 'next/server';
import { rejectUnauthorizedCron } from '@/libs/cronAuth';
import { sendWeeklyNewsletter } from '@/libs/newsletter/weekly';

// About a dozen batches of 100; well inside this, but a slow Resend shouldn't cut it short.
export const maxDuration = 300;

/** Thursday afternoon: sends the newsletter, if Kaia approved Wednesday's preview. */
export async function GET(request: NextRequest) {
  const rejection = rejectUnauthorizedCron(request);
  if (rejection) return rejection;
  if (process.env.NEWSLETTER_ENABLED !== 'true') {
    return NextResponse.json({ error: 'The newsletter is turned off' }, { status: 503 });
  }

  try {
    const result = await sendWeeklyNewsletter();
    console.log('Weekly newsletter:', result);
    return NextResponse.json(result, { status: result.status === 'stopped' ? 502 : 200 });
  } catch (error) {
    console.error('Weekly newsletter failed:', error);
    return NextResponse.json({ error: 'Weekly newsletter failed' }, { status: 500 });
  }
}
