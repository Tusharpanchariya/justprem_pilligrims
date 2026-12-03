BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_reminders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.bookings(id) ON DELETE CASCADE,
  installment_id UUID REFERENCES public.installments(id),
  recipient_email TEXT NOT NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  sent_by TEXT NOT NULL DEFAULT 'vercel_cron',
  sent_at TIMESTAMPTZ,
  delivery_status TEXT NOT NULL DEFAULT 'pending'
    CHECK (delivery_status IN ('pending', 'sent', 'delivered', 'failed')),
  provider_message_id TEXT,
  reminder_key TEXT,
  due_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.payment_reminders
  ADD COLUMN IF NOT EXISTS reminder_key TEXT,
  ADD COLUMN IF NOT EXISTS due_date DATE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payment_reminders_idempotency
  ON public.payment_reminders(reminder_key)
  WHERE reminder_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_payment_reminders_retry
  ON public.payment_reminders(delivery_status, due_date)
  WHERE delivery_status IN ('pending', 'failed');

ALTER TABLE public.payment_reminders ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.payment_reminders FROM anon, authenticated;
GRANT ALL ON public.payment_reminders TO service_role;

-- Restore the Wise reconciliation function if the historical rollback removed it.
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

  UPDATE public.bookings SET booking_status = 'confirmed', updated_at = now()
  WHERE id = p_booking_id;

  INSERT INTO public.payment_audit_logs (booking_id, action, performed_by, new_status, metadata)
  VALUES (p_booking_id, 'wise_manual_transfer_reconciled', 'admin_secret', 'completed',
    jsonb_build_object('payment_id', v_payment_id, 'transfer_reference', btrim(p_transfer_reference),
      'amount_cents', p_amount_cents, 'notes', left(coalesce(p_notes, ''), 1000)));

  RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.reconcile_manual_transfer(UUID, UUID, TEXT, BIGINT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.reconcile_manual_transfer(UUID, UUID, TEXT, BIGINT, TEXT) TO service_role;

COMMIT;
