-- The language of the app's interface chrome, per learner:
--   'ar'     Arabic (the default when NULL)
--   'en'     English
--   'hybrid' English, with tap-to-see-Arabic help
-- Learning content is unaffected by this setting.

ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS interface_language text
  CHECK (interface_language IS NULL OR interface_language IN ('ar', 'en', 'hybrid'));
