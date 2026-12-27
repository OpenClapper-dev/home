/**
 * Notes on a film while it runs (#35): one set of notes per author and film, holding markers. A
 * marker is stored the moment it is set, with the clock's time and nothing else; its title, its
 * description, whether a still is wanted and the still itself come later, each change on its own
 * (PATCH), so a row saves as it is typed. The clock is the page's (packages/vocab, notes.ts): the
 * Worker only gets the time a marker was set at. Nothing here is public.
 */
import { NOTE_LIMITS, parseMarkerAt, parseMarkerPatch, SHORT_ID } from "@openclapper/home-vocab";
import { requireUser, shortId } from "./auth.ts";
import { filmsById } from "./films.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { checked, FieldError } from "./validate.ts";

interface NotesRow { id: string; user_id: string; film_id: number; created_at: string; updated_at: string }
interface MarkerRow { id: string; notes_id: string; at: number; title: string | null; text: string | null; want_still: number; still_id: string | null }

const markerOut = (m: MarkerRow) => ({ id: m.id, at: m.at, title: m.title, text: m.text, still: m.want_still === 1, still_id: m.still_id });

async function ownNotes(ctx: Ctx, id: string): Promise<NotesRow> {
  const user = await requireUser(ctx);
  const row = SHORT_ID.test(id) ? await ctx.env.DB.prepare("SELECT * FROM film_notes WHERE id = ?1").bind(id).first<NotesRow>() : null;
  if (!row || row.user_id !== user.id) throw new HttpError(404, "notes not found");
  return row;
}

const markerRow = (env: Env, notesId: string, id: string) => (SHORT_ID.test(id) ? env.DB.prepare("SELECT id, notes_id, at, title, text, want_still, still_id FROM markers WHERE id = ?1 AND notes_id = ?2").bind(id, notesId).first<MarkerRow>() : null);
/** The notes were worked on: they come first in the author's list. */
const touched = (env: Env, id: string, now: string) => env.DB.prepare("UPDATE film_notes SET updated_at = ?2 WHERE id = ?1").bind(id, now);

export function registerNotes(router: Router<Ctx>) {
  /** Every film the author has notes on, last worked on first. */
  router.on("GET", "/api/me/notes", async (ctx) => {
    const user = await requireUser(ctx);
    const { results } = await ctx.env.DB.prepare(
      "SELECT n.id, n.updated_at, f.id AS film_id, f.title, f.year, f.poster_path, (SELECT count(*) FROM markers m WHERE m.notes_id = n.id) AS markers, (SELECT count(*) FROM markers m WHERE m.notes_id = n.id AND m.want_still = 1 AND m.still_id IS NULL) AS stills_due FROM film_notes n JOIN films f ON f.id = n.film_id WHERE n.user_id = ?1 ORDER BY n.updated_at DESC",
    ).bind(user.id).all<{ id: string; updated_at: string; film_id: number; title: string; year: number | null; poster_path: string | null; markers: number; stills_due: number }>();
    return json({ notes: results.map((r) => ({ id: r.id, updated_at: r.updated_at, film: { id: r.film_id, title: r.title, year: r.year, poster_path: r.poster_path }, markers: r.markers, stills_due: r.stills_due })) });
  });

  /** JSON { film_id }: the notes on that film, made when there are none yet. The film needs a snapshot (POST /api/me/films). */
  router.on("POST", "/api/me/notes", async (ctx) => {
    const user = await requireUser(ctx);
    const b = await readJson<{ film_id?: unknown }>(ctx.request);
    if (typeof b.film_id !== "number" || !(await filmsById(ctx.env, [b.film_id])).has(b.film_id)) throw new FieldError("film_id", "unknown film");
    const have = await ctx.env.DB.prepare("SELECT id FROM film_notes WHERE user_id = ?1 AND film_id = ?2").bind(user.id, b.film_id).first<{ id: string }>();
    if (have) return json({ id: have.id });
    const id = shortId();
    const now = new Date().toISOString();
    await ctx.env.DB.prepare("INSERT INTO film_notes (id, user_id, film_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)").bind(id, user.id, b.film_id, now).run();
    return json({ id }, 201);
  });

  /** The film and its markers, in the film's order. */
  router.on("GET", "/api/me/notes/:id", async (ctx, { id }) => {
    const row = await ownNotes(ctx, id);
    const [film, markers] = await Promise.all([
      filmsById(ctx.env, [row.film_id]),
      ctx.env.DB.prepare("SELECT id, notes_id, at, title, text, want_still, still_id FROM markers WHERE notes_id = ?1 ORDER BY at, created_at").bind(id).all<MarkerRow>(),
    ]);
    return json({ notes: { id: row.id, film: film.get(row.film_id)!, updated_at: row.updated_at }, markers: markers.results.map(markerOut) });
  });

  /** The markers go explicitly (D1 does not run ON DELETE CASCADE everywhere, admin.ts); their stills stay in the library. */
  router.on("DELETE", "/api/me/notes/:id", async (ctx, { id }) => {
    await ownNotes(ctx, id);
    await ctx.env.DB.batch([ctx.env.DB.prepare("DELETE FROM markers WHERE notes_id = ?1").bind(id), ctx.env.DB.prepare("DELETE FROM film_notes WHERE id = ?1").bind(id)]);
    return json({ ok: true });
  });

  /** JSON { at }: a marker at that time (seconds, or `1:23:45`), empty otherwise. This is the button pressed while the film runs: it does nothing else. */
  router.on("POST", "/api/me/notes/:id/markers", async (ctx, { id }) => {
    await ownNotes(ctx, id);
    const b = await readJson<{ at?: unknown }>(ctx.request);
    const at = checked(() => parseMarkerAt(b.at));
    const n = await ctx.env.DB.prepare("SELECT count(*) AS n FROM markers WHERE notes_id = ?1").bind(id).first<{ n: number }>();
    if (n!.n >= NOTE_LIMITS.markers) throw new HttpError(409, `at most ${NOTE_LIMITS.markers} markers on a film`);
    const marker: MarkerRow = { id: shortId(), notes_id: id, at, title: null, text: null, want_still: 0, still_id: null };
    const now = new Date().toISOString();
    await ctx.env.DB.batch([
      ctx.env.DB.prepare("INSERT INTO markers (id, notes_id, at, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)").bind(marker.id, id, at, now),
      touched(ctx.env, id, now),
    ]);
    return json({ marker: markerOut(marker) }, 201);
  });

  /**
   * JSON { at?, title?, text?, still?, still_id? }: what is sent is changed. A still linked to a
   * marker is the author's own and of this film; `null` lets go of it (the still stays in the library).
   */
  router.on("PATCH", "/api/me/notes/:id/markers/:marker", async (ctx, { id, marker }) => {
    const notes = await ownNotes(ctx, id);
    const row = await markerRow(ctx.env, id, marker);
    if (!row) throw new HttpError(404, "marker not found");
    const body = await readJson<unknown>(ctx.request);
    const p = checked(() => parseMarkerPatch(body));
    if (p.still_id) {
      const still = await ctx.env.DB.prepare("SELECT 1 FROM stills WHERE id = ?1 AND user_id = ?2 AND film_id = ?3").bind(p.still_id, notes.user_id, notes.film_id).first();
      if (!still) throw new FieldError("still_id", "this still is not in your library for this film");
    }
    const next: MarkerRow = { ...row, at: p.at ?? row.at, title: p.title === undefined ? row.title : p.title, text: p.text === undefined ? row.text : p.text, want_still: p.still === undefined ? row.want_still : p.still ? 1 : 0, still_id: p.still_id === undefined ? row.still_id : p.still_id };
    const now = new Date().toISOString();
    await ctx.env.DB.batch([
      ctx.env.DB.prepare("UPDATE markers SET at = ?2, title = ?3, text = ?4, want_still = ?5, still_id = ?6, updated_at = ?7 WHERE id = ?1").bind(marker, next.at, next.title, next.text, next.want_still, next.still_id, now),
      touched(ctx.env, id, now),
    ]);
    return json({ marker: markerOut(next) });
  });

  /** The marker goes; a still uploaded for it stays in the library. */
  router.on("DELETE", "/api/me/notes/:id/markers/:marker", async (ctx, { id, marker }) => {
    await ownNotes(ctx, id);
    if (!(await markerRow(ctx.env, id, marker))) throw new HttpError(404, "marker not found");
    await ctx.env.DB.prepare("DELETE FROM markers WHERE id = ?1").bind(marker).run();
    return json({ ok: true });
  });
}
