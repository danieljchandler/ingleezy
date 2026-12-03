-- Close has_role(uuid, app_role) to anon and restrict it to the caller's own
-- user_id (ported from Hikaya 20261012130000 and 20261017130000).
--
-- 1. bible_lessons write policies (20260429170358) were TO public and called
--    has_role(auth.uid(), 'admin') directly, which forced anon to hold EXECUTE
--    on has_role (re-granted in 20260812140544). Rewrite them to TO
--    authenticated via is_admin(), matching every other write policy.
-- 2. Update has_role(uuid, app_role) so a signed-in caller (auth.uid() IS NOT
--    NULL) can only query their own id; asking about another id returns false
--    rather than leaking staff role assignments. Server-side callers (service
--    role, migrations, triggers/cron with auth.uid() IS NULL) still answer for
--    any id.
-- 3. Revoke EXECUTE on has_role from PUBLIC and anon, and grant only to
--    authenticated and service_role.

DO $$
BEGIN
  IF to_regclass('public.bible_lessons') IS NOT NULL THEN
    DROP POLICY IF EXISTS "Admins can insert bible lessons" ON public.bible_lessons;
    CREATE POLICY "Admins can insert bible lessons"
      ON public.bible_lessons
      FOR INSERT
      TO authenticated
      WITH CHECK (public.is_admin());

    DROP POLICY IF EXISTS "Admins can update bible lessons" ON public.bible_lessons;
    CREATE POLICY "Admins can update bible lessons"
      ON public.bible_lessons
      FOR UPDATE
      TO authenticated
      USING (public.is_admin());

    DROP POLICY IF EXISTS "Admins can delete bible lessons" ON public.bible_lessons;
    CREATE POLICY "Admins can delete bible lessons"
      ON public.bible_lessons
      FOR DELETE
      TO authenticated
      USING (public.is_admin());
  ELSE
    RAISE NOTICE 'public.bible_lessons does not exist here; no policies to rewrite';
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN auth.uid() IS NOT NULL AND _user_id IS DISTINCT FROM auth.uid() THEN false
    ELSE EXISTS (
      SELECT 1
      FROM public.user_roles
      WHERE user_id = _user_id
        AND role = _role
    )
  END
$$;

REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated, service_role;
