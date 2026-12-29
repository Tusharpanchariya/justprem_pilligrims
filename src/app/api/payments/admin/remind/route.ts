import { NextRequest, NextResponse } from 'next/server';
import { adminName } from '@/lib/admin-auth';
import { sendTransactionalEmail } from '@/lib/email/email-service';
import { formatCentsToEuros } from '@/lib/payments/plans';
import { supabaseServer } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

/** Emails the customer what is due next, with the link to pay. At most once an hour for each booking. */
export async function POST(req: NextRequest) {
  if (!(await adminName(req))) return NextResponse.json({ error: 'Please sign in to the admin again.' }, { status: 401 });
  try {
    const { bookingId } = await req.json();
    if (typeof bookingId !== 'string' || !/^[0-9a-f-]{36}$/i.test(bookingId)) return NextResponse.json({ error: 'Choose a booking first.' }, { status: 400 });
    const { data: booking } = await supabaseServer.from('bookings')
      .select('booking_reference, customer_name, customer_email, departure_date, booking_status, pilgrimage_title').eq('id', bookingId).maybeSingle();
    const { data: plan } = await supabaseServer.from('payment_plans').select('id, total_amount_cents').eq('booking_id', bookingId).maybeSingle();
    if (!booking || !plan) return NextResponse.json({ error: 'The booking could not be loaded.' }, { status: 404 });
    if (['cancelled', 'cancellation_requested'].includes(booking.booking_status)) return NextResponse.json({ error: 'This booking is cancelled.' }, { status: 409 });
    const { data: parts } = await supabaseServer.from('installments')
      .select('installment_number, amount_cents, due_date, status').eq('payment_plan_id', plan.id).order('installment_number', { ascending: true });
    const unpaid = (parts || []).filter((part) => !['paid', 'refunded'].includes(part.status));
    if (!unpaid.length) return NextResponse.json({ error: 'Nothing is left to pay.' }, { status: 409 });
    const next = unpaid[0];
    const total = Number(plan.total_amount_cents);
    const left = unpaid.reduce((sum, part) => sum + Number(part.amount_cents), 0);
    const result = await sendTransactionalEmail({
      to: booking.customer_email,
      customerName: booking.customer_name,
      bookingReference: booking.booking_reference,
      type: next.installment_number === 1 ? 'registration_confirmation' : 'upcoming_installment_reminder',
      retreatTitle: booking.pilgrimage_title || 'Heart of the Himalayas – Nepal Retreat',
      departureDate: booking.departure_date,
      amountFormatted: formatCentsToEuros(Number(next.amount_cents)),
      totalFormatted: formatCentsToEuros(total),
      paidToDateFormatted: formatCentsToEuros(total - left),
      remainingBalanceFormatted: formatCentsToEuros(left),
      installmentNumber: next.installment_number,
      dueDateFormatted: next.due_date,
      idempotencySuffix: `by-hand-${new Date().toISOString().slice(0, 13)}`,
    });
    if (!result.success) return NextResponse.json({ error: `The email could not be sent. ${result.error || ''}`.trim() }, { status: 502 });
    return NextResponse.json({ success: true, duplicate: result.duplicate === true });
  } catch (error) {
    console.error('[admin/remind] Error:', error);
    return NextResponse.json({ error: 'The email could not be sent. Please try again.' }, { status: 500 });
  }
}
