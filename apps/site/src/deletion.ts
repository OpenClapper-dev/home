/**
 * Deleting what the site holds about a person, by that person (issue #22): an account with everything
 * in it, or an address on the notification list. Both are confirmed through a link mailed to the
 * address itself, so nobody removes somebody else. The link only opens a page; the button there
 * deletes. Mail scanners open links on their own, and must not confirm for the person.
 */
import { parseNotify } from "@openclapper/home-vocab";
import { b64url, CLEAR_COOKIE, loginKeys, requireUser, sha256Hex } from "./auth.ts";
import { TOKEN_TTL_MS } from "./forms.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { coverKey } from "./lists.ts";
import { sendDeletionMail } from "./mail.ts";
import { verifyPassword } from "./password.ts";
import { SIGNUP_TOKEN_TTL_MS } from "./signup.ts";
import { PARTS, stillKey } from "./stills.ts";
import { TurnstileError, verifyTurnstile } from "./turnstile.ts";
import { checked, FieldError } from "./validate.ts";

/** How long a deletion link works. The mail says 24 hours. */
export const DELETION_LINK_TTL_MS = 86_400_000;
/** The same address gets at most one removal mail per this. */
const AGAIN_AFTER_MS = 10 * 60_000;
/** R2 deletes at most this many objects in one call. */
const R2_BATCH = 1000;

/** Makes the link of one account or one address; the one before stops working. */
async function deletionToken(env: Env, whose: { user_id: string } | { email: string }): Promise<string> {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  const [user, email] = "user_id" in whose ? [whose.user_id, null] : [null, whose.email];
  await env.DB.batch([
    env.DB.prepare("DELETE FROM deletion_links WHERE user_id = ?1 OR email = ?2").bind(user, email),
    env.DB.prepare("INSERT INTO deletion_links (id, user_id, email, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(await sha256Hex(token), user, email, new Date(now + DELETION_LINK_TTL_MS).toISOString(), new Date(now).toISOString()),
  ]);
  return token;
}

/** What a link is for, while it works. */
async function linkRow(env: Env, token: string): Promise<{ user_id: string | null; email: string | null } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  return env.DB.prepare("SELECT user_id, email FROM deletion_links WHERE id = ?1 AND expires_at > ?2").bind(await sha256Hex(token), new Date().toISOString()).first();
}

async function linkUser(env: Env, token: string): Promise<{ id: string; name: string; email: string }> {
  const row = await linkRow(env, token);
  const user = row?.user_id ? await env.DB.prepare("SELECT id, name, email FROM users WHERE id = ?1").bind(row.user_id).first<{ id: string; name: string; email: string }>() : null;
  if (!user) throw new HttpError(404, "this link does not work any more");
  return user;
}

/**
 * The account and everything in it. The images go first: if that fails the rows still name them and
 * the link still works, so it can be tried again. The rows go in one transaction, children
 * explicitly (D1 does not run ON DELETE CASCADE everywhere, admin.ts). The films stay: they are
 * TMDB's data, shared, and the cron drops those nothing refers to.
 */
async function deleteAccount(env: Env, user: { id: string; email: string }): Promise<void> {
  const [stills, covers] = await Promise.all([
    env.DB.prepare("SELECT id FROM stills WHERE user_id = ?1").bind(user.id).all<{ id: string }>(),
    env.DB.prepare("SELECT cover FROM lists WHERE user_id = ?1 AND cover IS NOT NULL").bind(user.id).all<{ cover: string }>(),
  ]);
  const keys = [...stills.results.flatMap((s) => PARTS.map((p) => stillKey(s.id, p))), ...covers.results.map((l) => coverKey(l.cover))];
  for (let i = 0; i < keys.length; i += R2_BATCH) await env.MEDIA.delete(keys.slice(i, i + R2_BATCH));
  const own = (sql: string) => env.DB.prepare(sql).bind(user.id);
  await env.DB.batch([
    ...["review_messages", "article_stills", "article_films", "article_lists"].map((t) => own(`DELETE FROM ${t} WHERE article_id IN (SELECT id FROM articles WHERE user_id = ?1)`)),
    ...["article_lists", "list_items"].map((t) => own(`DELETE FROM ${t} WHERE list_id IN (SELECT id FROM lists WHERE user_id = ?1)`)),
    ...["articles", "lists", "stills", "sessions", "password_links", "deletion_links"].map((t) => own(`DELETE FROM ${t} WHERE user_id = ?1`)),
    env.DB.prepare("DELETE FROM signups WHERE email = ?1").bind(user.email),
    env.DB.prepare("DELETE FROM login_failures WHERE key = ?1").bind((await loginKeys(user.email, null))[0].key),
    own("DELETE FROM users WHERE id = ?1"),
  ]);
}

/** A request for an account that did not become one: what an account came from goes with the account. */
const LOOSE_SIGNUP = "FROM signups WHERE email = ?1 AND NOT EXISTS (SELECT 1 FROM users u WHERE u.email = signups.email)";

/** Deletion links past their time name an address for nothing. */
export async function purgeDeletionLinks(env: Env): Promise<void> {
  await env.DB.prepare("DELETE FROM deletion_links WHERE expires_at <= ?1").bind(new Date().toISOString()).run();
}

/**
 * The cron: a sign-up for the notification and a request for an account whose email was not confirmed
 * while the link in the mail worked. The mails and the privacy page promise it. A new mail starts the time anew.
 */
export async function purgeUnconfirmed(env: Env): Promise<number> {
  const sentBefore = (ttl: number) => new Date(Date.now() - ttl).toISOString();
  const gone = await env.DB.batch([
    env.DB.prepare("DELETE FROM waitlist WHERE confirmed_at IS NULL AND coalesce(token_sent_at, created_at) <= ?1").bind(sentBefore(TOKEN_TTL_MS)),
    env.DB.prepare("DELETE FROM signups WHERE confirmed_at IS NULL AND coalesce(token_sent_at, created_at) <= ?1").bind(sentBefore(SIGNUP_TOKEN_TTL_MS)),
  ]);
  return gone.reduce((n, r) => n + (r.meta.changes ?? 0), 0);
}

export function registerDeletion(router: Router<Ctx>) {
  const site = (env: Env) => env.SITE_URL.replace(/\/$/, "");

  /** JSON { password }: asks to delete the signed-in account. Nothing is deleted before the mailed link. */
  router.on("POST", "/api/me/delete", async (ctx) => {
    const user = await requireUser(ctx);
    const b = await readJson<{ password?: unknown }>(ctx.request);
    const row = await ctx.env.DB.prepare("SELECT password_hash FROM users WHERE id = ?1").bind(user.id).first<{ password_hash: string }>();
    if (typeof b.password !== "string" || b.password.length > 200 || !row || !(await verifyPassword(b.password, row.password_hash)).ok) throw new FieldError("password", "the password is wrong");
    const token = await deletionToken(ctx.env, { user_id: user.id });
    try {
      await sendDeletionMail(ctx.mail, ctx.env, user.email, `${site(ctx.env)}/me/delete/${token}`, "account", user.name);
    } catch (err) {
      console.error("deletion mail failed", err);
      throw new HttpError(502, "the mail could not be sent; try again in a few minutes");
    }
    return json({ ok: true });
  });

  /** Whose account a link deletes, so the page can say so before the button is pressed. */
  router.on("GET", "/api/auth/delete-link/:token", async ({ env }, { token }) => {
    const user = await linkUser(env, token);
    return json({ name: user.name, email: user.email });
  });

  /** The button behind the link: the account is gone, and this browser is signed out. */
  router.on("POST", "/api/auth/delete-link/:token", async ({ env }, { token }) => {
    await deleteAccount(env, await linkUser(env, token));
    return json({ ok: true }, 200, { "set-cookie": CLEAR_COOKIE });
  });

  /**
   * JSON { email, turnstile }: asks to take an address off the notification list, and with it a request
   * for an account that did not become one. The answer is the same whether the address is known or not.
   */
  router.on("POST", "/api/remove", async (ctx) => {
    const { env, request } = ctx;
    const body = await readJson<Record<string, unknown>>(request);
    const { email } = checked(() => parseNotify(body));
    try {
      await verifyTurnstile(body.turnstile, "remove", env, request.headers.get("cf-connecting-ip"), ctx.local);
    } catch (err) {
      if (err instanceof TurnstileError) { console.warn(`turnstile: ${err.message}`); throw new HttpError(403, "the bot check did not pass; reload the page and try again"); }
      throw err;
    }
    const known = await env.DB.prepare(`SELECT (SELECT max(created_at) FROM deletion_links WHERE email = ?1) AS last WHERE EXISTS (SELECT 1 FROM waitlist WHERE email = ?1) OR EXISTS (SELECT 1 ${LOOSE_SIGNUP})`).bind(email).first<{ last: string | null }>();
    if (known && !(known.last && Date.now() - Date.parse(known.last) < AGAIN_AFTER_MS)) {
      const token = await deletionToken(env, { email });
      try { await sendDeletionMail(ctx.mail, env, email, `${site(env)}/privacy?remove=${token}#remove`, "address"); } catch (err) { console.error("removal mail failed", err); }
    }
    return json({ ok: true });
  });

  /** The button behind that link: the address is gone from the list and from the requests. */
  router.on("POST", "/api/remove/:token", async ({ env }, { token }) => {
    const row = await linkRow(env, token);
    if (!row?.email) throw new HttpError(404, "this link does not work any more");
    await env.DB.batch([
      env.DB.prepare("DELETE FROM waitlist WHERE email = ?1").bind(row.email),
      env.DB.prepare(`DELETE ${LOOSE_SIGNUP}`).bind(row.email),
      env.DB.prepare("DELETE FROM deletion_links WHERE email = ?1").bind(row.email),
    ]);
    return json({ ok: true });
  });
}
