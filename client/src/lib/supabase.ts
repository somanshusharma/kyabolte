import { createClient, type SupabaseClient } from '@supabase/supabase-js';

// The KyaBolte Supabase project. Both values are public by design: the
// publishable key only allows what the database's Row Level Security rules
// allow. To point at another project, set VITE_SUPABASE_URL and
// VITE_SUPABASE_ANON_KEY in client/.env; they take priority over these.
const DEFAULT_URL = 'https://sreijumnfhtddwbnfzkz.supabase.co';
const DEFAULT_PUBLISHABLE_KEY = 'sb_publishable_TLJALTHApFmw5Mi5E4XIWg_-D3V304O';

const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || DEFAULT_URL;
const anonKey = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || DEFAULT_PUBLISHABLE_KEY;

// https for hosted projects; http only for a local Supabase (`supabase start`).
export const isConfigured =
  /^(https:\/\/.+|http:\/\/(localhost|127\.0\.0\.1)(:\d+)?)/.test(url) && anonKey.length > 20 && !url.includes('YOUR-PROJECT-REF');

export const supabaseHost = isConfigured ? new URL(url).host : '';

// The app shows a setup screen instead of rendering when this is not configured,
// so nothing calls the client in that state.
export const supabase: SupabaseClient = isConfigured
  ? createClient(url, anonKey, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
  : (null as unknown as SupabaseClient);

export const POLL_IMAGE_BUCKET = 'poll-images';
