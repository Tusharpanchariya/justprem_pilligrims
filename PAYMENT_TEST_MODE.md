# Nepal Retreat temporary payment test

The temporary payment override is disabled unless all test settings below are present on the server. It applies only to the allowlisted email and does not change the normal price catalog.

Set these server-side Vercel environment variables for the test deployment:

```text
NEPAL_RETREAT_PAYMENT_TEST_MODE=true
NEPAL_RETREAT_PAYMENT_TEST_PRICE_CENTS=1000
NEPAL_RETREAT_PAYMENT_TEST_EMAIL_ALLOWLIST=the-authorized-test-buyer@example.com
```

Before enabling the switch, apply `supabase/migrations/20261201000000_restore_secure_payment_functions.sql` to the Supabase project. It restores the atomic booking and reconciliation RPCs and the database uniqueness constraints used to prevent duplicate pending payments. Check for pre-existing duplicate pending rows first; the unique index should fail rather than alter or delete payment records if any exist.

Use an exact, controlled test buyer email in the allowlist. Do not use a `NEXT_PUBLIC_` variable for these settings. When the test switch is enabled, all other new booking emails and add-ons are rejected. The booking reference is prefixed with `TEST-`, and the signed terms, booking summary, stored plan, email amounts, PayPal invoice, and capture reconciliation use the test booking's saved EUR amount. A full-payment plan creates a EUR 10.00 order; installment plans total EUR 10.00 but charge their scheduled installment amount at each step.

The PayPal server API uses Live mode unless `PAYPAL_SANDBOX=true`; test pricing fails closed when Sandbox mode is selected. Confirm that the Vercel PayPal server credentials and browser client ID belong to the same Live app. This code does not read, change, or display credential values.

## Restore normal pricing

After testing, remove `NEPAL_RETREAT_PAYMENT_TEST_MODE`, `NEPAL_RETREAT_PAYMENT_TEST_PRICE_CENTS`, and `NEPAL_RETREAT_PAYMENT_TEST_EMAIL_ALLOWLIST` from Vercel and redeploy. New bookings then use the existing date-based catalog. In this checkout that catalog is €1,900 Early Bird / €1,980 installment total through 31 December 2026, then €2,350 Standard / €2,430 installment total from 1 January 2027. No existing booking is rewritten. Unpaid `TEST-` bookings are blocked from starting or capturing new PayPal payments when test mode is off.

The EUR 10 charge is a real Live PayPal transaction. It is not automatically refunded by this test configuration; arrange any refund separately after confirming the capture. This repository change does not configure Vercel, create a test booking, or execute a Live payment.
