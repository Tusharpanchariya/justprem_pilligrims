import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { paymentsBlocked } from '@/lib/payments/health';
import { getPayPalAccessToken, getPayPalApiBaseUrl } from '@/lib/payments/paypal-server';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
  const traceId = req.headers.get('x-vercel-id') || crypto.randomUUID();
  try {
    let body: { bookingId?: unknown; installmentId?: unknown };
    try {
      body = await req.json();
    } catch {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const { bookingId, installmentId } = body;
    if (typeof bookingId !== 'string' || !UUID_PATTERN.test(bookingId) ||
        (installmentId !== undefined && (typeof installmentId !== 'string' || !UUID_PATTERN.test(installmentId)))) {
      return NextResponse.json({ error: 'A valid booking and installment are required.' }, { status: 400 });
    }

    const { data: booking, error: bookingError } = await supabaseServer
      .from('bookings')
      .select('id, booking_reference, customer_email, total_price_cents, currency, booking_status')
      .eq('id', bookingId)
      .maybeSingle();
    if (bookingError) {
      console.error('[create-paypal-order] Booking lookup failed:', bookingError);
      return NextResponse.json({ error: 'Unable to validate this booking.' }, { status: 503 });
    }
    if (!booking) return NextResponse.json({ error: 'Booking was not found.' }, { status: 404 });
    if (booking.booking_reference.startsWith('TEST-')) {
      return NextResponse.json({ error: 'This retired test booking cannot create a PayPal payment.' }, { status: 409 });
    }
    if (['cancelled', 'cancellation_requested'].includes(booking.booking_status)) {
      return NextResponse.json({ error: 'This booking is not eligible for payment.' }, { status: 409 });
    }
    if (booking.currency !== 'EUR') {
      return NextResponse.json({ error: 'This booking has an unsupported currency.' }, { status: 409 });
    }
    // The database refuses to record a payment for an unsigned booking, so never let PayPal take the money first.
    const { data: agreement, error: agreementError } = await supabaseServer
      .from('signed_agreements').select('id').eq('booking_id', booking.id).limit(1).maybeSingle();
    if (agreementError) return NextResponse.json({ error: 'Unable to validate this booking.' }, { status: 503 });
    if (!agreement) {
      return NextResponse.json({ error: 'This booking has no signed agreement, so it cannot be paid yet. Please make a new booking, or write to connect@justprem.in.' }, { status: 409 });
    }

    const { data: plan, error: planError } = await supabaseServer
      .from('payment_plans')
      .select('id, plan_type, total_amount_cents, currency, status')
      .eq('booking_id', booking.id)
      .maybeSingle();
    if (planError) {
      console.error('[create-paypal-order] Payment plan lookup failed:', planError);
      return NextResponse.json({ error: 'Unable to validate the payment plan.' }, { status: 503 });
    }
    if (!plan) return NextResponse.json({ error: 'Payment plan was not found.' }, { status: 409 });
    if (plan.currency !== booking.currency || Number(plan.total_amount_cents) !== Number(booking.total_price_cents)) {
      return NextResponse.json({ error: 'Booking and payment plan amounts do not match.' }, { status: 409 });
    }

    const { data: installments, error: installmentsError } = await supabaseServer
      .from('installments')
      .select('id, installment_number, amount_cents, currency, status')
      .eq('payment_plan_id', plan.id)
      .order('installment_number', { ascending: true });
    if (installmentsError) {
      console.error('[create-paypal-order] Installment lookup failed:', installmentsError);
      return NextResponse.json({ error: 'Unable to validate the payment schedule.' }, { status: 503 });
    }
    if (!installments?.length) return NextResponse.json({ error: 'No payable installment was found.' }, { status: 409 });

    const planTotalCents = Number(plan.total_amount_cents);
    const installmentTotalCents = installments.reduce((sum, item) => sum + Number(item.amount_cents), 0);
    if (!Number.isSafeInteger(planTotalCents) || planTotalCents <= 0 || installmentTotalCents !== planTotalCents ||
        installments.some((item) => item.currency !== plan.currency || !Number.isSafeInteger(Number(item.amount_cents)) || Number(item.amount_cents) <= 0)) {
      return NextResponse.json({ error: 'The saved payment schedule is inconsistent.' }, { status: 409 });
    }

    const installment = typeof installmentId === 'string'
      ? installments.find((item) => item.id === installmentId)
      : installments.find((item) => ['upcoming', 'overdue', 'failed'].includes(item.status));
    if (!installment) return NextResponse.json({ error: 'The requested installment does not belong to this booking.' }, { status: 404 });
    if (!['upcoming', 'overdue', 'failed'].includes(installment.status)) {
      return NextResponse.json({ error: 'This installment is not eligible for payment.' }, { status: 409 });
    }

    const amountCents = Number(installment.amount_cents);
    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'order_create_validated', bookingId: booking.id, installmentId: installment.id, amountCents, currency: plan.currency }));
    const { data: pendingPayments, error: pendingError } = await supabaseServer
      .from('payments')
      .select('id, amount_cents, currency, provider_invoice_id, provider_order_id')
      .eq('provider', 'paypal')
      .eq('installment_id', installment.id)
      .eq('payment_status', 'pending')
      .limit(1);
    if (pendingError) {
      console.error('[create-paypal-order] Pending payment lookup failed:', pendingError);
      return NextResponse.json({ error: 'Unable to validate an existing payment attempt.' }, { status: 503 });
    }

    let payment = pendingPayments?.[0] || null;
    if (payment && (Number(payment.amount_cents) !== amountCents || payment.currency !== plan.currency)) {
      return NextResponse.json({ error: 'An existing payment attempt has a different amount.' }, { status: 409 });
    }

    if (!payment) {
      const paymentId = crypto.randomUUID();
      const invoiceId = `${booking.booking_reference}-P${installment.installment_number}-${paymentId.slice(0, 8)}`;
      const { data: created, error: insertError } = await supabaseServer
        .from('payments')
        .insert({
          id: paymentId,
          booking_id: booking.id,
          payment_plan_id: plan.id,
          installment_id: installment.id,
          provider: 'paypal',
          provider_invoice_id: invoiceId,
          amount_cents: amountCents,
          currency: plan.currency,
          payment_status: 'pending',
          payment_method: 'paypal',
        })
        .select('id, amount_cents, currency, provider_invoice_id, provider_order_id')
        .single();

      if (insertError?.code === '23505') {
        const { data: concurrentPayment, error: concurrentError } = await supabaseServer
          .from('payments')
          .select('id, amount_cents, currency, provider_invoice_id, provider_order_id')
          .eq('provider', 'paypal')
          .eq('installment_id', installment.id)
          .eq('payment_status', 'pending')
          .maybeSingle();
        if (concurrentError || !concurrentPayment) {
          console.error('[create-paypal-order] Could not retrieve concurrent payment attempt:', concurrentError);
          return NextResponse.json({ error: 'A payment attempt is already being prepared. Please retry shortly.' }, { status: 409 });
        }
        payment = concurrentPayment;
      } else if (insertError || !created) {
        console.error('[create-paypal-order] Payment record insert failed:', insertError);
        return NextResponse.json({ error: 'Unable to create a payment record.' }, { status: 503 });
      } else {
        payment = created;
      }
    }

    if (Number(payment.amount_cents) !== amountCents || payment.currency !== plan.currency) {
      return NextResponse.json({ error: 'The payment record does not match the saved installment.' }, { status: 409 });
    }

    // Never let PayPal take money that the database would refuse to record.
    if (await paymentsBlocked()) {
      return NextResponse.json({ error: 'PayPal is not available at the moment, and nothing was charged. Please choose Wise, or try again later.' }, { status: 503 });
    }
    const token = await getPayPalAccessToken();
    const oldOrderId: string | null = payment.provider_order_id;
    if (oldOrderId) {
      // PayPal drops unfinished orders after a while, so only reuse one it still accepts.
      const oldResponse = await fetch(`${getPayPalApiBaseUrl()}/v2/checkout/orders/${encodeURIComponent(oldOrderId)}`, {
        headers: { Authorization: `Bearer ${token}` },
        cache: 'no-store',
      });
      if (!oldResponse.ok && oldResponse.status !== 404) {
        console.error('[create-paypal-order] Existing PayPal order lookup failed:', oldResponse.status);
        return NextResponse.json({ error: 'PayPal is not answering at the moment. Please try again shortly.' }, { status: 502 });
      }
      const oldStatus = oldResponse.ok ? (await oldResponse.json()).status : 'EXPIRED';
      if (oldStatus === 'COMPLETED') {
        // The order number lets the page confirm that payment instead of leaving the customer stuck.
        return NextResponse.json({ error: 'PayPal already has a payment for this installment and it is being confirmed. Please do not pay again.', orderId: oldOrderId }, { status: 409 });
      }
      if (!['EXPIRED', 'VOIDED'].includes(oldStatus)) return NextResponse.json({ orderId: oldOrderId });
    }

    const invoiceId = payment.provider_invoice_id || `${booking.booking_reference}-P${installment.installment_number}-${payment.id.slice(0, 8)}`;
    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_order_create_started', paymentId: payment.id, bookingId: booking.id, installmentId: installment.id, amountCents }));
    const orderResponse = await fetch(`${getPayPalApiBaseUrl()}/v2/checkout/orders`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        // Retries return the same PayPal order; replacing an expired order needs a new ID.
        'PayPal-Request-Id': oldOrderId ? `${payment.id}-${oldOrderId}` : payment.id,
      },
      body: JSON.stringify({
        intent: 'CAPTURE',
        purchase_units: [{
          reference_id: installment.id,
          custom_id: booking.id,
          invoice_id: invoiceId,
          description: `JustPrem Nepal retreat payment ${invoiceId}`,
          amount: { currency_code: plan.currency, value: (amountCents / 100).toFixed(2) },
        }],
      }),
      cache: 'no-store',
    });

    let order: { id?: unknown; name?: unknown };
    try {
      order = await orderResponse.json();
    } catch {
      order = {};
    }
    if (!orderResponse.ok || typeof order.id !== 'string') {
      console.error('[create-paypal-order] PayPal order creation failed:', orderResponse.status, order.name);
      return NextResponse.json({ error: 'PayPal could not create the payment request.' }, { status: 502 });
    }

    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'paypal_order_created', paymentId: payment.id, orderId: order.id, amountCents }));
    const { data: linkedPayment, error: updateError } = await supabaseServer
      .from('payments')
      .update({ provider_order_id: order.id })
      .eq('id', payment.id)
      .select('id')
      .maybeSingle();
    if (updateError || !linkedPayment) {
      console.error('[paypal-payment]', JSON.stringify({ traceId, stage: 'payment_order_link_failed', paymentId: payment.id, orderId: order.id, errorCode: updateError?.code || 'NO_ROW_UPDATED' }));
      return NextResponse.json({ error: 'PayPal created an order, but it could not be linked to the booking. Please retry.' }, { status: 503 });
    }

    console.info('[paypal-payment]', JSON.stringify({ traceId, stage: 'payment_order_linked', paymentId: payment.id, bookingId: booking.id, installmentId: installment.id, orderId: order.id }));
        return NextResponse.json({ orderId: order.id });
  } catch (error) {
    console.error('[create-paypal-order] Error:', error);
    return NextResponse.json({ error: 'Unable to start PayPal checkout.' }, { status: 500 });
  }
}
