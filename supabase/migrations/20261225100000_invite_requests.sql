-- Asking for an invite.
--
-- Sign-up needs a code, and someone without one was told to write to an email
-- address. Now they leave their address on the sign-up form, an admin sees the
-- list beside the codes, and one press makes a code for that person.

CREATE TABLE public.invite_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Stored lowercase by request_invite(), the only writer.
  email text NOT NULL UNIQUE CHECK (length(email) BETWEEN 5 AND 254),
  -- The friend's referral code they arrived with, if any.
  referral_code text CHECK (length(referral_code) <= 32),
  invite_code_id uuid REFERENCES public.invite_codes(id) ON DELETE SET NULL,
  invited_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_invite_requests_created ON public.invite_requests (created_at DESC);
CREATE INDEX idx_invite_requests_code ON public.invite_requests (invite_code_id);

ALTER TABLE public.invite_requests ENABLE ROW LEVEL SECURITY;

-- Addresses of people with no account: admins only, and no client writes.
REVOKE ALL ON public.invite_requests FROM anon, authenticated;
GRANT SELECT, DELETE ON public.invite_requests TO authenticated;
GRANT ALL ON public.invite_requests TO service_role;

CREATE POLICY "Admins read invite requests"
  ON public.invite_requests FOR SELECT TO authenticated USING (public.is_admin());
CREATE POLICY "Admins delete invite requests"
  ON public.invite_requests FOR DELETE TO authenticated USING (public.is_admin());

-- Open to visitors, so it says the same thing whether or not the address was
-- already there, and stops taking new ones past a daily ceiling: without it a
-- script could fill the table.
CREATE OR REPLACE FUNCTION public.request_invite(_email text, _referral_code text DEFAULT NULL)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _clean text := lower(trim(_email));
  _ref text := NULLIF(upper(trim(COALESCE(_referral_code, ''))), '');
BEGIN
  IF _clean IS NULL OR length(_clean) > 254 OR _clean !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' THEN
    RAISE EXCEPTION 'Invalid email' USING ERRCODE = '22023';
  END IF;
  IF _ref !~ '^[A-Z0-9-]{4,32}$' THEN
    _ref := NULL;
  END IF;

  IF (SELECT count(*) FROM public.invite_requests WHERE created_at > now() - interval '1 day') >= 500 THEN
    RAISE EXCEPTION 'Too many requests today' USING ERRCODE = '54000';
  END IF;

  INSERT INTO public.invite_requests (email, referral_code)
  VALUES (_clean, _ref)
  ON CONFLICT (email) DO NOTHING;
  RETURN true;
END;
$$;

REVOKE ALL ON FUNCTION public.request_invite(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.request_invite(text, text) TO anon, authenticated;

-- One single-use code for one request. A second press gives back the same code
-- while it can still be used, so nobody is sent two.
CREATE OR REPLACE FUNCTION public.invite_requester(_request_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  -- No 0/O/1/I/L: codes get read aloud and typed from phone screens.
  _alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  _bytes bytea;
  _request public.invite_requests%ROWTYPE;
  _code text;
  _code_id uuid;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Admins only' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO _request FROM public.invite_requests WHERE id = _request_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'No such request' USING ERRCODE = 'P0002';
  END IF;

  SELECT code INTO _code FROM public.invite_codes
   WHERE id = _request.invite_code_id AND uses < max_uses
     AND (expires_at IS NULL OR expires_at > now());
  IF FOUND THEN
    RETURN _code;
  END IF;

  -- gen_random_uuid() is the strong source every Postgres here has.
  _bytes := decode(replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), 'hex');
  _code := '';
  -- Bytes 6 and 8 of a uuid hold its version and variant, so they are skipped.
  FOR i IN 0..15 LOOP
    CONTINUE WHEN i IN (6, 8);
    _code := _code || substr(_alphabet, (get_byte(_bytes, i) % length(_alphabet)) + 1, 1);
    EXIT WHEN length(_code) = 10;
  END LOOP;

  INSERT INTO public.invite_codes (code, note, max_uses, expires_at, created_by)
  VALUES (_code, 'Invite request', 1, now() + interval '30 days', auth.uid())
  RETURNING id INTO _code_id;

  UPDATE public.invite_requests
     SET invite_code_id = _code_id, invited_at = now()
   WHERE id = _request_id;
  RETURN _code;
END;
$$;

REVOKE ALL ON FUNCTION public.invite_requester(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.invite_requester(uuid) TO authenticated;

-- Once the code is used the person has an account, and the address kept here
-- has done its job. Removing it also means deleting that account later leaves
-- no copy of the address behind.
CREATE OR REPLACE FUNCTION public.forget_invite_request()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.invite_requests WHERE invite_code_id = NEW.invite_code_id;
  RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.forget_invite_request() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_forget_invite_request
  AFTER INSERT ON public.invite_redemptions
  FOR EACH ROW EXECUTE FUNCTION public.forget_invite_request();
