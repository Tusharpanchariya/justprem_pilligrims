import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';

// The database behind www.justprem.in/admin. Both values are public: they are in that website's own pages.
const WEBSITE_DB = 'https://wpaqbwnvblvweclqsnld.supabase.co';
const WEBSITE_KEY = 'sb_publishable_SLzLB2L4n987JeFEe__W3g_4hShzhxq';

/**
 * Who is asking, or null when they are not an admin. Accepts the admin key of this system, or the sign-in of
 * www.justprem.in/admin, which that website's own database checks on every request.
 */
export async function adminName(req: NextRequest): Promise<string | null> {
  const expected = Buffer.from(process.env.ADMIN_SECRET || '');
  const supplied = Buffer.from(req.headers.get('x-admin-secret') || '');
  if (expected.length && supplied.length === expected.length && timingSafeEqual(supplied, expected)) return 'admin key';

  const authorization = req.headers.get('authorization') || '';
  if (!/^Bearer [\w-]+\.[\w-]+\.[\w-]+$/.test(authorization)) return null;
  try {
    const response = await fetch(`${WEBSITE_DB}/rest/v1/rpc/is_admin`, {
      method: 'POST',
      headers: { apikey: WEBSITE_KEY, authorization, 'content-type': 'application/json' },
      body: '{}',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok || (await response.json()) !== true) return null;
    // The database has just checked this token, so the name inside it can be trusted.
    return JSON.parse(Buffer.from(authorization.split('.')[1], 'base64url').toString()).email || 'website admin';
  } catch {
    return null;
  }
}
