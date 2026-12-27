/**
 * Film lists, articles and stills (issue #16): the site's users and their sessions, the TMDB proxy
 * and its snapshots, lists, the stills library in R2, articles with their relations, and the public
 * reads. Admin calls use the local bypass (localhost); TMDB is answered by a stubbed fetch; the
 * static page the Worker serves under /list and /article is a fake ASSETS.
 */
import { env } from "cloudflare:workers";
import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from "vitest";
import { COOKIE, LOGIN_LIMITS, LOGIN_WINDOW_MS } from "../src/auth.ts";
import { REFRESH_AFTER_MS, refreshFilms } from "../src/films.ts";
import worker, { type Env } from "../src/index.ts";
import type { Mailer } from "../src/mail.ts";
import { COVER_BYTES } from "../src/lists.ts";
import { PART_BYTES } from "../src/stills.ts";

const SHELL = '<!doctype html><html><head><title>OpenClapper</title><meta property="og:title" content="OpenClapper" /><meta property="og:image" content="https://openclapper.example/icons/social-preview-1200x630.png" /><meta property="og:url" content="" /></head><body></body></html>';
const assets = { fetch: async () => new Response(SHELL, { headers: { "content-type": "text/html; charset=utf-8" } }) } as unknown as Fetcher;
const sent: { to: string; subject: string; text: string }[] = [];
const mailer: Mailer = { async send(m) { sent.push({ to: m.to, subject: m.subject, text: m.text }); return { id: "m" }; } };
/** The token in the password link of the last mail to this address. */
const linkToken = (to: string) => [...sent].reverse().find((m) => m.to === to)!.text.match(/\/me\/password\/(\S+)/)![1];
const base: Env = { ...env, MAILER: mailer, ASSETS: assets, ACCESS_TEAM_DOMAIN: "", ACCESS_AUD: "", SITE_URL: "https://openclapper.example", MAIL_FROM: "x", TURNSTILE_SECRET: "secret", ADMIN_DEV_BYPASS: "true", TMDB_TOKEN: "tmdb-token" };

interface Opts { cookie?: string; body?: unknown; raw?: Uint8Array; host?: string; headers?: Record<string, string>; env?: Env }
function call(method: string, path: string, o: Opts = {}): Promise<Response> {
  const headers = new Headers(o.headers);
  if (o.cookie) headers.set("cookie", `${COOKIE}=${o.cookie}`);
  if (o.body !== undefined) headers.set("content-type", "application/json");
  return worker.fetch(new Request(`https://${o.host ?? "openclapper.example"}${path}`, { method, headers, body: o.raw ?? (o.body === undefined ? undefined : JSON.stringify(o.body)), redirect: "manual" }), o.env ?? base);
}
async function json<T = Record<string, any>>(res: Promise<Response>, status: number): Promise<T> {
  const r = await res;
  const text = await r.text();
  expect(r.status, text).toBe(status);
  return JSON.parse(text) as T;
}
const admin = (method: string, path: string, body?: unknown) => call(method, path, { body, host: "localhost:8790" });

/** A user made by the owner, who set a password through the link in the mail and is signed in by that. */
async function signedIn(email = "andrea@example.test", name = "Andrea") {
  const made = await json(admin("POST", "/admin/api/users", { email, name }), 201);
  expect(made.mailed).toBe(true);
  const password = `a-long-password-for-${name}`;
  const res = await call("POST", `/api/auth/password-link/${linkToken(email)}`, { body: { password } });
  expect(res.status).toBe(200);
  const cookie = res.headers.get("set-cookie")!;
  expect(cookie).toContain("HttpOnly; Secure; SameSite=Lax");
  return { id: made.user.id as string, password, cookie: cookie.match(new RegExp(`${COOKIE}=([^;]+)`))![1] };
}

// ---------- TMDB, stubbed ----------
const tmdbCalls: string[] = [];
let tmdbStatus = 200;
const MOVIES: Record<number, Record<string, unknown>> = {
  3114: { id: 3114, title: "The Searchers", original_title: "The Searchers", release_date: "1956-05-16", runtime: 119, poster_path: "/searchers.jpg", imdb_id: "tt0049730", credits: { cast: [{ name: "Jeffrey Hunter", character: "Martin Pawley", order: 1 }, { name: "John Wayne", character: "Ethan Edwards", order: 0 }], crew: [{ job: "Director", name: "John Ford" }, { job: "Producer", name: "C. V. Whitney" }, { job: "Director of Photography", name: "Winton C. Hoch" }] } },
  335: { id: 335, title: "Once Upon a Time in the West", original_title: "C'era una volta il West", release_date: "1968-12-21", runtime: 166, poster_path: "/west.jpg", imdb_id: "tt0064116", credits: { crew: [{ job: "Director", name: "Sergio Leone" }] } },
};
beforeAll(() => {
  const real = globalThis.fetch;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    if (url.hostname !== "api.themoviedb.org") return real(input, init);
    tmdbCalls.push(`${url.pathname}${url.search}`.replace(/[?&]api_key=[0-9a-f]+/, ""));
    const bearer = new Headers(init?.headers).get("authorization");
    expect(bearer ?? url.searchParams.get("api_key")).toBe(bearer ? "Bearer tmdb-token" : "0123456789abcdef0123456789abcdef");
    if (tmdbStatus !== 200) return new Response("{}", { status: tmdbStatus });
    if (url.pathname === "/3/search/movie") return Response.json({ results: Object.values(MOVIES).filter((m) => (m.title as string).toLowerCase().includes(url.searchParams.get("query")!.toLowerCase())) });
    const movie = MOVIES[Number(url.pathname.split("/").pop())];
    return movie ? Response.json(movie) : new Response("{}", { status: 404 });
  });
});
afterAll(() => { vi.restoreAllMocks(); });
beforeEach(async () => {
  tmdbCalls.length = 0;
  sent.length = 0;
  tmdbStatus = 200;
  await env.DB.batch(["episodes", "projects", "markers", "film_notes", "article_stills", "article_films", "articles", "stills", "list_items", "lists", "films", "sessions", "password_links", "login_failures", "users"].map((t) => env.DB.prepare(`DELETE FROM ${t}`)));
});

const addFilm = (cookie: string, id: number) => json(call("POST", "/api/me/films", { cookie, body: { id } }), 201);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 1, 2, 3, 4, 5]);
async function addStill(cookie: string, film_id: number, caption?: string): Promise<string> {
  const { id } = await json(call("POST", "/api/me/stills", { cookie, body: { film_id, width: 1920, height: 1038, caption } }), 201);
  await json(call("PUT", `/api/me/stills/${id}/full`, { cookie, raw: PNG }), 201);
  await json(call("PUT", `/api/me/stills/${id}/thumb`, { cookie, raw: WEBP }), 201);
  return id;
}

describe("users and sessions", () => {
  test("only the owner creates users; a mailed link sets the password, once; one answer for a wrong password and an unknown email", async () => {
    await json(call("GET", "/admin/api/users"), 401);
    expect((await json(admin("POST", "/admin/api/users", { email: "nope", name: "x" }), 400)).field).toBe("email");
    expect((await json(admin("POST", "/admin/api/users", { email: "a@example.test", name: " " }), 400)).field).toBe("name");
    const me = await signedIn();
    // No password is made or shown: the mail carries a link, which worked once.
    expect([sent[0].to, sent[0].subject]).toEqual(["andrea@example.test", "An account at openclapper.org was made for you"]);
    const used = linkToken("andrea@example.test");
    await json(call("GET", `/api/auth/password-link/${used}`), 404);
    await json(call("POST", `/api/auth/password-link/${used}`, { body: { password: "another-long-password" } }), 404);
    await json(call("POST", "/api/auth/login", { body: { email: "andrea@example.test", password: me.password } }), 200);
    // An account that has no password yet cannot be signed in to, and its link says whom it is for.
    const made = await json(admin("POST", "/admin/api/users", { email: "new@example.test", name: "New" }), 201);
    await json(call("POST", "/api/auth/login", { body: { email: "new@example.test", password: "!" } }), 401);
    expect(await json(call("GET", `/api/auth/password-link/${linkToken("new@example.test")}`), 200)).toEqual({ name: "New", email: "new@example.test" });
    expect((await json(call("POST", `/api/auth/password-link/${linkToken("new@example.test")}`, { body: { password: "short" } }), 400)).field).toBe("password");
    await json(call("GET", "/api/auth/password-link/not-a-token"), 404);
    // A failed mail leaves the account, and says so.
    const broken: Env = { ...base, MAILER: { async send() { throw new Error("quota"); } } };
    expect((await json(call("POST", "/admin/api/users", { body: { email: "late@example.test", name: "Late" }, host: "localhost:8790", env: broken }), 201)).mailed).toBe(false);
    await json(call("POST", `/admin/api/users/${made.user.id}/password`, { host: "localhost:8790", env: broken }), 502);
    expect((await json(admin("GET", "/admin/api/users"), 200)).users.map((u: any) => [u.email, u.password_set]).sort()).toEqual([["andrea@example.test", true], ["late@example.test", false], ["new@example.test", false]]);
    await env.DB.prepare("DELETE FROM users WHERE email != 'andrea@example.test'").run();
    expect((await json(admin("POST", "/admin/api/users", { email: "ANDREA@example.test", name: "Twice" }), 409)).field).toBe("email");
    // A name is one user's alone, whatever its case.
    expect((await json(admin("POST", "/admin/api/users", { email: "second@example.test", name: "andrea" }), 409)).field).toBe("name");
    const wrong = await json(call("POST", "/api/auth/login", { body: { email: "andrea@example.test", password: "wrong-password" } }), 401);
    const unknown = await json(call("POST", "/api/auth/login", { body: { email: "nobody@example.test", password: "wrong-password" } }), 401);
    expect(wrong.error).toBe(unknown.error);
    await json(call("POST", "/api/auth/login", { body: { email: "andrea@example.test" } }), 400);
    expect((await json(call("GET", "/api/me", { cookie: me.cookie }), 200)).user).toEqual({ id: me.id, email: "andrea@example.test", name: "Andrea" });
    await json(call("GET", "/api/me"), 401);
    await json(call("GET", "/api/me", { cookie: "not-a-session" }), 401);
    // Only the hash of the token is stored.
    expect((await env.DB.prepare("SELECT id FROM sessions").first<{ id: string }>())!.id).not.toBe(me.cookie);
    const users = await json(admin("GET", "/admin/api/users"), 200);
    expect(users.users.map((u: any) => [u.email, u.lists, u.password_hash])).toEqual([["andrea@example.test", 0, undefined]]);
  });
  test("changing the password needs the current one and ends the other sessions; signing out ends this one", async () => {
    const me = await signedIn();
    const other = (await call("POST", "/api/auth/login", { body: { email: "andrea@example.test", password: me.password } })).headers.get("set-cookie")!.match(new RegExp(`${COOKIE}=([^;]+)`))![1];
    expect((await json(call("POST", "/api/auth/password", { cookie: me.cookie, body: { current: "nope", next: "a-long-new-password" } }), 400)).field).toBe("current");
    expect((await json(call("POST", "/api/auth/password", { cookie: me.cookie, body: { current: me.password, next: "short" } }), 400)).field).toBe("next");
    await json(call("POST", "/api/auth/password", { body: { current: me.password, next: "a-long-new-password" } }), 401);
    await json(call("POST", "/api/auth/password", { cookie: me.cookie, body: { current: me.password, next: "a-long-new-password" } }), 200);
    await json(call("GET", "/api/me", { cookie: other }), 401);
    await json(call("GET", "/api/me", { cookie: me.cookie }), 200);
    await json(call("POST", "/api/auth/login", { body: { email: "andrea@example.test", password: me.password } }), 401);
    const out = await call("POST", "/api/auth/logout", { cookie: me.cookie });
    expect(out.headers.get("set-cookie")).toContain("Max-Age=0");
    await json(call("GET", "/api/me", { cookie: me.cookie }), 401);
  });
  test("a new password comes through a mailed link, the old one working until then; a link works once and for seven days", async () => {
    const me = await signedIn();
    await json(admin("POST", `/admin/api/users/${me.id}/password`), 200);
    expect(sent[sent.length - 1].subject).toBe("Set a new password for your OpenClapper account");
    await json(admin("POST", "/admin/api/users/nobody/password"), 404);
    await json(call("GET", "/api/me", { cookie: me.cookie }), 200); // nothing ends before the new password is set
    const first = linkToken("andrea@example.test");
    await json(admin("POST", `/admin/api/users/${me.id}/password`), 200);
    await json(call("GET", `/api/auth/password-link/${first}`), 404); // a newer link replaces the one before
    const set = await call("POST", `/api/auth/password-link/${linkToken("andrea@example.test")}`, { body: { password: "the-new-long-password" } });
    const again = set.headers.get("set-cookie")!.match(new RegExp(`${COOKIE}=([^;]+)`))![1];
    await json(call("GET", "/api/me", { cookie: me.cookie }), 401);
    await json(call("POST", "/api/auth/login", { body: { email: "andrea@example.test", password: me.password } }), 401);
    await json(call("GET", "/api/me", { cookie: again }), 200);
    // A link past its seven days sets nothing.
    await json(admin("POST", `/admin/api/users/${me.id}/password`), 200);
    await env.DB.prepare("UPDATE password_links SET expires_at = ?1").bind(new Date(Date.now() - 1000).toISOString()).run();
    await json(call("POST", `/api/auth/password-link/${linkToken("andrea@example.test")}`, { body: { password: "yet-another-long-password" } }), 404);
  });
  test("failed sign-ins are counted per email and per address; past the limit nothing is tried for 15 minutes, and the mailed link still lets the owner in", async () => {
    const me = await signedIn();
    const login = (email: string, password: string, ip?: string) => call("POST", "/api/auth/login", { body: { email, password }, headers: ip ? { "cf-connecting-ip": ip } : {} });
    for (let i = 0; i < LOGIN_LIMITS.email; i++) await json(login("Andrea@example.test", "wrong-password"), 401);
    // Now even the right password is refused, and the answer says for how long.
    const refused = await login("andrea@example.test", me.password);
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(LOGIN_WINDOW_MS / 1000 - 60);
    expect((await refused.json<{ error: string }>()).error).toContain("15 minutes");
    // An unknown email is counted the same way, so the limit tells nobody who has an account.
    for (let i = 0; i < LOGIN_LIMITS.email; i++) await json(login("nobody@example.test", "wrong-password"), 401);
    await json(login("nobody@example.test", "wrong-password"), 429);
    // Neither an email nor an address is stored as it is.
    const keys = (await env.DB.prepare("SELECT DISTINCT key FROM login_failures").all<{ key: string }>()).results.map((r) => r.key);
    expect(keys).toHaveLength(2);
    expect(keys.every((k) => /^e:[0-9a-f]{64}$/.test(k))).toBe(true);
    // After the window the count is over, and a sign-in clears it.
    await env.DB.prepare("UPDATE login_failures SET at = ?1").bind(new Date(Date.now() - LOGIN_WINDOW_MS - 1000).toISOString()).run();
    await json(login("andrea@example.test", me.password), 200);
    await json(login("andrea@example.test", "wrong-password"), 401);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM login_failures").first<{ n: number }>())!.n).toBe(1); // the old rows went with the first new failure
    await json(login("andrea@example.test", me.password), 200);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM login_failures").first<{ n: number }>())!.n).toBe(0);
    // One address trying many emails is stopped too, for every email, while other addresses go on.
    for (let i = 0; i < LOGIN_LIMITS.ip; i++) await json(login(`guess${i}@example.test`, "wrong-password", "203.0.113.7"), 401);
    await json(login("andrea@example.test", me.password, "203.0.113.7"), 429);
    await json(login("andrea@example.test", me.password, "203.0.113.8"), 200);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM login_failures WHERE key LIKE 'i:%' AND length(key) = 66").first<{ n: number }>())!.n).toBe(LOGIN_LIMITS.ip);
    // Locked out, the owner of the address gets in through the mailed link, and the count is gone.
    for (let i = 0; i < LOGIN_LIMITS.email; i++) await json(login("andrea@example.test", "wrong-password"), 401);
    await json(login("andrea@example.test", me.password), 429);
    await json(admin("POST", `/admin/api/users/${me.id}/password`), 200);
    await json(call("POST", `/api/auth/password-link/${linkToken("andrea@example.test")}`, { body: { password: "set-through-the-link" } }), 200);
    await json(login("andrea@example.test", "set-through-the-link"), 200);
  }, 30_000); // some 60 password hashes
  test("a change sent by another site's page is refused", async () => {
    const me = await signedIn();
    await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "x" }, headers: { "sec-fetch-site": "cross-site" } }), 403);
    await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "x" }, headers: { "sec-fetch-site": "same-origin" } }), 201);
  });
});

describe("films", () => {
  test("search is for signed-in users, goes to TMDB once per query and answers title, year and poster", async () => {
    await json(call("GET", "/api/me/films/search?q=searchers"), 401);
    const me = await signedIn();
    expect((await json(call("GET", "/api/me/films/search?q=s", { cookie: me.cookie }), 200)).results).toEqual([]);
    expect(tmdbCalls).toHaveLength(0);
    const r = await json(call("GET", "/api/me/films/search?q=once upon", { cookie: me.cookie }), 200);
    expect(r.results).toEqual([{ id: 335, title: "Once Upon a Time in the West", original_title: "C'era una volta il West", year: 1968, poster_path: "/west.jpg" }]);
    expect(tmdbCalls).toEqual(["/3/search/movie?query=once%20upon&include_adult=false&page=1"]);
  });
  test("a film is fetched once and kept as a snapshot; TMDB's 429 and a missing token are said, not retried", async () => {
    const me = await signedIn();
    const { film } = await addFilm(me.cookie, 3114);
    expect(film).toEqual({ id: 3114, title: "The Searchers", original_title: null, year: 1956, directors: ["John Ford"], crew: { director: ["John Ford"], cinematography: ["Winton C. Hoch"], producer: ["C. V. Whitney"] }, cast: [{ name: "John Wayne", character: "Ethan Edwards" }, { name: "Jeffrey Hunter", character: "Martin Pawley" }], runtime: 119, poster_path: "/searchers.jpg" });
    await json(call("POST", "/api/me/films", { cookie: me.cookie, body: { id: 3114 } }), 200);
    expect(tmdbCalls).toEqual(["/3/movie/3114?append_to_response=credits"]);
    await json(call("POST", "/api/me/films", { cookie: me.cookie, body: { id: 999 } }), 404);
    await json(call("POST", "/api/me/films", { cookie: me.cookie, body: { id: "3114" } }), 400);
    tmdbStatus = 429;
    await json(call("POST", "/api/me/films", { cookie: me.cookie, body: { id: 335 } }), 503);
    expect(tmdbCalls.filter((c) => c.includes("/335"))).toHaveLength(1);
    await json(call("GET", "/api/me/films/search?q=searchers", { cookie: me.cookie, env: { ...base, TMDB_TOKEN: undefined } }), 503);
    // TMDB's short API key works in place of the token; a refused credential is said.
    tmdbStatus = 200;
    expect((await json(call("GET", "/api/me/films/search?q=searchers", { cookie: me.cookie, env: { ...base, TMDB_TOKEN: "0123456789abcdef0123456789abcdef" } }), 200)).results).toHaveLength(1);
    tmdbStatus = 401;
    await json(call("GET", "/api/me/films/search?q=searchers", { cookie: me.cookie }), 503);
  });
  test("locally without a token the search answers from a fixture", async () => {
    const me = await signedIn();
    const local = { cookie: me.cookie, host: "localhost:8790", env: { ...base, TMDB_TOKEN: undefined } };
    const r = await json(call("GET", "/api/me/films/search?q=rio", local), 200);
    expect(r.results.map((f: any) => f.title)).toEqual(["Rio Bravo"]);
    const rio = (await json(call("POST", "/api/me/films", { ...local, body: { id: r.results[0].id } }), 201)).film;
    expect([rio.directors, rio.crew]).toEqual([["Howard Hawks"], { director: ["Howard Hawks"], cinematography: ["Russell Harlan"] }]);
    expect(tmdbCalls).toHaveLength(0);
  });
  test("the cron fetches old snapshots again and drops films nothing refers to", async () => {
    const me = await signedIn();
    await addFilm(me.cookie, 3114);
    await addFilm(me.cookie, 335);
    const { id } = await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "Westerns" } }), 201);
    await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns", items: [{ film_id: 3114 }] } }), 200);
    await env.DB.prepare("UPDATE films SET fetched_at = ?1, title = 'Old title'").bind(new Date(Date.now() - REFRESH_AFTER_MS - 1000).toISOString()).run();
    tmdbCalls.length = 0;
    expect(await refreshFilms(base)).toEqual({ refreshed: 1, removed: 1 });
    expect(tmdbCalls).toEqual(["/3/movie/3114?append_to_response=credits"]);
    expect((await env.DB.prepare("SELECT title FROM films").all()).results).toEqual([{ title: "The Searchers" }]);
    expect(await refreshFilms(base)).toEqual({ refreshed: 0, removed: 0 });
  });
});

describe("lists", () => {
  test("a list is saved whole, in order, with note, rating and tags; a draft is its author's alone until published", async () => {
    const me = await signedIn();
    const stranger = await signedIn("other@example.test", "Other");
    await addFilm(me.cookie, 3114);
    await addFilm(me.cookie, 335);
    expect((await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: {} }), 400)).field).toBe("title");
    await json(call("POST", "/api/me/lists", { body: { title: "x" } }), 401);
    const { id } = await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "Westerns" } }), 201);
    expect((await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns", items: [{ film_id: 3114 }, { film_id: 42 }] } }), 400)).field).toBe("items.1");
    const items = [{ film_id: 335, note: "Twice a year", rating: 10, tags: ["Leone", "widescreen"] }, { film_id: 3114 }];
    const saved = await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns I keep coming back to", intro: "In order.", items } }), 200);
    expect(saved.list).toMatchObject({ id, title: "Westerns I keep coming back to", intro: "In order.", published: false });
    expect(saved.items.map((i: any) => [i.film.id, i.note, i.rating, i.tags])).toEqual([[335, "Twice a year", 10, ["Leone", "widescreen"]], [3114, null, null, []]]);
    expect(await json(call("GET", `/api/me/lists/${id}`, { cookie: me.cookie }), 200)).toEqual(saved);
    expect((await json(call("GET", "/api/me/lists", { cookie: me.cookie }), 200)).lists).toMatchObject([{ id, published: false, films: 2 }]);

    await json(call("GET", `/api/lists/${id}`), 404);
    await json(call("GET", `/api/lists/${id}`, { cookie: stranger.cookie }), 404);
    await json(call("GET", `/api/lists/${id}`, { cookie: me.cookie }), 200);
    await json(call("GET", `/api/me/lists/${id}`, { cookie: stranger.cookie }), 404);
    await json(call("PUT", `/api/me/lists/${id}`, { cookie: stranger.cookie, body: { title: "Mine now" } }), 404);
    await json(call("DELETE", `/api/me/lists/${id}`, { cookie: stranger.cookie }), 404);

    await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns", items, published: true } }), 200);
    const pub = await json(call("GET", `/api/lists/${id}`), 200);
    expect(pub.list).toMatchObject({ title: "Westerns", author: "Andrea", published: true });
    expect(pub.items.map((i: any) => [i.film.title, i.rating, i.commentary])).toEqual([["Once Upon a Time in the West", 10, null], ["The Searchers", null, null]]);
    expect(tmdbCalls.filter((c) => c.startsWith("/3/movie"))).toHaveLength(2); // the public read asked TMDB nothing

    // What is the author's alone: a hidden entry stays on the list for them and is in nothing public; watched and the private note never leave their pages.
    const own = [{ film_id: 335, note: "Twice a year", commentary: " The duel takes eight minutes.\n\nNobody speaks. ", watched: true, private_note: "lend the disc to M." }, { film_id: 3114, active: false, commentary: "Not for readers yet", private_note: "still to watch" }];
    const kept = await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns", items: own, published: true } }), 200);
    expect(kept.items.map((i: any) => [i.film.id, i.active, i.watched, i.private_note])).toEqual([[335, true, true, "lend the disc to M."], [3114, false, false, "still to watch"]]);
    expect((await json(call("GET", "/api/me/lists", { cookie: me.cookie }), 200)).lists).toMatchObject([{ id, films: 2, shown: 1 }]);
    for (const cookie of [undefined, me.cookie]) {
      const seen = await json(call("GET", `/api/lists/${id}`, { cookie }), 200);
      expect(seen.items.map((i: any) => i.film.id)).toEqual([335]);
      expect(Object.keys(seen.items[0]).sort()).toEqual(["commentary", "film", "note", "rating", "tags"]);
      // The commentary is the entry's: public with it, in paragraphs as written; a hidden entry's stays with its author.
      expect(seen.items[0].commentary).toBe("The duel takes eight minutes.\n\nNobody speaks.");
      expect(JSON.stringify(seen)).not.toMatch(/lend the disc|still to watch|Not for readers yet/);
    }
    expect(kept.items[1].commentary).toBe("Not for readers yet");
    // The same film on another list has its own commentary, or none.
    const other = await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "Leone" } }), 201);
    expect((await json(call("PUT", `/api/me/lists/${other.id}`, { cookie: me.cookie, body: { title: "Leone", items: [{ film_id: 335 }] } }), 200)).items[0].commentary).toBeNull();
    expect((await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns", items: [{ film_id: 335, commentary: "x".repeat(6001) }] } }), 400)).field).toBe("items.0.commentary");
    await json(call("DELETE", `/api/me/lists/${other.id}`, { cookie: me.cookie }), 200);

    await json(call("DELETE", `/api/me/lists/${id}`, { cookie: me.cookie }), 200);
    await json(call("GET", `/api/lists/${id}`), 404);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM list_items").first<{ n: number }>())!.n).toBe(0);
    await json(call("GET", "/api/lists/not-an-id"), 404);
  });
});

describe("a list's cover", () => {
  test("one picture, typed by its bytes, replaced under a new address, gone with the list; the shared link shows it; public only while the list is", async () => {
    const me = await signedIn();
    const stranger = await signedIn("other@example.test", "Other");
    const { id } = await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "Westerns" } }), 201);
    await json(call("PUT", `/api/me/lists/${id}/cover`, { raw: PNG }), 401);
    await json(call("PUT", `/api/me/lists/${id}/cover`, { cookie: stranger.cookie, raw: PNG }), 404);
    await json(call("PUT", `/api/me/lists/${id}/cover`, { cookie: me.cookie, raw: new TextEncoder().encode("<svg>") }), 415);
    await json(call("PUT", `/api/me/lists/${id}/cover`, { cookie: me.cookie, raw: new Uint8Array(COVER_BYTES + 1) }), 413);
    const first = await json(call("PUT", `/api/me/lists/${id}/cover`, { cookie: me.cookie, raw: PNG }), 201);
    // A draft's cover is its author's alone, and not kept by the browser.
    await json(call("GET", `/media/covers/${first.cover}`), 404);
    await json(call("GET", `/media/covers/${first.cover}`, { cookie: stranger.cookie }), 404);
    const own = await call("GET", `/media/covers/${first.cover}`, { cookie: me.cookie });
    expect([own.status, own.headers.get("content-type"), own.headers.get("cache-control")]).toEqual([200, "image/png", "private, no-store"]);
    await own.arrayBuffer();
    expect((await json(call("GET", `/api/me/lists/${id}`, { cookie: me.cookie }), 200)).list.cover).toBe(first.cover);
    expect((await json(call("GET", "/api/me/lists", { cookie: me.cookie }), 200)).lists[0].cover).toBe(first.cover);
    // A save of the list leaves the cover alone.
    await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns", published: true } }), 200);
    expect((await json(call("GET", `/api/lists/${id}`), 200)).list.cover).toBe(first.cover);
    const img = await call("GET", `/media/covers/${first.cover}`);
    expect([img.status, img.headers.get("cache-control")]).toEqual([200, "public, max-age=86400"]);
    await img.arrayBuffer();
    expect(await (await call("GET", `/list/${id}`)).text()).toContain(`property="og:image" content="https://openclapper.example/media/covers/${first.cover}"`);
    const second = await json(call("PUT", `/api/me/lists/${id}/cover`, { cookie: me.cookie, raw: WEBP }), 201);
    expect(second.cover).not.toBe(first.cover);
    await json(call("GET", `/media/covers/${first.cover}`), 404);
    await json(call("DELETE", `/api/me/lists/${id}/cover`, { cookie: stranger.cookie }), 404);
    await json(call("DELETE", `/api/me/lists/${id}/cover`, { cookie: me.cookie }), 200);
    await json(call("GET", `/media/covers/${second.cover}`), 404);
    expect((await json(call("GET", `/api/lists/${id}`), 200)).list.cover).toBeNull();
    expect(await (await call("GET", `/list/${id}`)).text()).toContain("/icons/social-preview-1200x630.png");
    const third = await json(call("PUT", `/api/me/lists/${id}/cover`, { cookie: me.cookie, raw: PNG }), 201);
    await (await call("GET", `/media/covers/${third.cover}`)).arrayBuffer();
    // Taken offline, the list's cover is its author's alone again.
    await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns", published: false } }), 200);
    await json(call("GET", `/media/covers/${third.cover}`), 404);
    expect((await call("GET", `/media/covers/${third.cover}`, { cookie: me.cookie })).status).toBe(200);
    await json(call("DELETE", `/api/me/lists/${id}`, { cookie: me.cookie }), 200);
    await json(call("GET", `/media/covers/${third.cover}`), 404);
    await json(call("GET", "/media/covers/not-an-id"), 404);
  });
});

describe("stills", () => {
  test("a still is a row and two images, typed by their bytes, served to its uploader; one in use cannot be deleted", async () => {
    const me = await signedIn();
    const stranger = await signedIn("other@example.test", "Other");
    await addFilm(me.cookie, 3114);
    await json(call("POST", "/api/me/stills", { cookie: me.cookie, body: { film_id: 42, width: 10, height: 10 } }), 400);
    await json(call("POST", "/api/me/stills", { cookie: me.cookie, body: { film_id: 3114, width: 0, height: 10 } }), 400);
    await json(call("POST", "/api/me/stills", { body: { film_id: 3114, width: 10, height: 10 } }), 401);
    const { id } = await json(call("POST", "/api/me/stills", { cookie: me.cookie, body: { film_id: 3114, width: 1920, height: 1038, caption: " The doorway " } }), 201);
    expect((await json(call("GET", "/api/me/stills", { cookie: me.cookie }), 200)).stills).toEqual([]); // not shown until both images arrived
    await json(call("PUT", `/api/me/stills/${id}/full`, { cookie: me.cookie, raw: new TextEncoder().encode("<svg onload=alert(1)>") }), 415);
    await json(call("PUT", `/api/me/stills/${id}/full`, { cookie: me.cookie, raw: new Uint8Array(0) }), 400);
    await json(call("PUT", `/api/me/stills/${id}/thumb`, { cookie: me.cookie, raw: new Uint8Array(PART_BYTES.thumb + 1) }), 413);
    await json(call("PUT", `/api/me/stills/${id}/poster`, { cookie: me.cookie, raw: PNG }), 404);
    await json(call("PUT", `/api/me/stills/${id}/full`, { cookie: stranger.cookie, raw: PNG }), 404);
    await json(call("PUT", `/api/me/stills/${id}/full`, { cookie: me.cookie, raw: PNG }), 201);
    expect((await json(call("PUT", `/api/me/stills/${id}/full`, { cookie: me.cookie, raw: WEBP }), 200)).already).toBe(true);
    await json(call("PUT", `/api/me/stills/${id}/thumb`, { cookie: me.cookie, raw: WEBP }), 201);
    const lib = await json(call("GET", "/api/me/stills", { cookie: me.cookie }), 200);
    expect(lib.stills).toMatchObject([{ id, film_id: 3114, film_title: "The Searchers", width: 1920, height: 1038, bytes: PNG.byteLength, caption: "The doorway", used: 0 }]);
    expect((await json(call("GET", "/api/me/stills", { cookie: stranger.cookie }), 200)).stills).toEqual([]);

    // In no public article: the uploader's alone; anyone else gets the answer of an unknown id.
    await json(call("GET", `/media/stills/${id}/full`), 404);
    await json(call("GET", `/media/stills/${id}/full`, { cookie: stranger.cookie }), 404);
    const img = await call("GET", `/media/stills/${id}/full`, { cookie: me.cookie });
    expect([img.status, img.headers.get("content-type"), img.headers.get("cache-control"), img.headers.get("x-content-type-options")]).toEqual([200, "image/png", "private, no-store", "nosniff"]);
    expect(new Uint8Array(await img.arrayBuffer())).toEqual(PNG);
    const thumb = await call("GET", `/media/stills/${id}/thumb`, { cookie: me.cookie });
    expect(thumb.headers.get("content-type")).toBe("image/webp");
    await thumb.arrayBuffer();
    expect((await call("GET", `/media/stills/${id}/full`, { cookie: me.cookie, headers: { "if-none-match": img.headers.get("etag")! } })).status).toBe(304);
    await json(call("GET", "/media/stills/aaaaaaaaaaaaaaaa/full"), 404);
    await json(call("GET", `/media/stills/${id}/poster`), 404);

    await json(call("PATCH", `/api/me/stills/${id}`, { cookie: me.cookie, body: { caption: "Closing shot" } }), 200);
    // Where in the film: typed as a time, kept as seconds; sending one field leaves the other.
    expect(await json(call("PATCH", `/api/me/stills/${id}`, { cookie: me.cookie, body: { timecode: "1:58:07" } }), 200)).toMatchObject({ caption: "Closing shot", timecode: 7087 });
    expect((await json(call("PATCH", `/api/me/stills/${id}`, { cookie: me.cookie, body: { timecode: "nope" } }), 400)).field).toBe("timecode");
    expect((await json(call("GET", "/api/me/stills", { cookie: me.cookie }), 200)).stills[0]).toMatchObject({ caption: "Closing shot", timecode: 7087 });
    expect(await json(call("PATCH", `/api/me/stills/${id}`, { cookie: me.cookie, body: { timecode: null } }), 200)).toMatchObject({ caption: "Closing shot", timecode: null });
    await json(call("PATCH", `/api/me/stills/${id}`, { cookie: stranger.cookie, body: { caption: "x" } }), 404);
    const article = await json(call("POST", "/api/me/articles", { cookie: me.cookie }), 201);
    await json(call("PUT", `/api/me/articles/${article.id}`, { cookie: me.cookie, body: { body: { blocks: [{ type: "still", id, caption: "" }] } } }), 200);
    await json(call("DELETE", `/api/me/stills/${id}`, { cookie: me.cookie }), 409);
    await json(call("DELETE", `/api/me/articles/${article.id}`, { cookie: me.cookie }), 200);
    await json(call("DELETE", `/api/me/stills/${id}`, { cookie: me.cookie }), 200);
    await json(call("GET", `/media/stills/${id}/full`, { cookie: me.cookie }), 404);
  });
  test("a still is public while a published article embeds it, and stops being so with the article", async () => {
    const me = await signedIn();
    await addFilm(me.cookie, 3114);
    const [shown, later] = [await addStill(me.cookie, 3114), await addStill(me.cookie, 3114)];
    const { id } = await json(call("POST", "/api/me/articles", { cookie: me.cookie }), 201);
    const save = (stills: string[], published?: boolean) => json(call("PUT", `/api/me/articles/${id}`, { cookie: me.cookie, body: { title: "The doorway", published, body: { blocks: stills.map((s) => ({ type: "still", id: s, caption: "" })) } } }), 200);
    const anyone = async (still: string) => { const r = await call("GET", `/media/stills/${still}/thumb`); await r.arrayBuffer(); return [r.status, r.headers.get("cache-control")]; };
    await save([shown]);
    expect(await anyone(shown)).toEqual([404, "no-store"]); // a draft: nobody else
    await save([shown], true);
    expect(await anyone(shown)).toEqual([200, "public, max-age=86400"]);
    expect(await anyone(later)).toEqual([404, "no-store"]); // in the library only
    await save([shown, later], true);
    expect(await anyone(later)).toEqual([200, "public, max-age=86400"]);
    // A draft again, the article's stills are its author's alone again.
    await save([shown, later], false);
    expect(await anyone(shown)).toEqual([404, "no-store"]);
    expect((await call("GET", `/media/stills/${shown}/thumb`, { cookie: me.cookie })).status).toBe(200);
  });
});

describe("articles", () => {
  test("an article names any films, or none, and embeds the author's stills; a draft is its author's alone; it has nothing to do with lists", async () => {
    const me = await signedIn();
    const stranger = await signedIn("other@example.test", "Other");
    await addFilm(me.cookie, 3114);
    await addFilm(me.cookie, 335);
    const list = await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "Westerns" } }), 201);
    await json(call("PUT", `/api/me/lists/${list.id}`, { cookie: me.cookie, body: { title: "Westerns", published: true, items: [{ film_id: 3114 }] } }), 200);
    const still = await addStill(me.cookie, 335, "Harmonica");
    const foreign = await addStill(stranger.cookie, 3114);

    await json(call("POST", "/api/me/articles"), 401);
    const { id } = await json(call("POST", "/api/me/articles", { cookie: me.cookie }), 201);
    const body = { blocks: [{ type: "h1", spans: [{ text: "The doorway" }] }, { type: "p", spans: [{ text: "Twice, " }, { text: "framed", b: true, href: "https://example.org/" }] }, { type: "still", id: still, caption: "Twelve years later" }, { type: "space", size: "l" }, { type: "li", spans: [{ text: "one" }] }] };
    const put = (over: Record<string, unknown>, cookie = me.cookie) => call("PUT", `/api/me/articles/${id}`, { cookie, body: { title: "The doorway, twice", body, films: [3114], ...over } });
    expect((await json(put({ films: [42] }), 400)).field).toBe("films");
    expect((await json(put({ body: { blocks: [{ type: "still", id: foreign, caption: "" }] } }), 400)).field).toBe("body");
    expect((await json(put({ body: { blocks: [{ type: "p", spans: [{ text: "x", href: "javascript:alert(1)" }] }] } }), 400)).field).toBe("body.0");
    await json(put({}, stranger.cookie), 404);
    // A list sent along is not a relation any more: it is ignored.
    const saved = await json(put({ lists: [list.id] }), 200);
    expect(saved.article).toMatchObject({ id, title: "The doorway, twice", published: false, spoilers: false, body });
    expect([saved.films.map((f: any) => f.id), saved.lists]).toEqual([[3114], undefined]);
    expect(await json(call("GET", `/api/me/articles/${id}`, { cookie: me.cookie }), 200)).toEqual(saved);
    expect((await json(call("GET", "/api/me/articles", { cookie: me.cookie }), 200)).articles).toMatchObject([{ id, published: false, films: [{ id: 3114, title: "The Searchers", year: 1956 }], stills: 1 }]);
    expect((await json(call("GET", "/api/me/stills", { cookie: me.cookie }), 200)).stills[0].used).toBe(1);

    // A draft: not readable by others.
    await json(call("GET", `/api/articles/${id}`), 404);
    await json(call("GET", `/api/articles/${id}`, { cookie: me.cookie }), 200);

    // Publishing is the author's own; an article without a title stays a draft.
    expect((await json(put({ published: true, title: " " }), 400)).field).toBe("title");
    await json(call("GET", `/api/articles/${id}`), 404);
    expect((await json(put({ published: true, spoilers: true, films: [3114, 335] }), 200)).article.published).toBe(true);
    const pub = await json(call("GET", `/api/articles/${id}`), 200);
    expect(pub.article).toMatchObject({ title: "The doorway, twice", author: "Andrea", published: true, spoilers: true });
    expect(pub.films.map((f: any) => f.title).sort()).toEqual(["Once Upon a Time in the West", "The Searchers"]);
    expect(pub.lists).toBeUndefined();
    expect(pub.stills[still]).toMatchObject({ id: still, film_id: 335, film_title: "Once Upon a Time in the West", width: 1920, caption: "Harmonica" });
    expect(pub.stills[still].user_id).toBeUndefined();
    // The list's page knows nothing of the article, whatever film they share.
    const onList = await json(call("GET", `/api/lists/${list.id}`), 200);
    expect([Object.keys(onList).sort(), Object.keys(onList.items[0]).sort()]).toEqual([["items", "list"], ["commentary", "film", "note", "rating", "tags"]]);

    // A draft again: gone for everyone but its author.
    await json(put({ published: false }), 200);
    await json(call("GET", `/api/articles/${id}`), 404);

    await json(call("DELETE", `/api/me/articles/${id}`, { cookie: stranger.cookie }), 404);
    await json(call("DELETE", `/api/me/articles/${id}`, { cookie: me.cookie }), 200);
    await json(call("GET", `/api/articles/${id}`, { cookie: me.cookie }), 404);
    expect((await env.DB.prepare("SELECT (SELECT count(*) FROM article_stills) + (SELECT count(*) FROM article_films) AS n").first<{ n: number }>())!.n).toBe(0);
  });
});

describe("notes", () => {
  test("one set of notes per film; a marker is stored at once with its time and filled in later; all of it is the author's alone", async () => {
    const me = await signedIn();
    const stranger = await signedIn("other@example.test", "Other");
    await addFilm(me.cookie, 335);
    await addFilm(me.cookie, 3114);
    await json(call("POST", "/api/me/notes", { body: { film_id: 335 } }), 401);
    expect((await json(call("POST", "/api/me/notes", { cookie: me.cookie, body: { film_id: 42 } }), 400)).field).toBe("film_id");
    const { id } = await json(call("POST", "/api/me/notes", { cookie: me.cookie, body: { film_id: 335 } }), 201);
    // The same film again leads to the same notes; another author has their own.
    expect(await json(call("POST", "/api/me/notes", { cookie: me.cookie, body: { film_id: 335 } }), 200)).toEqual({ id });
    const theirs = await json(call("POST", "/api/me/notes", { cookie: stranger.cookie, body: { film_id: 335 } }), 201);
    expect(theirs.id).not.toBe(id);

    const mark = (at: unknown, cookie = me.cookie) => call("POST", `/api/me/notes/${id}/markers`, { cookie, body: { at } });
    expect((await json(mark(null), 400)).field).toBe("at");
    expect((await json(mark(-3), 400)).field).toBe("at");
    await json(mark(10, stranger.cookie), 404);
    await json(call("POST", `/api/me/notes/${id}/markers`, { body: { at: 10 } }), 401);
    const late = (await json(mark(2910), 201)).marker;
    expect(late).toEqual({ id: late.id, at: 2910, title: null, text: null, still: false, still_id: null });
    const early = (await json(mark("4:12"), 201)).marker;
    expect(early.at).toBe(252);

    // Filled in later, one thing at a time; what is not sent stays.
    const patch = (marker: string, body: unknown, cookie = me.cookie) => call("PATCH", `/api/me/notes/${id}/markers/${marker}`, { cookie, body });
    expect((await json(patch(early.id, { title: " The fly " }), 200)).marker).toMatchObject({ at: 252, title: "The fly", text: null, still: false });
    expect((await json(patch(early.id, { text: "Sound only.", still: true }), 200)).marker).toMatchObject({ title: "The fly", text: "Sound only.", still: true });
    expect((await json(patch(early.id, { at: "4:20" }), 200)).marker).toMatchObject({ at: 260, title: "The fly" });
    expect((await json(patch(early.id, { title: "x".repeat(161) }), 400)).field).toBe("title");
    expect((await json(patch(early.id, { at: "nope" }), 400)).field).toBe("at");
    await json(patch(early.id, { title: "Mine" }, stranger.cookie), 404);
    await json(patch("aaaaaaaaaaaa", { title: "x" }), 404);
    await json(call("PATCH", `/api/me/notes/${theirs.id}/markers/${early.id}`, { cookie: stranger.cookie, body: { title: "x" } }), 404); // a marker of other notes

    // The still uploaded for a marker: the author's own, of this film.
    const still = await addStill(me.cookie, 335);
    const otherFilm = await addStill(me.cookie, 3114);
    const foreign = await addStill(stranger.cookie, 335);
    expect((await json(patch(early.id, { still_id: otherFilm }), 400)).field).toBe("still_id");
    expect((await json(patch(early.id, { still_id: foreign }), 400)).field).toBe("still_id");
    expect((await json(patch(early.id, { still_id: still }), 200)).marker.still_id).toBe(still);

    const got = await json(call("GET", `/api/me/notes/${id}`, { cookie: me.cookie }), 200);
    expect(got.notes).toMatchObject({ id, film: { id: 335, title: "Once Upon a Time in the West" } });
    expect(got.markers.map((m: any) => [m.at, m.title, m.still, m.still_id])).toEqual([[260, "The fly", true, still], [2910, null, false, null]]); // in the film's order
    await json(call("GET", `/api/me/notes/${id}`, { cookie: stranger.cookie }), 404);
    await json(call("GET", `/api/me/notes/${id}`), 401);
    expect((await json(call("GET", "/api/me/notes", { cookie: me.cookie }), 200)).notes).toMatchObject([{ id, film: { id: 335, title: "Once Upon a Time in the West", year: 1968 }, markers: 2, stills_due: 0 }]);
    await json(patch(late.id, { still: true }), 200);
    expect((await json(call("GET", "/api/me/notes", { cookie: me.cookie }), 200)).notes[0].stills_due).toBe(1);

    // Deleting the still leaves the marker, without it; deleting a marker leaves its still.
    await json(call("DELETE", `/api/me/stills/${still}`, { cookie: me.cookie }), 200);
    expect((await json(call("GET", `/api/me/notes/${id}`, { cookie: me.cookie }), 200)).markers[0]).toMatchObject({ title: "The fly", still_id: null });
    await json(patch(late.id, { still_id: (await addStill(me.cookie, 335)) }), 200);
    await json(call("DELETE", `/api/me/notes/${id}/markers/${late.id}`, { cookie: stranger.cookie }), 404);
    await json(call("DELETE", `/api/me/notes/${id}/markers/${late.id}`, { cookie: me.cookie }), 200);
    await json(call("DELETE", `/api/me/notes/${id}/markers/${late.id}`, { cookie: me.cookie }), 404);
    expect((await json(call("GET", "/api/me/stills", { cookie: me.cookie }), 200)).stills.filter((x: any) => x.film_id === 335)).toHaveLength(1);

    // A film with notes is kept by the cron, whatever else refers to it.
    await refreshFilms(base);
    await json(call("GET", `/api/me/notes/${id}`, { cookie: me.cookie }), 200);
    await json(call("DELETE", `/api/me/notes/${id}`, { cookie: stranger.cookie }), 404);
    await json(call("DELETE", `/api/me/notes/${id}`, { cookie: me.cookie }), 200);
    await json(call("GET", `/api/me/notes/${id}`, { cookie: me.cookie }), 404);
    expect((await env.DB.prepare("SELECT count(*) AS n FROM markers").first<{ n: number }>())!.n).toBe(0);
    expect((await json(call("GET", "/api/me/notes", { cookie: stranger.cookie }), 200)).notes).toHaveLength(1);
  });
});

describe("projects", () => {
  test("a project has a name, a description, a thumbnail and episodes in order, each with a film on YouTube; a draft is its author's alone", async () => {
    const me = await signedIn();
    const stranger = await signedIn("other@example.test", "Other");
    await json(call("POST", "/api/me/projects", { body: { name: "Ruinenlust" } }), 401);
    expect((await json(call("POST", "/api/me/projects", { cookie: me.cookie, body: { name: " " } }), 400)).field).toBe("name");
    const { id } = await json(call("POST", "/api/me/projects", { cookie: me.cookie, body: { name: "Ruinenlust" } }), 201);

    // Episodes are made one by one, so each has an id at once.
    await json(call("POST", `/api/me/projects/${id}/episodes`, { cookie: stranger.cookie }), 404);
    const a = (await json(call("POST", `/api/me/projects/${id}/episodes`, { cookie: me.cookie }), 201)).episode;
    const b = (await json(call("POST", `/api/me/projects/${id}/episodes`, { cookie: me.cookie }), 201)).episode;
    const c = (await json(call("POST", `/api/me/projects/${id}/episodes`, { cookie: me.cookie }), 201)).episode;
    expect([a.name, b.name, c.name, a.youtube, a.thumb]).toEqual(["Episode 1", "Episode 2", "Episode 3", null, null]);

    const put = (body: Record<string, unknown>, cookie = me.cookie) => call("PUT", `/api/me/projects/${id}`, { cookie, body: { name: "Ruinenlust", ...body } });
    const eps = [{ id: b.id, name: "Brickworks", youtube: "https://youtu.be/dQw4w9WgXcQ?si=x" }, { id: a.id, name: " The spa hotel ", description: " Closed in 1994. ", youtube: "https://www.youtube.com/watch?v=aqz-KE-bpKQ" }, { id: c.id, name: "Depot" }];
    expect((await json(put({ episodes: [{ ...eps[0], youtube: "https://vimeo.com/1" }] }), 400)).field).toBe("episodes.0.youtube");
    expect((await json(put({ episodes: [{ id: "aaaaaaaaaaaa", name: "Not mine" }] }), 400)).field).toBe("episodes.0");
    expect((await json(put({ episodes: [{ ...eps[0], name: "" }] }), 400)).field).toBe("episodes.0.name");
    await json(put({ episodes: eps }, stranger.cookie), 404);
    const saved = await json(put({ description: " Places people have left. ", episodes: eps }), 200);
    expect(saved.project).toMatchObject({ id, name: "Ruinenlust", description: "Places people have left.", thumb: null, published: false });
    // The order is the order sent; what is stored of a film is its id, whatever address was pasted.
    expect(saved.episodes).toEqual([
      { id: b.id, name: "Brickworks", description: null, thumb: null, youtube: "dQw4w9WgXcQ" },
      { id: a.id, name: "The spa hotel", description: "Closed in 1994.", thumb: null, youtube: "aqz-KE-bpKQ" },
      { id: c.id, name: "Depot", description: null, thumb: null, youtube: null },
    ]);
    expect(await json(call("GET", `/api/me/projects/${id}`, { cookie: me.cookie }), 200)).toEqual(saved);
    await json(call("GET", `/api/me/projects/${id}`, { cookie: stranger.cookie }), 404);
    expect((await json(call("GET", "/api/me/projects", { cookie: me.cookie }), 200)).projects).toMatchObject([{ id, name: "Ruinenlust", published: false, episodes: 3 }]);
    expect((await json(call("GET", "/api/me/projects", { cookie: stranger.cookie }), 200)).projects).toEqual([]);

    // Thumbnails: stored at once, typed by their bytes, the author's alone while the project is a draft.
    const thumbOf = `/api/me/projects/${id}/thumb`, epThumb = `/api/me/projects/${id}/episodes/${a.id}/thumb`;
    await json(call("PUT", thumbOf, { cookie: me.cookie, raw: new TextEncoder().encode("<svg onload=alert(1)>") }), 415);
    await json(call("PUT", thumbOf, { cookie: me.cookie, raw: new Uint8Array(COVER_BYTES + 1) }), 413);
    await json(call("PUT", thumbOf, { cookie: stranger.cookie, raw: PNG }), 404);
    await json(call("PUT", `/api/me/projects/${id}/episodes/aaaaaaaaaaaa/thumb`, { cookie: me.cookie, raw: PNG }), 404);
    const first = (await json(call("PUT", thumbOf, { cookie: me.cookie, raw: PNG }), 201)).thumb;
    const second = (await json(call("PUT", thumbOf, { cookie: me.cookie, raw: WEBP }), 201)).thumb;
    expect(second).not.toBe(first);
    const ep = (await json(call("PUT", epThumb, { cookie: me.cookie, raw: PNG }), 201)).thumb;
    const media = async (thumb: string, cookie?: string) => { const r = await call("GET", `/media/covers/${thumb}`, { cookie }); await r.arrayBuffer(); return [r.status, r.headers.get("cache-control")]; };
    expect(await media(first, me.cookie)).toEqual([404, "no-store"]); // replaced: its address is gone
    expect(await media(second)).toEqual([404, "no-store"]);
    expect(await media(ep)).toEqual([404, "no-store"]);
    expect(await media(ep, stranger.cookie)).toEqual([404, "no-store"]);
    expect(await media(ep, me.cookie)).toEqual([200, "private, no-store"]);

    // A draft: its author's alone, the page too.
    await json(call("GET", `/api/projects/${id}`), 404);
    await json(call("GET", `/api/projects/${id}`, { cookie: me.cookie }), 200);
    expect((await call("GET", `/project/${id}`)).status).toBe(404);
    await json(put({ description: "Places people have left.", published: true, episodes: eps }), 200);
    const pub = await json(call("GET", `/api/projects/${id}`), 200);
    expect(pub.project).toMatchObject({ name: "Ruinenlust", description: "Places people have left.", thumb: second, author: "Andrea", published: true });
    expect(pub.episodes.map((e: any) => [e.name, e.youtube, e.thumb])).toEqual([["Brickworks", "dQw4w9WgXcQ", null], ["The spa hotel", "aqz-KE-bpKQ", ep], ["Depot", null, null]]);
    expect(await media(second)).toEqual([200, "public, max-age=86400"]);
    expect(await media(ep)).toEqual([200, "public, max-age=86400"]);
    const page = await call("GET", `/project/${id}`);
    const html = await page.text();
    expect(page.status).toBe(200);
    expect(html).toContain("<title>Ruinenlust · OpenClapper</title>");
    expect(html).toContain(`content="https://openclapper.example/media/covers/${second}"`);
    expect((await call("GET", "/project/aaaaaaaaaaaa")).status).toBe(404);

    // An episode left out of a save is deleted, with its thumbnail; a thumbnail can be taken away by itself.
    await json(put({ published: true, episodes: [eps[0], eps[2]] }), 200);
    expect((await json(call("GET", `/api/projects/${id}`), 200)).episodes.map((e: any) => e.name)).toEqual(["Brickworks", "Depot"]);
    expect(await media(ep, me.cookie)).toEqual([404, "no-store"]);
    expect(await env.MEDIA.head(`covers/${ep}`)).toBeNull();
    const again = (await json(call("PUT", `/api/me/projects/${id}/episodes/${c.id}/thumb`, { cookie: me.cookie, raw: PNG }), 201)).thumb;
    await json(call("DELETE", `/api/me/projects/${id}/episodes/${c.id}/thumb`, { cookie: stranger.cookie }), 404);
    await json(call("DELETE", `/api/me/projects/${id}/episodes/${c.id}/thumb`, { cookie: me.cookie }), 200);
    expect(await env.MEDIA.head(`covers/${again}`)).toBeNull();
    await json(call("DELETE", thumbOf, { cookie: stranger.cookie }), 404);
    await json(call("DELETE", thumbOf, { cookie: me.cookie }), 200);
    expect((await json(call("GET", `/api/projects/${id}`), 200)).project.thumb).toBeNull();

    // Deleting the project takes its episodes and pictures along.
    const last = (await json(call("PUT", thumbOf, { cookie: me.cookie, raw: PNG }), 201)).thumb;
    await json(call("DELETE", `/api/me/projects/${id}`, { cookie: stranger.cookie }), 404);
    await json(call("DELETE", `/api/me/projects/${id}`, { cookie: me.cookie }), 200);
    await json(call("GET", `/api/projects/${id}`, { cookie: me.cookie }), 404);
    expect(await env.MEDIA.head(`covers/${last}`)).toBeNull();
    expect((await env.DB.prepare("SELECT count(*) AS n FROM episodes").first<{ n: number }>())!.n).toBe(0);
  });
});

describe("the author's pages", () => {
  test("one page under every /me/... address, signed in or not (the page asks for the sign-in)", async () => {
    for (const path of ["/me", "/me/", "/me/lists", "/me/articles/abcdefgh2345", "/me/stills", "/me/notes/abcdefgh2345", "/me/projects/abcdefgh2345"]) {
      const res = await call("GET", path);
      expect([path, res.status, (await res.text()).includes("<title>OpenClapper</title>")]).toEqual([path, 200, true]);
    }
    await json(call("POST", "/me/lists"), 404);
  });
});

describe("the public pages", () => {
  test("a list and an article are served as the page with their title; an unknown id or someone else's draft is a 404", async () => {
    const me = await signedIn();
    const { id } = await json(call("POST", "/api/me/lists", { cookie: me.cookie, body: { title: "Westerns <3" } }), 201);
    expect((await call("GET", `/list/${id}`)).status).toBe(404);
    expect((await call("GET", `/list/${id}`, { cookie: me.cookie })).status).toBe(200);
    await json(call("PUT", `/api/me/lists/${id}`, { cookie: me.cookie, body: { title: "Westerns <3", published: true } }), 200);
    const page = await call("GET", `/list/${id}`);
    const html = await page.text();
    expect([page.status, page.headers.get("content-type")]).toEqual([200, "text/html; charset=utf-8"]);
    expect(html).toContain("<title>Westerns &lt;3 · OpenClapper</title>");
    expect(html).toContain(`content="https://openclapper.example/list/${id}"`);
    const missing = await call("GET", "/list/aaaaaaaaaaaa");
    expect([missing.status, await missing.text()]).toEqual([404, expect.stringContaining("<title>Not found · OpenClapper</title>")]);

    const article = await json(call("POST", "/api/me/articles", { cookie: me.cookie }), 201);
    expect((await call("GET", `/article/${article.id}`)).status).toBe(404);
    await json(call("PUT", `/api/me/articles/${article.id}`, { cookie: me.cookie, body: { title: "The doorway" } }), 200);
    expect((await call("GET", `/article/${article.id}`)).status).toBe(404); // a draft
    await json(call("PUT", `/api/me/articles/${article.id}`, { cookie: me.cookie, body: { title: "The doorway", published: true } }), 200);
    expect(await (await call("GET", `/article/${article.id}`)).text()).toContain("<title>The doorway · OpenClapper</title>");
  });
});
