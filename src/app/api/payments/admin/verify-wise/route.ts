import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';
import { adminName } from '@/lib/admin-auth';
import { sendPaymentConfirmationEmail } from '@/lib/email/payment-confirmations';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { bookingId, installmentId, transferReference, amountCents, notes } = body;

    const admin = await adminName(req);
    if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    if (typeof bookingId !== 'string' || !uuidPattern.test(bookingId) || typeof installmentId !== 'string' ||
        !uuidPattern.test(installmentId) || typeof transferReference !== 'string' ||
        transferReference.trim().length < 3 || transferReference.trim().length > 120 ||
        !Number.isSafeInteger(amountCents) || amountCents <= 0) {
      return NextResponse.json({ error: 'bookingId, installmentId and transferReference are required' }, { status: 400 });
    }

    const { data: reconciled, error: reconciliationError } = await supabaseServer.rpc('reconcile_manual_transfer', {
      p_booking_id: bookingId,
      p_installment_id: installmentId,
      p_transfer_reference: transferReference.trim(),
      p_amount_cents: amountCents,
      p_notes: `Confirmed by ${admin}. ${typeof notes === 'string' ? notes : ''}`.trim().slice(0, 1000),
    });
    if (reconciliationError) {
      console.error('[admin/verify-wise] Transfer reconciliation failed:', reconciliationError);
      return NextResponse.json({
        error: /agreement/i.test(reconciliationError.message || '')
          ? 'This booking has no signed agreement, so the payment cannot be recorded on it. Ask the customer to book again and sign.'
          // Only admins get here, and they need the real reason to have it fixed.
          : `The payment could not be recorded. Nothing was changed. The database says: ${reconciliationError.message || 'no reason given'} (${reconciliationError.code || 'no code'})`,
      }, { status: 409 });
    }

    const emailResult = await sendPaymentConfirmationEmail({
      bookingId,
      installmentId,
      amountCents,
      transactionReference: transferReference.trim(),
      paymentMethod: 'Wise',
    });

    return NextResponse.json({
      success: true,
      duplicate: reconciled === false,
      message: 'Wise transfer verified and installment marked as paid.',
      emailSent: emailResult.success,
      emailMessage: emailResult.success
        ? 'Payment confirmation email sent.'
        : 'Payment is verified, but the confirmation email could not be sent.',
    });
  } catch (err) {
    console.error('[admin/verify-wise] Error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
