import { randomUUID } from 'node:crypto';
import { supabaseServer } from '@/lib/supabase-server';

type Refusal = { code?: string; message?: string } | null;
const NOBODY = '00000000-0000-4000-8000-000000000000';

/**
 * Asks the database to save a paid booking whose last instalment has a number that cannot exist. The database checks
 * every status first, then stops at that instalment and undoes everything, so nothing is ever saved.
 */
async function tryStatuses(booking: string, plan: string): Promise<Refusal> {
  const part = { installment_number: 1, amount_cents: 66_000, currency: 'EUR', due_date: '2027-04-24', status: 'paid' };
  const { error } = await supabaseServer.rpc('create_booking_payment_plan', {
    p_booking: {
      id: randomUUID(), booking_reference: `JP-2027-${randomUUID()}`, customer_name: 'Check', customer_email: 'check@example.com',
      customer_phone: '0', customer_country: 'Check', country_code: 'GB', pilgrimage_slug: 'nepal-himalaya-2027', pilgrimage_title: 'Heart of the Himalayas',
      departure_date: '2027-04-24', total_price_cents: 198_000, currency: 'EUR', booking_status: booking,
    },
    p_plan: {
      id: randomUUID(), plan_type: 'three_parts', currency: 'EUR', total_amount_cents: 198_000, initial_payment_cents: 66_000,
      outstanding_amount_cents: 132_000, status: plan, country_code: 'GB', terms_version: 'not_applicable', legal_eligibility_status: 'customer_terms_accepted',
    },
    p_installments: [{ ...part, id: randomUUID() }, { ...part, id: 'stop-here', installment_number: 2, amount_cents: 132_000 }],
  });
  // 22P02 is the deliberate stop at the end: everything before it was accepted.
  return error?.code === '22P02' ? null : error || { message: 'The check was not stopped as planned.' };
}

/** Missing functions answer with these codes; anything else means the function is there and looked at the request. */
const missing = (error: Refusal) => (['PGRST202', '42883'].includes(error?.code || '') ? error : null);

/** What the database would refuse when a payment comes in. Empty when payments can be recorded. */
export async function databaseProblems(): Promise<string[]> {
  const db = supabaseServer;
  const checks: Array<[string, PromiseLike<Refusal>]> = [
    ['A part-paid booking', tryStatuses('partially_paid', 'active')],
    ['A fully paid booking', tryStatuses('confirmed', 'completed')],
    ['Recording PayPal payments', db.rpc('reconcile_verified_payment', {
      p_provider_order_id: 'CHECK-ONLY', p_provider_transaction_id: 'CHECK-ONLY', p_amount_cents: 1, p_raw_response: {}, p_verified_by: 'check',
    }).then(({ error }) => missing(error))],
    ['Recording Wise payments', db.rpc('reconcile_manual_transfer', {
      p_booking_id: NOBODY, p_installment_id: NOBODY, p_transfer_reference: 'CHECK-ONLY', p_amount_cents: 1, p_notes: null,
    }).then(({ error }) => missing(error))],
    ['Making invoices', db.rpc('ensure_payment_invoice', { p_payment_id: NOBODY }).then(({ error }) => missing(error))],
    ['Booking columns', db.from('bookings').select('payment_status, fully_paid_at, slot_confirmed_at').limit(1).then(({ error }) => error)],
    ['Payment columns', db.from('payments').select('verified_at, verified_by, raw_response').limit(1).then(({ error }) => error)],
    ['Instalment columns', db.from('installments').select('paid_at, payment_id, updated_at').limit(1).then(({ error }) => error)],
    ['History columns', db.from('payment_audit_logs').select('performed_by, new_status, metadata').limit(1).then(({ error }) => error)],
    ['Invoice table', db.from('invoices').select('invoice_number, metadata').limit(1).then(({ error }) => error)],
  ];
  const results = await Promise.all(checks.map(([, check]) => check));
  return results.flatMap((error, i) => (error ? [`${checks[i][0]}: ${error.message || 'refused'} (${error.code || 'no code'})`] : []));
}

let recordable = false;
/** True when the database would certainly refuse the payment, so PayPal must not take the money. */
export async function paymentsBlocked(): Promise<boolean> {
  if (recordable) return false;
  const answers = await Promise.all([tryStatuses('partially_paid', 'active'), tryStatuses('confirmed', 'completed')]);
  const refused = answers.find((error) => ['23514', '42703'].includes(error?.code || ''));
  if (refused) console.error('[payments] The database refuses paid bookings:', refused.code, refused.message);
  recordable = answers.every((error) => !error);
  return Boolean(refused);
}
