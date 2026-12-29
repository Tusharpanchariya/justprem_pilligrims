import { NextRequest, NextResponse } from 'next/server';
import { adminName } from '@/lib/admin-auth';
import { settlePayPal } from '@/lib/payments/settle-paypal';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!(await adminName(req))) return NextResponse.json({ error: 'Please sign in to the admin again.' }, { status: 401 });
  try {
    const { bookingId } = await req.json();
    if (typeof bookingId !== 'string' || !/^[0-9a-f-]{36}$/i.test(bookingId)) return NextResponse.json({ error: 'Choose a booking first.' }, { status: 400 });
    return NextResponse.json({ success: true, ...(await settlePayPal(bookingId)) });
  } catch (error) {
    console.error('[admin/check-paypal] Error:', error);
    return NextResponse.json({ error: 'PayPal could not be checked. Please try again shortly.' }, { status: 503 });
  }
}
