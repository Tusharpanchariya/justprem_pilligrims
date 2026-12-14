BEGIN;

-- 1. Track granular payment status and official slot confirmation timestamps on bookings
ALTER TABLE public.bookings
  ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'
    CHECK (payment_status IN ('unpaid', 'partially_paid', 'fully_paid', 'refunded')),
  ADD COLUMN IF NOT EXISTS fully_paid_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS slot_confirmed_at TIMESTAMPTZ;

-- Backfill existing confirmed bookings accurately from their payment_plans
UPDATE public.bookings b
SET
  payment_status = CASE
    WHEN pp.outstanding_amount_cents = 0 AND pp.total_amount_cents > 0 THEN 'fully_paid'
    WHEN pp.outstanding_amount_cents < pp.total_amount_cents THEN 'partially_paid'
    ELSE 'unpaid'
  END,
  fully_paid_at = CASE
    WHEN pp.outstanding_amount_cents = 0 AND b.fully_paid_at IS NULL THEN COALESCE(b.updated_at, now())
    ELSE b.fully_paid_at
  END,
  slot_confirmed_at = CASE
    WHEN pp.outstanding_amount_cents = 0 AND b.slot_confirmed_at IS NULL THEN COALESCE(b.updated_at, now())
    ELSE b.slot_confirmed_at
  END
FROM public.payment_plans pp
WHERE pp.booking_id = b.id
  AND b.booking_status IN ('confirmed', 'partially_paid');

-- 2. Formal Invoices table (one invoice per verified payment, idempotent on payment_id)
CREATE SEQUENCE IF NOT EXISTS public.invoice_number_seq START WITH 1001;

CREATE TABLE IF NOT EXISTS public.invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  invoice_number TEXT NOT NULL UNIQUE,
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  payment_id UUID NOT NULL UNIQUE REFERENCES public.payments(id) ON DELETE CASCADE,
  installment_id UUID REFERENCES public.installments(id) ON DELETE SET NULL,
  payment_type TEXT NOT NULL CHECK (payment_type IN ('full_payment', 'initial_deposit', 'emi_installment', 'final_payment')),
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL,
  amount_paid_cents BIGINT NOT NULL CHECK (amount_paid_cents > 0),
  total_booking_cents BIGINT NOT NULL CHECK (total_booking_cents > 0),
  remaining_balance_cents BIGINT NOT NULL CHECK (remaining_balance_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'EUR',
  payment_method TEXT NOT NULL,
  transaction_reference TEXT,
  issued_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invoices_booking_id ON public.invoices(booking_id);
ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.invoices FROM anon, authenticated;
GRANT ALL ON public.invoices TO service_role;

-- 3. Add retry tracking columns to payment_reminders
ALTER TABLE public.payment_reminders
  ADD COLUMN IF NOT EXISTS retry_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS last_error TEXT;

-- 4. Update digital agreement trigger so both 'partially_paid' and 'confirmed' require a signed agreement
CREATE OR REPLACE FUNCTION public.enforce_signed_agreement_on_booking_confirm()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.booking_status IN ('confirmed', 'partially_paid')
     AND (OLD.booking_status IS NULL OR OLD.booking_status NOT IN ('confirmed', 'partially_paid')) THEN
    IF NOT EXISTS (SELECT 1 FROM public.signed_agreements WHERE booking_id = NEW.id) THEN
      RAISE EXCEPTION 'Booking cannot be confirmed before the retreat agreement is signed';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

-- 5. Helper to idempotently issue an invoice for a verified payment
CREATE OR REPLACE FUNCTION public.ensure_payment_invoice(p_payment_id UUID)
RETURNS public.invoices
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.invoices%ROWTYPE;
  v_payment public.payments%ROWTYPE;
  v_booking public.bookings%ROWTYPE;
  v_plan public.payment_plans%ROWTYPE;
  v_installment public.installments%ROWTYPE;
  v_payment_type TEXT;
  v_seq BIGINT;
  v_invoice_number TEXT;
  v_created public.invoices%ROWTYPE;
BEGIN
  SELECT * INTO v_existing FROM public.invoices WHERE payment_id = p_payment_id;
  IF FOUND THEN
    RETURN v_existing;
  END IF;

  SELECT * INTO v_payment FROM public.payments WHERE id = p_payment_id;
  IF NOT FOUND OR v_payment.payment_status <> 'completed' THEN
    RAISE EXCEPTION 'Completed payment not found for invoice generation';
  END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_payment.booking_id;
  SELECT * INTO v_plan FROM public.payment_plans WHERE id = v_payment.payment_plan_id;

  IF v_payment.installment_id IS NOT NULL THEN
    SELECT * INTO v_installment FROM public.installments WHERE id = v_payment.installment_id;
  END IF;

  IF v_plan.plan_type = 'full' THEN
    v_payment_type := 'full_payment';
  ELSIF v_plan.outstanding_amount_cents = 0 THEN
    v_payment_type := 'final_payment';
  ELSIF COALESCE(v_installment.installment_number, 1) = 1 THEN
    v_payment_type := 'initial_deposit';
  ELSE
    v_payment_type := 'emi_installment';
  END IF;

  v_seq := nextval('public.invoice_number_seq');
  v_invoice_number := 'JP-INV-' || to_char(now(), 'YYYY') || '-' || lpad(v_seq::TEXT, 5, '0');

  INSERT INTO public.invoices (
    invoice_number, booking_id, payment_id, installment_id, payment_type,
    customer_name, customer_email, amount_paid_cents, total_booking_cents,
    remaining_balance_cents, currency, payment_method, transaction_reference,
    issued_at, metadata
  ) VALUES (
    v_invoice_number, v_booking.id, v_payment.id, v_payment.installment_id, v_payment_type,
    v_booking.customer_name, v_booking.customer_email, v_payment.amount_cents,
    v_booking.total_price_cents, GREATEST(0, COALESCE(v_plan.outstanding_amount_cents, 0)),
    v_payment.currency, v_payment.payment_method, v_payment.provider_transaction_id,
    COALESCE(v_payment.verified_at, now()),
    jsonb_build_object(
      'booking_reference', v_booking.booking_reference,
      'installment_number', COALESCE(v_installment.installment_number, 1),
      'plan_type', v_plan.plan_type
    )
  )
  ON CONFLICT (payment_id) DO NOTHING
  RETURNING * INTO v_created;

  IF v_created.id IS NULL THEN
    SELECT * INTO v_created FROM public.invoices WHERE payment_id = p_payment_id;
  END IF;

  RETURN v_created;
END;
$$;

-- 6. Update reconcile_verified_payment to distinguish partially_paid vs fully_paid + slot_confirmed_at and auto-issue invoice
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
    IF v_payment.provider_transaction_id = p_provider_transaction_id THEN
      PERFORM public.ensure_payment_invoice(v_payment.id);
      RETURN FALSE;
    END IF;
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

  UPDATE public.bookings
  SET booking_status = CASE WHEN v_outstanding = 0 THEN 'confirmed' ELSE 'partially_paid' END,
      payment_status = CASE WHEN v_outstanding = 0 THEN 'fully_paid' ELSE 'partially_paid' END,
      fully_paid_at = CASE WHEN v_outstanding = 0 THEN COALESCE(fully_paid_at, now()) ELSE fully_paid_at END,
      slot_confirmed_at = CASE WHEN v_outstanding = 0 THEN COALESCE(slot_confirmed_at, now()) ELSE slot_confirmed_at END,
      updated_at = now()
  WHERE id = v_payment.booking_id;

  PERFORM public.ensure_payment_invoice(v_payment.id);

  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, new_status, metadata)
  VALUES (
    v_payment.booking_id, 'provider_payment_verified', p_verified_by,
    CASE WHEN v_outstanding = 0 THEN 'fully_paid' ELSE 'partially_paid' END,
    jsonb_build_object(
      'payment_id', v_payment.id, 'order_id', p_provider_order_id,
      'transaction_id', p_provider_transaction_id, 'amount_cents', p_amount_cents,
      'outstanding_cents', v_outstanding
    )
  );
  RETURN TRUE;
END;
$$;

-- 7. Update reconcile_manual_transfer (Wise) with the same partial/full + invoice guarantees
CREATE OR REPLACE FUNCTION public.reconcile_manual_transfer(
  p_booking_id UUID,
  p_installment_id UUID,
  p_transfer_reference TEXT,
  p_amount_cents BIGINT,
  p_notes TEXT DEFAULT NULL
) RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_installment public.installments%ROWTYPE;
  v_plan public.payment_plans%ROWTYPE;
  v_booking_status TEXT;
  v_existing public.payments%ROWTYPE;
  v_payment_id UUID;
  v_outstanding BIGINT;
BEGIN
  IF p_transfer_reference IS NULL OR length(btrim(p_transfer_reference)) < 3 OR
     length(p_transfer_reference) > 120 OR p_amount_cents <= 0 THEN
    RAISE EXCEPTION 'Invalid Wise transfer details';
  END IF;

  SELECT * INTO v_existing
  FROM public.payments
  WHERE provider = 'wise' AND provider_transaction_id = btrim(p_transfer_reference)
  FOR UPDATE;
  IF FOUND THEN
    IF v_existing.booking_id = p_booking_id AND v_existing.installment_id = p_installment_id AND
       v_existing.amount_cents = p_amount_cents AND v_existing.payment_status = 'completed' THEN
      PERFORM public.ensure_payment_invoice(v_existing.id);
      RETURN FALSE;
    END IF;
    RAISE EXCEPTION 'Wise transfer reference has already been used';
  END IF;

  SELECT i.* INTO v_installment
  FROM public.installments AS i
  JOIN public.payment_plans AS pp ON pp.id = i.payment_plan_id
  WHERE i.id = p_installment_id AND pp.booking_id = p_booking_id
  FOR UPDATE OF i;
  IF NOT FOUND THEN RAISE EXCEPTION 'Booking installment not found'; END IF;
  IF v_installment.amount_cents <> p_amount_cents THEN RAISE EXCEPTION 'Transfer amount mismatch'; END IF;
  IF v_installment.status = 'paid' THEN RAISE EXCEPTION 'Installment is already paid'; END IF;

  SELECT * INTO v_plan FROM public.payment_plans
  WHERE id = v_installment.payment_plan_id FOR UPDATE;
  SELECT booking_status INTO v_booking_status FROM public.bookings
  WHERE id = p_booking_id FOR UPDATE;
  IF v_booking_status IS NULL OR v_booking_status IN ('cancelled', 'cancellation_requested') THEN
    RAISE EXCEPTION 'Booking is not eligible for payment';
  END IF;

  INSERT INTO public.payments (
    booking_id, payment_plan_id, installment_id, provider, provider_transaction_id,
    amount_cents, currency, payment_status, payment_method, verified_at, verified_by, raw_response
  ) VALUES (
    p_booking_id, v_plan.id, v_installment.id, 'wise', btrim(p_transfer_reference),
    p_amount_cents, v_installment.currency, 'completed', 'wise', now(),
    'admin_manual_reconciliation', jsonb_build_object('notes', left(coalesce(p_notes, ''), 1000))
  ) RETURNING id INTO v_payment_id;

  UPDATE public.installments
  SET status = 'paid', paid_at = now(), payment_id = v_payment_id, updated_at = now()
  WHERE id = v_installment.id;

  SELECT COALESCE(SUM(amount_cents), 0) INTO v_outstanding
  FROM public.installments
  WHERE payment_plan_id = v_plan.id AND status <> 'paid';

  UPDATE public.payment_plans
  SET outstanding_amount_cents = v_outstanding,
      status = CASE WHEN v_outstanding = 0 THEN 'completed' ELSE 'active' END,
      updated_at = now()
  WHERE id = v_plan.id;

  UPDATE public.bookings
  SET booking_status = CASE WHEN v_outstanding = 0 THEN 'confirmed' ELSE 'partially_paid' END,
      payment_status = CASE WHEN v_outstanding = 0 THEN 'fully_paid' ELSE 'partially_paid' END,
      fully_paid_at = CASE WHEN v_outstanding = 0 THEN COALESCE(fully_paid_at, now()) ELSE fully_paid_at END,
      slot_confirmed_at = CASE WHEN v_outstanding = 0 THEN COALESCE(slot_confirmed_at, now()) ELSE slot_confirmed_at END,
      updated_at = now()
  WHERE id = p_booking_id;

  PERFORM public.ensure_payment_invoice(v_payment_id);

  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, new_status, metadata)
  VALUES (p_booking_id, 'wise_manual_transfer_reconciled', 'admin_secret',
    CASE WHEN v_outstanding = 0 THEN 'fully_paid' ELSE 'partially_paid' END,
    jsonb_build_object('payment_id', v_payment_id, 'transfer_reference', btrim(p_transfer_reference),
      'amount_cents', p_amount_cents, 'outstanding_cents', v_outstanding, 'notes', left(coalesce(p_notes, ''), 1000)));

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.ensure_payment_invoice(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ensure_payment_invoice(UUID) TO service_role;

COMMIT;
