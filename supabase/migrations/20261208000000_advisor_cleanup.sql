-- Clears the Supabase security and performance advisor warnings.
-- Changes permissions, policies and indexes only; no rows change.

-- Supabase grants EXECUTE on every new public function to anon and authenticated,
-- which exposes each one at /rest/v1/rpc. Trigger functions don't need it:
-- Postgres checks EXECUTE when a trigger is created, not when it fires.
REVOKE EXECUTE ON FUNCTION
  public.account_booking_capacity(),
  public.derive_ride_capacity(),
  public.guard_booking_write(),
  public.guard_message_insert(),
  public.guard_profile_lifecycle(),
  public.guard_review_write(),
  public.handle_new_user(),
  public.handle_user_ban(),
  public.lock_live_account_write(),
  public.lock_live_storage_owner(),
  public.protect_deletion_claim(),
  public.protect_profile_fields(),
  public.retain_deleted_account_history()
FROM PUBLIC, anon, authenticated;

-- Internal helpers: only SECURITY DEFINER triggers call the first, and nothing
-- calls has_active_booking_with since its policies were replaced.
REVOKE EXECUTE ON FUNCTION
  public.is_auth_retention_maintenance(),
  public.has_active_booking_with(uuid)
FROM PUBLIC, anon, authenticated;

-- Signed-out visitors have no table access (20261205000000), so they never reach
-- the policies that use these. Signed-in members keep their explicit grant.
REVOKE EXECUTE ON FUNCTION
  public.is_live_account(uuid),
  public.is_profile_admin(),
  public.is_user_blocked(uuid),
  public.get_user_average_rating(uuid),
  public.get_user_review_count(uuid)
FROM PUBLIC, anon;

-- These allow any member to write any row, but members have no INSERT or UPDATE
-- grant on the tables, so they do nothing today. Only the service role writes here.
DROP POLICY "Authenticated users can insert email events" ON public.email_events;
DROP POLICY "Authenticated users can update email events" ON public.email_events;
DROP POLICY "Authenticated users can insert pending reviews" ON public.reviews_pending;
DROP POLICY "Authenticated users can update pending reviews" ON public.reviews_pending;
DROP POLICY "Authenticated users can insert user activity" ON public.user_activity;

-- Evaluate auth.uid() once per query instead of once per row.
ALTER POLICY retained_trip_history ON public.rides
USING (EXISTS (SELECT 1 FROM public.trip_bookings b WHERE b.ride_id = rides.id
  AND (SELECT auth.uid()) IN (b.driver_id, b.passenger_id)) OR
  EXISTS (SELECT 1 FROM public.conversations c WHERE c.ride_id = rides.id
  AND (SELECT auth.uid()) IN (c.participant1_id, c.participant2_id)));

-- Exact duplicates of idx_conversations_participant2_id and idx_rate_limits_window_start.
DROP INDEX public.idx_conversations_participant2;
DROP INDEX public.idx_rate_limits_cleanup;
