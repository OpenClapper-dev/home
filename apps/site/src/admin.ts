/**
 * The owner's view, under /admin behind Cloudflare Access: the waiting list (confirmed and pending),
 * every feature request with its entries, a status per request, and a CSV of the confirmed addresses
 * for the invites; and the site's users (issues #16, #33), whom only the owner makes. Nothing here is
 * reachable without the Access JWT (index.ts).
 */
import { mailPasswordLink, NO_PASSWORD } from "./auth.ts";
import { assertEnum, HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx } from "./index.ts";

export const STATUSES = ["new", "seen", "done"] as const;
export const PER_PAGE = 50;

/** What a table's request asks for. The search is matched without regard to case, as a plain part of the text. */
export function tableQuery(url: URL): { q: string; state: string; page: number; offset: number } {
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(url.searchParams.get("page")) || 1)));
  return { q: (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100), state: (url.searchParams.get("state") ?? "").trim().slice(0, 20), page, offset: (page - 1) * PER_PAGE };
}

interface WaitlistRow { id: string; email: string; systems: string; positions: string; tester: number; updates: number; platforms: string; other_position: string | null; years: string | null; languages: string; other_language: string | null; created_at: string; confirmed_at: string | null; invited_at: string | null }
interface RequestRow { id: string; created_at: string; email: string | null; systems: string; positions: string; other_position: string | null; years: string; languages: string; other_language: string | null; status: string }
interface EntryRow { id: string; request_id: string; position: number; title: string | null; text: string; prototype: number }

const csvCell = (v: string | number | null) => { const s = v === null ? "" : String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

export function registerAdmin(router: Router<Ctx>) {
  router.on("GET", "/admin/api/whoami", async ({ admin }) => json({ email: admin }));

  /** Newest first, searched by address and paged: `?q=`, `?state=` (confirmed | pending), `?page=`. */
  router.on("GET", "/admin/api/waitlist", async ({ env, url }) => {
    const t = tableQuery(url);
    const where = "WHERE (?1 = '' OR instr(lower(email), ?1) > 0) AND (?2 = '' OR (?2 = 'confirmed') = (confirmed_at IS NOT NULL))";
    const [rows, counts] = await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(`SELECT id, email, tester, updates, platforms, systems, positions, other_position, years, languages, other_language, created_at, confirmed_at, invited_at FROM waitlist ${where} ORDER BY created_at DESC LIMIT ?3 OFFSET ?4`).bind(t.q, t.state, PER_PAGE, t.offset),
      env.DB.prepare(`SELECT (SELECT count(*) FROM waitlist ${where}) AS total, (SELECT count(*) FROM waitlist WHERE confirmed_at IS NOT NULL) AS confirmed, (SELECT count(*) FROM waitlist) AS everyone`).bind(t.q, t.state),
    ]);
    const results = rows.results as unknown as WaitlistRow[];
    const c = counts.results[0] as { total: number; confirmed: number; everyone: number };
    return json({ total: c.total, confirmed: c.confirmed, everyone: c.everyone, page: t.page, per: PER_PAGE, waitlist: results.map((r) => ({ ...r, systems: JSON.parse(r.systems) as string[], positions: JSON.parse(r.positions) as string[], languages: JSON.parse(r.languages) as string[], platforms: JSON.parse(r.platforms) as string[], tester: r.tester === 1, updates: r.updates === 1 })) });
  });

  /** The confirmed addresses, for an invite round or a Call Sheet mail: what they signed up for, platforms, who they are. */
  router.on("GET", "/admin/api/waitlist.csv", async ({ env }) => {
    const { results } = await env.DB.prepare("SELECT email, tester, updates, platforms, systems, positions, other_position, years, languages, other_language, confirmed_at, invited_at FROM waitlist WHERE confirmed_at IS NOT NULL ORDER BY confirmed_at").all<WaitlistRow>();
    const list = (s: string) => (JSON.parse(s) as string[]).join(" ");
    const lines = ["email,tester,updates,platforms,systems,positions,other_position,years,languages,other_language,confirmed_at,invited_at", ...results.map((r) =>
      [r.email, r.tester, r.updates, list(r.platforms), list(r.systems), list(r.positions), r.other_position, r.years, list(r.languages), r.other_language, r.confirmed_at, r.invited_at].map(csvCell).join(","))];
    return new Response(`${lines.join("\n")}\n`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="openclapper-waitlist.csv"', "cache-control": "no-store" } });
  });

  /** JSON { invited: boolean }: marks that an invite went out (or takes it back). */
  router.on("PATCH", "/admin/api/waitlist/:id", async ({ env, request }, { id }) => {
    const b = await readJson<{ invited?: unknown }>(request);
    if (typeof b.invited !== "boolean") return json({ error: "invited must be a boolean" }, 400);
    const r = await env.DB.prepare("UPDATE waitlist SET invited_at = ?2 WHERE id = ?1").bind(id, b.invited ? new Date().toISOString() : null).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: "not found" }, 404);
  });

  router.on("DELETE", "/admin/api/waitlist/:id", async ({ env }, { id }) => {
    const r = await env.DB.prepare("DELETE FROM waitlist WHERE id = ?1").bind(id).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: "not found" }, 404);
  });

  router.on("GET", "/admin/api/requests", async ({ env }) => {
    const [reqs, entries] = await env.DB.batch([
      env.DB.prepare("SELECT id, created_at, email, systems, positions, other_position, years, languages, other_language, status FROM requests ORDER BY created_at DESC"),
      env.DB.prepare("SELECT id, request_id, position, title, text, prototype FROM request_entries ORDER BY request_id, position"),
    ]);
    const byRequest = new Map<string, EntryRow[]>();
    for (const e of entries.results as EntryRow[]) {
      const list = byRequest.get(e.request_id) ?? [];
      list.push(e);
      byRequest.set(e.request_id, list);
    }
    return json({
      requests: (reqs.results as RequestRow[]).map((r) => ({
        ...r,
        systems: JSON.parse(r.systems) as string[],
        positions: JSON.parse(r.positions) as string[],
        languages: JSON.parse(r.languages) as string[],
        entries: (byRequest.get(r.id) ?? []).map((e) => ({ id: e.id, title: e.title, text: e.text, prototype: e.prototype === 1 })),
      })),
    });
  });

  /** JSON { status: new | seen | done }. */
  router.on("PATCH", "/admin/api/requests/:id", async ({ env, request }, { id }) => {
    const b = await readJson<{ status?: unknown }>(request);
    const status = assertEnum(b.status, "status", STATUSES);
    const r = await env.DB.prepare("UPDATE requests SET status = ?2 WHERE id = ?1").bind(id, status).run();
    return r.meta.changes ? json({ ok: true }) : json({ error: "not found" }, 404);
  });

  /** The entries go explicitly: D1 does not run the schema's ON DELETE CASCADE everywhere (not in the local runtime). */
  router.on("DELETE", "/admin/api/requests/:id", async ({ env }, { id }) => {
    const [, r] = await env.DB.batch([env.DB.prepare("DELETE FROM request_entries WHERE request_id = ?1").bind(id), env.DB.prepare("DELETE FROM requests WHERE id = ?1").bind(id)]);
    return r.meta.changes ? json({ ok: true }) : json({ error: "not found" }, 404);
  });

  /** The site's users with what they made, and whether each has set a password yet. No password ever leaves the database. */
  router.on("GET", "/admin/api/users", async ({ env }) => {
    const { results } = await env.DB.prepare("SELECT u.id, u.email, u.name, u.created_at, u.password_hash != ?1 AS password_set, (SELECT count(*) FROM lists l WHERE l.user_id = u.id) AS lists, (SELECT count(*) FROM articles a WHERE a.user_id = u.id) AS articles FROM users u ORDER BY u.created_at").bind(NO_PASSWORD).all<Record<string, unknown>>();
    return json({ users: results.map((u) => ({ ...u, password_set: u.password_set === 1 })) });
  });

  /**
   * JSON { email, name }: a new user, made by the owner. The name must be free, whatever its case:
   * it is who an author is on the site.
   * It has no password: a mail carries the link to set one. `mailed: false` when that mail failed; the account stands, and the link can be sent again.
   */
  router.on("POST", "/admin/api/users", async (ctx) => {
    const { env, request } = ctx;
    const b = await readJson<{ email?: unknown; name?: unknown }>(request);
    const email = typeof b.email === "string" ? b.email.trim() : "";
    const name = typeof b.name === "string" ? b.name.trim() : "";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) return json({ error: "this does not look like an email address", field: "email" }, 400);
    if (!name || name.length > 80) return json({ error: "a name of at most 80 characters is required", field: "name" }, 400);
    if (await env.DB.prepare("SELECT 1 FROM users WHERE email = ?1").bind(email).first()) return json({ error: "a user with this email exists", field: "email" }, 409);
    if (await env.DB.prepare("SELECT 1 FROM users WHERE lower(name) = lower(?1)").bind(name).first()) return json({ error: "this name is taken", field: "name" }, 409);
    const user = { id: crypto.randomUUID(), email, name, created_at: new Date().toISOString() };
    await env.DB.prepare("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(user.id, email, name, NO_PASSWORD, user.created_at).run();
    let mailed = true;
    try { await mailPasswordLink(ctx, user, "created"); } catch (err) { console.error("account mail failed", err); mailed = false; }
    return json({ user, mailed }, 201);
  });

  /** Mails the user a (new) link to set a password. The current password and sessions stay until a new one is set. */
  router.on("POST", "/admin/api/users/:id/password", async (ctx, { id }) => {
    const user = await ctx.env.DB.prepare("SELECT id, email, name, password_hash FROM users WHERE id = ?1").bind(id).first<{ id: string; email: string; name: string; password_hash: string }>();
    if (!user) throw new HttpError(404, "not found");
    try { await mailPasswordLink(ctx, user, user.password_hash === NO_PASSWORD ? "created" : "reset"); } catch (err) { console.error("account mail failed", err); throw new HttpError(502, "the mail could not be sent; try again in a few minutes"); }
    return json({ ok: true });
  });
}
