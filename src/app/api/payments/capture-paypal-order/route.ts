import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { getPayPalAccessToken, getPayPalApiBaseUrl } from '@/lib/payments/paypal-server';
import { sendTransactionalEmail, EmailType } from '@/lib/email/email-service';
import { getEffectiveRetreatPrices, isAuthorizedPaymentTestEmail, isRetreatPaymentTestMode, PAYMENT_TEST_PRICE_CENTS } from '@/lib/payments/server-pricing';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const { orderId } = await req.json();
    if (typeof orderId !== 'string' || orderId.length > 128) {
      return NextResponse.json({ error: 'A valid PayPal order ID is required.' }, { status: 400 });
    }

    const { data: payment, error: paymentError } = await supabaseServer.from('payments')
      .select('id, booking_id, payment_plan_id, installment_id, amount_cents, currency, payment_status, provider_transaction_id')
      .eq('provider', 'paypal').eq('provider_order_id', orderId).maybeSingle();
    if (paymentError || !payment) return NextResponse.json({ error: 'Payment order was not found.' }, { status: 404 });
    if (payment.payment_status === 'completed' && payment.provider_transaction_id) {
      return NextResponse.json({ success: true, status: 'completed', transactionId: payment.provider_transaction_id });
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
    const markedAsPaymentTest = booking.booking_reference.startsWith('TEST-');
    if (markedAsPaymentTest !== isRetreatPaymentTestMode() ||
        (markedAsPaymentTest && !isAuthorizedPaymentTestEmail(booking.customer_email))) {
      return NextResponse.json({ error: 'This payment is not eligible for capture in the current mode.' }, { status: 409 });
    }
    if (markedAsPaymentTest) {
      try {
        getEffectiveRetreatPrices();
      } catch (error) {
        console.error('[capture-paypal-order] Payment test configuration error:', error);
        return NextResponse.json({ error: 'Payment test configuration is unavailable.' }, { status: 503 });
      }
      if (Number(booking.total_price_cents) !== PAYMENT_TEST_PRICE_CENTS) {
        return NextResponse.json({ error: 'The test booking total is not EUR 10.00.' }, { status: 409 });
      }
    }

    const token = await getPayPalAccessToken();
    let response = await fetch(`${getPayPalApiBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}/capture`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
      cache: 'no-store',
    });
    let captureData = await response.json();
    if (!response.ok && captureData.name === 'ORDER_ALREADY_CAPTURED') {
      response = await fetch(`${getPayPalApiBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
      });
      captureData = await response.json();
    }
    if (!response.ok) {
      console.error('[capture-paypal-order] PayPal capture rejected:', response.status, captureData.name);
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

    const { data: reconciled, error: reconcileError } = await supabaseServer.rpc('reconcile_verified_payment', {
      p_provider_order_id: orderId,
      p_provider_transaction_id: capture.id,
      p_amount_cents: paidCents,
      p_raw_response: { orderId, captureId: capture.id, status: capture.status, amount: capture.amount },
      p_verified_by: 'paypal_capture_api',
    });
    if (reconcileError) {
      console.error('[capture-paypal-order] Reconciliation failed:', reconcileError);
      return NextResponse.json({ error: 'Payment was received but booking reconciliation needs review.' }, { status: 503 });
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
        .select('id, plan_type, total_amount_cents, remaining_balance_cents')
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
        const remainingCents = Number(plan?.remaining_balance_cents ?? 0);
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
          paymentTest: markedAsPaymentTest,
        });
      }
    } catch (emailErr) {
      console.warn('[capture-paypal-order] Email notification warning (non-fatal):', emailErr);
    }

    return NextResponse.json({ success: true, status: 'completed', transactionId: capture.id, duplicate: reconciled === false });
  } catch (error) {
    console.error('[capture-paypal-order] Error:', error);
    return NextResponse.json({ error: 'Unable to verify PayPal payment.' }, { status: 500 });
  }
}
