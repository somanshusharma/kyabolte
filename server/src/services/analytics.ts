import { one, query } from '../db.js';

const DAY = 24 * 3600_000;
const ratio = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * DAY).toISOString().slice(0, 10);

/** Share of visitors who came back exactly N days after their first visit. */
function retention(daysByVisitor: string[][], n: number, today: string) {
  let cohort = 0;
  let retained = 0;
  for (const days of daysByVisitor) {
    const first = [...days].sort()[0];
    if (addDays(first, n) > today) continue; // too recent to judge
    cohort += 1;
    if (days.includes(addDays(first, n))) retained += 1;
  }
  return { cohort, retained, rate: ratio(retained, cohort) };
}

interface Totals {
  total_visits: number;
  unique_visitors: number;
  registered_users: number;
  total_votes: number;
  voters: number;
  guest_voters: number;
  voting_visitors: number;
  share_clicks: number;
  share_visits: number;
  acquired_via_share: number;
  share_visitors: number;
  share_voting_visitors: number;
  dau: number;
  wau: number;
  voters_this_week: number;
  weekly_returning_voters: number;
}

export async function getAnalytics() {
  const today = new Date().toISOString().slice(0, 10);

  const [totals, visitDays, categories, questions] = await Promise.all([
    one<Totals>(`
      with this_week as (select distinct voter_id from votes where created_at >= now() - interval '7 days'),
           last_week as (select distinct voter_id from votes
                          where created_at >= now() - interval '14 days' and created_at < now() - interval '7 days')
      select
        (select count(*) from events where type = 'visit')::int as total_visits,
        (select count(distinct visitor_id) from events where type = 'visit')::int as unique_visitors,
        (select count(*) from users)::int as registered_users,
        (select count(*) from votes)::int as total_votes,
        (select count(distinct voter_id) from votes)::int as voters,
        (select count(distinct voter_id) from votes where voter_id like 'g:%')::int as guest_voters,
        (select count(distinct visitor_id) from votes)::int as voting_visitors,
        (select count(*) from events where type = 'share_click')::int as share_clicks,
        (select count(*) from events where type = 'share_visit')::int as share_visits,
        (select count(*) from events where type = 'visit' and via_share and is_new_visitor)::int as acquired_via_share,
        (select count(distinct visitor_id) from events where type = 'share_visit')::int as share_visitors,
        (select count(distinct visitor_id) from votes where via_share)::int as share_voting_visitors,
        (select count(distinct visitor_id) from events where created_at >= now() - interval '1 day')::int as dau,
        (select count(distinct visitor_id) from events where created_at >= now() - interval '7 days')::int as wau,
        (select count(*) from this_week)::int as voters_this_week,
        (select count(*) from this_week t join last_week l using (voter_id))::int as weekly_returning_voters
    `),
    query<{ days: string[] }>(
      `select array_agg(distinct day) as days from events
        where type = 'visit' and created_at >= now() - interval '90 days'
        group by visitor_id`,
    ),
    query<{ category: string; polls: number; votes: number }>(
      `select category, count(*)::int as polls, coalesce(sum(total_votes), 0)::int as votes
         from polls where status <> 'draft' group by category order by votes desc`,
    ),
    query<{ id: string; question: string; category: string; votes: number; shares: number; is_demo: boolean }>(
      `select p.id, p.question, p.category, p.total_votes as votes, p.is_demo,
              (select count(*) from events e where e.type = 'share_click' and e.poll_id = p.id)::int as shares
         from polls p where p.status <> 'draft' order by p.total_votes desc limit 15`,
    ),
  ]);

  const t = totals!;
  const days = visitDays.map((r) => r.days);

  return {
    generatedAt: new Date(),
    northStar: { weeklyReturningVoters: t.weekly_returning_voters, votersThisWeek: t.voters_this_week },
    audience: {
      totalVisits: t.total_visits,
      uniqueVisitors: t.unique_visitors,
      registeredUsers: t.registered_users,
      guestVoters: t.guest_voters,
      dau: t.dau,
      wau: t.wau,
    },
    voting: {
      totalVotes: t.total_votes,
      voters: t.voters,
      votesPerActiveVoter: t.voters ? Math.round((t.total_votes / t.voters) * 10) / 10 : 0,
      votingCompletionRate: ratio(t.voting_visitors, t.unique_visitors),
    },
    sharing: {
      shareClicks: t.share_clicks,
      shareVisits: t.share_visits,
      acquiredViaShare: t.acquired_via_share,
      shareRate: ratio(t.share_clicks, t.total_votes),
      shareVisitToVote: ratio(t.share_voting_visitors, t.share_visitors),
    },
    retention: { d1: retention(days, 1, today), d7: retention(days, 7, today), d30: retention(days, 30, today) },
    categories,
    questions: questions.map((q) => ({ id: q.id, question: q.question, category: q.category, votes: q.votes, shares: q.shares, isDemo: q.is_demo })),
  };
}

/**
 * Voting patterns worth a human look. One address with many votes on one poll
 * suggests cookie-clearing or scripting; on mobile networks it can also be many
 * real people behind one shared address, so this is a review list, not an
 * automatic ban list.
 */
export async function getSuspiciousActivity() {
  const rows = await query<{ ip_hash: string; poll_id: string; votes: number; last: Date; question: string; total_votes: number }>(
    `select v.ip_hash, v.poll_id, count(*)::int as votes, max(v.created_at) as last, p.question, p.total_votes
       from votes v join polls p on p.id = v.poll_id
      where v.created_at >= now() - interval '24 hours'
      group by v.ip_hash, v.poll_id, p.question, p.total_votes
     having count(*) >= 5
      order by votes desc limit 50`,
  );
  return rows.map((r) => ({
    source: r.ip_hash.slice(0, 10),
    pollId: r.poll_id,
    question: r.question,
    votesFromSource: r.votes,
    pollTotal: r.total_votes,
    shareOfPoll: ratio(r.votes, r.total_votes),
    lastVoteAt: r.last,
  }));
}
