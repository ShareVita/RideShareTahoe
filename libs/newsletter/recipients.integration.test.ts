/** @jest-environment node */
import { execFileSync } from 'node:child_process';

// Runs against the named LOCAL Docker Postgres with migrations applied, never
// environment DB credentials. Every fixture rolls back.
it('sends each issue once to members who can get it, and only the server can ask', () => {
  const sql = String.raw`
    BEGIN;
    INSERT INTO auth.users (id, email, raw_user_meta_data, last_sign_in_at) VALUES
      ('30000000-0000-4000-8000-000000000001', 'active@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000002', 'unsubscribed@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000003', 'banned@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000004', 'deleted@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000005', 'leaving@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000006', 'got-it@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000007', 'last-week@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000008', 'failed@example.test', '{}', now()),
      ('30000000-0000-4000-8000-000000000009', 'blank@example.test', '{}', now());
    UPDATE public.user_private_info SET marketing_unsubscribed_at = now()
      WHERE id = '30000000-0000-4000-8000-000000000002';
    UPDATE public.user_private_info SET email = '  '
      WHERE id = '30000000-0000-4000-8000-000000000009';
    UPDATE public.profiles SET is_banned = true WHERE id = '30000000-0000-4000-8000-000000000003';
    -- Deleting the Auth account keeps a tombstone profile for shared history.
    DELETE FROM auth.users WHERE id = '30000000-0000-4000-8000-000000000004';
    INSERT INTO public.account_deletion_requests (user_id, status, scheduled_deletion_date)
      VALUES ('30000000-0000-4000-8000-000000000005', 'pending', now() + interval '30 days');
    INSERT INTO public.email_events (user_id, email_type, status, to_email, payload) VALUES
      ('30000000-0000-4000-8000-000000000006', 'weekly_newsletter', 'sent', 'got-it@example.test', '{"issueDate": "2026-12-10"}'),
      ('30000000-0000-4000-8000-000000000007', 'weekly_newsletter', 'sent', 'last-week@example.test', '{"issueDate": "2026-12-03"}'),
      ('30000000-0000-4000-8000-000000000008', 'weekly_newsletter', 'failed', 'failed@example.test', '{"issueDate": "2026-12-10"}');

    SET LOCAL ROLE service_role;
    DO $$
    DECLARE got text;
    BEGIN
      SELECT string_agg(right(id::text, 1), ',' ORDER BY id) INTO got
      FROM public.newsletter_recipients('2026-12-10')
      WHERE id::text LIKE '30000000-%';
      IF got IS DISTINCT FROM '1,7,8' THEN
        RAISE EXCEPTION 'Expected members 1, 7 and 8, got %', got;
      END IF;
    END $$;
    RESET ROLE;

    DO $$
    DECLARE api_role text;
    BEGIN
      FOREACH api_role IN ARRAY ARRAY['anon', 'authenticated'] LOOP
        IF has_function_privilege(api_role, 'public.newsletter_recipients(date)', 'EXECUTE') THEN
          RAISE EXCEPTION '% can list newsletter recipients', api_role;
        END IF;
        IF has_table_privilege(api_role, 'public.newsletter_issues', 'SELECT, INSERT, UPDATE, DELETE') THEN
          RAISE EXCEPTION '% can read or approve newsletter issues', api_role;
        END IF;
      END LOOP;
    END $$;
    ROLLBACK;
  `;
  execFileSync(
    'docker',
    [
      'exec',
      '-i',
      'supabase_db_RideShareTahoe',
      'psql',
      '-U',
      'postgres',
      '-d',
      'postgres',
      '-v',
      'ON_ERROR_STOP=1',
    ],
    { input: sql, encoding: 'utf8', timeout: 30000 }
  );
}, 40000);
