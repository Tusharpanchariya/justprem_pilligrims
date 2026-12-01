'use client';

import { useEffect, useState } from 'react';
import { getRetreatPrices } from '@/lib/payments/catalog';

export interface RetreatPricing {
  fullPaymentCents: number;
  installmentTotalCents: number;
  currency: 'EUR';
  paymentTest: boolean;
  ready: boolean;
}

const catalogPrices = getRetreatPrices();
const initialPricing: RetreatPricing = {
  fullPaymentCents: catalogPrices.fullPaymentCents,
  installmentTotalCents: catalogPrices.installmentTotalCents,
  currency: 'EUR',
  paymentTest: false,
  ready: false,
};

export function useRetreatPricing(): RetreatPricing {
  const [pricing, setPricing] = useState(initialPricing);

  useEffect(() => {
    let active = true;
    fetch('/api/payments/create-booking', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Retreat pricing is unavailable.');
        if (
          !Number.isSafeInteger(data.fullPaymentCents) ||
          !Number.isSafeInteger(data.installmentTotalCents) ||
          data.currency !== 'EUR' ||
          typeof data.paymentTest !== 'boolean'
        ) throw new Error('Retreat pricing response is invalid.');
        if (active) setPricing({ ...data, ready: true });
      })
      .catch(() => {
        if (active) setPricing((current) => ({ ...current, ready: false }));
      });

    return () => { active = false; };
  }, []);

  return pricing;
}
