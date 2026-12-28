import { NextRequest, NextResponse } from 'next/server';
import { adminName } from '@/lib/admin-auth';
import { supabaseServer } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store' };

/** Every booking with its payments, for the admin of www.justprem.in. */
export async function GET(req: NextRequest) {
  if (!(await adminName(req))) return NextResponse.json({ error: 'Please sign in to the admin again.' }, { status: 401, headers });
  try {
    // The latest 200 bookings. Add pages when there are more.
    const { data: bookings, error } = await supabaseServer
      .from('bookings')
      .select('id, booking_reference, customer_name, customer_email, customer_phone, customer_country, departure_date, total_price_cents, booking_status, created_at')
      .order('created_at', { ascending: false })
      .limit(200);
    if (error) throw error;
    const ids = bookings.map((booking) => booking.id);
    const [plans, payments, refunds] = await Promise.all([
      supabaseServer.from('payment_plans').select('id, booking_id').in('booking_id', ids),
      supabaseServer.from('payments').select('id, booking_id, provider, provider_transaction_id, amount_cents, payment_status, verified_at, created_at').in('booking_id', ids),
      supabaseServer.from('refunds').select('payment_id, amount_cents, refund_status').in('booking_id', ids),
    ]);
    if (plans.error || payments.error) throw plans.error || payments.error;
    if (refunds.error) console.error('[admin/bookings] Refunds could not be read:', refunds.error.code);
    const installments = await supabaseServer
      .from('installments')
      .select('id, payment_plan_id, installment_number, amount_cents, due_date, status')
      .in('payment_plan_id', plans.data!.map((plan) => plan.id))
      .order('installment_number', { ascending: true });
    if (installments.error) throw installments.error;

    return NextResponse.json({
      success: true,
      bookings: bookings.map((booking) => {
        const planIds = plans.data!.filter((plan) => plan.booking_id === booking.id).map((plan) => plan.id);
        return {
          ...booking,
          installments: installments.data!.filter((item) => planIds.includes(item.payment_plan_id)),
          // Money that really arrived, less what was sent back.
          payments: payments.data!
            .filter((item) => item.booking_id === booking.id && item.payment_status === 'completed')
            .map((item) => ({
              id: item.id,
              provider: item.provider,
              reference: item.provider_transaction_id,
              received_at: item.verified_at || item.created_at,
              amount_cents: (refunds.data || [])
                .filter((refund) => refund.payment_id === item.id && refund.refund_status === 'completed')
                .reduce((left, refund) => left - Number(refund.amount_cents), Number(item.amount_cents)),
            })),
        };
      }),
    }, { headers });
  } catch (error) {
    console.error('[admin/bookings] Could not load bookings:', error);
    return NextResponse.json({ error: 'The bookings could not be loaded.' }, { status: 503, headers });
  }
}
