-- The dialect a learner speaks when it is not one of the three we explain in.
-- Read only to decide which dialect to write next; null for everyone else.
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS wanted_dialect text;
ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_wanted_dialect_known;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_wanted_dialect_known
  CHECK (wanted_dialect IN ('Levantine', 'Iraqi', 'Sudanese', 'Maghrebi', 'Other'));
