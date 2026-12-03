import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function getSupabaseUrl(): string {
  return (
    process.env.NEXT_PUBLIC_SUPABASE_URL ||
    process.env.SUPABASE_URL ||
    'https://necshsshposzhmnvssgd.supabase.co'
  );
}

function getSupabaseServiceRoleKey(): string {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) {
    throw new Error('SUPABASE_SERVICE_ROLE_KEY is required for secure server-side booking and payment operations.');
  }
  return key;
}

let cachedClient: SupabaseClient | null = null;
let lastUrl = '';
let lastKey = '';

export function getSupabaseServerClient(): SupabaseClient {
  const url = getSupabaseUrl();
  // Payment APIs must never silently fall back to a public/anon key: the payment
  // tables intentionally deny those roles, and writes must use the server secret.
  const key = getSupabaseServiceRoleKey();

  if (!cachedClient || url !== lastUrl || key !== lastKey) {
    lastUrl = url;
    lastKey = key;
    cachedClient = createClient(url, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }

  return cachedClient;
}

export const supabaseServer: SupabaseClient = new Proxy({} as SupabaseClient, {
  get(_target, prop: keyof SupabaseClient) {
    const client = getSupabaseServerClient();
    const value = client[prop];
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});
