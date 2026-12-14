/**
 * Asking for an account (issue #16). There is no open registration, to keep bots out: a person fills
 * in the form (behind Turnstile), confirms the email through the link in a mail, and the owner
 * decides in /admin after getting in touch. Approving makes the user (the username becomes the name
 * shown as the author) and mails that the account is approved, with the link to set a password.
 * Apart from the waiting list: another table, another purpose.
 *
 * Like the waiting list, the form never tells whether an address is known: an address that asked
 * before, or that is a user's already, answers like a new one. A username that is taken is said: it
 * is public anyway. It stays taken while its request is not rejected.
 */
import { parseSignup } from "@openclapper/home-vocab";
import { mailPasswordLink, NO_PASSWORD } from "./auth.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { sendSignupConfirmation } from "./mail.ts";
import { TurnstileError, verifyTurnstile } from "./turnstile.ts";
import { checked, FieldError } from "./validate.ts";

/** How long a confirmation link works. The mail says 7 days. */
export const SIGNUP_TOKEN_TTL_MS = 7 * 86_400_000;
/** The same unconfirmed address gets at most one mail per this. */
const RESEND_AFTER_MS = 10 * 60_000;

interface SignupRow { id: string; email: string; username: string; motivation: string; background: string; status: string; created_at: string; confirmed_at: string | null; token_sent_at: string | null; decided_at: string | null }

const token = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");

/** A user's name, or the username of a request that was not rejected (another address's). */
export async function usernameTaken(env: Env, username: string, email: string): Promise<boolean> {
  const row = await env.DB.prepare(
    "SELECT 1 FROM users WHERE lower(name) = lower(?1) AND email != ?2 UNION ALL SELECT 1 FROM signups WHERE username = ?1 AND status != 'rejected' AND email != ?2 LIMIT 1",
  ).bind(username, email).first();
  return row !== null;
}

export function registerSignup(router: Router<Ctx>) {
  router.on("POST", "/api/signup", async (ctx) => {
    const { env, request } = ctx;
    const body = await readJson<Record<string, unknown>>(request);
    const s = checked(() => parseSignup(body));
    try {
      await verifyTurnstile(body.turnstile, "signup", env, request.headers.get("cf-connecting-ip"), ctx.local);
    } catch (err) {
      if (err instanceof TurnstileError) { console.warn(`turnstile: ${err.message}`); throw new HttpError(403, "the bot check did not pass; reload the page and try again"); }
      throw err;
    }
    if (await usernameTaken(env, s.username, s.email)) throw new FieldError("username", "this username is taken");
    const now = new Date();
    if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?1").bind(s.email).first()) return json({ ok: true });
    const existing = await env.DB.prepare("SELECT id, status, confirmed_at, token_sent_at FROM signups WHERE email = ?1").bind(s.email).first<Pick<SignupRow, "id" | "status" | "confirmed_at" | "token_sent_at">>();
    // Decided, or confirmed and waiting: nothing changes, and nothing is said.
    if (existing && (existing.status !== "pending" || existing.confirmed_at)) return json({ ok: true });
    if (existing?.token_sent_at && now.getTime() - Date.parse(existing.token_sent_at) < RESEND_AFTER_MS) return json({ ok: true });
    const t = token();
    if (existing) {
      await env.DB.prepare("UPDATE signups SET username = ?2, motivation = ?3, background = ?4, token = ?5, token_sent_at = ?6 WHERE id = ?1").bind(existing.id, s.username, s.motivation, s.background, t, now.toISOString()).run();
    } else {
      await env.DB.prepare("INSERT INTO signups (id, email, username, motivation, background, created_at, token, token_sent_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?6)").bind(crypto.randomUUID(), s.email, s.username, s.motivation, s.background, now.toISOString(), t).run();
    }
    try {
      await sendSignupConfirmation(ctx.mail, env, s.email, t, s.username);
    } catch (err) {
      // The row stays (unconfirmed, resendable); the person is told to try again.
      console.error("sign-up confirmation mail failed", err);
      throw new HttpError(502, "the confirmation mail could not be sent; try again in a few minutes");
    }
    return json({ ok: true });
  });

  /** The link in the mail. Always ends on the sign-up page: confirmed, already confirmed, or expired/unknown. */
  router.on("GET", "/api/signup/confirm/:token", async ({ env }, { token: t }) => {
    const back = (state: "yes" | "already" | "no") => Response.redirect(`${env.SITE_URL.replace(/\/$/, "")}/join?confirmed=${state}`, 303);
    if (!/^[0-9a-f]{48}$/.test(t)) return back("no");
    const row = await env.DB.prepare("SELECT id, token_sent_at, confirmed_at FROM signups WHERE token = ?1").bind(t).first<{ id: string; token_sent_at: string; confirmed_at: string | null }>();
    if (!row) return back("no");
    if (row.confirmed_at) return back("already");
    if (Date.now() - Date.parse(row.token_sent_at) > SIGNUP_TOKEN_TTL_MS) return back("no");
    await env.DB.prepare("UPDATE signups SET confirmed_at = ?2 WHERE id = ?1").bind(row.id, new Date().toISOString()).run();
    return back("yes");
  });

  // ---------- The owner's side, behind Access like everything under /admin ----------

  router.on("GET", "/admin/api/signups", async ({ env }) => {
    const { results } = await env.DB.prepare("SELECT id, email, username, motivation, background, status, created_at, confirmed_at, decided_at FROM signups ORDER BY created_at DESC").all();
    return json({ signups: results });
  });

  /**
   * Makes the user: the request's email, its username as the name, no password. A mail says the
   * account is approved and carries the link to set one (`mailed: false` when it failed; the link can
   * be sent again). Only a request whose email was confirmed can be approved.
   */
  router.on("POST", "/admin/api/signups/:id/approve", async (ctx, { id }) => {
    const { env } = ctx;
    const row = await env.DB.prepare("SELECT email, username, status, confirmed_at FROM signups WHERE id = ?1").bind(id).first<Pick<SignupRow, "email" | "username" | "status" | "confirmed_at">>();
    if (!row) throw new HttpError(404, "not found");
    if (row.status === "approved") throw new HttpError(409, "this request is approved already");
    if (!row.confirmed_at) throw new HttpError(409, "the email address is not confirmed yet");
    if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?1").bind(row.email).first()) throw new HttpError(409, "a user with this email exists");
    if (await usernameTaken(env, row.username, row.email)) throw new HttpError(409, "the username was taken in the meantime");
    const now = new Date().toISOString();
    const user = { id: crypto.randomUUID(), email: row.email, name: row.username, status: "active", created_at: now };
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, email, name, password_hash, status, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(user.id, user.email, user.name, NO_PASSWORD, user.status, now),
      env.DB.prepare("UPDATE signups SET status = 'approved', decided_at = ?2 WHERE id = ?1").bind(id, now),
    ]);
    let mailed = true;
    try { await mailPasswordLink(ctx, user, "approved"); } catch (err) { console.error("account mail failed", err); mailed = false; }
    return json({ user, mailed }, 201);
  });

  /** JSON { status: rejected | pending }: turn a request down (its username is free again), or take that back. */
  router.on("PATCH", "/admin/api/signups/:id", async ({ env, request }, { id }) => {
    const b = await readJson<{ status?: unknown }>(request);
    if (b.status !== "rejected" && b.status !== "pending") throw new HttpError(400, "status must be one of: rejected, pending");
    const row = await env.DB.prepare("SELECT email, username, status FROM signups WHERE id = ?1").bind(id).first<Pick<SignupRow, "email" | "username" | "status">>();
    if (!row) throw new HttpError(404, "not found");
    if (row.status === "approved") throw new HttpError(409, "this request is approved; block the user instead");
    if (b.status === "pending" && (await usernameTaken(env, row.username, row.email))) throw new HttpError(409, "the username was taken in the meantime");
    await env.DB.prepare("UPDATE signups SET status = ?2, decided_at = ?3 WHERE id = ?1").bind(id, b.status, b.status === "rejected" ? new Date().toISOString() : null).run();
    return json({ ok: true });
  });

  /** Removes the request; a user made from it stays. The address can ask again. */
  router.on("DELETE", "/admin/api/signups/:id", async ({ env }, { id }) => {
    const r = await env.DB.prepare("DELETE FROM signups WHERE id = ?1").bind(id).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: "not found" }, 404);
  });
}
