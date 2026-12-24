-- A new learner's public name was the first half of their email address.
--
-- display_name is what the leaderboard and friend search show to everyone, and
-- the leaderboard is on by default. Without a name of their own a learner now
-- has none, and the app shows its "unknown" label until they choose one.
-- Only new accounts change; names already saved are left as they are.
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, display_name)
  VALUES (NEW.id, NULLIF(btrim(NEW.raw_user_meta_data->>'display_name'), ''));
  RETURN NEW;
END;
$$;
