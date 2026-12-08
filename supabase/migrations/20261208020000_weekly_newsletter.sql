-- Weekly ski newsletter: one row per Thursday issue, and the members it goes to.
--
-- The Wednesday preview creates the row; Kaia's approval link sets approved_at;
-- the Thursday send goes out only when approved_at is set and sets sent_at when
-- every member has been tried. Only the server (service role) reads or writes it.
CREATE TABLE public.newsletter_issues (
  issue_date date PRIMARY KEY,
  preview_sent_at timestamptz,
  approved_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.newsletter_issues ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.newsletter_issues FROM anon, authenticated;

-- Members who should get an issue and haven't yet: an email address, not banned
-- or deleted, not unsubscribed from updates, and no pending account deletion.
-- Ordered by id so the server can read it in pages; it sorts by sign-in itself.
CREATE FUNCTION public.newsletter_recipients(p_issue_date date)
RETURNS TABLE (id uuid, email text, first_name text, last_sign_in_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT u.id, trim(u.email), p.first_name, a.last_sign_in_at
  FROM public.user_private_info u
  JOIN public.profiles p ON p.id = u.id
  JOIN auth.users a ON a.id = u.id
  WHERE nullif(trim(u.email), '') IS NOT NULL
    AND NOT p.is_banned
    AND p.deleted_at IS NULL
    AND u.marketing_unsubscribed_at IS NULL
    AND NOT EXISTS (
      SELECT 1 FROM public.account_deletion_requests d
      WHERE d.user_id = u.id AND d.status = 'pending'
    )
    AND NOT EXISTS (
      SELECT 1 FROM public.email_events e
      WHERE e.user_id = u.id
        AND e.email_type = 'weekly_newsletter'
        AND e.status IN ('queued', 'sent')
        AND e.payload ->> 'issueDate' = p_issue_date::text
    )
  ORDER BY u.id
$$;

REVOKE ALL ON FUNCTION public.newsletter_recipients(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.newsletter_recipients(date) TO service_role;
