-- Signed-out visitors never touch these tables directly: the public ride board
-- and unsubscribe flow go through the service role, and every API route checks
-- the session first. RLS already hides every row from anon (production showed
-- 0 visible rows per table); without the grants, direct REST access fails
-- closed even if a future policy is too permissive.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon;

-- Tables that later migrations create start without anon access too.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon;
