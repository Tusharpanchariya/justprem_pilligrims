import { NextRequest, NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const ref = searchParams.get('ref')?.trim().toUpperCase();
    const email = searchParams.get('email')?.trim().toLowerCase();

    if (!ref || !email) {
      return NextResponse.json({ error: 'Booking reference and email are required' }, { status: 400 });
    }

    // Fetch booking
    const { data: booking, error: bErr } = await supabaseServer
      .from('bookings')
      .select('*')
      .eq('booking_reference', ref)
      .single();

    if (bErr && bErr.code !== 'PGRST116') {
      return NextResponse.json({ error: 'Your booking could not be loaded. Please try again shortly.' }, { status: 503 });
    }
    if (!booking) {
      return NextResponse.json({ error: 'Booking not found. Please check your reference and email.' }, { status: 404 });
    }

    // Verify email matches
    if (booking.customer_email.toLowerCase() !== email) {
      return NextResponse.json({ error: 'Booking not found. Please check your reference and email.' }, { status: 404 });
    }

    // Fetch payment plan
    const { data: plan, error: planError } = await supabaseServer
      .from('payment_plans')
      .select('*')
      .eq('booking_id', booking.id)
      .single();

    // Fetch installments
    const { data: installments, error: installmentsError } = await supabaseServer
      .from('installments')
      .select('*')
      .eq('payment_plan_id', plan?.id || '')
      .order('installment_number', { ascending: true });

    // Never show a paid booking as unpaid because a lookup failed.
    if (planError || installmentsError) {
      return NextResponse.json({ error: 'Your booking could not be loaded. Please try again shortly.' }, { status: 503 });
    }

    // Fetch payments (sanitized projection - never expose raw_response)
    const { data: payments } = await supabaseServer
      .from('payments')
      .select('id, installment_id, provider, provider_transaction_id, provider_invoice_id, amount_cents, currency, payment_status, payment_method, verified_at, created_at')
      .eq('booking_id', booking.id)
      .order('created_at', { ascending: false });

    const { data: agreement } = await supabaseServer.from('signed_agreements')
      .select('agreement_reference, terms_version, signed_at').eq('booking_id', booking.id).maybeSingle();

    // Fetch invoices (gracefully handle if table not yet migrated)
    let invoices: Array<{ payment_id: string; invoice_number: string; payment_type: string; issued_at: string }> = [];
    try {
      const { data: invRows } = await supabaseServer
        .from('invoices')
        .select('payment_id, invoice_number, payment_type, issued_at')
        .eq('booking_id', booking.id);
      if (invRows) invoices = invRows;
    } catch {
      // Non-fatal fallback
    }

    const instList = installments || [];
    const totalBookingCents = Number(plan?.total_amount_cents ?? booking.total_price_cents ?? 0);
    // Counted from the instalments, because older bookings were saved with the deposit already taken off.
    const remainingBalanceCents = instList.length
      ? instList.reduce((sum, i) => sum + (i.status === 'paid' ? 0 : Number(i.amount_cents)), 0)
      : totalBookingCents;
    const totalPaidCents = Math.max(0, totalBookingCents - remainingBalanceCents);
    const paidInstallments = instList.filter((i) => i.status === 'paid').length;
    const totalInstallments = instList.length;
    const nextUnpaid = instList.find((i) => i.status !== 'paid');
    const isFullyPaid = totalBookingCents > 0 && remainingBalanceCents === 0 && paidInstallments === totalInstallments && totalInstallments > 0;

    return NextResponse.json({
      success: true,
      booking: {
        id: booking.id,
        bookingReference: booking.booking_reference,
        customerName: booking.customer_name,
        customerEmail: booking.customer_email,
        customerPhone: booking.customer_phone,
        countryCode: booking.country_code,
        pilgrimageTitle: booking.pilgrimage_title,
        departureDate: booking.departure_date,
        totalPriceCents: booking.total_price_cents,
        bookingStatus: booking.booking_status,
        paymentStatus: booking.payment_status || (isFullyPaid ? 'fully_paid' : totalPaidCents > 0 ? 'partially_paid' : 'unpaid'),
        fullyPaidAt: booking.fully_paid_at || null,
        slotConfirmedAt: booking.slot_confirmed_at || null,
        createdAt: booking.created_at,
        agreementReference: agreement?.agreement_reference || null,
        agreementVersion: agreement?.terms_version || null,
        agreementSignedAt: agreement?.signed_at || null,
      },
      plan: plan ? {
        id: plan.id,
        planType: plan.plan_type,
        totalAmountCents: plan.total_amount_cents,
        initialPaymentCents: plan.initial_payment_cents,
        outstandingAmountCents: remainingBalanceCents,
        status: plan.status,
        currency: plan.currency,
      } : null,
      summary: {
        totalBookingCents,
        totalPaidCents,
        remainingBalanceCents,
        totalInstallments,
        paidInstallments,
        remainingInstallments: Math.max(0, totalInstallments - paidInstallments),
        nextDueDate: nextUnpaid?.due_date || null,
        isFullyPaid,
        isSlotConfirmed: isFullyPaid,
      },
      installments: instList,
      payments: payments || [],
      invoices,
    });
  } catch (err) {
    console.error('[booking-status] Error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}
