-- The unread-message count in the header and an open chat on the Messages page subscribe to
-- changes on public.messages, but the table was never added to the Realtime publication, so
-- no change was ever delivered: new messages appeared only after a reload, and the unread
-- count stayed up after reading.
--
-- Realtime checks each change against the subscriber's RLS policies ("Users can view their
-- messages unless blocked"), so members only receive changes to messages they can already read.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
  END IF;
END $$;
