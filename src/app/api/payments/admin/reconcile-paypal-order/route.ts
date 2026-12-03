import { timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { sendTransactionalEmail, type EmailType } from '@/lib/email/email-service';
import { supabaseServer } from '@/lib/supabase-server';
import { getPayPalAccessToken, getPayPalApiBaseUrl } from '@/lib/payments/paypal-server';

export const dynamic = 'force-dynamic';

function isAdmin(req: NextRequest): boolean {
  const secret = process.env.ADMIN_SECRET || '';
  const supplied = Buffer.from(req.headers.get('x-admin-secret') || '');
  const expected = Buffer.from(secret);
  return Boolean(secret && supplied.length === expected.length && timingSafeEqual(supplied, expected));
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const traceId = req.headers.get('x-vercel-id') || crypto.randomUUID();
  if (!isAdmin(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  try {
    const body = await req.json();
    const orderId = typeof body?.orderId === 'string' ? body.orderId.trim() : '';
    if (!orderId || orderId.length > 128) {
      return NextResponse.json({ error: 'A valid PayPal order ID is required.' }, { status: 400 });
    }

    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_started', orderId }));
    const token = await getPayPalAccessToken();
    const verifyResponse = await fetch(
      `${getPayPalApiBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}`,
      { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' },
    );
    const order = await verifyResponse.json();
    if (!verifyResponse.ok) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_paypal_lookup_failed', orderId, httpStatus: verifyResponse.status, paypalError: order.name }));
      return NextResponse.json({ error: 'PayPal could not verify this order.' }, { status: 502 });
    }

    const purchaseUnit = order.purchase_units?.[0];
    const capture = purchaseUnit?.payments?.captures?.[0];
    if (order.status !== 'COMPLETED' || capture?.status !== 'COMPLETED' || typeof capture.id !== 'string' ||
        typeof purchaseUnit?.custom_id !== 'string' || !UUID_PATTERN.test(purchaseUnit.custom_id) ||
        typeof purchaseUnit?.reference_id !== 'string' || !UUID_PATTERN.test(purchaseUnit.reference_id)) {
      console.warn('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_order_not_completed_or_unmappable', orderId, paypalStatus: order.status }));
      return NextResponse.json({ error: 'This order is not a completed, verifiable payment for a JustPrem booking.' }, { status: 409 });
    }

    const paidCents = Math.round(Number(capture.amount?.value) * 100);
    const currency = capture.amount?.currency_code;
    if (!Number.isSafeInteger(paidCents) || paidCents <= 0 || currency !== 'EUR' ||
        purchaseUnit.amount?.currency_code !== currency ||
        Math.round(Number(purchaseUnit.amount?.value) * 100) !== paidCents) {
      return NextResponse.json({ error: 'The PayPal capture amount or currency is invalid.' }, { status: 409 });
    }

    const bookingId = purchaseUnit.custom_id;
    const installmentId = purchaseUnit.reference_id;
    const { data: booking, error: bookingError } = await supabaseServer.from('bookings')
      .select('id, booking_reference, customer_name, customer_email, departure_date, total_price_cents, currency, booking_status')
      .eq('id', bookingId).maybeSingle();
    if (bookingError || !booking) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_booking_lookup_failed', bookingId, errorCode: bookingError?.code }));
      return NextResponse.json({ error: 'The PayPal order could not be matched to a saved booking.' }, { status: 503 });
    }
    if (['cancelled', 'cancellation_requested'].includes(booking.booking_status) || booking.currency !== currency) {
      return NextResponse.json({ error: 'The booking is not eligible for payment reconciliation.' }, { status: 409 });
    }

    if (booking.booking_reference.startsWith('TEST-')) {
      return NextResponse.json({ error: 'Retired test bookings cannot be reconciled as retreat payments.' }, { status: 409 });
    }

    const { data: plan, error: planError } = await supabaseServer.from('payment_plans')
      .select('id, plan_type, total_amount_cents, currency').eq('booking_id', booking.id).maybeSingle();
    if (planError || !plan || plan.currency !== currency || Number(plan.total_amount_cents) !== Number(booking.total_price_cents)) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_plan_lookup_failed', bookingId, errorCode: planError?.code }));
      return NextResponse.json({ error: 'The saved payment plan does not match the booking.' }, { status: 503 });
    }

    const { data: installment, error: installmentError } = await supabaseServer.from('installments')
      .select('id, payment_plan_id, installment_number, amount_cents, currency, status')
      .eq('id', installmentId).eq('payment_plan_id', plan.id).maybeSingle();
    if (installmentError || !installment || installment.currency !== currency ||
        Number(installment.amount_cents) !== paidCents || !['upcoming', 'overdue', 'failed', 'pending_verification', 'paid'].includes(installment.status)) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_installment_mismatch', bookingId, installmentId, errorCode: installmentError?.code }));
      return NextResponse.json({ error: 'The verified PayPal amount does not match an unpaid saved installment.' }, { status: 409 });
    }

    const { data: existing, error: existingError } = await supabaseServer.from('payments')
      .select('id, booking_id, payment_plan_id, installment_id, amount_cents, currency, payment_status, provider_transaction_id')
      .eq('provider', 'paypal').eq('provider_order_id', orderId).maybeSingle();
    if (existingError) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_payment_lookup_failed', orderId, errorCode: existingError.code }));
      return NextResponse.json({ error: 'Unable to check the existing payment record.' }, { status: 503 });
    }

    let paymentId: string;
    if (existing) {
      if (existing.booking_id !== booking.id || existing.payment_plan_id !== plan.id ||
          existing.installment_id !== installment.id || Number(existing.amount_cents) !== paidCents || existing.currency !== currency) {
        return NextResponse.json({ error: 'The existing payment record conflicts with the verified PayPal order.' }, { status: 409 });
      }
      if (existing.payment_status === 'completed') {
        if (existing.provider_transaction_id !== capture.id) {
          return NextResponse.json({ error: 'This order was reconciled with a different capture.' }, { status: 409 });
        }
        return NextResponse.json({ success: true, status: 'completed', transactionId: capture.id, duplicate: true });
      }
      if (installment.status === 'paid' || !['pending', 'pending_verification'].includes(existing.payment_status)) {
        return NextResponse.json({ error: 'The saved payment record is not eligible for reconciliation.' }, { status: 409 });
      }
      paymentId = existing.id;
    } else {
      if (installment.status === 'paid') return NextResponse.json({ error: 'The installment is already paid but has no matching payment record; manual review is required.' }, { status: 409 });
      const { data: usedCapture, error: captureLookupError } = await supabaseServer.from('payments')
        .select('id').eq('provider', 'paypal').eq('provider_transaction_id', capture.id).maybeSingle();
      if (captureLookupError || usedCapture) {
        console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_capture_uniqueness_check_failed', orderId, errorCode: captureLookupError?.code }));
        return NextResponse.json({ error: 'This capture is already linked or could not be checked.' }, { status: 409 });
      }
      const { data: pending, error: pendingError } = await supabaseServer.from('payments')
        .select('id, provider_order_id').eq('provider', 'paypal').eq('installment_id', installment.id)
        .in('payment_status', ['pending', 'pending_verification']).limit(1).maybeSingle();
      if (pendingError || pending) {
        console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_pending_payment_conflict', orderId, errorCode: pendingError?.code }));
        return NextResponse.json({ error: 'Another payment attempt is already linked to this installment; manual review is required.' }, { status: 409 });
      }
      const { data: created, error: insertError } = await supabaseServer.from('payments').insert({
        booking_id: booking.id,
        payment_plan_id: plan.id,
        installment_id: installment.id,
        provider: 'paypal',
        provider_transaction_id: capture.id,
        provider_invoice_id: typeof purchaseUnit.invoice_id === 'string' ? purchaseUnit.invoice_id : null,
        provider_order_id: orderId,
        amount_cents: paidCents,
        currency,
        payment_status: 'pending',
        payment_method: 'paypal',
      }).select('id').single();
      if (insertError || !created) {
        console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_payment_insert_failed', orderId, errorCode: insertError?.code }));
        return NextResponse.json({ error: 'The verified capture could not be linked safely; no payment status was changed.' }, { status: 503 });
      }
      paymentId = created.id;
    }

    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_reconciliation_started', paymentId, bookingId, installmentId, orderId, transactionId: capture.id, amountCents: paidCents }));
    const { data: reconciled, error: reconcileError } = await supabaseServer.rpc('reconcile_verified_payment', {
      p_provider_order_id: orderId,
      p_provider_transaction_id: capture.id,
      p_amount_cents: paidCents,
      p_raw_response: { orderId, captureId: capture.id, status: capture.status, amount: capture.amount },
      p_verified_by: 'paypal_admin_recovery',
    });
    if (reconcileError || typeof reconciled !== 'boolean') {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_reconciliation_failed', paymentId, orderId, errorCode: reconcileError?.code || 'INVALID_RPC_RESULT' }));
      return NextResponse.json({ error: 'PayPal confirms the capture, but database reconciliation failed; retry recovery after resolving the database error.' }, { status: 503 });
    }
    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_reconciliation_complete', paymentId, bookingId, orderId, transactionId: capture.id, duplicate: reconciled === false }));
    if (reconciled) {
      try {
        const { data: updatedPlan, error: updatedPlanError } = await supabaseServer.from('payment_plans')
          .select('outstanding_amount_cents, total_amount_cents, plan_type').eq('id', plan.id).maybeSingle();
        if (updatedPlanError || !updatedPlan) {
          console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_email_plan_lookup_failed', bookingId, errorCode: updatedPlanError?.code }));
        } else {
          const remainingCents = Number(updatedPlan.outstanding_amount_cents);
          const emailType: EmailType = remainingCents <= 0
            ? 'final_payment_confirmation'
            : installment.installment_number === 1 || updatedPlan.plan_type === 'full'
              ? 'initial_payment_confirmation'
              : 'subsequent_payment_confirmation';
          const emailResult = await sendTransactionalEmail({
            to: booking.customer_email,
            customerName: booking.customer_name,
            bookingReference: booking.booking_reference,
            type: emailType,
            retreatTitle: 'Heart of the Himalayas – Nepal Retreat',
            departureDate: booking.departure_date,
            amountFormatted: `€${(paidCents / 100).toFixed(2)}`,
            totalFormatted: `€${(Number(updatedPlan.total_amount_cents) / 100).toFixed(2)}`,
            remainingBalanceFormatted: `€${(remainingCents / 100).toFixed(2)}`,
            installmentNumber: installment.installment_number,
            paymentMethod: 'PayPal',
            transactionReference: capture.id,
          });
          console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_confirmation_email_result', bookingId, success: emailResult.success, duplicate: emailResult.duplicate === true }));
        }
      } catch (emailError) {
        console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_confirmation_email_failed', bookingId, message: emailError instanceof Error ? emailError.message : 'Unknown error' }));
      }
    }
    return NextResponse.json({ success: true, status: 'completed', transactionId: capture.id, duplicate: reconciled === false });
  } catch (error) {
    console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'recovery_failed', message: error instanceof Error ? error.message : 'Unknown error' }));
    return NextResponse.json({ error: 'Unable to safely reconcile this PayPal payment.' }, { status: 500 });
  }
}
