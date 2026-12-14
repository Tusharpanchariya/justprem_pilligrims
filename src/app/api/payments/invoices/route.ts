import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { supabaseServer } from '@/lib/supabase-server';
import { ensureInvoiceForPayment } from '@/lib/payments/invoices';

export const dynamic = 'force-dynamic';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isAdmin(req: NextRequest): boolean {
  const secret = process.env.ADMIN_SECRET || '';
  const supplied = Buffer.from(req.headers.get('x-admin-secret') || '');
  const expected = Buffer.from(secret);
  return Boolean(secret && supplied.length === expected.length && timingSafeEqual(supplied, expected));
}

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const paymentId = searchParams.get('paymentId')?.trim() || '';
    const ref = searchParams.get('ref')?.trim().toUpperCase() || '';
    const email = searchParams.get('email')?.trim().toLowerCase() || '';

    if (!UUID_PATTERN.test(paymentId)) {
      return NextResponse.json({ error: 'Valid paymentId is required.' }, { status: 400 });
    }

    const { data: payment, error: pErr } = await supabaseServer
      .from('payments')
      .select('id, booking_id, payment_status')
      .eq('id', paymentId)
      .maybeSingle();

    if (pErr || !payment || payment.payment_status !== 'completed') {
      return NextResponse.json({ error: 'Verified payment not found.' }, { status: 404 });
    }

    if (!isAdmin(req)) {
      if (!ref || !email) {
        return NextResponse.json({ error: 'Booking reference and email are required.' }, { status: 401 });
      }
      const { data: booking } = await supabaseServer
        .from('bookings')
        .select('id, booking_reference, customer_email')
        .eq('id', payment.booking_id)
        .maybeSingle();

      if (
        !booking ||
        booking.booking_reference.toUpperCase() !== ref ||
        booking.customer_email.toLowerCase() !== email
      ) {
        return NextResponse.json({ error: 'Unauthorized to access this invoice.' }, { status: 403 });
      }
    }

    const invoice = await ensureInvoiceForPayment(payment.id);
    if (!invoice) {
      return NextResponse.json({ error: 'Invoice could not be generated.' }, { status: 500 });
    }

    return new NextResponse(new Uint8Array(invoice.pdfBuffer), {
      status: 200,
      headers: {
        'Content-Type': 'application/pdf',
        'Content-Disposition': `attachment; filename="${invoice.filename}"`,
        'Cache-Control': 'no-store',
      },
    });
  } catch (err) {
    console.error('[api/payments/invoices] Error:', err);
    return NextResponse.json({ error: 'Unable to download invoice.' }, { status: 500 });
  }
}
