import { NextRequest, NextResponse } from 'next/server';
import { adminName } from '@/lib/admin-auth';
import { supabaseServer } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

const headers = { 'Cache-Control': 'private, no-store' };

/** Every booking with its payments, for the admin of www.justprem.in. */
export async function GET(req: NextRequest) {
  const refuse = () => NextResponse.json({ error: 'Please sign in to the admin again.' }, { status: 401, headers });
  if (!req.headers.get('authorization') && !req.headers.get('x-admin-secret')) return refuse();
  try {
    // Asked all at once, because each question in turn made the admin wait. Nothing is sent before the sign-in is checked.
    // The latest 200 bookings, with room for what belongs to them. Add pages when there are more.
    const latest = (table: string, columns: string, limit: number): PromiseLike<{ data: any[] | null; error: any }> =>
      supabaseServer.from(table).select(columns).order('created_at', { ascending: false }).limit(limit);
    const [admin, bookings, plans, installments, payments, refunds, emails] = await Promise.all([
      adminName(req),
      latest('bookings', 'id, booking_reference, customer_name, customer_email, customer_phone, customer_country, departure_date, total_price_cents, booking_status, created_at', 200),
      latest('payment_plans', 'id, booking_id', 300),
      latest('installments', 'id, payment_plan_id, installment_number, amount_cents, due_date, status', 900),
      latest('payments', 'id, booking_id, provider, provider_transaction_id, amount_cents, payment_status, verified_at, created_at', 1000),
      latest('refunds', 'payment_id, amount_cents, refund_status', 1000),
      supabaseServer.from('payment_audit_logs').select('action, created_at, metadata')
        .in('action', ['email_dispatched', 'email_failed']).order('created_at', { ascending: false }).limit(500),
    ]);
    if (!admin) return refuse();
    const failed = bookings.error || plans.error || installments.error || payments.error;
    if (failed) throw failed;
    if (refunds.error) console.error('[admin/bookings] Refunds could not be read:', refunds.error.code);
    if (emails.error) console.error('[admin/bookings] Emails could not be read:', emails.error.code);

    return NextResponse.json({
      success: true,
      bookings: bookings.data!.map((booking) => {
        const planIds = plans.data!.filter((plan) => plan.booking_id === booking.id).map((plan) => plan.id);
        return {
          ...booking,
          installments: installments.data!
            .filter((item) => planIds.includes(item.payment_plan_id))
            .sort((a, b) => a.installment_number - b.installment_number),
          emails: (emails.data || [])
            .filter((item) => item.metadata?.bookingReference === booking.booking_reference)
            .map((item) => ({
              id: `${item.created_at}${item.metadata.type}`,
              type: item.metadata.type,
              sent: item.action === 'email_dispatched',
              at: item.created_at,
              problem: item.metadata.error || '',
            })),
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
