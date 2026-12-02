import crypto from 'crypto';
import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import type Database from 'better-sqlite3';

const FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');

export function getJwtSecret(): string {
  return process.env.JWT_SECRET && process.env.JWT_SECRET.trim().length >= 16
    ? process.env.JWT_SECRET
    : FALLBACK_SECRET;
}

export const AUTH_COOKIE_NAME = 'spendwise_token';

export interface AuthPayload {
  userId: number;
  email: string;
}

export interface AuthedRequest extends Request {
  user?: {
    id: number;
    email: string;
    name: string;
    currency: string;
    plan: 'free' | 'premium';
  };
}

export function signAuthToken(payload: AuthPayload): string {
  return jwt.sign(payload, getJwtSecret(), { expiresIn: '7d' });
}

export function verifyAuthToken(token: string): AuthPayload | null {
  try {
    const decoded = jwt.verify(token, getJwtSecret()) as AuthPayload;
    if (!decoded || typeof decoded.userId !== 'number') return null;
    return decoded;
  } catch {
    return null;
  }
}

export function setAuthCookie(req: Request, res: Response, token: string): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (typeof req.headers.origin === 'string' && req.headers.origin.startsWith('https://'));

  const options: {
    httpOnly: boolean;
    maxAge: number;
    path: string;
    sameSite: 'none' | 'lax';
    secure: boolean;
    partitioned?: boolean;
  } = {
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  };

  if (isHttps) {
    options.partitioned = true;
  }

  res.cookie(AUTH_COOKIE_NAME, token, options);
}

export function clearAuthCookie(req: Request, res: Response): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    (typeof req.headers.origin === 'string' && req.headers.origin.startsWith('https://'));

  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    path: '/',
    sameSite: isHttps ? 'none' : 'lax',
    secure: isHttps,
  });
}

export function createRequireAuth(db: Database.Database) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    const cookieToken = req.cookies?.[AUTH_COOKIE_NAME];
    const authHeader = req.headers.authorization;
    const bearerToken =
      typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : undefined;

    const token = cookieToken || bearerToken;
    if (!token) {
      res.status(401).json({ error: 'Authentication required' });
      return;
    }

    const payload = verifyAuthToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Invalid or expired session' });
      return;
    }

    const user = db
      .prepare('SELECT id, email, name, currency, plan FROM users WHERE id = ?')
      .get(payload.userId) as AuthedRequest['user'] | undefined;

    if (!user) {
      res.status(401).json({ error: 'Account not found' });
      return;
    }

    req.user = user;
    next();
  };
}

export function csrfOriginCheck(req: Request, res: Response, next: NextFunction): void {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    next();
    return;
  }
  const hasCookie = Boolean(req.cookies?.[AUTH_COOKIE_NAME]);
  if (!hasCookie) {
    next();
    return;
  }
  const origin = req.headers.origin;
  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const requestedWith = req.headers['x-requested-with'];

  if (requestedWith === 'SpendWiseApp') {
    next();
    return;
  }

  if (typeof origin === 'string' && typeof host === 'string') {
    try {
      const parsed = new URL(origin);
      if (parsed.host === host) {
        next();
        return;
      }
    } catch {
      // fall through
    }
    res.status(403).json({ error: 'Origin mismatch' });
    return;
  }

  next();
}
