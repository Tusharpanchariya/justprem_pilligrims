import { supabaseServer } from '@/lib/supabase-server';
import { formatCentsToEuros } from '@/lib/payments/plans';
import { sendTransactionalEmail } from '@/lib/email/email-service';
import { ensureInvoiceForPayment } from '@/lib/payments/invoices';

export async function sendPaymentConfirmationEmail(input: {
  bookingId: string;
  installmentId: string | null;
  amountCents: number;
  transactionReference: string;
  paymentMethod: 'PayPal' | 'Wise';
  paymentId?: string;
}) {
  const { data: booking, error: bookingError } = await supabaseServer
    .from('bookings')
    .select('booking_reference, customer_name, customer_email, departure_date, pilgrimage_title')
    .eq('id', input.bookingId)
    .maybeSingle();
  const { data: plan, error: planError } = await supabaseServer
    .from('payment_plans')
    .select('plan_type, total_amount_cents, outstanding_amount_cents')
    .eq('booking_id', input.bookingId)
    .maybeSingle();
  const { data: installment, error: installmentError } = input.installmentId
    ? await supabaseServer
        .from('installments')
        .select('installment_number')
        .eq('id', input.installmentId)
        .maybeSingle()
    : { data: null, error: null };

  if (bookingError || planError || installmentError || !booking || !plan) {
    console.error('[email-service] Could not load saved payment data for confirmation email.');
    return { success: false, error: 'Booking payment details could not be loaded.' };
  }

  // Locate paymentId if not explicitly passed so we can generate/attach the invoice
  let resolvedPaymentId = input.paymentId;
  if (!resolvedPaymentId) {
    const { data: pRow } = await supabaseServer
      .from('payments')
      .select('id')
      .eq('booking_id', input.bookingId)
      .eq('provider_transaction_id', input.transactionReference)
      .eq('payment_status', 'completed')
      .maybeSingle();
    resolvedPaymentId = pRow?.id;
  }

  const invoice = resolvedPaymentId ? await ensureInvoiceForPayment(resolvedPaymentId) : null;

  const remainingCents = Math.max(0, Number(plan.outstanding_amount_cents));
  const totalCents = Number(plan.total_amount_cents);
  const paidToDateCents = Math.max(0, totalCents - remainingCents);
  const installmentNumber = installment?.installment_number ?? 1;
  const type =
    remainingCents <= 0
      ? 'final_payment_confirmation'
      : installmentNumber === 1 || plan.plan_type === 'full'
        ? 'initial_payment_confirmation'
        : 'subsequent_payment_confirmation';

  const attachments = invoice
    ? [
        {
          filename: invoice.filename,
          content: invoice.pdfBuffer.toString('base64'),
        },
      ]
    : undefined;

  const primaryResult = await sendTransactionalEmail({
    to: booking.customer_email,
    customerName: booking.customer_name,
    bookingReference: booking.booking_reference,
    type,
    retreatTitle: booking.pilgrimage_title || 'Heart of the Himalayas – Nepal Retreat',
    departureDate: booking.departure_date,
    amountFormatted: formatCentsToEuros(input.amountCents),
    totalFormatted: formatCentsToEuros(totalCents),
    paidToDateFormatted: formatCentsToEuros(paidToDateCents),
    remainingBalanceFormatted: formatCentsToEuros(remainingCents),
    installmentNumber,
    paymentMethod: input.paymentMethod,
    transactionReference: input.transactionReference,
    invoiceNumber: invoice?.invoiceNumber,
    idempotencySuffix: input.transactionReference,
    attachments,
  });

  // When the full balance is cleared, also send the separate official retreat slot confirmation email
  if (remainingCents <= 0) {
    await sendTransactionalEmail({
      to: booking.customer_email,
      customerName: booking.customer_name,
      bookingReference: booking.booking_reference,
      type: 'final_slot_confirmation',
      retreatTitle: booking.pilgrimage_title || 'Heart of the Himalayas – Nepal Retreat',
      departureDate: booking.departure_date,
      totalFormatted: formatCentsToEuros(totalCents),
      transactionReference: input.transactionReference,
      idempotencySuffix: 'slot-confirmed',
    });
  }

  return primaryResult;
}
