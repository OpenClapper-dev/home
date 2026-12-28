/**
 * Film data from TMDB (issue #16). Only this Worker calls the API, and only for a signed-in author:
 * a search while a list is edited, and one details request when a film is first added. The details
 * are stored as a snapshot (`films`), so public pages never cause a TMDB request. TMDB's terms allow
 * keeping data for at most 6 months: the cron refreshes snapshots before that. A 429 is passed on
 * as "try again", never retried in a loop. Docs: https://developer.themoviedb.org/docs
 */
import { type CastMember, type Crew, CREW_ROLES, type CrewRole, type Film } from "@openclapper/home-vocab";
import { requireUser } from "./auth.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";

const API = "https://api.themoviedb.org/3";
/** Snapshots older than this are fetched again by the cron: a month of slack under TMDB's 6 months. */
export const REFRESH_AFTER_MS = 150 * 86_400_000;
const REFRESH_PER_RUN = 20;

export interface SearchHit { id: number; title: string; original_title: string | null; year: number | null; poster_path: string | null }
interface Snapshot extends Film { imdb_id: string | null }

/**
 * Local development without a TMDB_TOKEN: a few films to build a list with. Their ids are not TMDB's
 * (they start at 9 000 000) and they have no poster; put a token in .dev.vars for the real search.
 */
const FIXTURE: Snapshot[] = [
  ["The Searchers", 1956, "John Ford", "Winton C. Hoch", 119], ["Once Upon a Time in the West", 1968, "Sergio Leone", "Tonino Delli Colli", 166], ["McCabe & Mrs. Miller", 1971, "Robert Altman", "Vilmos Zsigmond", 121],
  ["The Man Who Shot Liberty Valance", 1962, "John Ford", "William H. Clothier", 123], ["Rio Bravo", 1959, "Howard Hawks", "Russell Harlan", 141], ["The Great Silence", 1968, "Sergio Corbucci", "Silvano Ippoliti", 105],
  ["Johnny Guitar", 1954, "Nicholas Ray", "Harry Stradling", 110], ["Unforgiven", 1992, "Clint Eastwood", "Jack N. Green", 130],
].map(([title, year, director, dp, runtime], i) => ({ id: 9_000_001 + i, title: title as string, original_title: null, year: year as number, directors: [director as string], crew: { director: [director as string], cinematography: [dp as string] }, cast: [], runtime: runtime as number, poster_path: null, imdb_id: null }));

const yearOf = (date: unknown) => (typeof date === "string" && /^\d{4}/.test(date) ? Number(date.slice(0, 4)) : null);
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

/**
 * TMDB hands out two credentials and either works as TMDB_TOKEN: the "API Read Access Token" (long,
 * sent as a bearer token) or the "API Key" (32 hex characters, sent as the api_key parameter).
 */
async function tmdb(env: Env, path: string): Promise<Record<string, unknown>> {
  const token = env.TMDB_TOKEN ?? "";
  const key = /^[0-9a-f]{32}$/i.test(token);
  let res: Response;
  try {
    res = await fetch(`${API}${path}${key ? `${path.includes("?") ? "&" : "?"}api_key=${token}` : ""}`, { headers: { accept: "application/json", ...(key ? {} : { authorization: `Bearer ${token}` }) }, signal: AbortSignal.timeout(10_000) });
  } catch (err) {
    console.error("tmdb unreachable", err);
    throw new HttpError(502, "the film database did not answer; try again");
  }
  if (res.status === 429) throw new HttpError(503, "the film database asks us to slow down; try again in a moment");
  if (res.status === 401) { console.error("tmdb refused the token"); throw new HttpError(503, "the film database refused our key; check TMDB_TOKEN"); }
  if (res.status === 404) throw new HttpError(404, "film not found");
  if (!res.ok) { console.error(`tmdb ${res.status} on ${path.split("?")[0]}`); throw new HttpError(502, "the film database did not answer; try again"); }
  return res.json();
}

/** Without a token: the fixture locally, otherwise search is simply not there. */
function useFixture(ctx: Pick<Ctx, "env" | "local">): boolean {
  if (ctx.env.TMDB_TOKEN) return false;
  if (ctx.local) return true;
  throw new HttpError(503, "film search is not configured");
}

/**
 * What TMDB calls each role the site keeps. TMDB's jobs are fixed names (GET /configuration/jobs),
 * and one role often has several: a film has a "Gaffer" or a "Chief Lighting Technician", a
 * "Costume Design" or a "Costume Designer".
 */
const TMDB_JOBS: Record<CrewRole, string[]> = {
  director: ["Director"], cinematography: ["Director of Photography"], writer: ["Screenplay", "Writer"], music: ["Original Music Composer"], editing: ["Editor"],
  production_design: ["Production Design", "Production Designer"], art_direction: ["Art Direction"], set_decoration: ["Set Decoration"], costume: ["Costume Design", "Costume Designer"],
  makeup_hair: ["Makeup Department Head", "Key Makeup Artist", "Hair Department Head", "Key Hair Stylist"], gaffer: ["Gaffer", "Chief Lighting Technician"], key_grip: ["Key Grip"],
  sound: ["Production Sound Mixer", "Sound Mixer"], sound_design: ["Sound Designer", "Supervising Sound Editor"], producer: ["Producer"], casting: ["Casting", "Casting Director"],
  first_ad: ["First Assistant Director"], vfx: ["Visual Effects Supervisor"], stunts: ["Stunt Coordinator"],
};
/** The cast is kept as far as the leads and the supporting parts: TMDB lists every extra of a big film. */
const CAST_KEPT = 12;
/** At most this many names a role: a big film names a dozen makeup heads across its units. */
const NAMES_PER_ROLE = 6;

/** The crew TMDB names, role by role: each person once, in TMDB's order. A role nobody is named for is left out. */
function crewOf(crew: { job?: string; name?: string }[]): Crew {
  const out: Crew = {};
  for (const role of CREW_ROLES) {
    const names = [...new Set(crew.filter((c) => c.job && c.name && TMDB_JOBS[role].includes(c.job)).map((c) => c.name!))].slice(0, NAMES_PER_ROLE);
    if (names.length) out[role] = names;
  }
  return out;
}

async function fetchFilm(env: Env, id: number): Promise<Snapshot> {
  const m = await tmdb(env, `/movie/${id}?append_to_response=credits`);
  const credits = m.credits as { crew?: { job?: string; name?: string }[]; cast?: { name?: string; character?: string; order?: number }[] } | undefined;
  const crew = credits?.crew ?? [];
  const cast: CastMember[] = (credits?.cast ?? []).filter((c) => c.name).sort((a, b) => (a.order ?? 999) - (b.order ?? 999)).slice(0, CAST_KEPT).map((c) => ({ name: c.name!, character: str(c.character) }));
  const title = str(m.title) ?? str(m.original_title) ?? "Untitled";
  const original = str(m.original_title);
  const named = crewOf(crew);
  return {
    id, title, original_title: original && original !== title ? original : null, year: yearOf(m.release_date),
    directors: crew.filter((c) => c.job === "Director" && c.name).map((c) => c.name!), crew: named, cast, runtime: typeof m.runtime === "number" && m.runtime > 0 ? m.runtime : null,
    poster_path: str(m.poster_path), imdb_id: str(m.imdb_id),
  };
}

const store = (env: Env, f: Snapshot) => env.DB.prepare(
  "INSERT INTO films (id, title, original_title, year, directors, runtime, poster_path, imdb_id, fetched_at, crew, cast) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11) ON CONFLICT(id) DO UPDATE SET title = ?2, original_title = ?3, year = ?4, directors = ?5, runtime = ?6, poster_path = ?7, imdb_id = ?8, fetched_at = ?9, crew = ?10, cast = ?11",
).bind(f.id, f.title, f.original_title, f.year, JSON.stringify(f.directors), f.runtime, f.poster_path, f.imdb_id, new Date().toISOString(), JSON.stringify(f.crew), JSON.stringify(f.cast));

export interface FilmRow { id: number; title: string; original_title: string | null; year: number | null; directors: string; crew: string; cast: string; runtime: number | null; poster_path: string | null }
export const FILM_COLUMNS = "f.id, f.title, f.original_title, f.year, f.directors, f.crew, f.cast, f.runtime, f.poster_path";
export const filmOut = (r: FilmRow): Film => ({ id: r.id, title: r.title, original_title: r.original_title, year: r.year, directors: JSON.parse(r.directors) as string[], crew: JSON.parse(r.crew) as Crew, cast: JSON.parse(r.cast) as CastMember[], runtime: r.runtime, poster_path: r.poster_path });

/** The films among `ids` that have a snapshot, by id. */
export async function filmsById(env: Env, ids: number[]): Promise<Map<number, Film>> {
  const out = new Map<number, Film>();
  if (ids.length === 0) return out;
  const { results } = await env.DB.prepare(`SELECT ${FILM_COLUMNS} FROM films f WHERE f.id IN (SELECT value FROM json_each(?1))`).bind(JSON.stringify(ids)).all<FilmRow>();
  for (const r of results) out.set(r.id, filmOut(r));
  return out;
}

/**
 * The cron: fetch the oldest snapshots again, a few per run, and drop films nothing refers to any
 * more. Without a token nothing is fetched. One failing film does not stop the others.
 */
export async function refreshFilms(env: Env): Promise<{ refreshed: number; removed: number }> {
  const gone = await env.DB.prepare("DELETE FROM films WHERE id NOT IN (SELECT film_id FROM list_items) AND id NOT IN (SELECT film_id FROM article_films) AND id NOT IN (SELECT film_id FROM stills) AND id NOT IN (SELECT film_id FROM film_notes) AND id NOT IN (SELECT film_id FROM user_films)").run();
  let refreshed = 0;
  if (env.TMDB_TOKEN) {
    const { results } = await env.DB.prepare("SELECT id FROM films WHERE fetched_at < ?1 ORDER BY fetched_at LIMIT ?2").bind(new Date(Date.now() - REFRESH_AFTER_MS).toISOString(), REFRESH_PER_RUN).all<{ id: number }>();
    for (const { id } of results) {
      try { await store(env, await fetchFilm(env, id)).run(); refreshed++; } catch (err) { console.warn(`film ${id} not refreshed: ${(err as Error).message}`); }
    }
  }
  return { refreshed, removed: gone.meta.changes ?? 0 };
}

export function registerFilms(router: Router<Ctx>) {
  /** `?q=`: at least two characters. The first page of TMDB's matches, as title, year and poster. */
  router.on("GET", "/api/me/films/search", async (ctx) => {
    await requireUser(ctx);
    const q = (ctx.url.searchParams.get("q") ?? "").trim().slice(0, 100);
    if (q.length < 2) return json({ results: [] });
    if (useFixture(ctx)) {
      const hits = FIXTURE.filter((f) => f.title.toLowerCase().includes(q.toLowerCase()));
      return json({ results: hits.map((f): SearchHit => ({ id: f.id, title: f.title, original_title: null, year: f.year, poster_path: null })), fixture: true });
    }
    const data = await tmdb(ctx.env, `/search/movie?query=${encodeURIComponent(q)}&include_adult=false&page=1`);
    const results = ((data.results as Record<string, unknown>[] | undefined) ?? []).slice(0, 12).map((m): SearchHit => {
      const title = str(m.title) ?? str(m.original_title) ?? "Untitled";
      const original = str(m.original_title);
      return { id: m.id as number, title, original_title: original && original !== title ? original : null, year: yearOf(m.release_date), poster_path: str(m.poster_path) };
    });
    return json({ results });
  });

  /** JSON { id }: the film's snapshot, fetched from TMDB once; a film already stored costs no request. */
  router.on("POST", "/api/me/films", async (ctx) => {
    await requireUser(ctx);
    const b = await readJson<{ id?: unknown }>(ctx.request);
    if (typeof b.id !== "number" || !Number.isInteger(b.id) || b.id < 1) throw new HttpError(400, "id must be a film id");
    const have = (await filmsById(ctx.env, [b.id])).get(b.id);
    if (have) return json({ film: have });
    const snap = useFixture(ctx) ? FIXTURE.find((f) => f.id === b.id) : await fetchFilm(ctx.env, b.id);
    if (!snap) throw new HttpError(404, "film not found");
    await store(ctx.env, snap).run();
    return json({ film: (await filmsById(ctx.env, [b.id])).get(b.id) }, 201);
  });
}
