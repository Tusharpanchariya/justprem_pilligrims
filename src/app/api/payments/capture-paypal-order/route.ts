import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { getPayPalAccessToken, getPayPalApiBaseUrl } from '@/lib/payments/paypal-server';
import { sendTransactionalEmail, EmailType } from '@/lib/email/email-service';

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
      if (completedBooking?.booking_status !== 'confirmed') {
        console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'completed_payment_booking_status_mismatch', bookingId: payment.booking_id }));
        return NextResponse.json({ error: 'The payment is recorded but the booking confirmation needs reconciliation. Do not pay again.' }, { status: 503 });
      }
      return NextResponse.json({
        success: true,
        status: 'completed',
        transactionId: payment.provider_transaction_id,
        amountCents: Number(payment.amount_cents),
        bookingReference: completedBooking?.booking_reference || null,
        bookingStatus: completedBooking?.booking_status || null,
      });
    }
    if (!['pending', 'pending_verification'].includes(payment.payment_status)) {
      return NextResponse.json({ error: 'Payment is not awaiting capture.' }, { status: 409 });
    }

    const { data: booking, error: bookingError } = await supabaseServer
      .from('bookings')
      .select('id, booking_reference, customer_email, total_price_cents')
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
      console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_capture_started', orderId }));
      response = await fetch(`${orderUrl}/capture`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: '{}',
        cache: 'no-store',
      });
      captureData = await response.json();
      if (!response.ok && captureData.name === 'ORDER_ALREADY_CAPTURED') {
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
    if (captureData.status !== 'COMPLETED' || capture?.status !== 'COMPLETED' ||
        purchaseUnit?.custom_id !== payment.booking_id || purchaseUnit?.reference_id !== payment.installment_id ||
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
        savedPayment.data?.payment_status !== 'completed' ||
        savedPayment.data?.provider_transaction_id !== capture.id ||
        savedBooking.data?.booking_status !== 'confirmed' ||
        savedInstallment.data?.status !== 'paid') {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'database_readback_failed', paymentId: payment.id, bookingId: payment.booking_id }));
      return NextResponse.json({ error: 'PayPal received the payment, but the saved booking could not yet be verified. Do not pay again; retry payment verification.' }, { status: 503 });
    }

    // Trigger transactional confirmation email (non-blocking)
    try {
      const { data: bookingForEmail } = await supabaseServer
        .from('bookings')
        .select('id, booking_reference, customer_name, customer_email, departure_date')
        .eq('id', payment.booking_id)
        .maybeSingle();

      const { data: plan } = await supabaseServer
        .from('payment_plans')
        .select('id, plan_type, total_amount_cents, outstanding_amount_cents')
        .eq('booking_id', payment.booking_id)
        .maybeSingle();

      const { data: installment } = payment.installment_id
        ? await supabaseServer
            .from('installments')
            .select('installment_number')
            .eq('id', payment.installment_id)
            .maybeSingle()
        : { data: null };

      if (bookingForEmail) {
        const remainingCents = Number(plan?.outstanding_amount_cents ?? 0);
        const installmentNum = installment?.installment_number ?? 1;
        const formattedPaid = `€${(paidCents / 100).toLocaleString('en-US', { minimumFractionDigits: 0 })}`;
        const formattedRemaining = remainingCents > 0 ? `€${(remainingCents / 100).toLocaleString('en-US', { minimumFractionDigits: 0 })}` : '€0';

        let emailType: EmailType = 'subsequent_payment_confirmation';
        if (remainingCents <= 0) {
          emailType = 'final_payment_confirmation';
        } else if (installmentNum === 1 || plan?.plan_type === 'full') {
          emailType = 'initial_payment_confirmation';
        }

        await sendTransactionalEmail({
          to: bookingForEmail.customer_email,
          customerName: bookingForEmail.customer_name,
          bookingReference: bookingForEmail.booking_reference,
          type: emailType,
          retreatTitle: 'Heart of the Himalayas – Nepal Retreat',
          departureDate: bookingForEmail.departure_date,
          amountFormatted: formattedPaid,
          remainingBalanceFormatted: formattedRemaining,
          installmentNumber: installmentNum,
          paymentMethod: 'PayPal',
          transactionReference: capture.id,
        });
      }
    } catch (emailErr) {
      console.warn('[capture-paypal-order] Email notification warning (non-fatal):', emailErr);
    }

    return NextResponse.json({
      success: true,
      status: 'completed',
      transactionId: capture.id,
      amountCents: paidCents,
      bookingReference: savedBooking.data.booking_reference,
      bookingStatus: savedBooking.data.booking_status,
      duplicate: reconciled === false,
    });
  } catch (error) {
    console.error('[capture-paypal-order] Error:', error);
    return NextResponse.json({ error: 'Unable to verify PayPal payment.' }, { status: 500 });
  }
}
