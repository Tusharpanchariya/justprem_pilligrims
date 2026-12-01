import { getRetreatPrices } from './catalog';

export const PAYMENT_TEST_PRICE_CENTS = 1_000;
export const PAYMENT_TEST_TERMS_VERSION_SUFFIX = '-payment-test';
export const PAYMENT_TEST_TERMS_ADDENDUM = `\n\nTEMPORARY LIVE PAYPAL PAYMENT TEST\nThis is an authorized live PayPal payment test, identified by a booking reference beginning TEST-. The EUR 10.00 test amount and any installment schedule shown in the booking summary apply only to this test record and supersede all retreat price, installment, and deposit amounts stated above for this record. The test record is not a commercial retreat reservation and does not reserve a place or promise retreat services. The PayPal charge is real and is not automatically refunded; any refund is handled separately. This temporary test pricing does not change prices for ordinary retreat bookings.`;

export function withPaymentTestTerms(content: string): string {
  return content.includes('TEMPORARY LIVE PAYPAL PAYMENT TEST')
    ? content
    : `${content.trim()}${PAYMENT_TEST_TERMS_ADDENDUM}`;
}

export type EffectiveRetreatPrices = Omit<ReturnType<typeof getRetreatPrices>, 'tier'> & {
  tier: ReturnType<typeof getRetreatPrices>['tier'] | 'payment_test';
  paymentTest: boolean;
};

export function isRetreatPaymentTestMode(): boolean {
  return process.env.NEPAL_RETREAT_PAYMENT_TEST_MODE === 'true';
}

function getTestEmailAllowlist(): Set<string> {
  return new Set(
    (process.env.NEPAL_RETREAT_PAYMENT_TEST_EMAIL_ALLOWLIST || '')
      .split(',')
      .map((email) => email.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function getEffectiveRetreatPrices(): EffectiveRetreatPrices {
  const productionPrices = getRetreatPrices();
  if (!isRetreatPaymentTestMode()) return { ...productionPrices, paymentTest: false };

  // Fail closed if the named temporary configuration is incomplete or altered.
  if (
    process.env.NEPAL_RETREAT_PAYMENT_TEST_PRICE_CENTS !== String(PAYMENT_TEST_PRICE_CENTS) ||
    getTestEmailAllowlist().size === 0 ||
    process.env.PAYPAL_SANDBOX === 'true'
  ) {
    throw new Error('Nepal retreat payment test mode is not configured safely.');
  }

  return {
    ...productionPrices,
    tier: 'payment_test',
    fullPaymentCents: PAYMENT_TEST_PRICE_CENTS,
    installmentTotalCents: PAYMENT_TEST_PRICE_CENTS,
    paymentTest: true,
  };
}

export function isAuthorizedPaymentTestEmail(email: string): boolean {
  return getTestEmailAllowlist().has(email.trim().toLowerCase());
}
