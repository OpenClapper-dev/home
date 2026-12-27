/**
 * The site's own users (issues #16, #33, #44): email and password, no registration and no mail. The
 * owner makes an account in the admin view (admin.ts), with its password, and sets a new one there
 * when it is needed; a user changes nothing about the account themselves. Sessions as in core's
 * authn/sessions.ts: an opaque random token in an
 * HttpOnly cookie, stored only as its SHA-256, so blocking or signing out works on the next request.
 * These users are separate from the Studio's, and so is the cookie.
 */
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { burnVerification, verifyPassword } from "./password.ts";

export const COOKIE = "openclapper_home_session";
const DAY_MS = 86_400_000;
/** Sliding: a session in use is extended, at most once a day. */
const LIFETIME_MS = 30 * DAY_MS;
const RENEW_AFTER_MS = DAY_MS;

export interface User { id: string; email: string; name: string }

export const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

export async function sha256Hex(s: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Ids of lists, articles and stills: random, short enough for a URL, without look-alike characters. */
export function shortId(length = 12): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(crypto.getRandomValues(new Uint8Array(length)), (b) => alphabet[b % alphabet.length]).join("");
}

/** Failed sign-ins are counted over this long. */
export const LOGIN_WINDOW_MS = 15 * 60_000;
/**
 * How many failures in that time before sign-in is refused: for one email (whoever tries, so a
 * guesser spread over many addresses is slowed too) and, higher, from one address (which may be a
 * whole office). A stranger can lock an email out for the window by failing on purpose; a new
 * password set in the admin view clears the count.
 */
export const LOGIN_LIMITS = { email: 10, ip: 30 };

/** The keys a sign-in is counted under. Hashed: the table holds no email and no IP address. */
export async function loginKeys(email: string, ip: string | null): Promise<{ key: string; limit: number }[]> {
  const keys = [{ key: `e:${await sha256Hex(email.trim().toLowerCase())}`, limit: LOGIN_LIMITS.email }];
  if (ip) keys.push({ key: `i:${await sha256Hex(ip)}`, limit: LOGIN_LIMITS.ip });
  return keys;
}

/** Seconds until the next try is allowed, or 0. */
async function loginWait(env: Env, keys: { key: string; limit: number }[]): Promise<number> {
  const now = Date.now();
  const { results } = await env.DB.prepare("SELECT key, count(*) AS n, min(at) AS first FROM login_failures WHERE key IN (SELECT value FROM json_each(?1)) AND at > ?2 GROUP BY key")
    .bind(JSON.stringify(keys.map((k) => k.key)), new Date(now - LOGIN_WINDOW_MS).toISOString()).all<{ key: string; n: number; first: string }>();
  let wait = 0;
  for (const r of results) {
    if (r.n >= keys.find((k) => k.key === r.key)!.limit) wait = Math.max(wait, Math.ceil((Date.parse(r.first) + LOGIN_WINDOW_MS - now) / 1000));
  }
  return wait;
}

/** Counts a failure, and drops what is older than the window (the table stays as small as the last 15 minutes). */
async function loginFailed(env: Env, keys: { key: string }[]): Promise<void> {
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM login_failures WHERE at <= ?1").bind(new Date(now - LOGIN_WINDOW_MS).toISOString()),
    ...keys.map((k) => env.DB.prepare("INSERT INTO login_failures (key, at) VALUES (?1, ?2)").bind(k.key, new Date(now).toISOString())),
  ]);
}

export function sessionToken(request: Request): string | null {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=") || null;
  }
  return null;
}

/** The cookie outlives the session on purpose (400 days, the browser maximum): the server decides expiry. */
const sessionCookie = (token: string) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${400 * 86_400}`;
export const CLEAR_COOKIE = `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

async function createSession(env: Env, userId: string): Promise<string> {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions (id, user_id, expires_at, last_used_at, created_at) VALUES (?1, ?2, ?3, ?4, ?4)")
    .bind(await sha256Hex(token), userId, new Date(now + LIFETIME_MS).toISOString(), new Date(now).toISOString()).run();
  return token;
}

/** The signed-in user, or null: no cookie, or an unknown or expired session. */
export async function currentUser({ env, request }: Pick<Ctx, "env" | "request">): Promise<User | null> {
  const token = sessionToken(request);
  if (!token) return null;
  const id = await sha256Hex(token);
  const row = await env.DB.prepare("SELECT s.expires_at, s.last_used_at, u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?1")
    .bind(id).first<{ expires_at: string; last_used_at: string | null; id: string; email: string; name: string }>();
  const now = Date.now();
  if (!row || Date.parse(row.expires_at) <= now) return null;
  if (!row.last_used_at || now - Date.parse(row.last_used_at) > RENEW_AFTER_MS) {
    await env.DB.prepare("UPDATE sessions SET last_used_at = ?2, expires_at = ?3 WHERE id = ?1").bind(id, new Date(now).toISOString(), new Date(now + LIFETIME_MS).toISOString()).run();
  }
  return { id: row.id, email: row.email, name: row.name };
}

export async function requireUser(ctx: Pick<Ctx, "env" | "request">): Promise<User> {
  const user = await currentUser(ctx);
  if (!user) throw new HttpError(401, "sign in first");
  return user;
}

/**
 * On top of SameSite=Lax: a change sent by another site's page (the browser says so in
 * Sec-Fetch-Site) is refused, since it would ride on the session cookie.
 */
export function crossSiteWrite(request: Request): boolean {
  if (request.method === "GET" || request.method === "HEAD") return false;
  return request.headers.get("Sec-Fetch-Site") === "cross-site";
}

/** The cron: expired sessions and counted failures past their window are only clutter (neither counts any more). */
export async function purgeExpiredSessions(env: Env): Promise<void> {
  await env.DB.batch([
    env.DB.prepare("DELETE FROM sessions WHERE expires_at <= ?1").bind(new Date().toISOString()),
    env.DB.prepare("DELETE FROM login_failures WHERE at <= ?1").bind(new Date(Date.now() - LOGIN_WINDOW_MS).toISOString()),
  ]);
}

export function registerAuth(router: Router<Ctx>) {
  /**
   * One answer for an unknown email and a wrong password, after the same work, so neither is told
   * apart. Failures are counted per email and per address; past the limit the answer is 429 before
   * any password is looked at, for a known and an unknown email alike.
   */
  router.on("POST", "/api/auth/login", async ({ env, request }) => {
    const b = await readJson<{ email?: unknown; password?: unknown }>(request);
    if (typeof b.email !== "string" || typeof b.password !== "string" || b.password.length > 200) throw new HttpError(400, "email and password are required");
    const keys = await loginKeys(b.email, request.headers.get("cf-connecting-ip"));
    const wait = await loginWait(env, keys);
    if (wait > 0) return json({ error: `too many failed sign-ins; try again in ${Math.ceil(wait / 60)} minutes` }, 429, { "retry-after": String(wait) });
    const row = await env.DB.prepare("SELECT id, email, name, password_hash FROM users WHERE email = ?1").bind(b.email.trim()).first<{ id: string; email: string; name: string; password_hash: string }>();
    if (!row) await burnVerification(b.password);
    if (!row || !(await verifyPassword(b.password, row.password_hash)).ok) { await loginFailed(env, keys); throw new HttpError(401, "wrong email or password"); }
    await env.DB.prepare("DELETE FROM login_failures WHERE key = ?1").bind(keys[0].key).run();
    const token = await createSession(env, row.id);
    return json({ user: { id: row.id, email: row.email, name: row.name } }, 200, { "set-cookie": sessionCookie(token) });
  });

  /** Works without a valid session (an expired one still clears the cookie). */
  router.on("POST", "/api/auth/logout", async ({ env, request }) => {
    const token = sessionToken(request);
    if (token) await env.DB.prepare("DELETE FROM sessions WHERE id = ?1").bind(await sha256Hex(token)).run();
    return json({ ok: true }, 200, { "set-cookie": CLEAR_COOKIE });
  });

  router.on("GET", "/api/me", async (ctx) => json({ user: await requireUser(ctx) }));

}
