/**
 * Deleting one's account or address (issue #22): the password and the mailed link, what goes and
 * what stays, and that the address form tells nobody who is stored. Siteverify is answered by a
 * stubbed fetch, the mailer by a fake; accounts and content are written to the database directly.
 */
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { COOKIE, sha256Hex } from "../src/auth.ts";
import { DELETION_LINK_TTL_MS, purgeDeletionLinks, purgeUnconfirmed } from "../src/deletion.ts";
import worker, { type Env } from "../src/index.ts";
import type { Mailer } from "../src/mail.ts";
import { hashPassword } from "../src/password.ts";

const SITE = "https://openclapper.example";
const sent: { to: string; subject: string; text: string }[] = [];
const mailer: Mailer = { async send(m) { sent.push({ to: m.to, subject: m.subject, text: m.text }); return { id: "m" }; } };
const base: Env = { ...env, MAILER: mailer, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", SITE_URL: SITE, MAIL_FROM: "x", TURNSTILE_SECRET: "secret" };
const broken: Env = { ...base, MAILER: { async send() { throw new Error("quota"); } } };
let siteverify: Record<string, unknown> = {};
const TABLES = ["deletion_links", "login_failures", "review_messages", "article_stills", "article_lists", "article_films", "articles", "stills", "list_items", "lists", "films", "sessions", "password_links", "signups", "waitlist", "users"];
const NOW = new Date().toISOString();
const PASSWORD = "a-long-password";

function call(method: string, path: string, o: { body?: unknown; cookie?: string; env?: Env } = {}): Promise<Response> {
  const headers = new Headers();
  if (o.cookie) headers.set("cookie", `${COOKIE}=${o.cookie}`);
  if (o.body !== undefined) headers.set("content-type", "application/json");
  return worker.fetch(new Request(`${SITE}${path}`, { method, headers, body: o.body === undefined ? undefined : JSON.stringify(o.body) }), o.env ?? base);
}
async function json<T = Record<string, any>>(res: Promise<Response>, status: number): Promise<T> {
  const r = await res;
  const text = await r.text();
  expect(r.status, text).toBe(status);
  return JSON.parse(text) as T;
}
const run = (sql: string, ...v: unknown[]) => env.DB.prepare(sql).bind(...v).run();
const count = async (table: string) => (await env.DB.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n;
const token = (path: RegExp) => sent[sent.length - 1].text.match(path)![1];
const accountToken = () => token(/\/me\/delete\/(\S+)/);
const addressToken = () => token(/\/privacy\?remove=([^#\s]+)#remove/);

/** A signed-in author with one of everything, its images in R2. */
async function author(id: string, hash: string) {
  await run("INSERT INTO users (id, email, name, password_hash, created_at) VALUES (?1, ?2, ?1, ?3, ?4)", id, `${id}@example.test`, hash, NOW);
  await run("INSERT INTO signups (id, email, username, motivation, background, status, created_at) VALUES (?1, ?2, ?1, 'x', 'fan', 'approved', ?3)", id, `${id}@example.test`, NOW);
  await run("INSERT INTO sessions (id, user_id, expires_at, last_used_at, created_at) VALUES (?1, ?2, ?3, ?4, ?4)", await sha256Hex(`session-${id}`), id, new Date(Date.now() + 86_400_000).toISOString(), NOW);
  await run("INSERT INTO password_links (id, user_id, expires_at, created_at) VALUES (?1, ?1, ?2, ?2)", id, NOW);
  await run("INSERT OR IGNORE INTO films (id, title, fetched_at) VALUES (1, 'The Searchers', ?1)", NOW);
  await run("INSERT INTO lists (id, user_id, title, cover, published_at, created_at, updated_at) VALUES (?1, ?2, 'L', ?3, ?4, ?4, ?4)", `list-${id}`, id, `cover-${id}`, NOW);
  await run("INSERT INTO list_items (list_id, film_id, position) VALUES (?1, 1, 0)", `list-${id}`);
  await run("INSERT INTO stills (id, user_id, film_id, width, height, created_at) VALUES (?1, ?2, 1, 1, 1, ?3)", `still-${id}`, id, NOW);
  await run("INSERT INTO articles (id, user_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)", `article-${id}`, id, NOW);
  await run("INSERT INTO article_films (article_id, film_id) VALUES (?1, 1)", `article-${id}`);
  await run("INSERT INTO article_lists (article_id, list_id) VALUES (?1, ?2)", `article-${id}`, `list-${id}`);
  await run("INSERT INTO article_stills (article_id, still_id, position) VALUES (?1, ?2, 0)", `article-${id}`, `still-${id}`);
  await run("INSERT INTO review_messages (id, article_id, author, text, created_at) VALUES (?1, ?2, 'author', 'x', ?3)", id, `article-${id}`, NOW);
  for (const k of [`covers/cover-${id}`, `stills/still-${id}/full`, `stills/still-${id}/thumb`]) await env.MEDIA.put(k, "x");
  return `session-${id}`;
}
const objects = async () => (await env.MEDIA.list()).objects.map((o) => o.key).sort();

beforeAll(() => {
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = input instanceof Request ? input.url : String(input);
    if (url === "https://challenges.cloudflare.com/turnstile/v0/siteverify") return Response.json(siteverify);
    return real(input, init);
  });
});
afterAll(() => { vi.restoreAllMocks(); });
beforeEach(async () => {
  sent.length = 0;
  siteverify = { success: true, action: "remove", hostname: "openclapper.example" };
  await env.DB.batch(TABLES.map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
  const left = await objects();
  if (left.length) await env.MEDIA.delete(left);
});

describe("deleting an account", () => {
  test("the password asks, the mailed link shows whose account it is, the button deletes everything of it and nothing of anyone else's", async () => {
    const hash = await hashPassword(PASSWORD);
    const me = await author("ford", hash);
    const other = await author("hawks", hash);
    await run("INSERT INTO waitlist (id, email, created_at) VALUES ('w', 'ford@example.test', ?1)", NOW);

    await json(call("POST", "/api/me/delete", { body: { password: PASSWORD } }), 401);
    expect((await json(call("POST", "/api/me/delete", { cookie: me, body: { password: "wrong" } }), 400)).field).toBe("password");
    expect((await json(call("POST", "/api/me/delete", { cookie: me, body: {} }), 400)).field).toBe("password");
    expect(sent).toHaveLength(0);
    await json(call("POST", "/api/me/delete", { cookie: me, body: { password: PASSWORD }, env: broken }), 502);
    await json(call("POST", "/api/me/delete", { cookie: me, body: { password: PASSWORD } }), 200);
    const first = accountToken();
    expect([sent[0].to, sent[0].subject]).toEqual(["ford@example.test", "Confirm that you want to delete your OpenClapper account"]);
    await json(call("POST", "/api/me/delete", { cookie: me, body: { password: PASSWORD } }), 200);
    const link = `/api/auth/delete-link/${accountToken()}`;
    await json(call("GET", `/api/auth/delete-link/${first}`), 404); // a newer link replaces the one before
    expect(await env.DB.prepare("SELECT 1 FROM deletion_links WHERE id = ?1").bind(accountToken()).first()).toBeNull(); // only the hash is stored

    // Opening the link, as a mail scanner does, deletes nothing; it works without a session.
    expect(await json(call("GET", link), 200)).toEqual({ name: "ford", email: "ford@example.test" });
    expect(await count("users")).toBe(2);
    // The link of an account removes no address.
    await json(call("POST", `/api/remove/${accountToken()}`), 404);

    const gone = await call("POST", link);
    expect([gone.status, gone.headers.get("set-cookie")]).toEqual([200, expect.stringContaining("Max-Age=0")]);
    await gone.text();
    await json(call("GET", "/api/me", { cookie: me }), 401);
    await json(call("POST", link), 404);
    for (const t of ["users", "signups", "sessions", "password_links", "lists", "list_items", "stills", "articles", "article_films", "article_lists", "article_stills", "review_messages"]) expect(await count(t), t).toBe(1);
    expect(await count("deletion_links")).toBe(0);
    expect(await objects()).toEqual(["covers/cover-hawks", "stills/still-hawks/full", "stills/still-hawks/thumb"]);
    await json(call("GET", "/api/me", { cookie: other }), 200);
    // The notification is a sign-up of its own.
    expect(await count("waitlist")).toBe(1);
  });

  test("a link stops working after 24 hours, and the cron drops it", async () => {
    const me = await author("ford", await hashPassword(PASSWORD));
    await json(call("POST", "/api/me/delete", { cookie: me, body: { password: PASSWORD } }), 200);
    const row = (await env.DB.prepare("SELECT expires_at, created_at FROM deletion_links").first<{ expires_at: string; created_at: string }>())!;
    expect(Date.parse(row.expires_at) - Date.parse(row.created_at)).toBe(DELETION_LINK_TTL_MS);
    await purgeDeletionLinks(base);
    expect(await count("deletion_links")).toBe(1);
    await run("UPDATE deletion_links SET expires_at = ?1", new Date(Date.now() - 1000).toISOString());
    await json(call("GET", `/api/auth/delete-link/${accountToken()}`), 404);
    await json(call("POST", `/api/auth/delete-link/${accountToken()}`), 404);
    expect(await count("users")).toBe(1);
    await purgeDeletionLinks(base);
    expect(await count("deletion_links")).toBe(0);
  });
});

describe("removing an address", () => {
  const ask = (email: unknown, e?: Env) => call("POST", "/api/remove", { body: { email, turnstile: "tok" }, env: e });
  test("behind the bot check; a link only to an address that is stored, at most one in ten minutes, the same answer for all; the button removes it", async () => {
    await run("INSERT INTO waitlist (id, email, created_at, confirmed_at) VALUES ('a', 'ford@example.test', ?1, ?1), ('b', 'hawks@example.test', ?1, ?1)", NOW);
    await run("INSERT INTO signups (id, email, username, motivation, background, status, created_at) VALUES ('s', 'ford@example.test', 'ford', 'x', 'fan', 'rejected', ?1)", NOW);
    expect((await json(ask("nope"), 400)).field).toBe("email");
    siteverify = { success: true, action: "notify", hostname: "openclapper.example" };
    await json(ask("ford@example.test"), 403);
    siteverify = { success: true, action: "remove", hostname: "openclapper.example" };
    expect(sent).toHaveLength(0);

    expect(await json(ask("nobody@example.test"), 200)).toEqual(await json(ask("FORD@example.test"), 200));
    expect(sent.map((m) => m.subject)).toEqual(["Confirm that you want your address removed from OpenClapper"]);
    await json(ask("ford@example.test"), 200);
    expect(sent).toHaveLength(1);
    // A failed mail is not told: it would say that the address is stored.
    await json(ask("hawks@example.test", broken), 200);

    expect(await count("waitlist")).toBe(2);
    await json(call("GET", `/api/auth/delete-link/${addressToken()}`), 404); // the link of an address opens no account
    await json(call("POST", "/api/remove/not-a-token"), 404);
    await json(call("POST", `/api/remove/${addressToken()}`), 200);
    expect((await env.DB.prepare("SELECT email FROM waitlist").all()).results).toEqual([{ email: "hawks@example.test" }]);
    expect(await count("signups")).toBe(0);
    await json(call("POST", `/api/remove/${addressToken()}`), 404);
  });

  test("an account, and the request it came from, are not touched through this form", async () => {
    await author("ford", "!");
    await json(ask("ford@example.test"), 200);
    expect(sent).toHaveLength(0);
    await run("INSERT INTO waitlist (id, email, created_at) VALUES ('a', 'ford@example.test', ?1)", NOW);
    await json(ask("ford@example.test"), 200);
    await json(call("POST", `/api/remove/${addressToken()}`), 200);
    expect([await count("waitlist"), await count("users"), await count("signups")]).toEqual([0, 1, 1]);
  });
});

describe("the cron", () => {
  test("drops sign-ups and requests not confirmed within seven days of their last mail, and nothing else", async () => {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    const wait = (id: string, created: string, mailed: string | null, confirmed: string | null) => run("INSERT INTO waitlist (id, email, created_at, token_sent_at, confirmed_at) VALUES (?1, ?1 || '@example.test', ?2, ?3, ?4)", id, created, mailed, confirmed);
    await wait("old", day(8), day(8), null);
    await wait("old-unsent", day(8), null, null);
    await wait("mailed-again", day(30), day(6), null);
    await wait("fresh", day(1), day(1), null);
    await wait("confirmed", day(90), day(90), day(89));
    const ask = (id: string, at: string, confirmed: string | null, status: string) => run("INSERT INTO signups (id, email, username, motivation, background, status, created_at, token_sent_at, confirmed_at) VALUES (?1, ?1 || '@example.test', ?1, 'x', 'fan', ?4, ?2, ?2, ?3)", id, at, confirmed, status);
    await ask("old", day(8), null, "pending");
    await ask("fresh", day(6), null, "pending");
    await ask("open", day(90), day(89), "pending");
    await ask("rejected", day(90), day(89), "rejected");
    expect(await purgeUnconfirmed(base)).toBe(3);
    const left = async (t: string) => (await env.DB.prepare(`SELECT id FROM ${t} ORDER BY id`).all<{ id: string }>()).results.map((r) => r.id);
    expect(await left("waitlist")).toEqual(["confirmed", "fresh", "mailed-again"]);
    expect(await left("signups")).toEqual(["fresh", "open", "rejected"]);
  });
});
