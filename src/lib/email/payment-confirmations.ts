import { supabaseServer } from '@/lib/supabase-server';
import { formatCentsToEuros } from '@/lib/payments/plans';
import { sendTransactionalEmail } from '@/lib/email/email-service';

export async function sendPaymentConfirmationEmail(input: {
  bookingId: string;
  installmentId: string | null;
  amountCents: number;
  transactionReference: string;
  paymentMethod: 'PayPal' | 'Wise';
}) {
  const { data: booking, error: bookingError } = await supabaseServer.from('bookings')
    .select('booking_reference, customer_name, customer_email, departure_date')
    .eq('id', input.bookingId).maybeSingle();
  const { data: plan, error: planError } = await supabaseServer.from('payment_plans')
    .select('plan_type, total_amount_cents, outstanding_amount_cents')
    .eq('booking_id', input.bookingId).maybeSingle();
  const { data: installment, error: installmentError } = input.installmentId
    ? await supabaseServer.from('installments').select('installment_number')
        .eq('id', input.installmentId).maybeSingle()
    : { data: null, error: null };

  if (bookingError || planError || installmentError || !booking || !plan) {
    console.error('[email-service] Could not load saved payment data for confirmation email.');
    return { success: false, error: 'Booking payment details could not be loaded.' };
  }

  const remainingCents = Number(plan.outstanding_amount_cents);
  const installmentNumber = installment?.installment_number ?? 1;
  const type = remainingCents <= 0
    ? 'final_payment_confirmation'
    : installmentNumber === 1 || plan.plan_type === 'full'
      ? 'initial_payment_confirmation'
      : 'subsequent_payment_confirmation';

  return sendTransactionalEmail({
    to: booking.customer_email,
    customerName: booking.customer_name,
    bookingReference: booking.booking_reference,
    type,
    retreatTitle: 'Heart of the Himalayas – Nepal Retreat',
    departureDate: booking.departure_date,
    amountFormatted: formatCentsToEuros(input.amountCents),
    totalFormatted: formatCentsToEuros(Number(plan.total_amount_cents)),
    remainingBalanceFormatted: formatCentsToEuros(remainingCents),
    installmentNumber,
    paymentMethod: input.paymentMethod,
    transactionReference: input.transactionReference,
  });
}
