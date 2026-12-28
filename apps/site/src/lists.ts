/**
 * Film lists (issue #16): the author's side under /api/me/lists and the public read of one list.
 * A list is saved whole (title, introduction, the films in order with note or commentary, rating and tags), so
 * the page's Save is one request and the stored order is exactly what was sent. A list's cover
 * picture is separate: one image in R2 under a new random id every time, changed at once.
 *
 * Whether a film is watched, how often, and its rating are the film's for its user, not an entry's
 * (#50, the table user_films): a save of any list writes them, and every list reads them. One list
 * per user is of the kind "watched": always there, its name fixed, never deleted, and every film
 * the user has watched is put on it.
 *
 * A list has one or more named orders (#60, the table list_orders). The main order is the one
 * list_items.position holds, so everything that reads a list reads it; the others are the author's.
 */
import { type Commentary, commentaryFromText, commentaryStills, FIRST_ORDER, FIRST_ORDER_ID, type ListOrder, orderFilms, parseList, SHORT_ID, WATCHED_TITLE } from "@openclapper/home-vocab";
import { currentUser, requireUser, shortId } from "./auth.ts";
import { FILM_COLUMNS, filmOut, filmsById, type FilmRow } from "./films.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import { assertBodySize, sniffImageType } from "./images.ts";
import type { Ctx, Env } from "./index.ts";
import { serveMedia, stillsOut } from "./stills.ts";
import { checked, FieldError } from "./validate.ts";

/** The page sends a cover at most 1920 px wide; the limit leaves room above that. */
export const COVER_BYTES = 2 * 1024 * 1024;
export const coverKey = (id: string) => `covers/${id}`;

interface ListRow { id: string; user_id: string; title: string; intro: string | null; cover: string | null; published_at: string | null; created_at: string; updated_at: string; kind: string | null }
interface ItemRow extends FilmRow { note: string | null; commentary: string | null; commentary_doc: string | null; rating: number | null; tags: string; active: number; seen: number | null; private_note: string | null }

/**
 * A cover picture from a request's body into R2, under a new random id (so its address changes with
 * the picture and caches never show a stale one): JPEG, PNG or WebP by its bytes. Answers the id.
 * Also the thumbnails of projects and episodes (projects.ts).
 */
export async function putCover(ctx: Pick<Ctx, "env" | "request">, meta: Record<string, string>): Promise<string> {
  assertBodySize(ctx.request, COVER_BYTES);
  const bytes = new Uint8Array(await ctx.request.arrayBuffer());
  if (bytes.byteLength === 0) throw new HttpError(400, "the image is empty");
  if (bytes.byteLength > COVER_BYTES) throw new HttpError(413, `the image is larger than ${COVER_BYTES / 1024 / 1024} MB`);
  const type = sniffImageType(bytes.subarray(0, 16));
  if (!type) throw new HttpError(415, "the image must be a JPEG, PNG or WebP");
  const cover = shortId(16);
  await ctx.env.MEDIA.put(coverKey(cover), bytes, { httpMetadata: { contentType: type }, customMetadata: meta });
  return cover;
}

const listRow = (env: Env, id: string) => (SHORT_ID.test(id) ? env.DB.prepare("SELECT id, user_id, title, intro, cover, published_at, created_at, updated_at, kind FROM lists WHERE id = ?1").bind(id).first<ListRow>() : null);

async function ownList(ctx: Ctx, id: string): Promise<ListRow> {
  const user = await requireUser(ctx);
  const row = await listRow(ctx.env, id);
  if (!row || row.user_id !== user.id) throw new HttpError(404, "list not found");
  return row;
}

/**
 * The list of the kind "watched" of a user, made the first time it is asked for: no user is without
 * one, whenever they were made. The unique index (user, kind) keeps a second one out.
 */
export async function watchedList(env: Env, userId: string): Promise<string> {
  const find = () => env.DB.prepare("SELECT id FROM lists WHERE user_id = ?1 AND kind = 'watched'").bind(userId).first<{ id: string }>();
  const have = await find();
  if (have) return have.id;
  const now = new Date().toISOString();
  await env.DB.prepare("INSERT OR IGNORE INTO lists (id, user_id, title, kind, created_at, updated_at) VALUES (?1, ?2, ?3, 'watched', ?4, ?4)").bind(shortId(), userId, WATCHED_TITLE, now).run();
  const id = (await find())!.id;
  await env.DB.batch([putWatched(env, userId, id)]);
  return id;
}

/** Every film the user has watched that is not on their "watched" list goes to its end, on the public list like any new entry. */
const putWatched = (env: Env, userId: string, listId: string) => env.DB.prepare(
  "INSERT INTO list_items (list_id, film_id, position, tags, active) SELECT ?2, u.film_id, (SELECT coalesce(max(position), -1) FROM list_items WHERE list_id = ?2) + row_number() OVER (ORDER BY u.updated_at, u.film_id), '[]', 1 FROM user_films u WHERE u.user_id = ?1 AND u.seen > 0 AND NOT EXISTS (SELECT 1 FROM list_items x WHERE x.list_id = ?2 AND x.film_id = u.film_id)",
).bind(userId, listId);

/** Every entry of a list, as its author has it. Watched, how often, and the rating are the film's for the list's user. */
async function itemsOf(env: Env, id: string) {
  const { results } = await env.DB.prepare(`SELECT ${FILM_COLUMNS}, i.note, i.commentary, i.commentary_doc, u.rating, i.tags, i.active, u.seen, i.private_note FROM list_items i JOIN films f ON f.id = i.film_id JOIN lists l ON l.id = i.list_id LEFT JOIN user_films u ON u.user_id = l.user_id AND u.film_id = i.film_id WHERE i.list_id = ?1 ORDER BY i.position`).bind(id).all<ItemRow>();
  // A commentary from before #51 is plain text: read as one text section until its list is saved again.
  return results.map((r) => ({ film: filmOut(r), note: r.note, commentary: r.commentary_doc ? (JSON.parse(r.commentary_doc) as Commentary) : r.commentary ? commentaryFromText(r.commentary) : null, rating: r.rating, tags: JSON.parse(r.tags) as string[], active: r.active === 1, watched: (r.seen ?? 0) > 0, seen: r.seen ?? 0, private_note: r.private_note }));
}
/**
 * The entries readers get: the ones on the public list, without what the author keeps for themselves, and the stills
 * their commentaries show. Also what the author's own "View" of a draft shows.
 */
async function publicItems(env: Env, id: string) {
  const items = (await itemsOf(env, id)).filter((i) => i.active).map(({ film, note, commentary, rating, tags }) => ({ film, note, commentary, rating, tags }));
  return { items, stills: await stillsOut(env, [...new Set(items.flatMap((i) => commentaryStills(i.commentary)))]) };
}

/**
 * The orders of a list (#60), for films given in the main order. A list without a stored order has one, its main
 * order. The main order is the entries' own; every other is made to fit the films the list has now, so a film that
 * came by another way (the list "Watched" fills itself) is at its end.
 */
async function ordersOf(env: Env, id: string, films: number[]): Promise<ListOrder[]> {
  const { results } = await env.DB.prepare("SELECT id, name, main, films FROM list_orders WHERE list_id = ?1 ORDER BY position").bind(id).all<{ id: string; name: string; main: number; films: string }>();
  if (results.length === 0) return [{ id: FIRST_ORDER_ID, name: FIRST_ORDER, main: true, films }];
  return results.map((r) => ({ id: r.id, name: r.name, main: r.main === 1, films: r.main === 1 ? films : orderFilms(JSON.parse(r.films) as number[], films) }));
}

const editable = async (env: Env, row: ListRow) => {
  const items = await itemsOf(env, row.id);
  return { list: { id: row.id, title: row.title, intro: row.intro, cover: row.cover, published: row.published_at !== null, updated_at: row.updated_at, kind: row.kind }, items, orders: await ordersOf(env, row.id, items.map((i) => i.film.id)) };
};

export function registerLists(router: Router<Ctx>) {
  router.on("GET", "/api/me/lists", async (ctx) => {
    const user = await requireUser(ctx);
    await watchedList(ctx.env, user.id);
    const { results } = await ctx.env.DB.prepare(
      "SELECT l.id, l.title, l.cover, l.published_at, l.updated_at, l.kind, (SELECT count(*) FROM list_items i WHERE i.list_id = l.id) AS films, (SELECT count(*) FROM list_items i WHERE i.list_id = l.id AND i.active = 1) AS shown FROM lists l WHERE l.user_id = ?1 ORDER BY l.kind IS NULL, l.updated_at DESC",
    ).bind(user.id).all<{ kind: string | null; id: string; title: string; cover: string | null; published_at: string | null; updated_at: string; films: number; shown: number }>();
    return json({ lists: results.map((r) => ({ id: r.id, title: r.title, cover: r.cover, published: r.published_at !== null, updated_at: r.updated_at, films: r.films, shown: r.shown, kind: r.kind })) });
  });

  /** A new draft: JSON { title }. */
  router.on("POST", "/api/me/lists", async (ctx) => {
    const user = await requireUser(ctx);
    const body = await readJson<unknown>(ctx.request);
    const l = checked(() => parseList(body));
    const id = shortId();
    const now = new Date().toISOString();
    await ctx.env.DB.prepare("INSERT INTO lists (id, user_id, title, intro, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)").bind(id, user.id, l.title, l.intro, now).run();
    return json({ id }, 201);
  });

  router.on("GET", "/api/me/lists/:id", async (ctx, { id }) => json(await editable(ctx.env, await ownList(ctx, id))));

  /**
   * What the user has on films whatever the list: `?films=1,2,3` answers `{ facts: { "<id>": { seen, rating } } }`,
   * only for films there is something on. The editor asks before it adds a film, so the entry starts with what is known.
   */
  router.on("GET", "/api/me/facts", async (ctx) => {
    const user = await requireUser(ctx);
    const ids = (new URL(ctx.request.url).searchParams.get("films") ?? "").split(",").map(Number).filter((n) => Number.isInteger(n) && n > 0).slice(0, 2000);
    const { results } = await ctx.env.DB.prepare("SELECT film_id, seen, rating FROM user_films WHERE user_id = ?1 AND film_id IN (SELECT value FROM json_each(?2))").bind(user.id, JSON.stringify(ids)).all<{ film_id: number; seen: number; rating: number | null }>();
    return json({ facts: Object.fromEntries(results.map((r) => [r.film_id, { seen: r.seen, rating: r.rating }])) });
  });

  /**
   * The whole list as the editor holds it. Every film must have a snapshot (POST /api/me/films adds one). With
   * `orders`, the entries are stored in the main one and the orders replace the ones there were; without, the
   * entries are stored as they come and the other orders stay.
   */
  router.on("PUT", "/api/me/lists/:id", async (ctx, { id }) => {
    const row = await ownList(ctx, id);
    const body = await readJson<unknown>(ctx.request);
    const l = checked(() => parseList(body));
    const known = await filmsById(ctx.env, l.items.map((i) => i.film_id));
    const missing = l.items.findIndex((i) => !known.has(i.film_id));
    if (missing !== -1) throw new FieldError(`items.${missing}`, "unknown film");
    const shown = l.items.flatMap((it) => commentaryStills(it.commentary).map((still) => ({ film_id: it.film_id, still })));
    const mine = await stillsOut(ctx.env, [...new Set(shown.map((x) => x.still))], row.user_id);
    const foreign = l.items.findIndex((it) => commentaryStills(it.commentary).some((still) => !mine[still]));
    if (foreign !== -1) throw new FieldError(`items.${foreign}.commentary`, "the commentary shows a still that is not in your library");
    const main = l.orders?.find((o) => o.main)?.films ?? l.items.map((i) => i.film_id);
    const place = new Map(main.map((film, i) => [film, i]));
    const now = new Date().toISOString();
    const watched = row.kind === "watched" ? id : await watchedList(ctx.env, row.user_id);
    const db = ctx.env.DB;
    await db.batch([
      db.prepare("UPDATE lists SET title = ?2, intro = ?3, published_at = ?4, updated_at = ?5 WHERE id = ?1").bind(id, row.kind === "watched" ? WATCHED_TITLE : l.title, l.intro, l.published ? row.published_at ?? now : null, now),
      // Taking a film off "watched" says it was not watched: otherwise it would be put back at once.
      ...(row.kind === "watched" ? [db.prepare(`UPDATE user_films SET seen = 0, updated_at = ?3 WHERE user_id = ?1 AND seen > 0 AND film_id IN (SELECT film_id FROM list_items WHERE list_id = ?2) AND film_id NOT IN (SELECT value FROM json_each(?4))`).bind(row.user_id, id, now, JSON.stringify(l.items.map((i) => i.film_id)))] : []),
      db.prepare("DELETE FROM list_items WHERE list_id = ?1").bind(id),
      ...l.items.map((it) => db.prepare("INSERT INTO list_items (list_id, film_id, position, note, tags, active, private_note, commentary_doc) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(id, it.film_id, place.get(it.film_id)!, it.note, JSON.stringify(it.tags), it.active ? 1 : 0, it.private_note, it.commentary ? JSON.stringify(it.commentary) : null)),
      ...(l.orders ? [db.prepare("DELETE FROM list_orders WHERE list_id = ?1").bind(id), ...l.orders.map((o, i) => db.prepare("INSERT INTO list_orders (list_id, id, name, position, main, films) VALUES (?1, ?2, ?3, ?4, ?5, ?6)").bind(id, o.id, o.name, i, o.main ? 1 : 0, JSON.stringify(o.films)))] : []),
      db.prepare("DELETE FROM commentary_stills WHERE list_id = ?1").bind(id),
      ...shown.map((x) => db.prepare("INSERT INTO commentary_stills (list_id, film_id, still_id) VALUES (?1, ?2, ?3)").bind(id, x.film_id, x.still)),
      // The film's own facts. A count that is not said (an import, an older page) is once at least for "watched", none otherwise.
      ...l.items.map((it) => db.prepare("INSERT INTO user_films (user_id, film_id, seen, rating, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT (user_id, film_id) DO UPDATE SET rating = excluded.rating, updated_at = excluded.updated_at, seen = CASE WHEN ?6 = 1 THEN excluded.seen WHEN ?3 > 0 THEN max(user_films.seen, 1) ELSE 0 END").bind(row.user_id, it.film_id, it.seen ?? (it.watched ? 1 : 0), it.rating, now, it.seen === null ? 0 : 1)),
      putWatched(ctx.env, row.user_id, watched),
    ]);
    return json(await editable(ctx.env, (await listRow(ctx.env, id))!));
  });

  /** The items go explicitly: D1 does not run ON DELETE CASCADE everywhere (admin.ts). */
  router.on("DELETE", "/api/me/lists/:id", async (ctx, { id }) => {
    const row = await ownList(ctx, id);
    if (row.kind === "watched") throw new HttpError(409, "this list is always there and cannot be deleted");
    if (row.cover) await ctx.env.MEDIA.delete(coverKey(row.cover));
    await ctx.env.DB.batch([
      ctx.env.DB.prepare("DELETE FROM commentary_stills WHERE list_id = ?1").bind(id),
      ctx.env.DB.prepare("DELETE FROM list_orders WHERE list_id = ?1").bind(id),
      ctx.env.DB.prepare("DELETE FROM list_items WHERE list_id = ?1").bind(id),
      ctx.env.DB.prepare("DELETE FROM lists WHERE id = ?1").bind(id),
    ]);
    return json({ ok: true });
  });

  /**
   * The list's cover picture: the body is the image (JPEG, PNG or WebP by its bytes). It replaces the
   * one before, under a new id, so the old address stops and caches never show a stale picture.
   */
  router.on("PUT", "/api/me/lists/:id/cover", async (ctx, { id }) => {
    const row = await ownList(ctx, id);
    const cover = await putCover(ctx, { list_id: id });
    await ctx.env.DB.prepare("UPDATE lists SET cover = ?2, updated_at = ?3 WHERE id = ?1").bind(id, cover, new Date().toISOString()).run();
    if (row.cover) await ctx.env.MEDIA.delete(coverKey(row.cover));
    return json({ cover }, 201);
  });

  router.on("DELETE", "/api/me/lists/:id/cover", async (ctx, { id }) => {
    const row = await ownList(ctx, id);
    if (row.cover) await ctx.env.MEDIA.delete(coverKey(row.cover));
    await ctx.env.DB.prepare("UPDATE lists SET cover = NULL, updated_at = ?2 WHERE id = ?1").bind(id, new Date().toISOString()).run();
    return json({ ok: true });
  });

  /**
   * A cover picture (issue #19): for everyone while what it belongs to is published, otherwise for
   * its author alone. It is a list's cover, the thumbnail of a project or of an episode (#36), or a
   * picture of an episode's galleries (#52).
   */
  router.on("GET", "/media/covers/:id", async (ctx, { id }) => {
    if (!SHORT_ID.test(id)) throw new HttpError(404, "not found");
    const row = await ctx.env.DB.prepare("SELECT user_id, published_at FROM lists WHERE cover = ?1 UNION ALL SELECT user_id, published_at FROM projects WHERE thumb = ?1 UNION ALL SELECT p.user_id, p.published_at FROM episodes e JOIN projects p ON p.id = e.project_id WHERE e.thumb = ?1 UNION ALL SELECT p.user_id, p.published_at FROM episode_pictures x JOIN episodes e ON e.id = x.episode_id JOIN projects p ON p.id = e.project_id WHERE x.id = ?1 LIMIT 1").bind(id).first<{ user_id: string; published_at: string | null }>();
    if (!row) throw new HttpError(404, "not found");
    if (row.published_at !== null) return serveMedia(ctx, coverKey(id), "public");
    if ((await currentUser(ctx))?.id !== row.user_id) throw new HttpError(404, "not found");
    return serveMedia(ctx, coverKey(id), "private");
  });

  /**
   * A published list, for everyone; a draft only for its author (the editor's "View"). Only the
   * entries on the public list, and nothing the author keeps for themselves.
   */
  router.on("GET", "/api/lists/:id", async (ctx, { id }) => {
    const row = await listRow(ctx.env, id);
    const user = row && row.published_at === null ? await currentUser(ctx) : null;
    if (!row || (row.published_at === null && user?.id !== row.user_id)) throw new HttpError(404, "list not found");
    const [{ items, stills }, author] = await Promise.all([
      publicItems(ctx.env, id),
      ctx.env.DB.prepare("SELECT name FROM users WHERE id = ?1").bind(row.user_id).first<{ name: string }>(),
    ]);
    return json({
      list: { id: row.id, title: row.title, intro: row.intro, cover: row.cover, author: author?.name ?? "", published: row.published_at !== null, published_at: row.published_at, updated_at: row.updated_at },
      items, stills,
    });
  });
}
