import { supabaseServer } from '@/lib/supabase-server';
import { formatCentsToEuros } from '@/lib/payments/plans';
import { createInvoicePdf, type InvoiceHistoryRow } from '@/lib/payments/invoice-pdf';

export type InvoicePaymentType =
  | 'full_payment'
  | 'initial_deposit'
  | 'emi_installment'
  | 'final_payment';

export interface GeneratedInvoice {
  invoiceNumber: string;
  paymentType: InvoicePaymentType;
  paymentTypeLabel: string;
  issuedAt: string;
  pdfBuffer: Buffer;
  filename: string;
}

export function formatPaymentTypeLabel(
  paymentType: InvoicePaymentType,
  installmentNumber?: number
): string {
  switch (paymentType) {
    case 'full_payment':
      return 'Full Retreat Payment';
    case 'initial_deposit':
      return 'Initial Booking Deposit (Instalment 1)';
    case 'final_payment':
      return installmentNumber && installmentNumber > 1
        ? `Final Payment (Instalment ${installmentNumber})`
        : 'Final Payment';
    case 'emi_installment':
    default:
      return installmentNumber
        ? `EMI Instalment ${installmentNumber}`
        : 'EMI Instalment';
  }
}

export async function ensureInvoiceForPayment(paymentId: string): Promise<GeneratedInvoice | null> {
  try {
    // 1. Load payment, booking, plan, and all completed payments for history
    const { data: payment, error: pErr } = await supabaseServer
      .from('payments')
      .select('id, booking_id, payment_plan_id, installment_id, amount_cents, currency, payment_status, payment_method, provider, provider_transaction_id, verified_at, created_at')
      .eq('id', paymentId)
      .maybeSingle();

    if (pErr || !payment || payment.payment_status !== 'completed') {
      return null;
    }

    const [{ data: booking }, { data: plan }, { data: allPayments }, { data: allInstallments }] =
      await Promise.all([
        supabaseServer
          .from('bookings')
          .select('id, booking_reference, customer_name, customer_email, pilgrimage_title, departure_date, total_price_cents')
          .eq('id', payment.booking_id)
          .maybeSingle(),
        supabaseServer
          .from('payment_plans')
          .select('id, plan_type, total_amount_cents, outstanding_amount_cents')
          .eq('id', payment.payment_plan_id)
          .maybeSingle(),
        supabaseServer
          .from('payments')
          .select('id, installment_id, amount_cents, payment_status, payment_method, provider, provider_transaction_id, verified_at, created_at')
          .eq('booking_id', payment.booking_id)
          .eq('payment_status', 'completed')
          .order('created_at', { ascending: true }),
        supabaseServer
          .from('installments')
          .select('id, installment_number')
          .eq('payment_plan_id', payment.payment_plan_id),
      ]);

    if (!booking || !plan) return null;

    const installmentNumberById = new Map<string, number>(
      (allInstallments || []).map((inst) => [inst.id, inst.installment_number])
    );
    const installmentNumber = payment.installment_id
      ? installmentNumberById.get(payment.installment_id) ?? 1
      : 1;

    // An invoice shows the booking as it was when that payment arrived, also when it is downloaded again later.
    const paidAt = (item: { verified_at: string | null; created_at: string }) => Date.parse(item.verified_at || item.created_at);
    const paymentsSoFar = (allPayments || [])
      .filter((item) => paidAt(item) <= paidAt(payment))
      .sort((a, b) => paidAt(a) - paidAt(b));
    const totalPaidCents = paymentsSoFar.reduce((sum, item) => sum + Number(item.amount_cents || 0), 0);
    const remainingCents = Math.max(0, Number(plan.total_amount_cents) - totalPaidCents);
    let paymentType: InvoicePaymentType = 'emi_installment';
    if (plan.plan_type === 'full') {
      paymentType = 'full_payment';
    } else if (remainingCents === 0) {
      paymentType = 'final_payment';
    } else if (installmentNumber === 1) {
      paymentType = 'initial_deposit';
    }

    // 2. Idempotently ensure DB invoice record exists (one per payment_id)
    let invoiceNumber = `JP-INV-${booking.booking_reference}-P${installmentNumber}`;
    let issuedAt = payment.verified_at || payment.created_at || new Date().toISOString();

    try {
      const { data: rpcInvoice, error: rpcErr } = await supabaseServer.rpc('ensure_payment_invoice', {
        p_payment_id: payment.id,
      });
      if (!rpcErr && rpcInvoice && rpcInvoice.invoice_number) {
        invoiceNumber = rpcInvoice.invoice_number;
        issuedAt = rpcInvoice.issued_at || issuedAt;
        if (rpcInvoice.payment_type) {
          paymentType = rpcInvoice.payment_type as InvoicePaymentType;
        }
      }
    } catch (err) {
      console.warn('[invoices] ensure_payment_invoice RPC fallback:', err);
    }

    const paymentHistory: InvoiceHistoryRow[] = paymentsSoFar.map((item) => {
      const instNum = item.installment_id ? installmentNumberById.get(item.installment_id) : undefined;
      const dateIso = item.verified_at || item.created_at;
      const dateStr = dateIso ? new Date(dateIso).toISOString().slice(0, 10) : '-';
      return {
        date: dateStr,
        description:
          plan.plan_type === 'full'
            ? 'Full Payment'
            : instNum
              ? `Instalment ${instNum}`
              : 'Payment',
        method: item.provider === 'wise' ? 'Wise' : 'PayPal',
        transactionRef: item.provider_transaction_id || item.id.slice(0, 8),
        amountFormatted: formatCentsToEuros(Number(item.amount_cents)),
      };
    });

    const paymentTypeLabel = formatPaymentTypeLabel(paymentType, installmentNumber);
    const pdfBuffer = createInvoicePdf({
      invoiceNumber,
      issuedAt: new Date(issuedAt).toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      bookingReference: booking.booking_reference,
      customerName: booking.customer_name,
      customerEmail: booking.customer_email,
      retreatTitle: booking.pilgrimage_title || 'Heart of the Himalayas - Nepal Retreat',
      departureDate: booking.departure_date,
      paymentTypeLabel,
      amountPaidFormatted: formatCentsToEuros(Number(payment.amount_cents)),
      paymentMethod: payment.provider === 'wise' ? 'Wise Bank Transfer' : 'PayPal',
      transactionReference: payment.provider_transaction_id || payment.id,
      totalBookingFormatted: formatCentsToEuros(Number(plan.total_amount_cents)),
      totalPaidToDateFormatted: formatCentsToEuros(totalPaidCents),
      remainingBalanceFormatted: formatCentsToEuros(remainingCents),
      paymentHistory,
    });

    return {
      invoiceNumber,
      paymentType,
      paymentTypeLabel,
      issuedAt,
      pdfBuffer,
      filename: `${invoiceNumber}.pdf`,
    };
  } catch (err) {
    console.error('[invoices] Failed to generate invoice:', err);
    return null;
  }
}
