import { NextRequest } from 'next/server';
import { POST as capture } from '@/app/api/payments/capture-paypal-order/route';
import { supabaseServer } from '@/lib/supabase-server';
import { getPayPalAccessToken, getPayPalApiBaseUrl } from '@/lib/payments/paypal-server';

/**
 * Records PayPal payments that were finished at PayPal but never reached the booking, for example after a review.
 * Only looks at orders PayPal already calls completed, so it never takes money.
 */
export async function settlePayPal(bookingId?: string) {
  let query = supabaseServer.from('payments').select('provider_order_id')
    .eq('provider', 'paypal').eq('payment_status', 'pending').not('provider_order_id', 'is', null);
  if (bookingId) query = query.eq('booking_id', bookingId);
  const { data, error } = await query.order('created_at', { ascending: false }).limit(50);
  if (error) throw new Error(`Pending PayPal payments could not be read (${error.code}).`);
  const result = { checked: data.length, recorded: 0, problems: [] as string[] };
  if (!data.length) return result;
  const token = await getPayPalAccessToken();
  for (const { provider_order_id: orderId } of data) {
    const response = await fetch(`${getPayPalApiBaseUrl()}/v2/checkout/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: 'no-store',
    });
    if (response.status === 404) continue; // PayPal forgot an unfinished order: nothing was paid.
    if (!response.ok) { result.problems.push('PayPal did not answer.'); continue; }
    if ((await response.json()).status !== 'COMPLETED') continue;
    const answer = await capture(new NextRequest('https://internal.invalid/', { method: 'POST', body: JSON.stringify({ orderId }) }));
    if (answer.ok) result.recorded += 1;
    else result.problems.push((await answer.json()).error);
  }
  return result;
}
