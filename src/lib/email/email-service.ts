import { supabaseServer } from '@/lib/supabase-server';

export type EmailType =
  | 'registration_confirmation'
  | 'wise_payment_instructions'
  | 'initial_payment_confirmation'
  | 'installment_plan_confirmation'
  | 'upcoming_installment_reminder'
  | 'installment_due_reminder'
  | 'subsequent_payment_confirmation'
  | 'failed_payment_notification'
  | 'overdue_payment_notification'
  | 'final_payment_confirmation'
  | 'final_slot_confirmation'
  | 'cancellation_or_refund_notification';

export interface EmailAttachment {
  filename: string;
  /** Base64-encoded file content */
  content: string;
}

export interface EmailPayload {
  to: string;
  customerName: string;
  bookingReference: string;
  type: EmailType;
  retreatTitle?: string;
  departureDate?: string;
  amountFormatted?: string;
  totalFormatted?: string;
  paidToDateFormatted?: string;
  remainingBalanceFormatted?: string;
  installmentNumber?: number;
  dueDateFormatted?: string;
  paymentMethod?: string;
  transactionReference?: string;
  invoiceNumber?: string;
  reason?: string;
  agreementReference?: string;
  customMessage?: string;
  idempotencySuffix?: string;
  attachments?: EmailAttachment[];
  wiseInstructions?: {
    accountName: string;
    iban: string;
    bic: string;
    reference: string;
  };
}

export interface EmailSendResult {
  success: boolean;
  messageId?: string;
  error?: string;
  duplicate?: boolean;
}

const BRAND_NAME = 'JustPrem Pilgrimages & Retreats';
const SUPPORT_EMAIL = 'connect@justprem.com';
/** The team gets a hidden copy of these, so a new booking or payment never goes unnoticed. */
const TEAM_EMAIL = 'connect@justprem.in';
const TEAM_COPIES: EmailType[] = [
  'registration_confirmation',
  'wise_payment_instructions',
  'initial_payment_confirmation',
  'subsequent_payment_confirmation',
  'final_payment_confirmation',
  'failed_payment_notification',
  'cancellation_or_refund_notification',
];
const SITE_ORIGIN = (process.env.NEXT_PUBLIC_SITE_URL || 'https://www.justprem.in').replace(/\/$/, '');
const SITE_BASE_PATH = (process.env.NEXT_PUBLIC_BASE_PATH || '/nepal-retreat').replace(/\/$/, '');
const BASE_URL = SITE_ORIGIN.endsWith(SITE_BASE_PATH) ? SITE_ORIGIN : `${SITE_ORIGIN}${SITE_BASE_PATH}`;

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[char] || char);
}

/**
 * Builds the luxury HTML email template matching JustPrem's visual design.
 */
export function buildEmailHtml(payload: EmailPayload): { subject: string; html: string; text: string } {
  const {
    customerName,
    bookingReference,
    type,
    retreatTitle = 'Heart of the Himalayas – Nepal Retreat',
    amountFormatted = '',
    totalFormatted = '',
    remainingBalanceFormatted = '',
    installmentNumber,
    dueDateFormatted = '',
    paymentMethod = 'PayPal',
    transactionReference = '',
    reason = '',
    agreementReference = '',
  } = payload;

  const myBookingUrl = `${BASE_URL}/my-booking?ref=${encodeURIComponent(bookingReference)}&email=${encodeURIComponent(payload.to)}`;

  let subject = '';
  let headline = '';
  let intro = '';
  let detailsRows: Array<[string, string]> = [];
  let closingNote = 'We are honoured to accompany you on this sacred journey.';

  switch (type) {
    case 'registration_confirmation':
      subject = `Registration Confirmed: ${retreatTitle} (${bookingReference})`;
      headline = 'Welcome to Your Pilgrimage';
      intro = `Dear ${customerName}, your registration for ${retreatTitle} has been recorded. Please complete your initial payment to secure your reservation.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Retreat', retreatTitle],
        ['Total Retreat Investment', totalFormatted || '—'],
      ];
      break;

    case 'wise_payment_instructions':
      subject = `Wise transfer instructions: ${bookingReference}`;
      headline = 'Complete Your Booking Payment';
      intro = `Dear ${customerName}, your booking is saved. Please transfer ${amountFormatted} using the exact reference below. We will email you again after our team verifies the transfer.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Amount to Transfer', amountFormatted],
        ['Account Name', payload.wiseInstructions?.accountName || 'VITTHAL PREM TRAVELS LLP'],
        ['IBAN', payload.wiseInstructions?.iban || ''],
        ['BIC / SWIFT', payload.wiseInstructions?.bic || ''],
        ['Payment Reference', payload.wiseInstructions?.reference || bookingReference],
        ['Payment Method', 'Wise bank transfer'],
        ...(remainingBalanceFormatted ? [['Remaining Retreat Balance', remainingBalanceFormatted]] as Array<[string, string]> : []),
        ...(dueDateFormatted ? [['Next Installment Due', dueDateFormatted]] as Array<[string, string]> : []),
      ];
      closingNote = 'Your place is reserved once the required first payment has been verified.';
      break;

    case 'initial_payment_confirmation':
      subject = `Deposit Received: ${retreatTitle} (${bookingReference})`;
      headline = 'Initial Deposit Received';
      intro = `Dear ${customerName}, we have received your initial booking deposit of ${amountFormatted} via ${paymentMethod}. Your place is reserved while your instalment schedule remains active.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ...(payload.invoiceNumber ? [['Invoice Number', payload.invoiceNumber]] as Array<[string, string]> : []),
        ['Deposit Paid', amountFormatted],
        ...(totalFormatted ? [['Total Retreat Price', totalFormatted]] as Array<[string, string]> : []),
        ...(payload.paidToDateFormatted ? [['Total Paid to Date', payload.paidToDateFormatted]] as Array<[string, string]> : []),
        ['Payment Method', paymentMethod],
        ...(transactionReference ? [['Transaction ID', transactionReference]] as Array<[string, string]> : []),
        ...(remainingBalanceFormatted ? [['Remaining Balance', remainingBalanceFormatted]] as Array<[string, string]> : []),
        ...(agreementReference ? [['Signed Agreement Ref', agreementReference]] as Array<[string, string]> : []),
      ];
      break;

    case 'installment_plan_confirmation':
      subject = `Instalment Plan Schedule: ${retreatTitle} (${bookingReference})`;
      headline = 'Your Scheduled Payment Plan';
      intro = `Dear ${customerName}, your flexible instalment payment plan has been recorded. Below is your payment schedule.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Total Investment', totalFormatted || '—'],
        ['Initial Deposit Due', amountFormatted || '—'],
        ['Remaining Balance', remainingBalanceFormatted || '—'],
        ['Next Payment Due', dueDateFormatted || '28 February 2027'],
      ];
      break;

    case 'upcoming_installment_reminder':
      subject = `Upcoming Instalment Reminder: ${retreatTitle} (${bookingReference})`;
      headline = 'Upcoming Payment Reminder';
      intro = `Dear ${customerName}, this is a gentle reminder that Instalment ${installmentNumber || 2} of ${amountFormatted} is due on ${dueDateFormatted}.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Instalment Number', `Instalment ${installmentNumber || 2}`],
        ['Amount Due', amountFormatted],
        ['Due Date', dueDateFormatted],
        ...(payload.paidToDateFormatted ? [['Amount Already Paid', payload.paidToDateFormatted]] as Array<[string, string]> : []),
        ['Remaining Balance', remainingBalanceFormatted],
        ...(payload.paymentMethod === 'Wise bank transfer' && payload.wiseInstructions ? [
          ['Transfer Reference', payload.wiseInstructions.reference],
          ['Account Name', payload.wiseInstructions.accountName],
          ['IBAN', payload.wiseInstructions.iban],
          ['BIC / SWIFT', payload.wiseInstructions.bic],
        ] as Array<[string, string]> : []),
      ];
      break;

    case 'installment_due_reminder':
      subject = `Payment Due Today: ${retreatTitle} (${bookingReference})`;
      headline = 'Instalment Payment Due Today';
      intro = `Dear ${customerName}, Instalment ${installmentNumber || 2} of ${amountFormatted} is due today (${dueDateFormatted}). You can settle this payment online via PayPal or Wise.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Instalment Number', `Instalment ${installmentNumber || 2}`],
        ['Amount Due Today', amountFormatted],
        ['Due Date', dueDateFormatted],
        ...(payload.paidToDateFormatted ? [['Amount Already Paid', payload.paidToDateFormatted]] as Array<[string, string]> : []),
        ['Remaining Balance', remainingBalanceFormatted],
      ];
      break;

    case 'subsequent_payment_confirmation':
      subject = `Payment Confirmed: Instalment ${installmentNumber} Received (${bookingReference})`;
      headline = 'Instalment Payment Confirmed';
      intro = `Dear ${customerName}, thank you. We have successfully received your payment of ${amountFormatted} for Instalment ${installmentNumber} via ${paymentMethod}.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ...(payload.invoiceNumber ? [['Invoice Number', payload.invoiceNumber]] as Array<[string, string]> : []),
        ['Instalment Paid', `Instalment ${installmentNumber}`],
        ['Amount Paid', amountFormatted],
        ...(payload.paidToDateFormatted ? [['Total Paid to Date', payload.paidToDateFormatted]] as Array<[string, string]> : []),
        ['Payment Method', paymentMethod],
        ...(transactionReference ? [['Transaction ID', transactionReference]] as Array<[string, string]> : []),
        ['Remaining Balance', remainingBalanceFormatted],
      ];
      break;

    case 'failed_payment_notification':
      subject = `Action Required: Payment Attempt Not Completed (${bookingReference})`;
      headline = 'Payment Attempt Unsuccessful';
      intro = `Dear ${customerName}, a payment attempt of ${amountFormatted} for booking ${bookingReference} could not be completed.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Attempted Amount', amountFormatted],
        ['Reason', reason || 'The payment was not confirmed by the payment provider.'],
      ];
      closingNote = 'Please log into your booking portal to retry, or contact us if you need assistance.';
      break;

    case 'overdue_payment_notification':
      subject = `Overdue Payment Notice: ${retreatTitle} (${bookingReference})`;
      headline = 'Overdue Instalment Notice';
      intro = `Dear ${customerName}, Instalment ${installmentNumber} of ${amountFormatted} was due on ${dueDateFormatted} and is currently overdue.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Overdue Instalment', `Instalment ${installmentNumber}`],
        ['Amount Due', amountFormatted],
        ['Original Due Date', dueDateFormatted],
        ...(payload.paidToDateFormatted ? [['Amount Already Paid', payload.paidToDateFormatted]] as Array<[string, string]> : []),
        ...(remainingBalanceFormatted ? [['Remaining Balance', remainingBalanceFormatted]] as Array<[string, string]> : []),
      ];
      closingNote = 'To protect your reserved spot, please settle the outstanding balance promptly via your booking portal.';
      break;

    case 'final_payment_confirmation':
      subject = `Final Payment Received & Invoice: ${retreatTitle} (${bookingReference})`;
      headline = 'Final Payment Received';
      intro = `Dear ${customerName}, congratulations! Your payment of ${amountFormatted} via ${paymentMethod} has been verified, and your pilgrimage balance is now €0.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ...(payload.invoiceNumber ? [['Invoice Number', payload.invoiceNumber]] as Array<[string, string]> : []),
        ['Final Payment Amount', amountFormatted],
        ['Total Retreat Investment', totalFormatted],
        ['Payment Method', paymentMethod],
        ...(transactionReference ? [['Transaction ID', transactionReference]] as Array<[string, string]> : []),
        ['Outstanding Balance', '€0 (Fully Paid)'],
        ['Departure Date', payload.departureDate || '24 April 2027'],
      ];
      closingNote = 'Your official retreat slot confirmation is being sent in a separate confirmation email.';
      break;

    case 'final_slot_confirmation':
      subject = `Official Retreat Slot Confirmed: ${retreatTitle} (${bookingReference})`;
      headline = 'Your Retreat Slot is Officially Confirmed';
      intro = `Dear ${customerName}, with your full retreat investment verified in full, we are delighted to officially confirm your dedicated place on ${retreatTitle}.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ['Participant', customerName],
        ['Retreat', retreatTitle],
        ['Departure Date', payload.departureDate || '24 April 2027'],
        ['Total Paid', totalFormatted],
        ['Slot Status', 'Confirmed & Fully Paid'],
        ...(transactionReference ? [['Final Transaction Ref', transactionReference]] as Array<[string, string]> : []),
      ];
      closingNote = 'We look forward to welcoming you to the Heart of the Himalayas. Detailed arrival & preparation guides will follow ahead of departure.';
      break;

    case 'cancellation_or_refund_notification':
      subject = `Booking Update: Cancellation / Refund (${bookingReference})`;
      headline = 'Booking Status Update';
      intro = `Dear ${customerName}, this email confirms the update regarding your booking cancellation or refund request.`;
      detailsRows = [
        ['Booking Reference', bookingReference],
        ...(amountFormatted ? [['Refund Amount', amountFormatted]] as Array<[string, string]> : []),
        ...(reason ? [['Details', reason]] as Array<[string, string]> : []),
      ];
      closingNote = 'If you have questions regarding this notice, our team is at your disposal.';
      break;
  }

  const detailsHtml = detailsRows
    .map(
      ([label, val]) => `
      <tr>
        <td style="padding: 10px 14px; border-bottom: 1px solid rgba(230,220,200,0.12); font-size: 13px; color: #a8a69d; text-transform: uppercase; letter-spacing: 0.05em; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          ${escapeHtml(label)}
        </td>
        <td style="padding: 10px 14px; border-bottom: 1px solid rgba(230,220,200,0.12); font-size: 14px; color: #F1EEE7; font-weight: 500; text-align: right; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
          ${escapeHtml(val)}
        </td>
      </tr>`
    )
    .join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin: 0; padding: 0; background-color: #0b0b0d; color: #F1EEE7; font-family: Georgia, 'Times New Roman', serif;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #0b0b0d; padding: 36px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" style="max-width: 580px; background-color: #141416; border: 1px solid rgba(230,220,200,0.2); box-shadow: 0 10px 30px rgba(0,0,0,0.5);">
          <!-- Header -->
          <tr>
            <td style="padding: 36px 36px 20px 36px; text-align: center; border-bottom: 1px solid rgba(230,220,200,0.12);">
              <p style="margin: 0 0 6px 0; font-size: 10px; text-transform: uppercase; letter-spacing: 0.3em; color: #DFC498; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                ${escapeHtml(BRAND_NAME)}
              </p>
              <h1 style="margin: 0; font-size: 26px; font-weight: 300; color: #F1EEE7; letter-spacing: -0.01em;">
                ${escapeHtml(headline)}
              </h1>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="padding: 32px 36px;">
              <p style="margin: 0 0 24px 0; font-size: 14px; line-height: 1.65; color: #cfccc2; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
                ${escapeHtml(intro)}
              </p>

              <!-- Transaction Summary Table -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background-color: #101012; border: 1px solid rgba(230,220,200,0.15); margin: 0 0 28px 0;">
                ${detailsHtml}
              </table>

              <!-- CTA Button -->
              <div style="text-align: center; margin: 32px 0 24px 0;">
                <a href="${escapeHtml(myBookingUrl)}" style="display: inline-block; background-color: transparent; border: 1px solid #DFC498; color: #F1EEE7; padding: 13px 28px; text-decoration: none; font-size: 11px; text-transform: uppercase; letter-spacing: 0.2em; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; font-weight: 500;">
                  Manage Your Booking &rarr;
                </a>
              </div>

              <p style="margin: 28px 0 0 0; font-size: 13px; line-height: 1.6; color: #8e8c84; font-style: italic; text-align: center;">
                &ldquo;${escapeHtml(closingNote)}&rdquo;
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 24px 36px; background-color: #0d0d0f; border-top: 1px solid rgba(230,220,200,0.1); text-align: center; font-size: 11px; color: #6e6d66; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;">
              <p style="margin: 0 0 6px 0;">
                Questions regarding your journey? Contact us at <a href="mailto:${SUPPORT_EMAIL}" style="color: #DFC498; text-decoration: none;">${escapeHtml(SUPPORT_EMAIL)}</a>
              </p>
              <p style="margin: 0;">
              &copy; ${new Date().getFullYear()} ${escapeHtml(BRAND_NAME)}. All rights reserved.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = `
${BRAND_NAME}
${headline}
--------------------------------------------------
${intro}

${detailsRows.map(([l, v]) => `${l}: ${v}`).join('\n')}

View and manage your booking online:
${myBookingUrl}

${closingNote}

Questions? Email: ${SUPPORT_EMAIL}
© ${new Date().getFullYear()} ${BRAND_NAME}
`.trim();

  return { subject, html, text };
}

/**
 * Dispatches transactional email, with idempotency guards and audit recording.
 */
export async function sendTransactionalEmail(payload: EmailPayload): Promise<EmailSendResult> {
  const { to, bookingReference, type, installmentNumber = 0, idempotencySuffix, attachments } = payload;
  const idempotencyKey = idempotencySuffix
    ? `booking/${bookingReference}/${type}/${installmentNumber}/${idempotencySuffix}`
    : `booking/${bookingReference}/${type}/${installmentNumber}`;

  try {
    // 1. Duplicate check via payment_audit_logs to prevent duplicate sends
    const { data: existingLog, error: lookupError } = await supabaseServer
      .from('payment_audit_logs')
      .select('id')
      .eq('action', 'email_dispatched')
      .contains('metadata', { idempotencyKey })
      .maybeSingle();

    if (lookupError) throw new Error(`Could not check email delivery history (${lookupError.code}).`);

    if (existingLog) {
      console.log(`[email-service] Skipping duplicate email: ${idempotencyKey}`);
      return { success: true, duplicate: true };
    }

    const { subject, html, text } = buildEmailHtml(payload);
    let messageId: string | undefined;

    const resendKey = process.env.RESEND_API_KEY;
    if (!resendKey) throw new Error('Email is not configured: add RESEND_API_KEY in the server environment.');

    const fromEmail = process.env.RESEND_FROM_EMAIL || 'JustPrem <bookings@justprem.in>';
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendKey}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify({
        from: fromEmail,
        to: [to],
        ...(TEAM_COPIES.includes(type) ? { bcc: [TEAM_EMAIL] } : {}),
        reply_to: SUPPORT_EMAIL,
        subject,
        html,
        text,
        ...(attachments && attachments.length > 0 ? { attachments } : {}),
      }),
      cache: 'no-store',
    });
    if (!res.ok) {
      const errText = await res.text();
      throw new Error(`Email provider rejected the message (${res.status}): ${errText.slice(0, 500)}`);
    }
    const data = await res.json();
    if (typeof data.id !== 'string' || !data.id) throw new Error('Email provider did not return a delivery ID.');
    messageId = data.id;

    // 3. Record email dispatch in audit trail
    const { error: auditError } = await supabaseServer.from('payment_audit_logs').insert({
      action: 'email_dispatched',
      performed_by: 'system_email_service',
      new_status: 'sent',
      metadata: {
        to,
        type,
        bookingReference,
        subject,
        idempotencyKey,
        messageId,
        dispatchedAt: new Date().toISOString(),
      },
    });
    if (auditError) console.error('[email-service] Email sent but audit row could not be recorded:', auditError.code);

    return { success: true, messageId };
  } catch (err) {
    console.error('[email-service] Email send error:', err);
    // Non-fatal logging to audit log
    try {
      await supabaseServer.from('payment_audit_logs').insert({
        action: 'email_failed',
        performed_by: 'system_email_service',
        new_status: 'failed',
        metadata: {
          to,
          type,
          bookingReference,
          error: err instanceof Error ? err.message : String(err),
          attemptedAt: new Date().toISOString(),
        },
      });
    } catch {
      // Ignore fallback audit error
    }
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Unknown email delivery error',
    };
  }
}

