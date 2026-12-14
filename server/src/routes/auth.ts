import bcrypt from 'bcryptjs';
import { Router, type Response } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { config } from '../config.js';
import { isUniqueViolation, one, query, transaction } from '../db.js';
import { HttpError, SESSION_COOKIE, SESSION_MS, authLimiter, cookieOptions, parse } from '../middleware.js';
import type { User } from '../schema.js';
import { findPolls, toPublicPoll } from '../services/polls.js';

export const authRouter = Router();

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(120),
  password: z.string().min(8, 'Use at least 8 characters').max(100),
});
const registerBody = credentials.extend({ name: z.string().trim().max(40).optional() });

const publicUser = (u: User) => ({ id: u.id, email: u.email, name: u.name, role: u.role });

function startSession(res: Response, user: User) {
  const token = jwt.sign({ sub: user.id, role: user.role }, config.jwtSecret, { expiresIn: '30d' });
  res.cookie(SESSION_COOKIE, token, cookieOptions(SESSION_MS));
}

/**
 * Moves votes cast as a guest on this device onto the account. If the account
 * already voted on the same poll elsewhere, the guest vote is removed and its
 * count rolled back so one person never counts twice.
 */
async function adoptGuestVotes(visitorId: string, userId: string) {
  const guest = `g:${visitorId}`;
  const account = `u:${userId}`;
  await transaction(async (q) => {
    await q(
      `with dup as (
         delete from votes g
          where g.voter_id = $1
            and exists (select 1 from votes u where u.poll_id = g.poll_id and u.voter_id = $2)
          returning poll_id, option_id
       ),
       fix_option as (
         update poll_options o set votes = greatest(o.votes - 1, 0)
           from dup where o.poll_id = dup.poll_id and o.id = dup.option_id
       )
       update polls p set total_votes = greatest(p.total_votes - 1, 0)
         from dup where p.id = dup.poll_id`,
      [guest, account],
    );
    await q(`update votes set voter_id = $2 where voter_id = $1`, [guest, account]);
  });
}

authRouter.post('/auth/register', authLimiter, async (req, res) => {
  const { email, password, name } = parse(registerBody, req.body);
  let user: User | null;
  try {
    user = await one<User>(`insert into users (email, name, password_hash) values ($1, $2, $3) returning *`, [
      email,
      name || '',
      await bcrypt.hash(password, 11),
    ]);
  } catch (err) {
    if (isUniqueViolation(err)) throw new HttpError(409, 'An account with this email already exists.');
    throw err;
  }
  await adoptGuestVotes(req.identity.visitorId, user!.id);
  startSession(res, user!);
  res.status(201).json({ user: publicUser(user!) });
});

authRouter.post('/auth/login', authLimiter, async (req, res) => {
  const { email, password } = parse(credentials, req.body);
  const user = await one<User>(`select * from users where email = $1`, [email]);
  if (!user || !(await bcrypt.compare(password, user.password_hash))) {
    throw new HttpError(401, 'Incorrect email or password.');
  }
  await adoptGuestVotes(req.identity.visitorId, user.id);
  startSession(res, user);
  res.json({ user: publicUser(user) });
});

authRouter.post('/auth/logout', (_req, res) => {
  res.clearCookie(SESSION_COOKIE, { path: '/' });
  res.status(204).end();
});

authRouter.get('/me', async (req, res) => {
  if (!req.identity.user) return res.json({ user: null });
  const user = await one<User>(`select * from users where id = $1`, [req.identity.user.id]);
  res.json({ user: user ? publicUser(user) : null });
});

// Guests get the history of this device; signed-in users get their account's.
authRouter.get('/me/history', async (req, res) => {
  const { voterId, visitorId } = req.identity;
  const votes = await query<{ poll_id: string; option_id: string; created_at: Date }>(
    `select distinct on (poll_id) poll_id, option_id, created_at from votes
      where voter_id = $1 or visitor_id = $2
      order by poll_id, (voter_id = $1) desc`,
    [voterId, visitorId],
  );
  votes.sort((a, b) => b.created_at.getTime() - a.created_at.getTime());
  const recent = votes.slice(0, 100);
  const polls = await findPolls(`where p.id = any($1::uuid[]) and p.status <> 'draft'`, [recent.map((v) => v.poll_id)]);
  const byId = new Map(polls.map((p) => [p.id, p]));
  const history = [];
  for (const vote of recent) {
    const poll = byId.get(vote.poll_id);
    if (poll) history.push({ votedAt: vote.created_at, poll: await toPublicPoll(poll, vote.option_id) });
  }
  res.json({ history });
});
