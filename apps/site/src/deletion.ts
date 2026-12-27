/**
 * Deleting what the site holds about a person, by that person (issue #22): an address on the
 * notification list. It is confirmed through a link mailed to the address itself, so nobody removes
 * somebody else. The link only opens a page; the button there deletes. Mail scanners open links on
 * their own, and must not confirm for the person.
 */
import { parseNotify } from "@openclapper/home-vocab";
import { b64url, sha256Hex } from "./auth.ts";
import { TOKEN_TTL_MS } from "./forms.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { sendDeletionMail } from "./mail.ts";
import { TurnstileError, verifyTurnstile } from "./turnstile.ts";
import { checked } from "./validate.ts";

/** How long a deletion link works. The mail says 24 hours. */
export const DELETION_LINK_TTL_MS = 86_400_000;
/** The same address gets at most one removal mail per this. */
const AGAIN_AFTER_MS = 10 * 60_000;

/** Makes an address's link; the one before stops working. */
async function deletionToken(env: Env, email: string): Promise<string> {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)));
  const now = Date.now();
  await env.DB.batch([
    env.DB.prepare("DELETE FROM deletion_links WHERE email = ?1").bind(email),
    env.DB.prepare("INSERT INTO deletion_links (id, email, expires_at, created_at) VALUES (?1, ?2, ?3, ?4)").bind(await sha256Hex(token), email, new Date(now + DELETION_LINK_TTL_MS).toISOString(), new Date(now).toISOString()),
  ]);
  return token;
}

/** The address a link is for, while it works. */
async function linkRow(env: Env, token: string): Promise<{ email: string } | null> {
  if (!/^[A-Za-z0-9_-]{20,64}$/.test(token)) return null;
  return env.DB.prepare("SELECT email FROM deletion_links WHERE id = ?1 AND expires_at > ?2").bind(await sha256Hex(token), new Date().toISOString()).first();
}

/** Deletion links past their time name an address for nothing. */
export async function purgeDeletionLinks(env: Env): Promise<void> {
  await env.DB.prepare("DELETE FROM deletion_links WHERE expires_at <= ?1").bind(new Date().toISOString()).run();
}

/**
 * The cron: a sign-up for the notification whose email was not confirmed while the link in the mail
 * worked. The mail and the privacy page promise it. A new mail starts the time anew.
 */
export async function purgeUnconfirmed(env: Env): Promise<number> {
  const r = await env.DB.prepare("DELETE FROM waitlist WHERE confirmed_at IS NULL AND coalesce(token_sent_at, created_at) <= ?1").bind(new Date(Date.now() - TOKEN_TTL_MS).toISOString()).run();
  return r.meta.changes ?? 0;
}

export function registerDeletion(router: Router<Ctx>) {
  const site = (env: Env) => env.SITE_URL.replace(/\/$/, "");

  /**
   * JSON { email, turnstile }: asks to take an address off the notification list. The answer is the same whether the address is known or not.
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
    const known = await env.DB.prepare("SELECT (SELECT max(created_at) FROM deletion_links WHERE email = ?1) AS last WHERE EXISTS (SELECT 1 FROM waitlist WHERE email = ?1)").bind(email).first<{ last: string | null }>();
    if (known && !(known.last && Date.now() - Date.parse(known.last) < AGAIN_AFTER_MS)) {
      const token = await deletionToken(env, email);
      try { await sendDeletionMail(ctx.mail, env, email, `${site(env)}/privacy?remove=${token}#remove`); } catch (err) { console.error("removal mail failed", err); }
    }
    return json({ ok: true });
  });

  /** The button behind that link: the address is gone from the list. */
  router.on("POST", "/api/remove/:token", async ({ env }, { token }) => {
    const row = await linkRow(env, token);
    if (!row) throw new HttpError(404, "this link does not work any more");
    await env.DB.batch([
      env.DB.prepare("DELETE FROM waitlist WHERE email = ?1").bind(row.email),
      env.DB.prepare("DELETE FROM deletion_links WHERE email = ?1").bind(row.email),
    ]);
    return json({ ok: true });
  });
}
