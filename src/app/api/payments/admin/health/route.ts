import { NextRequest, NextResponse } from 'next/server';
import { adminName } from '@/lib/admin-auth';
import { databaseProblems } from '@/lib/payments/health';
import { getPayPalAccessToken } from '@/lib/payments/paypal-server';
import { supabaseServer } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

/** Whether each part of paying works, for the admin of www.justprem.in. Changes nothing. */
export async function GET(req: NextRequest) {
  const headers = { 'Cache-Control': 'private, no-store' };
  if (!(await adminName(req))) return NextResponse.json({ error: 'Please sign in to the admin again.' }, { status: 401, headers });
  const start = Date.now();
  await supabaseServer.from('bookings').select('id').limit(1);
  const databaseMs = Date.now() - start;
  const [database, paypal] = await Promise.all([
    databaseProblems().catch((error) => [String(error?.message || error)]),
    getPayPalAccessToken().then(() => '', (error) => String(error?.message || error)),
  ]);
  const email = process.env.RESEND_API_KEY || req.headers.get('x-vercel-oidc-token');
  return NextResponse.json({
    success: true,
    databaseMs,
    checks: [
      { name: 'The database accepts paid bookings', problem: database.join(' ') },
      { name: 'PayPal is connected', problem: paypal || (process.env.PAYPAL_SANDBOX === 'true' ? 'PayPal is in test mode, so no real money arrives.' : '') },
      { name: 'Emails are set up', problem: email ? '' : 'The booking system has no way to send email.' },
      { name: 'Daily reminders are set up', problem: process.env.CRON_SECRET ? '' : 'CRON_SECRET is not set in Vercel.' },
      { name: 'Late PayPal reports are set up', problem: process.env.PAYPAL_WEBHOOK_ID ? '' : 'PAYPAL_WEBHOOK_ID is not set in Vercel. Late payments are found by the daily check, or with "Check PayPal" in a booking.' },
    ],
  }, { headers });
}
