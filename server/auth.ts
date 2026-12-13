import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { getUserById, type PublicUser, toPublicUser, type UserRole } from './db.ts';

const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getSigningKey(): Buffer {
  const configured = process.env.SESSION_SECRET?.trim();
  if (configured && configured.length >= 16) {
    return crypto.createHash('sha256').update(configured).digest();
  }
  return EPHEMERAL_FALLBACK_KEY;
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') {
    return false;
  }
  const [, salt, expectedHex] = parts;
  if (!salt || !expectedHex) {
    return false;
  }
  const derived = crypto.scryptSync(password, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) {
    return false;
  }
  return crypto.timingSafeEqual(derived, expected);
}

export function isBootstrapSecretRequired(): boolean {
  return Boolean(process.env.ADMIN_BOOTSTRAP_SECRET && process.env.ADMIN_BOOTSTRAP_SECRET.trim().length > 0);
}

export function verifyBootstrapSecret(providedSecret: string | undefined): boolean {
  const expected = process.env.ADMIN_BOOTSTRAP_SECRET?.trim();
  if (!expected) {
    return true;
  }
  if (!providedSecret) {
    return false;
  }
  const a = crypto.createHash('sha256').update(providedSecret.trim()).digest();
  const b = crypto.createHash('sha256').update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

interface TokenPayload {
  sub: string;
  role: UserRole;
  iat: number;
  exp: number;
}

const SESSION_TTL_SECONDS = 60 * 60 * 12; // 12 hours

export function createSessionToken(userId: string, role: UserRole): string {
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: userId,
    role,
    iat: now,
    exp: now + SESSION_TTL_SECONDS,
  };
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', getSigningKey())
    .update(encodedPayload)
    .digest('base64url');
  return `${encodedPayload}.${signature}`;
}

export function verifySessionToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [encodedPayload, providedSig] = parts;
  if (!encodedPayload || !providedSig) {
    return null;
  }
  const expectedSig = crypto
    .createHmac('sha256', getSigningKey())
    .update(encodedPayload)
    .digest();
  let providedBuf: Buffer;
  try {
    providedBuf = Buffer.from(providedSig, 'base64url');
  } catch {
    return null;
  }
  if (providedBuf.length !== expectedSig.length || !crypto.timingSafeEqual(providedBuf, expectedSig)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.sub || !parsed.exp || parsed.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthenticatedRequest extends Request {
  authUser?: PublicUser;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = header.slice('Bearer '.length).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    return;
  }
  const user = getUserById(payload.sub);
  if (!user || user.status !== 'active') {
    res.status(401).json({ error: 'Account is inactive or unavailable.' });
    return;
  }
  req.authUser = toPublicUser(user);
  next();
}

export function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    res.status(401).json({ error: 'Administrator privileges are required for this action.' });
    return;
  }
  next();
}

const attemptBuckets = new Map<string, number[]>();

export function checkAuthRateLimit(ip: string, limit = 15, windowMs = 15 * 60 * 1000): boolean {
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = (attemptBuckets.get(ip) ?? []).filter((ts) => ts > cutoff);
  if (existing.length >= limit) {
    attemptBuckets.set(ip, existing);
    return false;
  }
  existing.push(now);
  attemptBuckets.set(ip, existing);
  return true;
}
