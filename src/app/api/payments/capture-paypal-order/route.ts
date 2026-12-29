import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { getPayPalAccessToken, getPayPalApiBaseUrl } from '@/lib/payments/paypal-server';
import { sendPaymentConfirmationEmail } from '@/lib/email/payment-confirmations';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const traceId = req.headers.get('x-vercel-id') || crypto.randomUUID();
    const { orderId } = await req.json();
    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'capture_request_received' }));
    if (typeof orderId !== 'string' || orderId.length > 128) {
      return NextResponse.json({ error: 'A valid PayPal order ID is required.' }, { status: 400 });
    }

    const { data: payment, error: paymentError } = await supabaseServer.from('payments')
      .select('id, booking_id, payment_plan_id, installment_id, amount_cents, currency, payment_status, provider_transaction_id')
      .eq('provider', 'paypal').eq('provider_order_id', orderId).maybeSingle();
    if (paymentError) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'payment_lookup_failed', code: paymentError.code }));
      return NextResponse.json({ error: 'Unable to look up the payment order.' }, { status: 503 });
    }
    if (!payment) return NextResponse.json({ error: 'Payment order was not found.' }, { status: 404 });
    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'payment_record_found', paymentId: payment.id, bookingId: payment.booking_id, orderId }));
    if (payment.payment_status === 'completed' && payment.provider_transaction_id) {
      const { data: completedBooking } = await supabaseServer.from('bookings')
        .select('booking_reference, booking_status').eq('id', payment.booking_id).maybeSingle();
      if (!['confirmed', 'partially_paid'].includes(completedBooking?.booking_status || '')) {
        console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'completed_payment_booking_status_mismatch', bookingId: payment.booking_id }));
        return NextResponse.json({ error: 'The payment is recorded but the booking confirmation needs reconciliation. Do not pay again.' }, { status: 503 });
      }
      const emailResult = await sendPaymentConfirmationEmail({
        bookingId: payment.booking_id,
        installmentId: payment.installment_id,
        amountCents: Number(payment.amount_cents),
        transactionReference: payment.provider_transaction_id,
        paymentMethod: 'PayPal',
        paymentId: payment.id,
      });
      return NextResponse.json({
        success: true,
        status: 'completed',
        transactionId: payment.provider_transaction_id,
        amountCents: Number(payment.amount_cents),
        bookingReference: completedBooking?.booking_reference || null,
        bookingStatus: completedBooking?.booking_status || null,
        emailSent: emailResult.success,
      });
    }
    if (!['pending', 'pending_verification'].includes(payment.payment_status)) {
      return NextResponse.json({ error: 'Payment is not awaiting capture.' }, { status: 409 });
    }

    const { data: booking, error: bookingError } = await supabaseServer
      .from('bookings')
      .select('id, booking_reference, booking_status')
      .eq('id', payment.booking_id)
      .maybeSingle();
    if (bookingError || !booking) {
      console.error('[capture-paypal-order] Booking lookup failed:', bookingError);
      return NextResponse.json({ error: 'Unable to validate the booking for capture.' }, { status: 503 });
    }
    if (booking.booking_reference.startsWith('TEST-')) {
      return NextResponse.json({ error: 'This retired test booking cannot be captured.' }, { status: 409 });
    }

    const token = await getPayPalAccessToken();
    const orderUrl = `${getPayPalApiBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}`;
    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_order_lookup_started', orderId }));
    let response = await fetch(orderUrl, {
      headers: { Authorization: `Bearer ${token}` },
      cache: 'no-store',
    });
    let captureData = await response.json();
    if (!response.ok) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_order_lookup_failed', orderId, httpStatus: response.status, paypalError: captureData.name }));
      return NextResponse.json({ error: 'PayPal could not verify this order.' }, { status: 502 });
    }

    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_order_status', orderId, status: captureData.status }));
    if (captureData.status !== 'COMPLETED') {
      if (captureData.status !== 'APPROVED') {
        return NextResponse.json({ error: 'PayPal has not approved this order for capture.' }, { status: 409 });
      }
      // Last check before money moves: the booking may have been cancelled, or this part paid by Wise, in the meantime.
      const [{ data: due, error: dueError }, { data: agreement, error: agreementError }] = await Promise.all([
        supabaseServer.from('installments').select('status').eq('id', payment.installment_id).maybeSingle(),
        supabaseServer.from('signed_agreements').select('id').eq('booking_id', booking.id).limit(1).maybeSingle(),
      ]);
      if (dueError || agreementError) {
        return NextResponse.json({ error: 'The booking could not be checked, so nothing was charged. Please try again.' }, { status: 503 });
      }
      if (!agreement || !due || !['upcoming', 'overdue', 'failed'].includes(due.status) ||
          ['cancelled', 'cancellation_requested'].includes(booking.booking_status)) {
        return NextResponse.json({
          code: 'PAYMENT_DECLINED',
          error: 'This payment is no longer due, so nothing was charged. Please open My booking to see the current status.',
        }, { status: 409 });
      }
      console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_capture_started', orderId }));
      response = await fetch(`${orderUrl}/capture`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
          // Without this PayPal sends a short reply that leaves out the booking ID checked below.
          Prefer: 'return=representation',
        },
        body: '{}',
        cache: 'no-store',
      });
      captureData = await response.json();
      const issue = response.ok ? '' : captureData.details?.[0]?.issue;
      if (issue === 'INSTRUMENT_DECLINED') {
        console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_capture_declined', orderId }));
        return NextResponse.json({
          code: 'PAYMENT_DECLINED',
          error: 'Your card or bank declined this payment, so nothing was charged. Please try another way to pay.',
        }, { status: 402 });
      }
      if (issue === 'ORDER_ALREADY_CAPTURED') {
        console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_capture_already_completed', orderId }));
        response = await fetch(orderUrl, {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        });
        captureData = await response.json();
      }
    }
    if (!response.ok) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_capture_failed', orderId, httpStatus: response.status, paypalError: captureData.name }));
      return NextResponse.json({ error: 'PayPal has not confirmed this payment.' }, { status: 502 });
    }
    const purchaseUnit = captureData.purchase_units?.[0];
    const capture = purchaseUnit?.payments?.captures?.[0];
    if (capture?.status === 'PENDING') {
      return NextResponse.json({ error: 'PayPal is still reviewing this payment. Please do not pay again.' }, { status: 409 });
    }
    if (['DECLINED', 'FAILED'].includes(capture?.status)) {
      // Closes this attempt, so the next one starts with a new PayPal order.
      const { error: failError } = await supabaseServer.rpc('mark_payment_failed', {
        p_provider_order_id: orderId, p_provider_transaction_id: capture.id, p_reason: capture.status,
      });
      if (failError) console.error('[capture-paypal-order] Declined payment could not be closed:', failError.code);
      return NextResponse.json({
        code: 'PAYMENT_DECLINED',
        error: 'PayPal declined this payment. Please try another way to pay.',
      }, { status: 402 });
    }
    const paidBookingId = purchaseUnit?.custom_id ?? capture?.custom_id;
    if (captureData.status !== 'COMPLETED' || capture?.status !== 'COMPLETED' ||
        paidBookingId !== payment.booking_id || purchaseUnit?.reference_id !== payment.installment_id ||
        capture.amount?.currency_code !== payment.currency) {
      return NextResponse.json({ error: 'PayPal payment details did not match this booking.' }, { status: 409 });
    }
    const paidCents = Math.round(Number(capture.amount.value) * 100);
    if (!Number.isSafeInteger(paidCents) || paidCents !== Number(payment.amount_cents) || !capture.id) {
      return NextResponse.json({ error: 'PayPal confirmed an unexpected amount; payment needs review.' }, { status: 409 });
    }

    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_capture_verified', paymentId: payment.id, orderId, transactionId: capture.id, amountCents: paidCents }));
    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'supabase_reconciliation_started', paymentId: payment.id, orderId, transactionId: capture.id, amountCents: paidCents }));
    const { data: reconciled, error: reconcileError } = await supabaseServer.rpc('reconcile_verified_payment', {
      p_provider_order_id: orderId,
      p_provider_transaction_id: capture.id,
      p_amount_cents: paidCents,
      p_raw_response: { orderId, captureId: capture.id, status: capture.status, amount: capture.amount },
      p_verified_by: 'paypal_capture_api',
    });
    if (reconcileError || typeof reconciled !== 'boolean') {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'supabase_reconciliation_failed', paymentId: payment.id, orderId, errorCode: reconcileError?.code || 'INVALID_RPC_RESULT' }));
      return NextResponse.json({ error: 'Payment was received but booking reconciliation needs review.' }, { status: 503 });
    }

    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'supabase_reconciliation_complete', paymentId: payment.id, bookingId: payment.booking_id, orderId, transactionId: capture.id, duplicate: reconciled === false }));

    // Confirm the transactional RPC is visible in the persisted rows before telling
    // the browser that checkout is complete. This catches missing/incorrect DB setup.
    const [savedPayment, savedBooking, savedInstallment] = await Promise.all([
      supabaseServer.from('payments').select('payment_status, provider_transaction_id')
        .eq('id', payment.id).maybeSingle(),
      supabaseServer.from('bookings').select('booking_reference, booking_status')
        .eq('id', payment.booking_id).maybeSingle(),
      payment.installment_id
        ? supabaseServer.from('installments').select('status').eq('id', payment.installment_id).maybeSingle()
        : Promise.resolve({ data: { status: 'paid' }, error: null }),
    ]);
    if (savedPayment.error || savedBooking.error || savedInstallment.error ||
        !savedPayment.data || !savedBooking.data || !savedInstallment.data ||
        savedPayment.data.payment_status !== 'completed' ||
        savedPayment.data.provider_transaction_id !== capture.id ||
        !['confirmed', 'partially_paid'].includes(savedBooking.data.booking_status) ||
        savedInstallment.data.status !== 'paid') {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'database_readback_failed', paymentId: payment.id, bookingId: payment.booking_id }));
      return NextResponse.json({ error: 'PayPal received the payment, but the saved booking could not yet be verified. Do not pay again; retry payment verification.' }, { status: 503 });
    }

    // Confirmation delivery is retriable/idempotent and never rolls back a paid capture.
    const emailResult = await sendPaymentConfirmationEmail({
      bookingId: payment.booking_id,
      installmentId: payment.installment_id,
      amountCents: paidCents,
      transactionReference: capture.id,
      paymentMethod: 'PayPal',
      paymentId: payment.id,
    });
    if (!emailResult.success) console.error('[capture-paypal-order] Payment succeeded, but confirmation email failed:', emailResult.error);

    return NextResponse.json({
      success: true,
      status: 'completed',
      transactionId: capture.id,
      amountCents: paidCents,
      bookingReference: savedBooking.data.booking_reference,
      bookingStatus: savedBooking.data.booking_status,
      emailSent: emailResult.success,
      duplicate: reconciled === false,
    });
  } catch (error) {
    console.error('[capture-paypal-order] Error:', error);
    return NextResponse.json({ error: 'Unable to verify PayPal payment.' }, { status: 500 });
  }
}
