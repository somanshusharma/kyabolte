import { brand } from '../brand';

/** Shown when client/.env has no Supabase project. Nothing is faked: the app does not run without one. */
export function SetupPage() {
  const step = 'rounded-2xl border border-ink-600 bg-white p-4';
  const code = 'rounded bg-ink-700 px-1.5 py-0.5 font-mono text-[13px]';
  return (
    <div className="min-h-dvh bg-ink-900 px-5 py-12 text-cocoa">
      <div className="mx-auto max-w-xl">
        <p className="text-sm font-semibold text-brand-300">Setup needed</p>
        <h1 className="mt-2 font-display text-3xl font-bold">{brand.name} is not connected to Supabase yet</h1>
        <p className="mt-3 text-ink-300">
          The site and admin panel read and write everything through your Supabase project. Until it is connected there is no data to show.
        </p>
        <ol className="mt-8 flex flex-col gap-3 text-[15px] leading-relaxed">
          <li className={step}>
            <b>1. Create a Supabase project</b> at supabase.com.
          </li>
          <li className={step}>
            <b>2. Run the SQL files</b> in <span className={code}>supabase/migrations</span> in order, then{' '}
            <span className={code}>supabase/seed.sql</span>, in the Supabase SQL editor (or with <span className={code}>supabase db push</span>).
          </li>
          <li className={step}>
            <b>3. Turn on Anonymous sign-ins</b> under Authentication, so guests can vote.
          </li>
          <li className={step}>
            <b>4. Add your keys</b>: copy <span className={code}>client/.env.example</span> to <span className={code}>client/.env</span> and fill in{' '}
            <span className={code}>VITE_SUPABASE_URL</span> and <span className={code}>VITE_SUPABASE_ANON_KEY</span>. Restart the dev server.
          </li>
          <li className={step}>
            <b>5. Make yourself an admin</b>: sign up on the site, then run the one-line SQL in the README.
          </li>
        </ol>
        <p className="mt-6 text-sm text-ink-300">Full steps are in README.md.</p>
      </div>
    </div>
  );
}
