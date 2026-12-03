import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { supabaseServer } from '@/lib/supabase-server';
import { buildEmailHtml, sendTransactionalEmail } from '@/lib/email/email-service';
import { formatCentsToEuros } from '@/lib/payments/plans';

export const dynamic = 'force-dynamic';

function dateAtUtcOffset(days: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  const provided = req.headers.get('authorization') || '';
  const expected = secret ? `Bearer ${secret}` : '';
  const providedBuffer = Buffer.from(provided);
  const expectedBuffer = Buffer.from(expected);
  return Boolean(secret && providedBuffer.length === expectedBuffer.length && timingSafeEqual(providedBuffer, expectedBuffer));
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const today = dateAtUtcOffset(0);
  const sevenDaysFromToday = dateAtUtcOffset(7);
  let queued = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  try {
    // Queue exactly seven days before each scheduled installment date.
    const { data: dueInSevenDays, error: installmentsError } = await supabaseServer.from('installments')
      .select('id, payment_plan_id, installment_number, amount_cents, due_date')
      .eq('due_date', sevenDaysFromToday)
      .gt('installment_number', 1)
      .in('status', ['upcoming', 'overdue']);
    if (installmentsError) throw new Error(`Could not load installment schedule (${installmentsError.code}).`);

    for (const installment of dueInSevenDays || []) {
      const { data: plan, error: planError } = await supabaseServer.from('payment_plans')
        .select('booking_id, total_amount_cents, outstanding_amount_cents')
        .eq('id', installment.payment_plan_id).maybeSingle();
      if (planError || !plan) { failed += 1; continue; }
      const { data: booking, error: bookingError } = await supabaseServer.from('bookings')
        .select('id, booking_reference, customer_name, customer_email, departure_date, booking_status')
        .eq('id', plan.booking_id).maybeSingle();
      if (bookingError || !booking || ['cancelled', 'cancellation_requested'].includes(booking.booking_status)) {
        skipped += 1;
        continue;
      }

      const reminderKey = `installment-7d/${installment.id}/${installment.due_date}`;
      const dueDateFormatted = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
      }).format(new Date(`${installment.due_date}T00:00:00Z`));
      const payload = {
        to: booking.customer_email,
        customerName: booking.customer_name,
        bookingReference: booking.booking_reference,
        type: 'upcoming_installment_reminder' as const,
        retreatTitle: 'Heart of the Himalayas – Nepal Retreat',
        departureDate: booking.departure_date,
        amountFormatted: formatCentsToEuros(Number(installment.amount_cents)),
        totalFormatted: formatCentsToEuros(Number(plan.total_amount_cents)),
        remainingBalanceFormatted: formatCentsToEuros(Number(plan.outstanding_amount_cents)),
        installmentNumber: installment.installment_number,
        dueDateFormatted,
      };
      const rendered = buildEmailHtml(payload);
      const { error: insertError } = await supabaseServer.from('payment_reminders').insert({
        booking_id: booking.id,
        installment_id: installment.id,
        recipient_email: booking.customer_email,
        subject: rendered.subject,
        message: rendered.text,
        sent_by: 'vercel_cron',
        delivery_status: 'pending',
        reminder_key: reminderKey,
        due_date: installment.due_date,
      });
      if (insertError && insertError.code !== '23505') {
        console.error('[payment-reminders] Could not queue reminder:', insertError.code);
        failed += 1;
      } else if (!insertError) queued += 1;
    }

    // Retry pending or failed sends daily until the due date, without duplicate email.
    const { data: pending, error: pendingError } = await supabaseServer.from('payment_reminders')
      .select('id, booking_id, installment_id')
      .in('delivery_status', ['pending', 'failed'])
      .gte('due_date', today)
      .lte('due_date', sevenDaysFromToday)
      .not('installment_id', 'is', null)
      .limit(200);
    if (pendingError) throw new Error(`Could not load pending reminders (${pendingError.code}).`);

    for (const reminder of pending || []) {
      const { data: installment } = await supabaseServer.from('installments')
        .select('payment_plan_id, installment_number, amount_cents, status, due_date')
        .eq('id', reminder.installment_id).maybeSingle();
      if (!installment || !['upcoming', 'overdue'].includes(installment.status) || installment.due_date < today) {
        skipped += 1;
        continue;
      }
      const { data: plan } = await supabaseServer.from('payment_plans')
        .select('total_amount_cents, outstanding_amount_cents')
        .eq('id', installment.payment_plan_id).maybeSingle();
      const { data: booking } = await supabaseServer.from('bookings')
        .select('booking_reference, customer_name, customer_email, departure_date, booking_status')
        .eq('id', reminder.booking_id).maybeSingle();
      if (!plan || !booking || ['cancelled', 'cancellation_requested'].includes(booking.booking_status)) {
        skipped += 1;
        continue;
      }

      const dueDateFormatted = new Intl.DateTimeFormat('en-GB', {
        day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
      }).format(new Date(`${installment.due_date}T00:00:00Z`));
      const result = await sendTransactionalEmail({
        to: booking.customer_email,
        customerName: booking.customer_name,
        bookingReference: booking.booking_reference,
        type: 'upcoming_installment_reminder',
        retreatTitle: 'Heart of the Himalayas – Nepal Retreat',
        departureDate: booking.departure_date,
        amountFormatted: formatCentsToEuros(Number(installment.amount_cents)),
        totalFormatted: formatCentsToEuros(Number(plan.total_amount_cents)),
        remainingBalanceFormatted: formatCentsToEuros(Number(plan.outstanding_amount_cents)),
        installmentNumber: installment.installment_number,
        dueDateFormatted,
        paymentMethod: 'Wise bank transfer',
        wiseInstructions: {
          accountName: 'VITTHAL PREM TRAVELS LLP',
          iban: 'BE75 9059 5938 2951',
          bic: 'TRWIBEB1XXX',
          reference: `${booking.booking_reference}-P${installment.installment_number}`,
        },
      });
      const { error: updateError } = await supabaseServer.from('payment_reminders').update({
        delivery_status: result.success ? 'sent' : 'failed',
        sent_at: result.success ? new Date().toISOString() : null,
        provider_message_id: result.messageId || null,
      }).eq('id', reminder.id);
      if (updateError || !result.success) {
        failed += 1;
        console.error('[payment-reminders] Reminder delivery failed:', updateError?.code || result.error || 'UNKNOWN');
      } else {
        sent += 1;
      }
    }

    return NextResponse.json({ success: true, today, reminderDueDate: sevenDaysFromToday, queued, sent, skipped, failed });
  } catch (error) {
    console.error('[payment-reminders] Cron run failed:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Reminder job failed.' }, { status: 500 });
  }
}
