import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { Env } from '../config/env';

/**
 * Service-role Supabase client. Server-side only: this key bypasses RLS and
 * must never be shipped to the frontend.
 */
export function createSupabaseClient(env: Env): SupabaseClient {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { 'x-application-name': 'campuspe-auto-apply-backend' } },
  });
}

export type { SupabaseClient };
