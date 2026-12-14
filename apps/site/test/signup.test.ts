/**
 * Asking for an account (issue #16): the form behind Turnstile, the double opt-in, the username that
 * stays taken, and the owner's decision in /admin. Admin calls use the local bypass (localhost);
 * siteverify is answered by a stubbed fetch, the mailer by a fake that records what it was asked to send.
 */
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import worker, { type Env } from "../src/index.ts";
import type { Mailer } from "../src/mail.ts";
import { SIGNUP_TOKEN_TTL_MS } from "../src/signup.ts";

const SITE = "https://openclapper.example";
const sent: { to: string; subject: string; text: string }[] = [];
const mailer: Mailer = { async send(m) { sent.push({ to: m.to, subject: m.subject, text: m.text }); return { id: "m" }; } };
const base: Env = { ...env, MAILER: mailer, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", SITE_URL: SITE, MAIL_FROM: "OpenClapper <noreply@openclapper.example>", TURNSTILE_SECRET: "secret", ADMIN_DEV_BYPASS: "true" };
let siteverify: Record<string, unknown> = {};

function call(method: string, path: string, o: { body?: unknown; host?: string; env?: Env } = {}): Promise<Response> {
  return worker.fetch(new Request(`https://${o.host ?? "openclapper.example"}${path}`, { method, headers: o.body === undefined ? {} : { "content-type": "application/json" }, body: o.body === undefined ? undefined : JSON.stringify(o.body), redirect: "manual" }), o.env ?? base);
}
async function json<T = Record<string, any>>(res: Promise<Response>, status: number): Promise<T> {
  const r = await res;
  const text = await r.text();
  expect(r.status, text).toBe(status);
  return JSON.parse(text) as T;
}
const admin = (method: string, path: string, body?: unknown) => call(method, path, { body, host: "localhost:8790" });
const ask = (over: Record<string, unknown> = {}) => ({ email: "ford@example.test", username: "john.ford", motivation: "Lists of Westerns, and why.", background: "industry", turnstile: "tok", ...over });
const linkPath = (i: number) => new URL(sent[i].text.match(/https:\S+/)![0]).pathname;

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
  siteverify = { success: true, action: "signup", hostname: "openclapper.example" };
  await env.DB.batch(["signups", "sessions", "password_links", "users"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

describe("asking for an account", () => {
  test("the form is checked, sits behind the bot check, stores the request unconfirmed and mails a link that confirms once", async () => {
    expect((await json(call("POST", "/api/signup", { body: ask({ username: "x" }) }), 400)).field).toBe("username");
    expect((await json(call("POST", "/api/signup", { body: ask({ background: undefined }) }), 400)).field).toBe("background");
    expect((await json(call("POST", "/api/signup", { body: ask({ motivation: "x".repeat(1001) }) }), 400)).field).toBe("motivation");
    siteverify = { success: true, action: "notify", hostname: "openclapper.example" };
    await json(call("POST", "/api/signup", { body: ask() }), 403);
    siteverify = { success: true, action: "signup", hostname: "openclapper.example" };
    expect((await env.DB.prepare("SELECT count(*) AS n FROM signups").first<{ n: number }>())!.n).toBe(0);

    await json(call("POST", "/api/signup", { body: ask() }), 200);
    expect(sent).toHaveLength(1);
    expect([sent[0].to, sent[0].subject]).toEqual(["ford@example.test", "Confirm your email to ask for an OpenClapper community account"]);
    expect(sent[0].text).toContain("john.ford");
    expect(linkPath(0).startsWith("/api/signup/confirm/")).toBe(true);
    expect(await env.DB.prepare("SELECT username, background, status, confirmed_at FROM signups").first()).toEqual({ username: "john.ford", background: "industry", status: "pending", confirmed_at: null });

    const first = await call("GET", linkPath(0));
    expect([first.status, first.headers.get("location")]).toEqual([303, `${SITE}/join?confirmed=yes`]);
    expect((await call("GET", linkPath(0))).headers.get("location")).toBe(`${SITE}/join?confirmed=already`);
    expect((await call("GET", "/api/signup/confirm/not-a-token")).headers.get("location")).toBe(`${SITE}/join?confirmed=no`);
    // Confirmed and waiting: asking again changes nothing, sends nothing, and says nothing.
    await json(call("POST", "/api/signup", { body: ask({ motivation: "Changed my mind." }) }), 200);
    expect(sent).toHaveLength(1);
    expect((await env.DB.prepare("SELECT motivation FROM signups").first<{ motivation: string }>())!.motivation).toBe("Lists of Westerns, and why.");
  });
  test("an unconfirmed address gets the mail again only after the resend window; an old link is refused; a failed mail answers 502", async () => {
    await json(call("POST", "/api/signup", { body: ask() }), 200);
    await json(call("POST", "/api/signup", { body: ask({ username: "ford56" }) }), 200);
    expect(sent).toHaveLength(1);
    await env.DB.prepare("UPDATE signups SET token_sent_at = ?1").bind(new Date(Date.now() - 3_600_000).toISOString()).run();
    await json(call("POST", "/api/signup", { body: ask({ username: "ford56" }) }), 200);
    expect(sent).toHaveLength(2);
    expect((await env.DB.prepare("SELECT username FROM signups").first<{ username: string }>())!.username).toBe("ford56");
    expect((await call("GET", linkPath(0))).headers.get("location")).toBe(`${SITE}/join?confirmed=no`); // the first link's token was replaced
    await env.DB.prepare("UPDATE signups SET token_sent_at = ?1").bind(new Date(Date.now() - SIGNUP_TOKEN_TTL_MS - 1000).toISOString()).run();
    expect((await call("GET", linkPath(1))).headers.get("location")).toBe(`${SITE}/join?confirmed=no`);
    const broken: Env = { ...base, MAILER: { async send() { throw new Error("quota"); } } };
    await json(call("POST", "/api/signup", { body: ask({ email: "leone@example.test", username: "leone" }), env: broken }), 502);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM signups").first<{ n: number }>())!.n).toBe(2);
  });
  test("a username is taken by a user and by any request that was not rejected, whatever its case", async () => {
    await json(admin("POST", "/admin/api/users", { email: "owner@example.test", name: "Andrea" }), 201);
    expect((await json(call("POST", "/api/signup", { body: ask({ username: "andrea" }) }), 400)).field).toBe("username");
    await json(call("POST", "/api/signup", { body: ask() }), 200);
    expect((await json(call("POST", "/api/signup", { body: ask({ email: "other@example.test", username: "John.Ford" }) }), 400)).field).toBe("username");
    // The owner cannot give a user a name a request holds either.
    expect((await json(admin("POST", "/admin/api/users", { email: "third@example.test", name: "JOHN.FORD" }), 409)).field).toBe("name");
    const { signups } = await json(admin("GET", "/admin/api/signups"), 200);
    await json(admin("PATCH", `/admin/api/signups/${signups[0].id}`, { status: "rejected" }), 200);
    await json(call("POST", "/api/signup", { body: ask({ email: "other@example.test", username: "John.Ford" }) }), 200);
    // The rejected request cannot come back while someone else holds its username; its address asking again says nothing.
    await json(admin("PATCH", `/admin/api/signups/${signups[0].id}`, { status: "pending" }), 409);
    await json(call("POST", "/api/signup", { body: ask({ username: "ford.again" }) }), 200);
    expect(sent).toHaveLength(3); // the owner's account mail, and the two requests' confirmation mails
    // An address that is a user's already answers like a new one, and nothing is stored.
    await json(call("POST", "/api/signup", { body: ask({ email: "OWNER@example.test", username: "newname" }) }), 200);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM signups").first<{ n: number }>())!.n).toBe(2);
  });
});

describe("the owner's decision", () => {
  test("requests are behind Access; only a confirmed one is approved, which makes the user and mails the link to set a password", async () => {
    await json(call("GET", "/admin/api/signups"), 401);
    await json(call("POST", "/api/signup", { body: ask() }), 200);
    const { signups } = await json(admin("GET", "/admin/api/signups"), 200);
    expect(signups).toMatchObject([{ email: "ford@example.test", username: "john.ford", motivation: "Lists of Westerns, and why.", background: "industry", status: "pending", confirmed_at: null }]);
    expect(signups[0].token).toBeUndefined();
    const id = signups[0].id as string;
    await json(admin("POST", `/admin/api/signups/${id}/approve`), 409);
    await call("GET", linkPath(0));
    const made = await json(admin("POST", `/admin/api/signups/${id}/approve`), 201);
    expect(made.user).toMatchObject({ email: "ford@example.test", name: "john.ford", status: "active" });
    expect([made.mailed, made.password]).toEqual([true, undefined]);
    expect([sent[1].to, sent[1].subject]).toEqual(["ford@example.test", "Your OpenClapper community account is approved"]);
    const token = sent[1].text.match(/\/me\/password\/(\S+)/)![1];
    const set = await call("POST", `/api/auth/password-link/${token}`, { body: { password: "a-long-password-of-mine" } });
    expect(set.status).toBe(200);
    await set.text();
    const login = await call("POST", "/api/auth/login", { body: { email: "ford@example.test", password: "a-long-password-of-mine" } });
    expect(login.status).toBe(200);
    await login.text();
    // One row for the request and the user made from it.
    expect((await json(admin("GET", "/admin/api/accounts"), 200)).accounts).toMatchObject([{ email: "ford@example.test", username: "john.ford", origin: "request", state: "active", background: "industry", signup_id: id, user_id: made.user.id }]);
    await json(admin("POST", `/admin/api/signups/${id}/approve`), 409);
    await json(admin("PATCH", `/admin/api/signups/${id}`, { status: "rejected" }), 409);
    await json(admin("PATCH", `/admin/api/signups/${id}`, { status: "nope" }), 400);
    await json(admin("POST", "/admin/api/signups/nobody/approve"), 404);
    await json(admin("PATCH", "/admin/api/signups/nobody", { status: "rejected" }), 404);
    // Removing the request leaves the user.
    await json(admin("DELETE", `/admin/api/signups/${id}`), 200);
    await json(admin("DELETE", `/admin/api/signups/${id}`), 404);
    expect((await json(admin("GET", "/admin/api/users"), 200)).users).toHaveLength(1);
  });
  test("a rejected request can be taken back", async () => {
    await json(call("POST", "/api/signup", { body: ask() }), 200);
    const id = (await json(admin("GET", "/admin/api/signups"), 200)).signups[0].id as string;
    await json(admin("PATCH", `/admin/api/signups/${id}`, { status: "rejected" }), 200);
    expect((await json(admin("GET", "/admin/api/signups"), 200)).signups[0]).toMatchObject({ status: "rejected" });
    await json(admin("PATCH", `/admin/api/signups/${id}`, { status: "pending" }), 200);
    expect((await json(admin("GET", "/admin/api/signups"), 200)).signups[0]).toMatchObject({ status: "pending", decided_at: null });
  });
});
