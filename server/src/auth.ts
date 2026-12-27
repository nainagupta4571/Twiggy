import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { CITY_COORDS, config, normalizeCity } from './config.js';
import { getDb, publicUser, rowToUser, type Diet, type UserRecord } from './db.js';
import { normalizeAllergens, normalizeDiet } from './guardrails.js';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, hashHex] = stored.split(':');
  if (!salt || !hashHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const storedBuf = Buffer.from(hashHex, 'hex');
  if (derived.length !== storedBuf.length) return false;
  return crypto.timingSafeEqual(derived, storedBuf);
}

interface TokenPayload {
  sub: string;
  email: string;
  iat: number;
  exp: number;
  jti: string;
}

function base64UrlEncode(input: Buffer | string): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
}

function base64UrlDecode(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64');
}

export function signToken(user: Pick<UserRecord, 'id' | 'email'>, ttlSeconds = 60 * 60 * 24 * 7): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const now = Math.floor(Date.now() / 1000);
  const payload: TokenPayload = {
    sub: user.id,
    email: user.email,
    iat: now,
    exp: now + ttlSeconds,
    jti: crypto.randomUUID(),
  };
  const body = base64UrlEncode(JSON.stringify(payload));
  const sig = crypto
    .createHmac('sha256', config.tokenSecret)
    .update(`${header}.${body}`)
    .digest();
  return `${header}.${body}.${base64UrlEncode(sig)}`;
}

export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expected = crypto
      .createHmac('sha256', config.tokenSecret)
      .update(`${header}.${body}`)
      .digest();
    const provided = base64UrlDecode(sig);
    if (expected.length !== provided.length || !crypto.timingSafeEqual(expected, provided)) {
      return null;
    }
    const payload = JSON.parse(base64UrlDecode(body).toString('utf-8')) as TokenPayload;
    if (!payload.sub || !payload.exp) return null;
    if (Math.floor(Date.now() / 1000) > payload.exp) return null;
    return payload;
  } catch {
    return null;
  }
}

export function getUserById(userId: string): UserRecord | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as Record<string, unknown> | undefined;
  return row ? rowToUser(row) : null;
}

export function getUserByToken(token: string | undefined | null): UserRecord | null {
  if (!token) return null;
  const payload = verifyToken(token);
  if (!payload) return null;
  return getUserById(payload.sub);
}

export function extractBearerToken(req: Request): string | null {
  const auth = req.headers.authorization;
  if (auth && auth.toLowerCase().startsWith('bearer ')) {
    const t = auth.slice(7).trim();
    if (t) return t;
  }
  const qToken = req.query.token;
  if (typeof qToken === 'string' && qToken.trim()) {
    return qToken.trim();
  }
  return null;
}

export interface AuthedRequest extends Request {
  user?: UserRecord;
  token?: string;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const token = extractBearerToken(req);
  const user = getUserByToken(token);
  if (!user || !token) {
    res.status(401).json({
      error: 'UNAUTHORIZED',
      message: 'Valid Bearer token required. Sign in or call POST /api/eval/token to obtain a test token.',
    });
    return;
  }
  req.user = user;
  req.token = token;
  next();
}

export interface CreateUserInput {
  email: string;
  password: string;
  name?: string;
  city?: string;
  address?: string;
  lat?: number;
  lng?: number;
  diet?: Diet | string;
  allergens?: string[];
  budget?: number;
  isEval?: boolean;
}

export function createUser(input: CreateUserInput): { user: UserRecord; token: string } {
  const db = getDb();
  const city = normalizeCity(input.city);
  const defaults = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;
  const id = `U_${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();
  const diet = normalizeDiet(input.diet);
  const allergens = normalizeAllergens(input.allergens);
  const budget = Math.max(50, Math.round(Number(input.budget ?? 500) || 500));
  const address = input.address?.trim() || defaults.defaultAddress;
  const lat = Number.isFinite(input.lat) ? Number(input.lat) : defaults.lat;
  const lng = Number.isFinite(input.lng) ? Number(input.lng) : defaults.lng;
  const name = input.name?.trim() || (input.isEval ? `Eval User (${city})` : input.email.split('@')[0]);

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens_json, budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    input.email.trim().toLowerCase(),
    hashPassword(input.password),
    name,
    city,
    address,
    lat,
    lng,
    diet,
    JSON.stringify(allergens),
    budget,
    input.isEval ? 1 : 0,
    now,
  );

  const user = getUserById(id)!;
  const token = signToken(user);
  return { user, token };
}

export function updateUserProfile(
  userId: string,
  updates: {
    name?: string;
    city?: string;
    address?: string;
    lat?: number;
    lng?: number;
    diet?: Diet | string;
    allergens?: string[];
    budget?: number;
  },
): UserRecord {
  const db = getDb();
  const current = getUserById(userId);
  if (!current) throw new Error('User not found');

  const city = updates.city ? normalizeCity(updates.city) : current.city;
  const cityDefault = CITY_COORDS[city] ?? CITY_COORDS.Bengaluru;
  const cityChanged = city !== current.city;

  const address = updates.address?.trim() || (cityChanged ? cityDefault.defaultAddress : current.address);
  const lat = Number.isFinite(updates.lat)
    ? Number(updates.lat)
    : cityChanged
      ? cityDefault.lat
      : current.lat;
  const lng = Number.isFinite(updates.lng)
    ? Number(updates.lng)
    : cityChanged
      ? cityDefault.lng
      : current.lng;
  const name = updates.name?.trim() || current.name;
  const diet = updates.diet ? normalizeDiet(updates.diet) : current.diet;
  const allergens = updates.allergens !== undefined ? normalizeAllergens(updates.allergens) : current.allergens;
  const budget = updates.budget !== undefined ? Math.max(50, Math.round(Number(updates.budget) || current.budget)) : current.budget;

  db.prepare(`
    UPDATE users
    SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens_json = ?, budget = ?
    WHERE id = ?
  `).run(name, city, address, lat, lng, diet, JSON.stringify(allergens), budget, userId);

  return getUserById(userId)!;
}

export function createEvalUser(profile: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
  lat?: number;
  lng?: number;
  name?: string;
}): { token: string; user: ReturnType<typeof publicUser> } {
  const slug = crypto.randomBytes(6).toString('hex');
  const { user, token } = createUser({
    email: `eval+${slug}@twiggy.local`,
    password: crypto.randomBytes(16).toString('hex'),
    name: profile.name,
    city: profile.city ?? 'Bengaluru',
    address: profile.address,
    lat: profile.lat,
    lng: profile.lng,
    diet: profile.diet ?? 'nonveg',
    allergens: profile.allergens ?? [],
    budget: profile.budget ?? 500,
    isEval: true,
  });
  return { token, user: publicUser(user) };
}
