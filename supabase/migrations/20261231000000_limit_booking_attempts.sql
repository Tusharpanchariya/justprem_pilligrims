-- Stops the booking form from being sent again and again, for example with somebody else's email.
-- Adds one table and one function. Changes no existing booking. Safe to run again.
CREATE TABLE IF NOT EXISTS public.booking_attempts (
  id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  -- Scrambled values: no email or address of a visitor is kept here.
  email_hash TEXT NOT NULL,
  visitor_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_booking_attempts_email ON public.booking_attempts(email_hash, created_at);
CREATE INDEX IF NOT EXISTS idx_booking_attempts_visitor ON public.booking_attempts(visitor_hash, created_at);
ALTER TABLE public.booking_attempts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.booking_attempts FROM anon, authenticated;

-- True when this booking may go on. Allows 3 an hour and 6 a day for one email, and 20 an hour from one place.
CREATE OR REPLACE FUNCTION public.claim_booking_attempt(p_email_hash TEXT, p_visitor_hash TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  -- One at a time, so that many requests at once cannot slip past the count.
  PERFORM pg_advisory_xact_lock(hashtext('booking_attempts'));
  DELETE FROM public.booking_attempts WHERE created_at < now() - interval '1 day';
  IF (SELECT count(*) FROM public.booking_attempts WHERE email_hash = p_email_hash) >= 6
    OR (SELECT count(*) FROM public.booking_attempts
        WHERE email_hash = p_email_hash AND created_at > now() - interval '1 hour') >= 3
    OR (SELECT count(*) FROM public.booking_attempts
        WHERE visitor_hash = p_visitor_hash AND created_at > now() - interval '1 hour') >= 20
  THEN
    RETURN false;
  END IF;
  INSERT INTO public.booking_attempts (email_hash, visitor_hash) VALUES (p_email_hash, p_visitor_hash);
  RETURN true;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_booking_attempt(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_booking_attempt(TEXT, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';
