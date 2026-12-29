import { NextRequest, NextResponse } from 'next/server';
import { timingSafeEqual } from 'node:crypto';
import { supabaseServer } from '@/lib/supabase-server';
import { buildEmailHtml, sendTransactionalEmail, type EmailType } from '@/lib/email/email-service';
import { settlePayPal } from '@/lib/payments/settle-paypal';
import { formatCentsToEuros } from '@/lib/payments/plans';

export const dynamic = 'force-dynamic';

function dateAtUtcOffset(days: number): string {
  const date = new Date();
  date.setUTCHours(0, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDueDate(isoDate: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${isoDate}T00:00:00Z`));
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
  const oneDayAgo = dateAtUtcOffset(-1);
  const sevenDaysAgo = dateAtUtcOffset(-7);

  let markedOverdue = 0;
  let queued = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  // Payments PayPal finished later are recorded first, so nobody is reminded of what they already paid.
  const paypal = await settlePayPal().catch((error) => ({ checked: 0, recorded: 0, problems: [String(error?.message || error)] }));
  if (paypal.problems.length) console.error('[payment-reminders] PayPal check:', paypal.problems);

  try {
    // 1. Automatically transition past-due 'upcoming' installments to 'overdue'
    const { data: newlyOverdue, error: overdueUpdateErr } = await supabaseServer
      .from('installments')
      .update({ status: 'overdue', updated_at: new Date().toISOString() })
      .lt('due_date', today)
      .gt('installment_number', 1)
      .eq('status', 'upcoming')
      .select('id');

    if (overdueUpdateErr) {
      console.error('[payment-reminders] Failed to mark overdue installments:', overdueUpdateErr.code);
    } else {
      markedOverdue = newlyOverdue?.length || 0;
    }

    // 2. Load all unpaid installments > 1 that match a reminder milestone today:
    //    - 7 days before due date -> upcoming_installment_reminder
    //    - On due date -> installment_due_reminder
    //    - 1 day overdue or 7 days overdue -> overdue_payment_notification
    const { data: candidates, error: candidatesErr } = await supabaseServer
      .from('installments')
      .select('id, payment_plan_id, installment_number, amount_cents, due_date, status')
      .gt('installment_number', 1)
      .in('status', ['upcoming', 'overdue'])
      .in('due_date', [sevenDaysFromToday, today, oneDayAgo, sevenDaysAgo]);

    if (candidatesErr) {
      throw new Error(`Could not load installment schedule (${candidatesErr.code}).`);
    }

    for (const installment of candidates || []) {
      const { data: plan, error: planError } = await supabaseServer
        .from('payment_plans')
        .select('booking_id, total_amount_cents, outstanding_amount_cents')
        .eq('id', installment.payment_plan_id)
        .maybeSingle();
      if (planError || !plan) {
        failed += 1;
        continue;
      }

      const { data: booking, error: bookingError } = await supabaseServer
        .from('bookings')
        .select('id, booking_reference, customer_name, customer_email, departure_date, booking_status, pilgrimage_title')
        .eq('id', plan.booking_id)
        .maybeSingle();
      // 'pending' means the deposit never arrived, so no later instalment is owed.
      if (bookingError || !booking || ['pending', 'cancelled', 'cancellation_requested'].includes(booking.booking_status)) {
        skipped += 1;
        continue;
      }

      let stage = '7d';
      let emailType: EmailType = 'upcoming_installment_reminder';
      if (installment.due_date === today) {
        stage = 'due';
        emailType = 'installment_due_reminder';
      } else if (installment.due_date === oneDayAgo) {
        stage = 'overdue-1d';
        emailType = 'overdue_payment_notification';
      } else if (installment.due_date === sevenDaysAgo) {
        stage = 'overdue-7d';
        emailType = 'overdue_payment_notification';
      }

      const reminderKey = `installment-${stage}/${installment.id}/${installment.due_date}`;
      const totalCents = Number(plan.total_amount_cents);
      const remainingCents = Math.max(0, Number(plan.outstanding_amount_cents));
      const paidToDateCents = Math.max(0, totalCents - remainingCents);

      const rendered = buildEmailHtml({
        to: booking.customer_email,
        customerName: booking.customer_name,
        bookingReference: booking.booking_reference,
        type: emailType,
        retreatTitle: booking.pilgrimage_title || 'Heart of the Himalayas – Nepal Retreat',
        departureDate: booking.departure_date,
        amountFormatted: formatCentsToEuros(Number(installment.amount_cents)),
        totalFormatted: formatCentsToEuros(totalCents),
        paidToDateFormatted: formatCentsToEuros(paidToDateCents),
        remainingBalanceFormatted: formatCentsToEuros(remainingCents),
        installmentNumber: installment.installment_number,
        dueDateFormatted: formatDueDate(installment.due_date),
      });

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
      } else if (!insertError) {
        queued += 1;
      }
    }

    // 3. Dispatch pending or failed reminders (up to 5 retries) without duplicating sent reminders
    const { data: pending, error: pendingError } = await supabaseServer
      .from('payment_reminders')
      .select('id, booking_id, installment_id, reminder_key, retry_count')
      .in('delivery_status', ['pending', 'failed'])
      .not('installment_id', 'is', null)
      .lt('retry_count', 5)
      .limit(200);

    if (pendingError) {
      throw new Error(`Could not load pending reminders (${pendingError.code}).`);
    }

    for (const reminder of pending || []) {
      const { data: installment } = await supabaseServer
        .from('installments')
        .select('payment_plan_id, installment_number, amount_cents, status, due_date')
        .eq('id', reminder.installment_id)
        .maybeSingle();

      if (!installment || !['upcoming', 'overdue', 'failed'].includes(installment.status)) {
        skipped += 1;
        continue;
      }

      const { data: plan } = await supabaseServer
        .from('payment_plans')
        .select('total_amount_cents, outstanding_amount_cents')
        .eq('id', installment.payment_plan_id)
        .maybeSingle();
      const { data: booking } = await supabaseServer
        .from('bookings')
        .select('booking_reference, customer_name, customer_email, departure_date, booking_status, pilgrimage_title')
        .eq('id', reminder.booking_id)
        .maybeSingle();

      if (!plan || !booking || ['pending', 'cancelled', 'cancellation_requested'].includes(booking.booking_status)) {
        skipped += 1;
        continue;
      }

      const keyStr = reminder.reminder_key || '';
      let emailType: EmailType = 'upcoming_installment_reminder';
      let stageSuffix = '7d';
      if (keyStr.startsWith('installment-due/')) {
        emailType = 'installment_due_reminder';
        stageSuffix = 'due';
      } else if (keyStr.startsWith('installment-overdue-1d/')) {
        emailType = 'overdue_payment_notification';
        stageSuffix = 'overdue-1d';
      } else if (keyStr.startsWith('installment-overdue-7d/')) {
        emailType = 'overdue_payment_notification';
        stageSuffix = 'overdue-7d';
      }

      const totalCents = Number(plan.total_amount_cents);
      const remainingCents = Math.max(0, Number(plan.outstanding_amount_cents));
      const paidToDateCents = Math.max(0, totalCents - remainingCents);

      const result = await sendTransactionalEmail({
        to: booking.customer_email,
        customerName: booking.customer_name,
        bookingReference: booking.booking_reference,
        type: emailType,
        retreatTitle: booking.pilgrimage_title || 'Heart of the Himalayas – Nepal Retreat',
        departureDate: booking.departure_date,
        amountFormatted: formatCentsToEuros(Number(installment.amount_cents)),
        totalFormatted: formatCentsToEuros(totalCents),
        paidToDateFormatted: formatCentsToEuros(paidToDateCents),
        remainingBalanceFormatted: formatCentsToEuros(remainingCents),
        installmentNumber: installment.installment_number,
        dueDateFormatted: formatDueDate(installment.due_date),
        paymentMethod: 'Wise bank transfer',
        idempotencySuffix: `${stageSuffix}-${installment.due_date}`,
        wiseInstructions: {
          accountName: 'VITTHAL PREM TRAVELS LLP',
          iban: 'BE75 9059 5938 2951',
          bic: 'TRWIBEB1XXX',
          reference: `${booking.booking_reference}-P${installment.installment_number}`,
        },
      });

      const { error: updateError } = await supabaseServer
        .from('payment_reminders')
        .update({
          delivery_status: result.success ? 'sent' : 'failed',
          sent_at: result.success ? new Date().toISOString() : null,
          provider_message_id: result.messageId || null,
          retry_count: (reminder.retry_count || 0) + (result.success ? 0 : 1),
          last_error: result.success ? null : (result.error || 'Delivery failed').slice(0, 500),
        })
        .eq('id', reminder.id);

      if (updateError || !result.success) {
        failed += 1;
        console.error('[payment-reminders] Reminder delivery failed:', updateError?.code || result.error || 'UNKNOWN');
      } else {
        sent += 1;
      }
    }

    return NextResponse.json({
      success: true,
      today,
      reminderDueDate: sevenDaysFromToday,
      paypal,
      markedOverdue,
      queued,
      sent,
      skipped,
      failed,
    });
  } catch (error) {
    console.error('[payment-reminders] Cron run failed:', error);
    return NextResponse.json({ error: error instanceof Error ? error.message : 'Reminder job failed.' }, { status: 500 });
  }
}
