import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { sendTransactionalEmail } from '@/lib/email/email-service';
import { formatCentsToEuros } from '@/lib/payments/plans';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { bookingReference, email, installmentNumber = 1 } = body;
    if (typeof bookingReference !== 'string' || typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
        !Number.isInteger(installmentNumber) || installmentNumber < 1 || installmentNumber > 3) {
      return NextResponse.json({ error: 'Booking reference, valid email and installment number are required.' }, { status: 400 });
    }
    const { data: booking } = await supabaseServer.from('bookings').select('id, booking_reference, customer_name, customer_email, departure_date, booking_status')
      .eq('booking_reference', bookingReference.trim().toUpperCase()).maybeSingle();
    if (!booking) return NextResponse.json({ error: 'Booking not found.' }, { status: 404 });
    if (booking.customer_email.toLowerCase() !== email.trim().toLowerCase()) {
      return NextResponse.json({ error: 'Booking not found. Check the booking email.' }, { status: 404 });
    }
    if (['cancelled', 'cancellation_requested'].includes(booking.booking_status)) {
      return NextResponse.json({ error: 'This booking is cancelled, so no payment is due.' }, { status: 409 });
    }
    const { data: signedAgreement } = await supabaseServer.from('signed_agreements')
      .select('id').eq('booking_id', booking.id).maybeSingle();
    if (!signedAgreement) return NextResponse.json({ error: 'This booking has no signed agreement, so it cannot be paid yet. Please make a new booking, or write to connect@justprem.in.' }, { status: 409 });
    const { data: plan } = await supabaseServer.from('payment_plans').select('id, total_amount_cents, outstanding_amount_cents')
      .eq('booking_id', booking.id).maybeSingle();
    if (!plan) return NextResponse.json({ error: 'Payment schedule not found.' }, { status: 404 });
    const { data: installment } = await supabaseServer.from('installments')
      .select('amount_cents, currency, status, due_date, installment_number')
      .eq('payment_plan_id', plan.id).eq('installment_number', installmentNumber).maybeSingle();
    if (!installment || installment.status === 'paid' || installment.status === 'refunded') {
      return NextResponse.json({ error: 'This installment is not payable.' }, { status: 409 });
    }
    const amountCents = Number(installment.amount_cents);
    const ref = `${booking.booking_reference}-P${installmentNumber}`;
    const formattedAmount = formatCentsToEuros(amountCents);
    const formattedRemaining = formatCentsToEuros(Number(plan.outstanding_amount_cents));
    const instructions = {
      accountName: 'VITTHAL PREM TRAVELS LLP',
      iban: 'BE75 9059 5938 2951',
      bic: 'TRWIBEB1XXX',
      bank: 'Wise (Formerly TransferWise)',
      currency: installment.currency,
      amount: formattedAmount,
      amountCents,
      reference: ref,
      note: `Please use the reference "${ref}" exactly when making your transfer so we can match your payment to your booking.`,
      bookingReference: booking.booking_reference,
      installmentNumber,
      dueDate: installment.due_date,
    };

    const emailResult = await sendTransactionalEmail({
      to: booking.customer_email,
      customerName: booking.customer_name,
      bookingReference: booking.booking_reference,
      type: 'wise_payment_instructions',
      retreatTitle: 'Heart of the Himalayas – Nepal Retreat',
      departureDate: booking.departure_date,
      amountFormatted: formattedAmount,
      totalFormatted: formatCentsToEuros(Number(plan.total_amount_cents)),
      remainingBalanceFormatted: formattedRemaining,
      installmentNumber,
      dueDateFormatted: installment.due_date,
      paymentMethod: 'Wise bank transfer',
      wiseInstructions: instructions,
    });

    return NextResponse.json({
      success: true,
      instructions,
      emailSent: emailResult.success,
      emailMessage: emailResult.success
        ? 'Wise transfer instructions were emailed.'
        : 'Instructions are shown here, but the email could not be sent. Please contact support.',
    });
  } catch (err) {
    console.error('[wise-instructions] Error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
