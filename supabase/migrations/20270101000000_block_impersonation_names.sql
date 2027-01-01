-- Members cannot pose as RideShareTahoe staff. In August 2026, accounts named "Official Support",
-- "RideShareTahoe Support" and "RideShareTahoe Security" messaged hundreds of members asking them
-- to "verify" their accounts through their bank.
--
-- A name may not contain a staff word, and a bio may not claim to be the RideShareTahoe team.
-- Text is compared lowercased, with common lookalike characters (0 for o, @ for a, Cyrillic а)
-- mapped to letters and everything else removed, so "R1de Share-Tahoe Supp0rt" still matches.
-- The check runs only when the field changes, so existing rows can still be banned or edited.
-- Server-side tooling (service role, postgres) may still set any name.
-- The name words are repeated in libs/validation.ts for the profile form's inline message.

CREATE FUNCTION public.guard_profile_impersonation()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
DECLARE
  trusted boolean :=
    auth.role() = 'service_role'
    OR (session_user = 'postgres' AND current_setting('role') NOT IN ('anon', 'authenticated'));
  name_words constant text[] := ARRAY['support', 'admin', 'official', 'security', 'moderator',
    'verification', 'helpdesk', 'customerservice', 'rideshare'];
  bio_phrases constant text[] := ARRAY['officialsupport', 'officialridesharetahoe',
    'ridesharetahoesupport', 'ridesharetahoesecurity', 'ridesharetahoeteam', 'ridesharetahoeadmin',
    'ridesharetahoestaff', 'ridesharetahoeofficial'];
  field text;
  normalized text;
BEGIN
  IF COALESCE(trusted, false) THEN
    RETURN NEW;
  END IF;

  FOREACH field IN ARRAY ARRAY['first_name', 'last_name', 'bio'] LOOP
    CONTINUE WHEN TG_OP = 'UPDATE'
      AND to_jsonb(NEW) ->> field IS NOT DISTINCT FROM to_jsonb(OLD) ->> field;
    normalized := regexp_replace(
      translate(lower(COALESCE(to_jsonb(NEW) ->> field, '')), '0134@5$7аеорсхукіј', 'oieaasstaeopcxykij'),
      '[^a-z]', '', 'g');
    IF field = 'bio' THEN
      IF EXISTS (SELECT 1 FROM unnest(bio_phrases) phrase WHERE position(phrase IN normalized) > 0) THEN
        RAISE EXCEPTION 'Your bio can’t present you as RideShareTahoe staff.'
          USING ERRCODE = '23514';
      END IF;
    ELSIF EXISTS (SELECT 1 FROM unnest(name_words) word WHERE position(word IN normalized) > 0) THEN
      RAISE EXCEPTION 'Names can’t include words like Support, Admin, Official or RideShareTahoe.'
        USING ERRCODE = '23514';
    END IF;
  END LOOP;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.guard_profile_impersonation() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER guard_profile_impersonation
  BEFORE INSERT OR UPDATE OF first_name, last_name, bio ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.guard_profile_impersonation();
