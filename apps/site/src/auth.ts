/**
 * The site's own users (issue #16): email and password, no open registration; accounts come from an
 * approved request (signup.ts) or from the owner (admin.ts). Nobody is given a password: an account
 * starts without one, and a mail carries a link through which its owner sets it (password links). Sessions as in core's authn/sessions.ts: an opaque random token in an
 * HttpOnly cookie, stored only as its SHA-256, so blocking or signing out works on the next request.
 * These users are separate from the Studio's, and so is the cookie.
 */
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { sendAccountMail } from "./mail.ts";
import { burnVerification, hashPassword, passwordProblem, verifyPassword } from "./password.ts";
import { TurnstileError, verifyTurnstile } from "./turnstile.ts";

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

/** A hash nothing verifies against: the account has no password yet (its owner sets one through the link in the mail). */
export const NO_PASSWORD = "!";
/** An address that forgot its password gets at most one mail per this. */
const FORGOT_AFTER_MS = 10 * 60_000;
/** How long the link in an account mail works. The mail says 7 days. */
export const PASSWORD_LINK_TTL_MS = 7 * 86_400_000;

/**
 * Makes the user's link to set a password (the one before stops working) and mails it. A failed
 * mail throws: the caller says so, and the owner can send it again.
 */
export async function mailPasswordLink(ctx: Pick<Ctx, "env" | "mail">, user: { id: string; email: string; name: string }, kind: "approved" | "created" | "reset"): Promise<void> {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await ctx.env.DB.batch([
    ctx.env.DB.prepare("DELETE FROM password_links WHERE user_id = ?1").bind(user.id),
    ctx.env.DB.prepare("INSERT INTO password_links (id, user_id, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)").bind(await sha256Hex(token), user.id, new Date(now + PASSWORD_LINK_TTL_MS).toISOString(), new Date(now).toISOString()),
  ]);
  await sendAccountMail(ctx.mail, ctx.env, user.email, user.name, `${ctx.env.SITE_URL.replace(/\/$/, "")}/me/password/${token}`, kind);
}

/** The user a password link belongs to, while it works. */
async function linkUser(env: Env, token: string): Promise<{ id: string; email: string; name: string; status: string } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  const row = await env.DB.prepare("SELECT u.id, u.email, u.name, u.status, l.expires_at FROM password_links l JOIN users u ON u.id = l.user_id WHERE l.id = ?1").bind(await sha256Hex(token)).first<{ id: string; email: string; name: string; status: string; expires_at: string }>();
  return row && Date.parse(row.expires_at) > Date.now() ? row : null;
}

/** Failed sign-ins are counted over this long. */
export const LOGIN_WINDOW_MS = 15 * 60_000;
/**
 * How many failures in that time before sign-in is refused: for one email (whoever tries, so a
 * guesser spread over many addresses is slowed too) and, higher, from one address (which may be a
 * whole office). A stranger can lock an email out for the window by failing on purpose; "forgot
 * password" still works then.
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

/** The signed-in user, or null: no cookie, an unknown or expired session, or a blocked account. */
export async function currentUser({ env, request }: Pick<Ctx, "env" | "request">): Promise<User | null> {
  const token = sessionToken(request);
  if (!token) return null;
  const id = await sha256Hex(token);
  const row = await env.DB.prepare("SELECT s.expires_at, s.last_used_at, u.id, u.email, u.name FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = ?1 AND u.status = 'active'")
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
    if (wait > 0) return json({ error: `too many failed sign-ins; try again in ${Math.ceil(wait / 60)} minutes, or use "Forgot password"` }, 429, { "retry-after": String(wait) });
    const row = await env.DB.prepare("SELECT id, email, name, password_hash, status FROM users WHERE email = ?1").bind(b.email.trim()).first<{ id: string; email: string; name: string; password_hash: string; status: string }>();
    if (!row) await burnVerification(b.password);
    if (!row || !(await verifyPassword(b.password, row.password_hash)).ok) { await loginFailed(env, keys); throw new HttpError(401, "wrong email or password"); }
    if (row.status !== "active") throw new HttpError(403, "this account is blocked");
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

  /** JSON { current, next }. The account's other sessions end; this one stays. */
  router.on("POST", "/api/auth/password", async (ctx) => {
    const user = await requireUser(ctx);
    const b = await readJson<{ current?: unknown; next?: unknown }>(ctx.request);
    const problem = passwordProblem(b.next);
    if (problem) return json({ error: problem, field: "next" }, 400);
    const row = await ctx.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?1").bind(user.id).first<{ password_hash: string }>();
    if (typeof b.current !== "string" || !row || !(await verifyPassword(b.current, row.password_hash)).ok) return json({ error: "the current password is wrong", field: "current" }, 400);
    await ctx.env.DB.batch([
      ctx.env.DB.prepare("UPDATE users SET password_hash = ?2 WHERE id = ?1").bind(user.id, await hashPassword(b.next as string)),
      ctx.env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1 AND id != ?2").bind(user.id, await sha256Hex(sessionToken(ctx.request)!)),
    ]);
    return json({ ok: true });
  });

  router.on("GET", "/api/me", async (ctx) => json({ user: await requireUser(ctx) }));

  /**
   * JSON { email, turnstile }: "I forgot my password". Mails the account's owner a link to set a new
   * one, behind the bot check and at most once in ten minutes. The answer is the same whether the
   * address has an account or not, so the form tells nobody who is a member.
   */
  router.on("POST", "/api/auth/forgot", async (ctx) => {
    const { env, request } = ctx;
    const b = await readJson<{ email?: unknown; turnstile?: unknown }>(request);
    if (typeof b.email !== "string" || !b.email.trim()) return json({ error: "email is required", field: "email" }, 400);
    try {
      await verifyTurnstile(b.turnstile, "forgot", env, request.headers.get("cf-connecting-ip"), ctx.local);
    } catch (err) {
      if (err instanceof TurnstileError) { console.warn(`turnstile: ${err.message}`); throw new HttpError(403, "the bot check did not pass; reload the page and try again"); }
      throw err;
    }
    const user = await env.DB.prepare("SELECT u.id, u.email, u.name, u.password_hash, (SELECT max(created_at) FROM password_links l WHERE l.user_id = u.id) AS last FROM users u WHERE u.email = ?1 AND u.status = 'active'").bind(b.email.trim()).first<{ id: string; email: string; name: string; password_hash: string; last: string | null }>();
    if (user && !(user.last && Date.now() - Date.parse(user.last) < FORGOT_AFTER_MS)) {
      try { await mailPasswordLink(ctx, user, user.password_hash === NO_PASSWORD ? "created" : "reset"); } catch (err) { console.error("password mail failed", err); }
    }
    return json({ ok: true });
  });

  /** Whom a password link is for, so the page can say so; 404 once it was used or ran out. */
  router.on("GET", "/api/auth/password-link/:token", async ({ env }, { token }) => {
    const user = await linkUser(env, token);
    if (!user) throw new HttpError(404, "this link does not work any more");
    return json({ name: user.name, email: user.email });
  });

  /** JSON { password }: sets it, ends the account's sessions, uses the link up, and signs in. */
  router.on("POST", "/api/auth/password-link/:token", async ({ env, request }, { token }) => {
    const b = await readJson<{ password?: unknown }>(request);
    const user = await linkUser(env, token);
    if (!user) throw new HttpError(404, "this link does not work any more");
    const problem = passwordProblem(b.password);
    if (problem) return json({ error: problem, field: "password" }, 400);
    if (user.status !== "active") throw new HttpError(403, "this account is blocked");
    await env.DB.batch([
      env.DB.prepare("UPDATE users SET password_hash = ?2 WHERE id = ?1").bind(user.id, await hashPassword(b.password as string)),
      env.DB.prepare("DELETE FROM password_links WHERE user_id = ?1").bind(user.id),
      env.DB.prepare("DELETE FROM sessions WHERE user_id = ?1").bind(user.id),
      // Whoever has the mail is the owner: failed sign-ins before it do not keep them out.
      env.DB.prepare("DELETE FROM login_failures WHERE key = ?1").bind((await loginKeys(user.email, null))[0].key),
    ]);
    const session = await createSession(env, user.id);
    return json({ user: { id: user.id, email: user.email, name: user.name } }, 200, { "set-cookie": sessionCookie(session) });
  });
}
