import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { sendTransactionalEmail } from '@/lib/email/email-service';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { bookingReference, email, reason } = body;

    if (!bookingReference || !email || !reason) {
      return NextResponse.json({ error: 'bookingReference, email and reason are required' }, { status: 400 });
    }

    const { data: requestId, error } = await supabaseServer.rpc('submit_booking_cancellation', {
      p_booking_reference: bookingReference,
      p_customer_email: email,
      p_reason: reason,
    });
    if (error || !requestId) {
      console.error('[request-cancellation] Not saved:', error?.code, error?.message);
      // The database function or its table is missing: say so instead of blaming the booking.
      if (['PGRST202', '42883', '42P01'].includes(error?.code ?? '')) {
        return NextResponse.json(
          { error: 'Your request could not be saved. Please write to connect@justprem.in with your booking reference.' },
          { status: 503 }
        );
      }
      const alreadyExists = error?.message?.includes('already exists');
      return NextResponse.json(
        { error: alreadyExists ? 'A cancellation request already exists for this booking.' : 'Booking could not be verified.' },
        { status: alreadyExists ? 409 : 404 }
      );
    }

    const { data: booking } = await supabaseServer.from('bookings').select('booking_reference, customer_name, customer_email')
      .eq('booking_reference', String(bookingReference).trim().toUpperCase()).maybeSingle();
    if (booking) {
      await sendTransactionalEmail({
        to: booking.customer_email,
        customerName: booking.customer_name,
        bookingReference: booking.booking_reference,
        type: 'cancellation_or_refund_notification',
        reason: `We have received your cancellation request and will answer within 2 business days. Your reason: ${String(reason).trim()}`,
        idempotencySuffix: String(requestId),
      });
    }

    return NextResponse.json({
      success: true,
      message: 'Your cancellation request has been received. Our team will contact you within 2 business days to process your request and confirm any applicable refund.',
      bookingReference: bookingReference.toUpperCase(),
      cancellationRequestId: requestId,
      nextSteps: 'Please do not make any additional payments while your cancellation is being processed. For urgent queries, please email us at connect@justprem.in.',
    });
  } catch (err) {
    console.error('[request-cancellation] Error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
