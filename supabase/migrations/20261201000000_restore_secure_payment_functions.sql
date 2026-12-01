BEGIN;

-- Restore the database protections used by the booking and PayPal APIs after
-- the earlier rollback migration removed these functions and indexes.
ALTER TABLE public.payment_plans
  ADD COLUMN IF NOT EXISTS terms_text TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_policy_version TEXT,
  ADD COLUMN IF NOT EXISTS cancellation_policy_text TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_order_unique
  ON public.payments(provider, provider_order_id)
  WHERE provider_order_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_provider_transaction_unique
  ON public.payments(provider, provider_transaction_id)
  WHERE provider_transaction_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payments_one_pending_installment
  ON public.payments(provider, installment_id)
  WHERE payment_status = 'pending' AND installment_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.create_booking_payment_plan(
  p_booking JSONB,
  p_plan JSONB,
  p_installments JSONB
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_booking_id UUID;
  v_plan_id UUID;
  v_item JSONB;
  v_installment_total BIGINT;
BEGIN
  IF jsonb_typeof(p_installments) <> 'array' OR jsonb_array_length(p_installments) = 0 THEN
    RAISE EXCEPTION 'At least one installment is required';
  END IF;

  v_installment_total := (
    SELECT COALESCE(SUM((value->>'amount_cents')::BIGINT), 0)
    FROM jsonb_array_elements(p_installments)
  );
  IF v_installment_total <> (p_plan->>'total_amount_cents')::BIGINT OR
     v_installment_total <> (p_booking->>'total_price_cents')::BIGINT OR
     p_booking->>'currency' <> p_plan->>'currency' OR
     p_booking->>'currency' <> 'EUR' THEN
    RAISE EXCEPTION 'Booking, plan, and installment amounts do not match';
  END IF;

  INSERT INTO public.bookings (
    id, booking_reference, customer_name, customer_email, customer_phone,
    customer_country, country_code, pilgrimage_slug, pilgrimage_title,
    departure_date, total_price_cents, currency, booking_status
  ) VALUES (
    (p_booking->>'id')::UUID, p_booking->>'booking_reference',
    p_booking->>'customer_name', p_booking->>'customer_email', p_booking->>'customer_phone',
    p_booking->>'customer_country', p_booking->>'country_code',
    p_booking->>'pilgrimage_slug', p_booking->>'pilgrimage_title',
    (p_booking->>'departure_date')::DATE, (p_booking->>'total_price_cents')::BIGINT,
    p_booking->>'currency', p_booking->>'booking_status'
  ) RETURNING id INTO v_booking_id;

  INSERT INTO public.payment_plans (
    id, booking_id, plan_type, currency, total_amount_cents, initial_payment_cents,
    outstanding_amount_cents, status, country_code, terms_version, terms_accepted_at,
    terms_text, cancellation_policy_version, cancellation_policy_text, legal_eligibility_status
  ) VALUES (
    (p_plan->>'id')::UUID, v_booking_id, p_plan->>'plan_type', p_plan->>'currency',
    (p_plan->>'total_amount_cents')::BIGINT, (p_plan->>'initial_payment_cents')::BIGINT,
    (p_plan->>'outstanding_amount_cents')::BIGINT, p_plan->>'status', p_plan->>'country_code',
    p_plan->>'terms_version', NULLIF(p_plan->>'terms_accepted_at', '')::TIMESTAMPTZ,
    p_plan->>'terms_text', p_plan->>'cancellation_policy_version',
    p_plan->>'cancellation_policy_text', p_plan->>'legal_eligibility_status'
  ) RETURNING id INTO v_plan_id;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_installments)
  LOOP
    INSERT INTO public.installments (
      id, payment_plan_id, installment_number, amount_cents, currency, due_date, status
    ) VALUES (
      (v_item->>'id')::UUID, v_plan_id, (v_item->>'installment_number')::INTEGER,
      (v_item->>'amount_cents')::BIGINT, v_item->>'currency',
      (v_item->>'due_date')::DATE, v_item->>'status'
    );
  END LOOP;

  RETURN jsonb_build_object('booking_id', v_booking_id, 'payment_plan_id', v_plan_id);
END;
$$;

CREATE OR REPLACE FUNCTION public.reconcile_verified_payment(
  p_provider_order_id TEXT,
  p_provider_transaction_id TEXT,
  p_amount_cents BIGINT,
  p_raw_response JSONB,
  p_verified_by TEXT DEFAULT 'paypal'
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_outstanding BIGINT;
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE provider = 'paypal' AND provider_order_id = p_provider_order_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment order not found'; END IF;

  IF v_payment.payment_status = 'completed' THEN
    IF v_payment.provider_transaction_id = p_provider_transaction_id THEN RETURN FALSE; END IF;
    RAISE EXCEPTION 'Order was already reconciled with another transaction';
  END IF;
  IF v_payment.payment_status NOT IN ('pending', 'pending_verification') THEN
    RAISE EXCEPTION 'Payment is not eligible for reconciliation';
  END IF;
  IF v_payment.amount_cents <> p_amount_cents OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'Payment amount mismatch';
  END IF;

  UPDATE public.payments
  SET provider_transaction_id = p_provider_transaction_id,
      payment_status = 'completed', verified_at = now(), verified_by = p_verified_by,
      raw_response = p_raw_response
  WHERE id = v_payment.id;

  IF v_payment.installment_id IS NOT NULL THEN
    UPDATE public.installments
    SET status = 'paid', paid_at = now(), payment_id = v_payment.id, updated_at = now()
    WHERE id = v_payment.installment_id AND status <> 'paid';
    IF NOT FOUND THEN RAISE EXCEPTION 'Installment already paid or unavailable'; END IF;
  END IF;

  SELECT COALESCE(SUM(amount_cents), 0) INTO v_outstanding
  FROM public.installments
  WHERE payment_plan_id = v_payment.payment_plan_id AND status <> 'paid';
  UPDATE public.payment_plans
  SET outstanding_amount_cents = v_outstanding,
      status = CASE WHEN v_outstanding = 0 THEN 'completed' ELSE 'active' END,
      updated_at = now()
  WHERE id = v_payment.payment_plan_id;

  UPDATE public.bookings SET booking_status = 'confirmed', updated_at = now()
  WHERE id = v_payment.booking_id;

  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, new_status, metadata)
  VALUES (
    v_payment.booking_id, 'provider_payment_verified', p_verified_by, 'completed',
    jsonb_build_object(
      'payment_id', v_payment.id, 'order_id', p_provider_order_id,
      'transaction_id', p_provider_transaction_id, 'amount_cents', p_amount_cents
    )
  );
  RETURN TRUE;
END;
$$;

CREATE OR REPLACE FUNCTION public.mark_payment_failed(
  p_provider_order_id TEXT,
  p_provider_transaction_id TEXT,
  p_reason TEXT
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
BEGIN
  SELECT * INTO v_payment
  FROM public.payments
  WHERE provider = 'paypal' AND provider_order_id = p_provider_order_id
  FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Payment order not found'; END IF;
  IF v_payment.payment_status = 'failed' THEN RETURN FALSE; END IF;
  IF v_payment.payment_status <> 'pending' THEN RAISE EXCEPTION 'Only pending payments can be marked failed'; END IF;

  UPDATE public.payments
  SET payment_status = 'failed', provider_transaction_id = p_provider_transaction_id
  WHERE id = v_payment.id;
  UPDATE public.installments
  SET status = 'failed', updated_at = now()
  WHERE id = v_payment.installment_id AND status <> 'paid';
  IF NOT FOUND THEN RAISE EXCEPTION 'Installment is already paid or unavailable'; END IF;

  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, previous_status, new_status, metadata)
  VALUES (
    v_payment.booking_id, 'provider_payment_failed', 'paypal_webhook', 'pending', 'failed',
    jsonb_build_object('provider_order_id', p_provider_order_id,
      'provider_transaction_id', p_provider_transaction_id, 'reason', p_reason)
  );
  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.create_booking_payment_plan(JSONB, JSONB, JSONB) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.reconcile_verified_payment(TEXT, TEXT, BIGINT, JSONB, TEXT) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mark_payment_failed(TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_booking_payment_plan(JSONB, JSONB, JSONB) TO service_role;
GRANT EXECUTE ON FUNCTION public.reconcile_verified_payment(TEXT, TEXT, BIGINT, JSONB, TEXT) TO service_role;
GRANT EXECUTE ON FUNCTION public.mark_payment_failed(TEXT, TEXT, TEXT) TO service_role;

COMMIT;
