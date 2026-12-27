#!/usr/bin/env node
// A real list for local development: 108 westerns with their TMDB ids (scripts/seed/westerns.json),
// so the public list page, its filters and its crew and cast have something representative to show.
// Local only: it talks to the Worker of `make dev` and writes to the local D1, never to a deployment.
//
//   node scripts/seed-list.mjs                    the list under a user of its own (seed@example.test)
//   SEED_USER=<email> node scripts/seed-list.mjs  under an existing local user, to edit it signed in
//
// It goes through the site's own routes, so every film is fetched from TMDB and stored as the site
// stores it (TMDB_TOKEN in apps/site/.dev.vars; without one the Worker only knows its sample films
// and the seed stops). Run again, it brings the same list back to what the file says.
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const WORKER = "http://localhost:8790";
const seed = JSON.parse(readFileSync(join(root, "scripts/seed/westerns.json"), "utf8"));
const email = process.env.SEED_USER || "seed@example.test";
const fail = (text) => { console.error(`seed-list: ${text}`); process.exit(1); };

const sql = (command) => execFileSync("pnpm", ["-C", "apps/site", "exec", "wrangler", "d1", "execute", "DB", "--local", "--command", command], { cwd: root, stdio: "pipe" });
async function call(method, path, body, cookie) {
  let res;
  try { res = await fetch(`${WORKER}${path}`, { method, headers: { accept: "application/json", ...(body ? { "content-type": "application/json" } : {}), ...(cookie ? { cookie } : {}) }, body: body ? JSON.stringify(body) : undefined }); } catch { fail(`no Worker on ${WORKER}: start it with \`make dev\``); }
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(`${method} ${path}: ${res.status} ${data?.error ?? ""}`);
  return data;
}

// The user: the one named, or the seed's own, made through the admin route (open locally: ADMIN_DEV_BYPASS).
const find = async () => (await call("GET", "/admin/api/users")).users.find((u) => u.email === email);
let user = await find();
if (!user && process.env.SEED_USER) fail(`no local user ${email}`);
// The seed's own user gets a password that is good for a local database only; it is said at the end.
const SEED_PASSWORD = "seed-local-password";
let made = false;
if (!user) { await call("POST", "/admin/api/users", { email, name: "Seed", password: SEED_PASSWORD }); user = await find(); made = true; }

// A session for the length of the seed, put into the local database directly: only its hash is stored, as the Worker does.
const token = randomBytes(32).toString("base64url"), session = createHash("sha256").update(token).digest("hex"), now = Date.now();
sql(`INSERT INTO sessions (id, user_id, expires_at, created_at) VALUES ('${session}', '${user.id}', '${new Date(now + 900_000).toISOString()}', '${new Date(now).toISOString()}')`);
const cookie = `openclapper_home_session=${token}`;
try {
  let stored = 0;
  for (const f of seed.films) {
    try { await call("POST", "/api/me/films", { id: f.tmdb }, cookie); stored++; } catch (err) { fail(`${f.title} (${f.year}) could not be stored: ${err.message}`); }
    if (stored % 20 === 0) console.log(`seed-list: ${stored} of ${seed.films.length} films`);
  }
  const mine = (await call("GET", "/api/me/lists", undefined, cookie)).lists.find((l) => l.title === seed.title);
  const id = mine?.id ?? (await call("POST", "/api/me/lists", { title: seed.title }, cookie)).id;
  await call("PUT", `/api/me/lists/${id}`, { title: seed.title, intro: seed.intro, published: true, items: seed.films.map((f) => ({ film_id: f.tmdb, note: null, rating: null, tags: [f.library ? "library" : "recommended"] })) }, cookie);
  console.log(`seed-list: ${seed.films.length} films on "${seed.title}" by ${user.name}: http://localhost:5180/list/${id}`);
  if (made) console.log(`seed-list: sign in at http://localhost:5180/me as ${email} with the password ${SEED_PASSWORD}`);
} finally {
  sql(`DELETE FROM sessions WHERE id = '${session}'`);
}
