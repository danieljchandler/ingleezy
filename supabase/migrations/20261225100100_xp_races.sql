-- Points races that count points.
--
-- A learner could challenge a friend to be first to N points, and the friend
-- could accept, but nothing ever wrote the progress columns: every race stood
-- at 0 to 0 until it ran out. The update policy also let either side write any
-- column, the score and the winner included.

-- A race always starts from nothing, whatever the client sends.
CREATE OR REPLACE FUNCTION public.start_challenge_clean()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.challenge_type := 'xp_race';
  NEW.target_xp := GREATEST(10, LEAST(COALESCE(NEW.target_xp, 100), 5000));
  NEW.duration_days := GREATEST(1, LEAST(COALESCE(NEW.duration_days, 7), 30));
  NEW.status := 'pending';
  NEW.challenger_progress := 0;
  NEW.challenged_progress := 0;
  NEW.winner_id := NULL;
  NEW.completed_at := NULL;
  NEW.created_at := now();
  NEW.expires_at := now() + make_interval(days => NEW.duration_days);
  RETURN NEW;
END;
$$;

CREATE TRIGGER trg_start_challenge_clean
  BEFORE INSERT ON public.challenges
  FOR EACH ROW EXECUTE FUNCTION public.start_challenge_clean();

-- Answering is the one change a learner makes to a race, so it is a function
-- and the open update policy goes.
DROP POLICY IF EXISTS "Users can update challenges they're part of" ON public.challenges;

CREATE OR REPLACE FUNCTION public.respond_to_challenge(_challenge_id uuid, _accept boolean)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _status text;
BEGIN
  UPDATE public.challenges
     SET status = CASE WHEN _accept THEN 'active' ELSE 'declined' END,
         -- The clock starts when both have agreed. Accepting on the last day
         -- used to leave hours for a week-long race.
         expires_at = CASE WHEN _accept THEN now() + make_interval(days => duration_days) ELSE expires_at END
   WHERE id = _challenge_id
     AND challenged_id = auth.uid()
     AND status = 'pending'
     AND expires_at > now()
  RETURNING status INTO _status;
  IF _status IS NULL THEN
    RAISE EXCEPTION 'No such challenge to answer' USING ERRCODE = 'P0002';
  END IF;
  RETURN _status;
END;
$$;

REVOKE ALL ON FUNCTION public.respond_to_challenge(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.respond_to_challenge(uuid, boolean) TO authenticated;

-- Points count from the row that holds them, so every way of earning them is
-- included. The first to reach the target wins: the update locks the race, so
-- two learners finishing together are taken one after the other.
CREATE OR REPLACE FUNCTION public.advance_xp_races()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _earned integer := NEW.total_xp - CASE WHEN TG_OP = 'UPDATE' THEN OLD.total_xp ELSE 0 END;
BEGIN
  IF _earned <= 0 THEN
    RETURN NEW;
  END IF;

  UPDATE public.challenges
     SET challenger_progress = LEAST(target_xp, challenger_progress + _earned),
         status = CASE WHEN challenger_progress + _earned >= target_xp THEN 'completed' ELSE status END,
         winner_id = CASE WHEN challenger_progress + _earned >= target_xp THEN NEW.user_id END,
         completed_at = CASE WHEN challenger_progress + _earned >= target_xp THEN now() END
   WHERE challenger_id = NEW.user_id AND status = 'active' AND expires_at > now();

  UPDATE public.challenges
     SET challenged_progress = LEAST(target_xp, challenged_progress + _earned),
         status = CASE WHEN challenged_progress + _earned >= target_xp THEN 'completed' ELSE status END,
         winner_id = CASE WHEN challenged_progress + _earned >= target_xp THEN NEW.user_id END,
         completed_at = CASE WHEN challenged_progress + _earned >= target_xp THEN now() END
   WHERE challenged_id = NEW.user_id AND status = 'active' AND expires_at > now();
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.advance_xp_races() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_advance_xp_races
  AFTER INSERT OR UPDATE OF total_xp ON public.user_xp
  FOR EACH ROW EXECUTE FUNCTION public.advance_xp_races();
