import { NextRequest, NextResponse } from 'next/server';
import { getCountryByCode } from '@/lib/payments/countries';
import { isInstallmentBookingWindowOpen } from '@/lib/payments/catalog';
import { CANCELLATION_POLICY_TEXT, CANCELLATION_POLICY_VERSION, INSTALLMENT_TERMS_TEXT, INSTALLMENT_TERMS_VERSION } from '@/lib/payments/installment-terms';
import { getEffectiveRetreatPrices, PAYMENT_TEST_TERMS_VERSION_SUFFIX, withPaymentTestTerms } from '@/lib/payments/server-pricing';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const countryCode = req.nextUrl.searchParams.get('countryCode')?.toUpperCase() || 'GB';
  const country = getCountryByCode(countryCode);

  let prices;
  try {
    prices = getEffectiveRetreatPrices();
  } catch (error) {
    console.error('[country-eligibility] Pricing configuration error:', error);
    return NextResponse.json({ error: 'Payment options are temporarily unavailable.' }, { status: 503 });
  }

  // EMI / installment payment is approved for all countries worldwide
  const approvedPlanTypes = isInstallmentBookingWindowOpen() ? ['two_parts', 'three_parts'] : [];
  return NextResponse.json({
    approvedPlanTypes,
    countryCode: country.code,
    countryName: country.name,
    termsVersion: `${INSTALLMENT_TERMS_VERSION}${prices.paymentTest ? PAYMENT_TEST_TERMS_VERSION_SUFFIX : ''}`,
    termsText: prices.paymentTest ? withPaymentTestTerms(INSTALLMENT_TERMS_TEXT) : INSTALLMENT_TERMS_TEXT,
    cancellationPolicyVersion: CANCELLATION_POLICY_VERSION,
    cancellationPolicyText: CANCELLATION_POLICY_TEXT,
  });
}
