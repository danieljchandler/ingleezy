-- Create the two storage buckets that earlier migrations only wrote policies for.
-- 20260629191555 / 20260629191610 (feedback-screenshots) and 20260707093045
-- (story-videos) add storage.objects policies but never insert the bucket rows:
-- on Lovable Cloud the buckets were made outside the migration history, so a
-- project built from this repo (ingleezy, 2026-11-30) had 10 of the 12 buckets
-- docs/backend-bootstrap.md lists.
--
-- feedback-screenshots is private: the app reads it with createSignedUrl
-- (AdminFeedback) and the read policies are owner- or admin-only.
-- story-videos is public, matching its "Public can read story videos" policy.
INSERT INTO storage.buckets (id, name, public)
VALUES
  ('feedback-screenshots', 'feedback-screenshots', false),
  ('story-videos', 'story-videos', true)
ON CONFLICT (id) DO NOTHING;
