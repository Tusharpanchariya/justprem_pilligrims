'use client';

import { useEffect, useState } from 'react';
import { getRetreatPrices } from '@/lib/payments/catalog';

export interface RetreatPricing {
  fullPaymentCents: number;
  installmentTotalCents: number;
  currency: 'EUR';
  tier: 'early_bird' | 'standard';
  ready: boolean;
}

const catalogPrices = getRetreatPrices();
const initialPricing: RetreatPricing = {
  fullPaymentCents: catalogPrices.fullPaymentCents,
  installmentTotalCents: catalogPrices.installmentTotalCents,
  currency: 'EUR',
  tier: catalogPrices.tier,
  ready: false,
};

export function useRetreatPricing(): RetreatPricing {
  const [pricing, setPricing] = useState(initialPricing);

  useEffect(() => {
    let active = true;
    fetch('/nepal-retreat/api/payments/create-booking', { cache: 'no-store' })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Retreat pricing is unavailable.');
        if (
          !Number.isSafeInteger(data.fullPaymentCents) ||
          !Number.isSafeInteger(data.installmentTotalCents) ||
          data.currency !== 'EUR' ||
          !['early_bird', 'standard'].includes(data.tier)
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
