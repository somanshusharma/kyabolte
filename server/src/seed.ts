/**
 * Seeds categories, an admin account and demo questions.
 *
 *   npm run seed            add anything missing (safe to re-run)
 *   npm run seed -- --reset wipe polls, votes, events and categories first
 *
 * Demo vote counts are invented so the product can be tried before launch.
 * Every seeded poll is flagged isDemo and labelled "Demo data" in the UI and on
 * share cards. Delete them from the admin dashboard before going public.
 */
import bcrypt from 'bcryptjs';
import { config } from './config.js';
import { closeDb, initDb, one, query, transaction } from './db.js';
import { newOptionId, slugify } from './services/polls.js';

const categories = [
  { slug: 'sports', name: 'Cricket & Sports' },
  { slug: 'entertainment', name: 'Movies & Entertainment' },
  { slug: 'relationships', name: 'Relationships & Life' },
  { slug: 'gaming', name: 'Gaming & Esports' },
  { slug: 'tech', name: 'Technology & AI' },
  { slug: 'career', name: 'Career & Money' },
  { slug: 'food', name: 'Indian Food & Lifestyle' },
  { slug: 'trending', name: 'Trending India' },
];

type Seed = {
  q: string;
  c: string;
  o: [string, number][];
  featured?: boolean;
  trending?: boolean;
  type?: 'prediction';
  criteria?: string;
  resolvesAt?: string;
  visibility?: 'after_close';
  closesInDays?: number;
};

const polls: Seed[] = [
  // Cricket & Sports
  { q: 'Dhoni or Kohli?', c: 'sports', featured: true, trending: true, o: [['MS Dhoni', 5480], ['Virat Kohli', 4920]] },
  { q: 'IPL or international cricket: which do you enjoy more?', c: 'sports', o: [['IPL', 3120], ['International cricket', 3890]] },
  { q: 'Test cricket or T20?', c: 'sports', o: [['Test cricket', 2310], ['T20', 3140], ['ODIs are the sweet spot', 950]] },
  { q: 'Cricket or football?', c: 'sports', trending: true, o: [['Cricket', 6240], ['Football', 2130]] },
  { q: 'Which was the best era of Indian cricket?', c: 'sports', o: [['The 1983 generation', 980], ['The 2000s under Ganguly', 1740], ['The Dhoni years', 4210], ['The current team', 1390]] },

  // Movies & Entertainment
  { q: 'Bollywood or South Indian cinema?', c: 'entertainment', featured: true, trending: true, o: [['Bollywood', 2890], ['South Indian cinema', 4310], ['Good films win, language aside', 2640]] },
  { q: 'Old Bollywood or new Bollywood?', c: 'entertainment', o: [['Old Bollywood', 4870], ['New Bollywood', 1620]] },
  { q: 'Theatre or OTT for a new film?', c: 'entertainment', o: [['Theatre', 2140], ['OTT at home', 2260], ['Depends on the film', 2980]] },
  { q: 'Which genre do you never get tired of?', c: 'entertainment', o: [['Comedy', 2710], ['Action', 1980], ['Thriller', 2430], ['Romance', 1260]] },
  { q: 'Are sequels worth watching?', c: 'entertainment', o: [['Yes, bring them on', 1540], ['No, the first is always better', 2260], ['Only a few get it right', 3320]] },

  // Relationships & Life
  { q: 'Love marriage or arranged marriage?', c: 'relationships', featured: true, trending: true, o: [['Love marriage', 4630], ['Arranged marriage', 2410]] },
  { q: 'Can long-distance relationships really work?', c: 'relationships', o: [['Yes, with effort', 3180], ['No, too hard', 1720], ['Only for a short time', 2040]] },
  { q: 'Friendship or relationship: which needs more effort?', c: 'relationships', o: [['Friendship', 1890], ['Relationship', 3740]] },
  { q: 'Is marriage necessary for a happy life?', c: 'relationships', o: [['Yes', 2380], ['No', 3020], ['Depends on the person', 2910]] },
  { q: 'Should couples split expenses equally?', c: 'relationships', o: [['Yes, 50-50', 2260], ['No, split by income', 2870], ['Whoever can, pays', 1640]] },

  // Gaming & Esports
  { q: 'BGMI or Free Fire?', c: 'gaming', trending: true, o: [['BGMI', 4120], ['Free Fire', 2980]] },
  { q: 'PC or console gaming?', c: 'gaming', o: [['PC', 3410], ['Console', 1870]] },
  { q: 'Mobile gaming or PC gaming?', c: 'gaming', o: [['Mobile', 3260], ['PC', 2840]] },
  { q: 'Solo or multiplayer?', c: 'gaming', o: [['Solo', 1730], ['Multiplayer with friends', 4390]] },
  { q: 'Are esports real sports?', c: 'gaming', o: [['Yes, it takes real skill', 3140], ['No, it is entertainment', 1860], ['Not yet, but soon', 980]] },

  // Technology & AI
  { q: 'Is AI creating more opportunities or taking away jobs?', c: 'tech', featured: true, trending: true, o: [['Creating opportunities', 3240], ['Taking away jobs', 3410], ['Both', 2890]] },
  { q: 'Android or iPhone?', c: 'tech', o: [['Android', 5120], ['iPhone', 3360]] },
  { q: 'Can AI replace software developers?', c: 'tech', o: [['Yes, most of them', 1180], ['No, it will assist them', 4470], ['Only junior roles', 2050]] },
  { q: 'Online shopping or offline shopping?', c: 'tech', o: [['Online', 3980], ['Offline', 1840], ['Depends on what I am buying', 2760]] },
  { q: 'Is social media making our lives better?', c: 'tech', o: [['Yes', 2140], ['No', 4290]] },

  // Career & Money
  { q: 'Government job or private job?', c: 'career', trending: true, o: [['Government job', 4380], ['Private job', 3120]] },
  { q: 'Startup or corporate job?', c: 'career', o: [['Startup', 2590], ['Corporate', 2910]] },
  { q: 'Salary or work-life balance?', c: 'career', o: [['Salary', 2260], ['Work-life balance', 5140]] },
  { q: 'Work from home or office?', c: 'career', featured: true, o: [['Work from home', 5270], ['Office', 2050]] },
  { q: 'Experience or degree: which matters more?', c: 'career', o: [['Experience', 5630], ['Degree', 1490]] },

  // Food & Lifestyle
  { q: 'Chai or coffee?', c: 'food', featured: true, o: [['Chai', 6120], ['Coffee', 2940]] },
  { q: 'Momos or samosa?', c: 'food', o: [['Momos', 3870], ['Samosa', 4010]] },
  { q: 'North Indian or South Indian food?', c: 'food', o: [['North Indian', 3640], ['South Indian', 3510]] },
  { q: 'Street food or restaurant food?', c: 'food', o: [['Street food', 4920], ['Restaurant food', 1730]] },
  { q: 'Home-cooked food or eating out?', c: 'food', o: [['Ghar ka khana', 5810], ['Eating out', 1340]] },

  // Trending India
  { q: 'Reels or long videos?', c: 'trending', trending: true, o: [['Reels and Shorts', 3920], ['Long videos', 2680]] },
  { q: 'Is a 70-hour work week ever justified?', c: 'trending', o: [['Yes, to build something big', 890], ['No, never', 4560], ['Only if it is your own choice', 2470]] },
  { q: 'Are big festive sales really worth the hype?', c: 'trending', o: [['Yes, great deals', 2130], ['No, mostly marketing', 3340], ['Only if you plan ahead', 2260]] },
  { q: 'Metro or cab for the daily commute?', c: 'trending', o: [['Metro', 4480], ['Cab or auto', 1620], ['My own vehicle', 2310]] },
  { q: 'Should Indian weddings be smaller?', c: 'trending', visibility: 'after_close', closesInDays: 14, o: [['Yes, keep it simple', 0], ['No, bigger is better', 0], ['Somewhere in between', 0]] },
];

async function run() {
  const reset = process.argv.includes('--reset');
  const kind = await initDb();
  console.log(kind === 'supabase' ? 'Seeding Supabase Postgres.' : `Seeding the embedded development database (${config.embeddedDataDir}).`);

  if (reset) {
    await query(`delete from events`);
    await query(`delete from polls`); // options and votes cascade
    await query(`delete from categories`);
    console.log('Removed existing polls, votes, events and categories.');
  }

  for (const [order, c] of categories.entries()) {
    await query(
      `insert into categories (slug, name, sort_order) values ($1, $2, $3)
       on conflict (slug) do update set name = excluded.name, sort_order = excluded.sort_order`,
      [c.slug, c.name, order],
    );
  }

  let created = 0;
  const now = Date.now();
  for (const [i, p] of polls.entries()) {
    if (await one(`select 1 as ok from polls where question = $1`, [p.q])) continue;
    await transaction(async (q) => {
      const [row] = await q<{ id: string }>(
        `insert into polls (slug, question, category, status, publish_at, closes_at, results_visibility, type,
                            resolution_criteria, resolves_at, featured, trending, is_demo, total_votes)
         values ($1, $2, $3, 'live', $4, $5, $6, $7, $8, $9, $10, $11, true, $12) returning id`,
        [
          slugify(p.q),
          p.q,
          p.c,
          // Spread publish times so "latest" ordering mixes categories.
          new Date(now - ((i * 7) % polls.length) * 3600_000),
          p.closesInDays ? new Date(now + p.closesInDays * 24 * 3600_000) : null,
          p.visibility ?? 'after_vote',
          p.type ?? 'opinion',
          p.criteria ?? '',
          p.resolvesAt ? new Date(p.resolvesAt) : null,
          !!p.featured,
          !!p.trending,
          p.o.reduce((sum, [, n]) => sum + n, 0),
        ],
      );
      for (const [position, [label, votes]] of p.o.entries()) {
        await q(`insert into poll_options (poll_id, id, label, position, votes) values ($1, $2, $3, $4, $5)`, [row.id, newOptionId(), label, position, votes]);
      }
    });
    created += 1;
  }
  console.log(`Categories ready. Added ${created} demo question(s).`);

  const email = config.adminEmail.toLowerCase();
  if (!config.adminPassword || config.adminPassword.length < 8) {
    console.log('No admin created: set ADMIN_PASSWORD (8+ characters) in server/.env and run the seed again.');
  } else if (await one(`select 1 as ok from users where email = $1`, [email])) {
    await query(`update users set role = 'admin' where email = $1`, [email]);
    console.log(`Admin account already exists: ${email}`);
  } else {
    await query(`insert into users (email, name, role, password_hash) values ($1, 'Admin', 'admin', $2)`, [email, await bcrypt.hash(config.adminPassword, 11)]);
    console.log(`Admin account created: ${email}`);
  }

  await closeDb();
}

run().catch((err) => {
  console.error(`Seed failed. Check DATABASE_URL in server/.env.\n${(err as Error).message}`);
  process.exit(1);
});
