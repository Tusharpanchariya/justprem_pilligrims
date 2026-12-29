-- Lets the live tables accept every status that the payment functions write.
-- Run 20261209000000_invoices_and_slot_confirmation.sql first. Both files are safe to run again.
-- Existing rules are only widened: whatever was allowed before stays allowed.
DO $$
DECLARE
  v_rule RECORD;
  v_column RECORD;
BEGIN
  FOR v_column IN
    SELECT w.tab, w.col, w.vals, a.attnum, a.attrelid
    FROM (VALUES
      ('bookings', 'booking_status', ARRAY['pending', 'partially_paid', 'confirmed', 'cancellation_requested', 'cancelled']),
      ('payment_plans', 'status', ARRAY['pending_first_payment', 'active', 'completed', 'cancelled']),
      ('installments', 'status', ARRAY['upcoming', 'paid', 'overdue', 'refunded', 'cancelled']),
      ('payments', 'payment_status', ARRAY['pending', 'completed', 'failed', 'refunded'])
    ) AS w(tab, col, vals)
    JOIN pg_attribute a ON a.attrelid = ('public.' || w.tab)::regclass AND a.attname = w.col
  LOOP
    FOR v_rule IN
      SELECT conname, pg_get_expr(conbin, conrelid) AS expr
      FROM pg_constraint
      WHERE conrelid = v_column.attrelid AND contype = 'c' AND conkey = ARRAY[v_column.attnum]
    LOOP
      CONTINUE WHEN (SELECT bool_and(position(quote_literal(x) IN v_rule.expr) > 0) FROM unnest(v_column.vals) x);
      EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', v_column.tab, v_rule.conname);
      EXECUTE format('ALTER TABLE public.%I ADD CONSTRAINT %I CHECK ((%s) OR %I = ANY (%L::text[]))',
        v_column.tab, v_rule.conname, v_rule.expr, v_column.col, v_column.vals);
    END LOOP;
  END LOOP;
END;
$$;

-- The API must see the new functions and columns at once.
NOTIFY pgrst, 'reload schema';
