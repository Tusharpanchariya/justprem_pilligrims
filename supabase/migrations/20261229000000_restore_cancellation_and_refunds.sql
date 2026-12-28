BEGIN;

-- The rollback of 20261110000000 removed cancelling and refunding, and 20261201000000 did not bring them back.
-- Tables and functions are the same as in 20261109000000 and 20261110000000. Safe to run again.
CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  payment_id UUID REFERENCES public.payments(id) ON DELETE SET NULL,
  amount_cents BIGINT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'EUR',
  refund_reason TEXT NOT NULL,
  refund_status TEXT NOT NULL DEFAULT 'pending', -- 'pending', 'completed', 'rejected'
  provider_refund_reference TEXT,
  processed_by TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.cancellation_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  customer_email TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'submitted', -- 'submitted', 'under_review', 'approved', 'rejected'
  proposed_refund_cents BIGINT NOT NULL DEFAULT 0,
  approved_refund_cents BIGINT NOT NULL DEFAULT 0,
  admin_notes TEXT,
  reviewed_by TEXT,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cancellation_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.refunds, public.cancellation_requests FROM anon, authenticated;
GRANT ALL ON public.refunds, public.cancellation_requests TO service_role;

CREATE OR REPLACE FUNCTION public.prepare_payment_refund(
  p_payment_id UUID,
  p_amount_cents BIGINT,
  p_reason TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_refund_id UUID;
  v_reserved BIGINT;
  v_pending public.refunds%ROWTYPE;
BEGIN
  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id FOR UPDATE;
  IF NOT FOUND OR v_payment.payment_status NOT IN ('completed', 'refunded') THEN
    RAISE EXCEPTION 'Only verified payments can be refunded';
  END IF;
  IF p_amount_cents <= 0 OR length(trim(p_reason)) < 5 THEN RAISE EXCEPTION 'Invalid refund amount or reason'; END IF;
  SELECT * INTO v_pending FROM public.refunds WHERE payment_id = p_payment_id AND refund_status = 'pending' FOR UPDATE;
  IF FOUND THEN
    IF v_pending.amount_cents = p_amount_cents AND v_pending.refund_reason = trim(p_reason) THEN
      RETURN v_pending.id;
    END IF;
    RAISE EXCEPTION 'A refund is already pending for this payment';
  END IF;
  SELECT COALESCE(SUM(amount_cents), 0) INTO v_reserved FROM public.refunds
    WHERE payment_id = p_payment_id AND refund_status IN ('pending', 'completed');
  IF v_reserved + p_amount_cents > v_payment.amount_cents THEN RAISE EXCEPTION 'Refund exceeds the verified payment balance'; END IF;

  INSERT INTO public.refunds (booking_id, payment_id, amount_cents, currency, refund_reason, refund_status)
  VALUES (v_payment.booking_id, p_payment_id, p_amount_cents, v_payment.currency, trim(p_reason), 'pending')
  RETURNING id INTO v_refund_id;
  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, new_status, metadata)
  VALUES (v_payment.booking_id, 'refund_requested_by_admin', 'admin_secret', 'pending',
    jsonb_build_object('refund_id', v_refund_id, 'payment_id', p_payment_id, 'amount_cents', p_amount_cents));
  RETURN v_refund_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.submit_booking_cancellation(
  p_booking_reference TEXT,
  p_customer_email TEXT,
  p_reason TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking public.bookings%ROWTYPE;
  v_request_id UUID;
BEGIN
  IF length(trim(p_reason)) < 10 OR length(p_reason) > 2000 THEN RAISE EXCEPTION 'Cancellation reason is invalid'; END IF;
  SELECT * INTO v_booking FROM public.bookings
    WHERE booking_reference = upper(trim(p_booking_reference)) FOR UPDATE;
  IF NOT FOUND OR lower(v_booking.customer_email) <> lower(trim(p_customer_email)) THEN
    RAISE EXCEPTION 'Booking not found';
  END IF;
  IF v_booking.booking_status IN ('cancelled', 'cancellation_requested') THEN
    RAISE EXCEPTION 'Cancellation request already exists';
  END IF;
  INSERT INTO public.cancellation_requests (booking_id, customer_email, reason, status)
  VALUES (v_booking.id, lower(trim(p_customer_email)), trim(p_reason), 'submitted')
  RETURNING id INTO v_request_id;
  UPDATE public.bookings SET booking_status = 'cancellation_requested', updated_at = now() WHERE id = v_booking.id;
  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, new_status, metadata)
  VALUES (v_booking.id, 'customer_cancellation_requested', 'customer_email_verified', 'cancellation_requested',
    jsonb_build_object('cancellation_request_id', v_request_id));
  RETURN v_request_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.finalize_payment_refund(
  p_refund_id UUID,
  p_refund_status TEXT,
  p_provider_reference TEXT,
  p_processed_by TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_refund public.refunds%ROWTYPE;
  v_refunded BIGINT;
BEGIN
  SELECT * INTO v_refund FROM public.refunds WHERE id = p_refund_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Refund request not found'; END IF;
  IF p_refund_status NOT IN ('pending', 'completed', 'rejected') THEN RAISE EXCEPTION 'Invalid refund status'; END IF;
  IF v_refund.refund_status = 'completed' THEN RETURN FALSE; END IF;
  IF v_refund.refund_status = 'rejected' THEN RAISE EXCEPTION 'Rejected refund cannot be completed'; END IF;

  UPDATE public.refunds SET refund_status = p_refund_status,
    provider_refund_reference = COALESCE(p_provider_reference, provider_refund_reference),
    processed_by = p_processed_by,
    processed_at = CASE WHEN p_refund_status IN ('completed', 'rejected') THEN now() ELSE NULL END
  WHERE id = p_refund_id;

  IF p_refund_status = 'completed' THEN
    SELECT COALESCE(SUM(amount_cents), 0) INTO v_refunded FROM public.refunds
      WHERE payment_id = v_refund.payment_id AND refund_status = 'completed';
    UPDATE public.payments SET payment_status = 'refunded'
      WHERE id = v_refund.payment_id AND v_refunded >= amount_cents;
    UPDATE public.installments SET status = 'refunded', updated_at = now()
      WHERE id = (SELECT installment_id FROM public.payments WHERE id = v_refund.payment_id)
        AND v_refunded >= (SELECT amount_cents FROM public.payments WHERE id = v_refund.payment_id);
  END IF;

  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, new_status, metadata)
  VALUES (v_refund.booking_id, 'refund_status_updated', p_processed_by, p_refund_status,
    jsonb_build_object('refund_id', p_refund_id, 'provider_reference', p_provider_reference,
      'amount_cents', v_refund.amount_cents));
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.prepare_payment_refund(UUID, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.submit_booking_cancellation(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.finalize_payment_refund(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.prepare_payment_refund(UUID, BIGINT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.submit_booking_cancellation(TEXT, TEXT, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.finalize_payment_refund(UUID, TEXT, TEXT, TEXT) TO service_role;

-- Bookings were saved with the first instalment already taken off. Count again what is really unpaid.
UPDATE public.payment_plans pp
SET outstanding_amount_cents = i.unpaid, updated_at = now()
FROM (
  SELECT payment_plan_id, COALESCE(SUM(amount_cents) FILTER (WHERE status <> 'paid'), 0) AS unpaid
  FROM public.installments GROUP BY payment_plan_id
) i
WHERE i.payment_plan_id = pp.id AND pp.outstanding_amount_cents <> i.unpaid;

COMMIT;
NOTIFY pgrst, 'reload schema';
