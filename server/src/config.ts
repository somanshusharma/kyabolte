import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

function secret(name: string, devFallback: string): string {
  const value = env[name];
  if (value && value.length >= 16) return value;
  if (isProd) throw new Error(`${name} must be set to a random string of 16+ characters in production`);
  return value || devFallback;
}

export const config = {
  isProd,
  port: Number(env.PORT) || 4000,
  /** Supabase Postgres connection string. Empty in development means the embedded database. */
  databaseUrl: env.DATABASE_URL || '',
  /** Optional path to the Supabase CA certificate, to verify the database's TLS certificate. */
  databaseCaCert: env.DATABASE_CA_CERT || '',
  embeddedDataDir: env.EMBEDDED_DATA_DIR || '.data/pglite',
  jwtSecret: secret('JWT_SECRET', 'dev-jwt-secret-not-for-production'),
  cookieSecret: secret('COOKIE_SECRET', 'dev-cookie-secret-not-for-production'),
  ipHashSalt: secret('IP_HASH_SALT', 'dev-ip-salt-not-for-production'),
  publicUrl: (env.PUBLIC_URL || 'http://localhost:5173').replace(/\/$/, ''),
  brandName: env.BRAND_NAME || 'KyaBolte',
  adminEmail: env.ADMIN_EMAIL || 'admin@example.com',
  adminPassword: env.ADMIN_PASSWORD || '',
  trustProxy: Number(env.TRUST_PROXY) || 0,
  minVotesForSummary: Number(env.MIN_VOTES_FOR_SUMMARY) || 20,
  /** Summary is regenerated only when any option moves by this many points. */
  summaryRefreshDrift: 3,
};
