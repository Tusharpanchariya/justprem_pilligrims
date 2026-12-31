import { createHmac } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase-server';

const scramble = (value: string) =>
  createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY || '').update(value).digest('hex');

/** False when this email or this visitor has sent too many bookings. The database keeps the count. */
export async function mayBook(req: NextRequest, email: string): Promise<boolean> {
  const visitor = req.headers.get('x-real-ip') || req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const { data, error } = await supabaseServer.rpc('claim_booking_attempt', {
    p_email_hash: scramble(email.trim().toLowerCase()),
    p_visitor_hash: scramble(visitor),
  });
  // A fault in the counter must never cost a real booking.
  if (error) {
    console.error('[booking-limit] Attempts could not be counted:', error.code);
    return true;
  }
  return data !== false;
}
