import { createHash, randomUUID } from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { rateLimit } from 'express-rate-limit';
import jwt from 'jsonwebtoken';
import { ZodError, type ZodTypeAny, type z } from 'zod';
import { config } from './config.js';

export const VISITOR_COOKIE = 'pov_vid';
export const SESSION_COOKIE = 'pov_session';
const YEAR_MS = 365 * 24 * 3600_000;
export const SESSION_MS = 30 * 24 * 3600_000;

export interface Identity {
  visitorId: string;
  /** True when the visitor cookie was issued by this very request. */
  fresh: boolean;
  user: { id: string; role: 'user' | 'admin' } | null;
  /** Identity that votes are keyed on. */
  voterId: string;
  ipHash: string;
}

declare module 'express-serve-static-core' {
  interface Request {
    identity: Identity;
  }
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  sameSite: 'lax' as const,
  secure: config.isProd,
  signed: true,
  maxAge,
  path: '/',
});

export const hashIp = (ip: string) => createHash('sha256').update(config.ipHashSalt + ip).digest('hex').slice(0, 20);

/** Gives every visitor a signed, httpOnly id and resolves the signed-in user. */
export const identify: RequestHandler = (req, res, next) => {
  let visitorId: unknown = req.signedCookies?.[VISITOR_COOKIE];
  let fresh = false;
  if (typeof visitorId !== 'string' || !/^[0-9a-f-]{36}$/.test(visitorId)) {
    visitorId = randomUUID();
    fresh = true;
    res.cookie(VISITOR_COOKIE, visitorId, cookieOptions(YEAR_MS));
  }

  let user: Identity['user'] = null;
  const token = req.signedCookies?.[SESSION_COOKIE];
  if (typeof token === 'string') {
    try {
      const payload = jwt.verify(token, config.jwtSecret) as { sub: string; role: 'user' | 'admin' };
      user = { id: payload.sub, role: payload.role };
    } catch {
      res.clearCookie(SESSION_COOKIE, { path: '/' });
    }
  }

  req.identity = {
    visitorId: visitorId as string,
    fresh,
    user,
    voterId: user ? `u:${user.id}` : `g:${visitorId}`,
    ipHash: hashIp(req.ip || 'unknown'),
  };
  next();
};

export const requireUser: RequestHandler = (req, _res, next) => {
  next(req.identity.user ? undefined : new HttpError(401, 'Please sign in.'));
};

export const requireAdmin: RequestHandler = (req, _res, next) => {
  if (!req.identity.user) return next(new HttpError(401, 'Please sign in.'));
  if (req.identity.user.role !== 'admin') return next(new HttpError(403, 'Admin access required.'));
  next();
};

export function parse<T extends ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  return schema.parse(data);
}

const limiter = (windowMs: number, limit: number, message: string) =>
  rateLimit({ windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false, message: { error: message } });

// Limits are per IP. They are deliberately generous because many Indian mobile
// users share one carrier-grade NAT address.
export const apiLimiter = limiter(60_000, 300, 'Too many requests. Please slow down.');
export const voteLimiter = limiter(60_000, 40, 'You are voting very fast. Please wait a moment.');
export const authLimiter = limiter(15 * 60_000, 20, 'Too many attempts. Please try again later.');
export const eventLimiter = limiter(60_000, 120, 'Too many requests.');

export const notFound: RequestHandler = (_req, _res, next) => next(new HttpError(404, 'Not found.'));

export function errorHandler(err: unknown, req: Request, res: Response, _next: NextFunction) {
  if (err instanceof ZodError) {
    const first = err.issues[0];
    const field = first?.path.join('.');
    return res.status(400).json({ error: field ? `${field}: ${first.message}` : first?.message || 'Invalid input.' });
  }
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  const status = (err as { status?: number })?.status;
  if (status && status >= 400 && status < 500) return res.status(status).json({ error: 'Invalid request.' });
  req.log?.error({ err }, 'Unhandled error');
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
}
