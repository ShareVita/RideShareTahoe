import { NextRequest, NextResponse } from 'next/server';
import { rejectUnauthorizedCron } from '@/libs/cronAuth';
import { sendNewsletterPreview } from '@/libs/newsletter/weekly';

/** Wednesday afternoon: emails Kaia Thursday's newsletter to approve. */
export async function GET(request: NextRequest) {
  const rejection = rejectUnauthorizedCron(request);
  if (rejection) return rejection;
  if (process.env.NEWSLETTER_ENABLED !== 'true') {
    return NextResponse.json({ error: 'The newsletter is turned off' }, { status: 503 });
  }

  try {
    const result = await sendNewsletterPreview();
    console.log('Newsletter preview:', result);
    return NextResponse.json(result);
  } catch (error) {
    console.error('Newsletter preview failed:', error);
    return NextResponse.json({ error: 'Newsletter preview failed' }, { status: 500 });
  }
}
