import { headers } from 'next/headers';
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
/** Emails come from this address, and answers go back to it. */
const SUPPORT_EMAIL = 'connect@justprem.in';
/** The team gets a hidden copy of these, so a new booking or payment never goes unnoticed. */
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

/** The logo and photo live on the main website. */
const IMAGES = 'https://www.justprem.in/email';
const WHATSAPP = '+91 87662 86312';
const FONT = "font-family: Urbanist, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;";
const SERIF = "font-family: 'Instrument Serif', Georgia, 'Times New Roman', serif;";

/** 2027-04-24 becomes 24 April 2027. Anything else stays as it is. */
function niceDate(value: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    : value;
}

/** Builds one email in the look of the JustPrem website. */
export function buildEmailHtml(payload: EmailPayload): { subject: string; html: string; text: string } {
  const {
    customerName,
    bookingReference,
    type,
    retreatTitle = 'Heart of the Himalayas – Nepal Retreat',
    amountFormatted = '',
    totalFormatted = '',
    paidToDateFormatted = '',
    remainingBalanceFormatted = '',
    installmentNumber,
    paymentMethod = 'PayPal',
    transactionReference = '',
    invoiceNumber = '',
    reason = '',
    agreementReference = '',
    wiseInstructions: wise,
  } = payload;
  const dueDate = niceDate(payload.dueDateFormatted || '');
  const departure = niceDate(payload.departureDate || '2027-04-24');
  const instalment = `Payment ${installmentNumber || 2}`;

  const myBookingUrl = `${BASE_URL}/my-booking?ref=${encodeURIComponent(bookingReference)}&email=${encodeURIComponent(payload.to)}`;

  let subject = '';
  let headline = '';
  let intro = '';
  /** The one amount that matters in this email. */
  let amountLabel = '';
  let button = 'View my booking';
  let closingNote = '';
  let rows: Array<[string, string]> = [];
  const wiseRows: Array<[string, string]> = [
    ['Account name', wise?.accountName || ''],
    ['IBAN', wise?.iban || ''],
    ['BIC / SWIFT', wise?.bic || ''],
    ['Payment reference', wise?.reference || ''],
  ];

  switch (type) {
    case 'registration_confirmation':
      subject = `Your booking is saved: ${retreatTitle} (${bookingReference})`;
      headline = 'Your booking is saved';
      intro = `thank you for choosing to travel with us. Your booking for ${retreatTitle} is saved. Please make your first payment to secure your place.`;
      amountLabel = 'To pay now';
      button = 'Pay or view my booking';
      rows = [['Retreat', retreatTitle], ['Departure', departure], ['Total price', totalFormatted]];
      closingNote = 'Already paid? Then you can ignore this request. Your payment confirmation comes in a separate email.';
      break;

    case 'wise_payment_instructions':
      subject = `Pay with Wise: ${bookingReference}`;
      headline = 'Complete your payment with Wise';
      intro = 'your booking is saved. Please send the amount below with Wise and use the payment reference exactly as shown.';
      amountLabel = 'Send with Wise';
      rows = [...wiseRows, ['Due date', dueDate], ['Still to pay in total', remainingBalanceFormatted]];
      closingNote = 'Our team checks each payment by hand, usually within 1 to 2 business days. We will email you as soon as yours has arrived.';
      break;

    case 'initial_payment_confirmation':
      subject = `Payment received: ${retreatTitle} (${bookingReference})`;
      headline = 'Your first payment has arrived';
      intro = 'thank you. We have received your first payment, and your place is reserved while your payment plan continues.';
      amountLabel = 'Received';
      rows = [
        ['Paid with', paymentMethod],
        ['Transaction', transactionReference],
        ['Invoice', invoiceNumber],
        ['Total price', totalFormatted],
        ['Paid so far', paidToDateFormatted],
        ['Still to pay', remainingBalanceFormatted],
        ['Signed agreement', agreementReference],
      ];
      break;

    case 'installment_plan_confirmation':
      subject = `Your payment plan: ${retreatTitle} (${bookingReference})`;
      headline = 'Your payment plan';
      intro = 'your payment plan is saved. Here is what is due and when. We will remind you by email before each payment.';
      amountLabel = 'First payment';
      button = 'Pay or view my booking';
      rows = [['Total price', totalFormatted], ['Left after the first payment', remainingBalanceFormatted], ['Second payment due', dueDate || '28 February 2027']];
      break;

    case 'upcoming_installment_reminder':
      subject = `Payment reminder: ${retreatTitle} (${bookingReference})`;
      headline = 'Your next payment is coming up';
      intro = `a gentle reminder that ${instalment.toLowerCase()} for your retreat is due on ${dueDate}.`;
      amountLabel = `Due on ${dueDate}`;
      button = 'Pay now';
      rows = [
        ['Instalment', instalment],
        ['Paid so far', paidToDateFormatted],
        ['Still to pay', remainingBalanceFormatted],
        ...(wise ? wiseRows : []),
      ];
      break;

    case 'installment_due_reminder':
      subject = `Payment due today: ${retreatTitle} (${bookingReference})`;
      headline = 'Your payment is due today';
      intro = `${instalment.toLowerCase()} for your retreat is due today. You can pay with PayPal or Wise.`;
      amountLabel = 'Due today';
      button = 'Pay now';
      rows = [['Instalment', instalment], ['Due date', dueDate], ['Paid so far', paidToDateFormatted], ['Still to pay', remainingBalanceFormatted]];
      break;

    case 'subsequent_payment_confirmation':
      subject = `Payment received: ${instalment} (${bookingReference})`;
      headline = 'Your payment has arrived';
      intro = `thank you. We have received ${instalment.toLowerCase()} for your retreat.`;
      amountLabel = 'Received';
      rows = [
        ['Instalment', instalment],
        ['Paid with', paymentMethod],
        ['Transaction', transactionReference],
        ['Invoice', invoiceNumber],
        ['Paid so far', paidToDateFormatted],
        ['Still to pay', remainingBalanceFormatted],
      ];
      break;

    case 'failed_payment_notification':
      subject = `Your payment did not go through (${bookingReference})`;
      headline = 'Your payment did not go through';
      intro = 'your last payment could not be completed. Your booking is still saved, and you can try again.';
      amountLabel = 'Not completed';
      button = 'Try again';
      rows = [['Reason', reason || 'The payment provider did not confirm the payment.']];
      break;

    case 'overdue_payment_notification':
      subject = `Payment overdue: ${retreatTitle} (${bookingReference})`;
      headline = 'Your payment is overdue';
      intro = `${instalment.toLowerCase()} for your retreat was due on ${dueDate}, and we have not received it yet.`;
      amountLabel = 'Overdue';
      button = 'Pay now';
      rows = [['Instalment', instalment], ['Was due on', dueDate], ['Paid so far', paidToDateFormatted], ['Still to pay', remainingBalanceFormatted]];
      closingNote = 'To keep your place, please pay soon, or write to us if you need help. If you have just paid, thank you, and please ignore this email.';
      break;

    case 'final_payment_confirmation':
      subject = `Paid in full: ${retreatTitle} (${bookingReference})`;
      headline = 'Your retreat is paid in full';
      intro = 'thank you. We have received your payment, and there is nothing left to pay.';
      amountLabel = 'Received';
      rows = [
        ['Paid with', paymentMethod],
        ['Transaction', transactionReference],
        ['Invoice', invoiceNumber],
        ['Total price', totalFormatted],
        ['Still to pay', '€0'],
        ['Departure', departure],
      ];
      closingNote = 'The official confirmation of your place comes in a separate email.';
      break;

    case 'final_slot_confirmation':
      subject = `Your place is confirmed: ${retreatTitle} (${bookingReference})`;
      headline = 'Your place is confirmed';
      intro = `everything is paid, and your place on ${retreatTitle} is confirmed. We look forward to walking and singing with you.`;
      rows = [['Traveller', customerName], ['Retreat', retreatTitle], ['Departure', departure], ['Total paid', totalFormatted], ['Last transaction', transactionReference]];
      closingNote = 'We will send you arrival and packing details before departure.';
      break;

    case 'cancellation_or_refund_notification':
      subject = `Update on your booking (${bookingReference})`;
      headline = 'An update on your booking';
      intro = 'here is the latest on your cancellation or refund request.';
      amountLabel = 'Refund';
      rows = [['Details', reason]];
      break;
  }

  const details: Array<[string, string]> = [['Booking reference', bookingReference], ...rows.filter(([, value]) => value)];
  const amount = amountLabel && amountFormatted;
  if (payload.attachments?.length) closingNote = `Your invoice is attached. ${closingNote}`.trim();

  const detailsHtml = details
    .map(
      ([label, value], index) => `
                <tr>
                  <td valign="top" style="padding: 13px 12px 13px 0; ${index ? 'border-top: 1px solid #e8dcd1;' : ''} font-size: 15px; line-height: 1.4; color: #7d5136; ${FONT}">${escapeHtml(label)}</td>
                  <td valign="top" align="right" style="padding: 13px 0; ${index ? 'border-top: 1px solid #e8dcd1;' : ''} font-size: 15px; line-height: 1.4; font-weight: 600; color: #2b1d19; word-break: break-word; ${FONT}">${escapeHtml(value)}</td>
                </tr>`
    )
    .join('');
  // The last word leans, as in the headings of the website.
  const headlineHtml = escapeHtml(headline).replace(/\S+$/, (word) => `<em style="color: #9c4310;">${word}</em>`);

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(subject)}</title>
  <style>@media (max-width: 480px) { .pad { padding-left: 22px !important; padding-right: 22px !important; } .big { font-size: 32px !important; } }</style>
</head>
<body style="margin: 0; padding: 0; background-color: #f3ece5;">
  <div style="display: none; max-height: 0; overflow: hidden;">${escapeHtml(amount ? `${amountLabel}: ${amountFormatted}. ` : '')}Booking ${escapeHtml(bookingReference)}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f3ece5" style="background-color: #f3ece5;">
    <tr>
      <td align="center" style="padding: 28px 12px 36px;">
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#fffdfa" style="max-width: 600px; background-color: #fffdfa; border-radius: 24px; overflow: hidden;">
          <tr>
            <td align="center" style="padding: 30px 24px 24px;">
              <a href="https://www.justprem.in" style="text-decoration: none; color: #3d7a48; font-size: 24px; ${SERIF}"><img src="${IMAGES}/logo.png" width="132" alt="Just Prem" style="display: block; width: 132px; height: auto; border: 0;"></a>
            </td>
          </tr>
          <tr>
            <td><img src="${IMAGES}/himalaya.jpg" width="600" alt="" style="display: block; width: 100%; height: auto; border: 0;"></td>
          </tr>
          <tr>
            <td class="pad" style="padding: 36px 44px 8px;">
              <h1 class="big" style="margin: 0 0 16px; font-size: 38px; line-height: 1.12; font-weight: 400; color: #2b1d19; ${SERIF}">${headlineHtml}</h1>
              <p style="margin: 0; font-size: 17px; line-height: 1.6; color: #4f423c; ${FONT}">Dear ${escapeHtml(customerName)}, ${escapeHtml(intro)}</p>
            </td>
          </tr>${amount ? `
          <tr>
            <td class="pad" style="padding: 22px 44px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#eef2e8" style="background-color: #eef2e8; border-radius: 18px;">
                <tr>
                  <td style="padding: 18px 24px 20px;">
                    <p style="margin: 0 0 2px; font-size: 15px; color: #4d5f42; ${FONT}">${escapeHtml(amountLabel)}</p>
                    <p style="margin: 0; font-size: 34px; line-height: 1.15; font-weight: 600; color: #2b1d19; ${FONT}">${escapeHtml(amountFormatted)}</p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>` : ''}
          <tr>
            <td class="pad" style="padding: 16px 44px 0;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">${detailsHtml}
              </table>
            </td>
          </tr>
          <tr>
            <td class="pad" style="padding: 26px 44px 0;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="#2b1d19" style="background-color: #2b1d19; border-radius: 999px;">
                    <a href="${escapeHtml(myBookingUrl)}" style="display: inline-block; padding: 15px 30px; font-size: 16px; font-weight: 600; color: #fffdfa; text-decoration: none; ${FONT}">${escapeHtml(button)}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>${closingNote ? `
          <tr>
            <td class="pad" style="padding: 24px 44px 0;">
              <p style="margin: 0; font-size: 15px; line-height: 1.6; color: #6b5a51; ${FONT}">${escapeHtml(closingNote)}</p>
            </td>
          </tr>` : ''}
          <tr>
            <td class="pad" style="padding: 28px 44px 38px;">
              <p style="margin: 0; font-size: 20px; line-height: 1.4; font-style: italic; color: #2b1d19; ${SERIF}">With love,<br>the JustPrem team</p>
            </td>
          </tr>
        </table>
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width: 600px;">
          <tr>
            <td align="center" style="padding: 24px 24px 0; font-size: 14px; line-height: 1.7; color: #6b5a51; ${FONT}">
              Questions? Reply to this email, or write to us on
              <a href="https://wa.me/${WHATSAPP.replace(/\D/g, '')}" style="color: #2b1d19;">WhatsApp ${escapeHtml(WHATSAPP)}</a><br>
              <a href="mailto:${SUPPORT_EMAIL}" style="color: #2b1d19;">${escapeHtml(SUPPORT_EMAIL)}</a><br>
              ${escapeHtml(BRAND_NAME)}
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    headline,
    `Dear ${customerName}, ${intro}`,
    [...(amount ? [[amountLabel, amountFormatted]] : []), ...details].map(([label, value]) => `${label}: ${value}`).join('\n'),
    `${button}:\n${myBookingUrl}`,
    closingNote,
    'With love,\nthe JustPrem team',
    `Questions? Reply to this email, write to ${SUPPORT_EMAIL} or WhatsApp ${WHATSAPP}\n${BRAND_NAME}`,
  ].filter(Boolean).join('\n\n');

  return { subject, html, text };
}

/** The justprem.in sender. It accepts only this project's live deployment, by the identity Vercel signs. */
const SENDER_URL = 'https://wpaqbwnvblvweclqsnld.supabase.co/functions/v1/retreat-mail';

/** Sends through Resend with this project's own key, or through the justprem.in sender when that is not possible. */
async function postEmail(idempotencyKey: string, email: object): Promise<Response> {
  const post = (url: string, token: string, body: object) =>
    fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        'Idempotency-Key': idempotencyKey,
      },
      body: JSON.stringify(body),
      cache: 'no-store',
    });

  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const res = await post('https://api.resend.com/emails', resendKey, { ...email, from: `JustPrem <${SUPPORT_EMAIL}>` });
    if (res.ok) return res;
    console.error('[email-service] Resend refused the email, using the justprem.in sender:', res.status, await res.text());
  }
  const identity = (await headers()).get('x-vercel-oidc-token');
  if (!identity) throw new Error('Email is not configured: no RESEND_API_KEY and no Vercel identity.');
  return post(SENDER_URL, identity, email);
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

    const res = await postEmail(idempotencyKey, {
      to: [to],
      ...(TEAM_COPIES.includes(type) ? { bcc: [SUPPORT_EMAIL] } : {}),
      reply_to: SUPPORT_EMAIL,
      subject,
      html,
      text,
      ...(attachments && attachments.length > 0 ? { attachments } : {}),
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

