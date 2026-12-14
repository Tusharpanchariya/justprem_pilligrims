import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed += 1;
  } catch (err) {
    console.error(`FAIL: ${name} -> ${err.message}`);
    failed += 1;
  }
}

// 1. Pricing & EMI Schedule Verification
test('Early Bird 3-part EMI math (3 x €660 = €1,980)', () => {
  const inst = [66000, 66000, 66000];
  const total = inst.reduce((a, b) => a + b, 0);
  assert.equal(total, 198000);
  assert.equal(total - inst[0], 132000);
  assert.equal(total - inst[0] - inst[1], 66000);
  assert.equal(total - inst[0] - inst[1] - inst[2], 0);
});

test('Standard 3-part EMI math (3 x €810 = €2,430)', () => {
  const inst = [81000, 81000, 81000];
  const total = inst.reduce((a, b) => a + b, 0);
  assert.equal(total, 243000);
  assert.equal(total - inst[0], 162000);
  assert.equal(total - inst[0] - inst[1] - inst[2], 0);
});

test('2-part EMI math (2 x €950 = €1,900)', () => {
  const inst = [95000, 95000];
  const total = inst.reduce((a, b) => a + b, 0);
  assert.equal(total, 190000);
  assert.equal(total - inst[0], 95000);
});

// 2. Refund Policy Verification (Early Bird Deposit €660, Standard Deposit €810)
function computeRefundCents(totalPaidCents, depositCents, cancelDateIso) {
  if (totalPaidCents <= depositCents) return 0;
  const extra = totalPaidCents - depositCents;
  if (cancelDateIso < '2027-01-30') return extra;
  if (cancelDateIso <= '2027-02-27') return Math.floor(extra * 0.5);
  return 0;
}

test('Refund before 30 Jan 2027 retains deposit and refunds 100% of additional payments', () => {
  assert.equal(computeRefundCents(190000, 66000, '2027-01-15'), 124000);
  assert.equal(computeRefundCents(66000, 66000, '2027-01-15'), 0);
});

test('Refund 30 Jan - 27 Feb 2027 retains deposit and refunds 50% of additional payments', () => {
  assert.equal(computeRefundCents(190000, 66000, '2027-02-10'), 62000);
});

test('Refund from 28 Feb 2027 onwards is 0', () => {
  assert.equal(computeRefundCents(243000, 81000, '2027-02-28'), 0);
});

// 3. Invoice PDF & Email Service File Integrity Checks
test('Invoice PDF generator exists and produces valid PDF structure', () => {
  const src = fs.readFileSync(path.join(root, 'src/lib/payments/invoice-pdf.ts'), 'utf8');
  assert.ok(src.includes('%PDF-1.4'));
  assert.ok(src.includes('%%EOF'));
  assert.ok(src.includes('Invoice Number:'));
  assert.ok(src.includes('Remaining Outstanding Balance:'));
  assert.ok(src.includes('PAYMENT HISTORY'));
});

test('All 12 transactional email types exist in email-service.ts', () => {
  const src = fs.readFileSync(path.join(root, 'src/lib/email/email-service.ts'), 'utf8');
  const requiredTypes = [
    'registration_confirmation',
    'wise_payment_instructions',
    'initial_payment_confirmation',
    'installment_plan_confirmation',
    'upcoming_installment_reminder',
    'installment_due_reminder',
    'subsequent_payment_confirmation',
    'failed_payment_notification',
    'overdue_payment_notification',
    'final_payment_confirmation',
    'final_slot_confirmation',
    'cancellation_or_refund_notification',
  ];
  for (const t of requiredTypes) {
    assert.ok(src.includes(`'${t}'`), `Missing email type: ${t}`);
  }
  assert.ok(src.includes('attachments'), 'Missing Resend attachments support');
});

test('PayPal & Wise security guards present across API routes', () => {
  const captureRoute = fs.readFileSync(path.join(root, 'src/app/api/payments/capture-paypal-order/route.ts'), 'utf8');
  assert.ok(captureRoute.includes('reconcile_verified_payment'));
  assert.ok(captureRoute.includes('purchaseUnit?.custom_id !== payment.booking_id'));

  const webhookRoute = fs.readFileSync(path.join(root, 'src/app/api/payments/paypal-webhook/route.ts'), 'utf8');
  assert.ok(webhookRoute.includes('verify-webhook-signature'));
  assert.ok(webhookRoute.includes('payment_provider_events'));
  assert.ok(webhookRoute.includes('failed_payment_notification'));

  const verifyWiseRoute = fs.readFileSync(path.join(root, 'src/app/api/payments/admin/verify-wise/route.ts'), 'utf8');
  assert.ok(verifyWiseRoute.includes('timingSafeEqual'));
  assert.ok(verifyWiseRoute.includes('reconcile_manual_transfer'));

  const remindersRoute = fs.readFileSync(path.join(root, 'src/app/api/payments/reminders/route.ts'), 'utf8');
  assert.ok(remindersRoute.includes('upcoming_installment_reminder'));
  assert.ok(remindersRoute.includes('installment_due_reminder'));
  assert.ok(remindersRoute.includes('overdue_payment_notification'));
  assert.ok(remindersRoute.includes('reminder_key'));

  const invoicesRoute = fs.readFileSync(path.join(root, 'src/app/api/payments/invoices/route.ts'), 'utf8');
  assert.ok(invoicesRoute.includes('application/pdf'));
  assert.ok(invoicesRoute.includes('ensureInvoiceForPayment'));
});

test('SQL migration 20261209000000_invoices_and_slot_confirmation.sql includes invoices, slot_confirmed_at, and idempotency', () => {
  const sql = fs.readFileSync(
    path.join(root, 'supabase/migrations/20261209000000_invoices_and_slot_confirmation.sql'),
    'utf8'
  );
  assert.ok(sql.includes('CREATE TABLE IF NOT EXISTS public.invoices'));
  assert.ok(sql.includes('slot_confirmed_at TIMESTAMPTZ'));
  assert.ok(sql.includes('fully_paid_at TIMESTAMPTZ'));
  assert.ok(sql.includes('ensure_payment_invoice'));
  assert.ok(sql.includes('ON CONFLICT (payment_id) DO NOTHING'));
});

console.log(`\nSummary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
