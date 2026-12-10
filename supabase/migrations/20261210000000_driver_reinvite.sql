-- A driver who declined a rider's request, or whose invitation was cancelled, can invite that
-- rider to the same ride again. A rider has one booking row per ride, so the invitation reopens
-- the cancelled row, as a rider's new request already does. An invitation holds a seat, so the
-- capacity trigger still refuses a full or inactive ride. No rows change.
DO $$ DECLARE
  definition text;
  rider_reopen constant text :=
    '(OLD.status = ''cancelled'' AND actor = NEW.passenger_id AND NEW.status = ''pending'' AND trip.status = ''active'')';
BEGIN
  SELECT pg_get_functiondef('public.guard_booking_write()'::regprocedure) INTO definition;
  IF position(rider_reopen IN definition) = 0 THEN
    RAISE EXCEPTION 'Unexpected booking guard definition';
  END IF;
  definition := replace(definition, rider_reopen, rider_reopen || ' OR
      (OLD.status = ''cancelled'' AND actor = NEW.driver_id AND NEW.status = ''invited'' AND trip.status = ''active'')');
  EXECUTE definition;
END $$;
