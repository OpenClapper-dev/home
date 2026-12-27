/**
 * Removing one's address from the notification list (issue #22): the mailed link, what goes and what
 * stays, and that the form tells nobody who is stored. Siteverify is answered by a stubbed fetch,
 * the mailer by a fake; rows are written to the database directly.
 */
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { DELETION_LINK_TTL_MS, purgeDeletionLinks, purgeUnconfirmed } from "../src/deletion.ts";
import worker, { type Env } from "../src/index.ts";
import type { Mailer } from "../src/mail.ts";

const SITE = "https://openclapper.example";
const sent: { to: string; subject: string; text: string }[] = [];
const mailer: Mailer = { async send(m) { sent.push({ to: m.to, subject: m.subject, text: m.text }); return { id: "m" }; } };
const base: Env = { ...env, MAILER: mailer, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", SITE_URL: SITE, MAIL_FROM: "x", TURNSTILE_SECRET: "secret" };
const broken: Env = { ...base, MAILER: { async send() { throw new Error("quota"); } } };
let siteverify: Record<string, unknown> = {};
const NOW = new Date().toISOString();

function call(method: string, path: string, o: { body?: unknown; env?: Env } = {}): Promise<Response> {
  const headers = new Headers();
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
const addressToken = () => sent[sent.length - 1].text.match(/\/privacy\?remove=([^#\s]+)#remove/)![1];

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
  await env.DB.batch(["deletion_links", "waitlist", "users"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe("removing an address", () => {
  const ask = (email: unknown, e?: Env) => call("POST", "/api/remove", { body: { email, turnstile: "tok" }, env: e });
  test("behind the bot check; a link only to an address that is stored, at most one in ten minutes, the same answer for all; the button removes it", async () => {
    await run("INSERT INTO waitlist (id, email, created_at, confirmed_at) VALUES ('a', 'ford@example.test', ?1, ?1), ('b', 'hawks@example.test', ?1, ?1)", NOW);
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
    // Only the hash of the token is stored.
    expect((await env.DB.prepare("SELECT id FROM deletion_links WHERE email = 'ford@example.test'").first<{ id: string }>())!.id).not.toBe(addressToken());
    await json(call("POST", "/api/remove/not-a-token"), 404);
    await json(call("POST", `/api/remove/${addressToken()}`), 200);
    expect((await env.DB.prepare("SELECT email FROM waitlist").all()).results).toEqual([{ email: "hawks@example.test" }]);
    await json(call("POST", `/api/remove/${addressToken()}`), 404);
  });

  test("a link works for 24 hours; an account with the same address is not touched through this form", async () => {
    await run("INSERT INTO users (id, email, name, password_hash, created_at) VALUES ('ford', 'ford@example.test', 'Ford', '!', ?1)", NOW);
    await json(ask("ford@example.test"), 200);
    expect(sent).toHaveLength(0); // an account alone is not an address on the list
    await run("INSERT INTO waitlist (id, email, created_at) VALUES ('a', 'ford@example.test', ?1)", NOW);
    await json(ask("ford@example.test"), 200);
    await run("UPDATE deletion_links SET expires_at = ?1", new Date(Date.now() - 1000).toISOString());
    await json(call("POST", `/api/remove/${addressToken()}`), 404);
    await run("UPDATE deletion_links SET expires_at = ?1", new Date(Date.now() + DELETION_LINK_TTL_MS).toISOString());
    await json(call("POST", `/api/remove/${addressToken()}`), 200);
    expect([await count("waitlist"), await count("users")]).toEqual([0, 1]);
  });
});

describe("the cron", () => {
  test("drops sign-ups for the notification not confirmed within seven days of their last mail, and nothing else", async () => {
    const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
    const wait = (id: string, created: string, mailed: string | null, confirmed: string | null) => run("INSERT INTO waitlist (id, email, created_at, token_sent_at, confirmed_at) VALUES (?1, ?1 || '@example.test', ?2, ?3, ?4)", id, created, mailed, confirmed);
    await wait("old", day(8), day(8), null);
    await wait("old-unsent", day(8), null, null);
    await wait("mailed-again", day(30), day(6), null);
    await wait("fresh", day(1), day(1), null);
    await wait("confirmed", day(90), day(89), day(89));
    expect(await purgeUnconfirmed(base)).toBe(2);
    expect((await env.DB.prepare("SELECT id FROM waitlist ORDER BY id").all<{ id: string }>()).results.map((r) => r.id)).toEqual(["confirmed", "fresh", "mailed-again"]);
  });
  test("drops removal links past their time", async () => {
    await run("INSERT INTO deletion_links (id, email, expires_at, created_at) VALUES ('old', 'a@example.test', ?1, ?1), ('new', 'b@example.test', ?2, ?1)", new Date(Date.now() - 1000).toISOString(), new Date(Date.now() + 1000).toISOString());
    await purgeDeletionLinks(base);
    expect((await env.DB.prepare("SELECT id FROM deletion_links").all()).results).toEqual([{ id: "new" }]);
  });
});
