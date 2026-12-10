import { Resend } from 'npm:resend@6.41.0';
import { Webhook } from 'npm:standardwebhooks@1.0.0';

const resend = new Resend(Deno.env.get('RESEND_API_KEY'));
// Supabase Auth signs every hook request with this secret ("v1,whsec_<base64>").
const hookSecret = (Deno.env.get('SEND_EMAIL_HOOK_SECRET') ?? '').replace('v1,whsec_', '');

const APP_NAME = 'RideShareTahoe';
const FROM_EMAIL = 'noreply@ridesharetahoe.com';

interface AuthEmailPayload {
  user: {
    email: string;
    user_metadata?: Record<string, string>;
  };
  email_data: {
    token: string;
    token_hash: string;
    redirect_to: string;
    email_action_type: string;
    site_url: string;
  };
}

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

Deno.serve(async (req: Request) => {
  const body = await req.text();

  let payload: AuthEmailPayload;
  try {
    // Only Supabase Auth holds the secret, so an unsigned or forged request
    // cannot make this function send sign-in emails. A missing secret also
    // fails here, so the function never sends without verification.
    payload = new Webhook(hookSecret).verify(
      body,
      Object.fromEntries(req.headers)
    ) as AuthEmailPayload;
  } catch (error) {
    console.error('Rejected auth email request:', (error as Error).message);
    return json({ error: { http_code: 401, message: 'Invalid signature' } }, 401);
  }

  const { user, email_data } = payload;

  // Link straight to the app's callback, which verifies token_hash with verifyOtp. Supabase's
  // /auth/v1/verify page instead returns a PKCE code that only the browser that asked for the
  // link can use, so links opened on another device, such as a phone, failed to sign in.
  // redirect_to is already checked against the Auth allow list and carries ?next=.
  const magicLink = new URL(email_data.redirect_to || email_data.site_url);
  magicLink.pathname = '/api/auth/callback';
  magicLink.searchParams.set('token_hash', email_data.token_hash);
  magicLink.searchParams.set('type', email_data.email_action_type);

  const { error } = await resend.emails.send({
    from: `${APP_NAME} <${FROM_EMAIL}>`,
    to: [user.email],
    subject: `Sign in to ${APP_NAME}`,
    html: `
      <div style="font-family: sans-serif; max-width: 480px; margin: 0 auto; padding: 32px;">
        <h2 style="color: #0f172a;">Sign in to ${APP_NAME}</h2>
        <p style="color: #475569;">Click the button below to securely sign in. This link expires in 1 hour.</p>
        <a href="${escapeHtml(magicLink.href)}"
           style="display: inline-block; margin: 24px 0; padding: 12px 24px; background: #10b981; color: #fff; border-radius: 8px; text-decoration: none; font-weight: 600;">
          Sign in to ${APP_NAME}
        </a>
        <p style="color: #94a3b8; font-size: 13px;">
          If you didn't request this, you can safely ignore this email.
        </p>
      </div>
    `,
  });

  if (error) {
    console.error('Resend error:', error);
    return json({ error: { http_code: 500, message: error.message } }, 500);
  }

  return json({}, 200);
});
