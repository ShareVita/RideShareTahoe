# Testing RideShareTahoe

There are three levels of testing: unit tests that run anywhere, integration tests that run against a local Supabase, and a manual run through the app with two accounts. CI runs the first two on every pull request.

## Unit tests

```bash
npm run test
```

Jest runs every `*.test.ts(x)` file except `*.integration.test.ts`. No database or network is needed.

## Integration tests

These run against the real database schema, row-level security and triggers in a local Supabase. Each suite creates its own throwaway members, so it needs no existing accounts.

1. Start local Supabase: `task services:start` (or `npx supabase start`).
2. Put the local keys in `.env.test.local`. Next.js doesn't load `.env.local` when tests run, so tests read this file instead:

   ```bash
   npx supabase status -o env
   ```

   Copy `API_URL` into `NEXT_PUBLIC_SUPABASE_URL`, `PUBLISHABLE_KEY` (or `ANON_KEY`) into `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and `SERVICE_ROLE_KEY` into `SUPABASE_SERVICE_ROLE_KEY`. Never put production keys here: the tests create and delete members.

3. Run them:

   ```bash
   npm run test:integration
   ```

The messages and vehicles API suites call the app over HTTP, so they report as skipped unless you also start the app (`npm run dev`) and run with `RUN_HTTP_INTEGRATION_TESTS=true`. CI's `integration-test` job doesn't start the app, so it skips them too.

When Docker can't run Supabase, `scripts/test-horizontal-security.sh` replays the migrations into a new database on a plain Postgres and runs the row-level security checks in `supabase/tests/horizontal_security.sql`.

## Manual run with two accounts

Use this before a release that touches posting, booking or messaging.

1. Run the app locally (`task dev`, or local Supabase plus `npm run dev`) and open `http://localhost:3000/login`.
2. Sign in as a driver with `delivered+driver@resend.dev`. Locally, every sign-in link goes to Mailpit at `http://127.0.0.1:54324`, not to the address, so open the link there. In a private window, sign in as a passenger with `delivered+rider@resend.dev`.
3. As the driver, finish the profile, add a car and post a ride. As the passenger, find it on Community and request a seat.
4. As the driver, open Messages, approve the request, and check that the passenger sees Confirmed and the seat count drops.
5. Send messages both ways. The unread dot and count should appear without a reload, and clear when the chat is read.
6. Check the notification emails. They go through Resend, so set `RESEND_API_KEY` in `.env.local` to see them. The `delivered+…@resend.dev` addresses are Resend's test inboxes: Resend accepts the email and shows it under Emails in its dashboard without delivering it to anyone. Every attempt, sent or failed, is also logged in the `email_events` table, which you can read in Supabase Studio at `http://127.0.0.1:54323`.

Do the same at phone width (390 px) and on desktop.
