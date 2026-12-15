/**
 * Film lists (issue #16): the author's side under /api/me/lists and the public read of one list.
 * A list is saved whole (title, introduction, the films in order with note, rating and tags), so
 * the page's Save is one request and the stored order is exactly what was sent. A list's cover
 * picture is separate: one image in R2 under a new random id every time, changed at once.
 */
import { parseList, SHORT_ID } from "@openclapper/home-vocab";
import { currentUser, requireUser, shortId } from "./auth.ts";
import { FILM_COLUMNS, filmOut, filmsById, type FilmRow } from "./films.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import { assertBodySize, sniffImageType } from "./images.ts";
import type { Ctx, Env } from "./index.ts";
import { serveMedia } from "./stills.ts";
import { checked, FieldError } from "./validate.ts";

/** The page sends a cover at most 1920 px wide; the limit leaves room above that. */
export const COVER_BYTES = 2 * 1024 * 1024;
export const coverKey = (id: string) => `covers/${id}`;

interface ListRow { id: string; user_id: string; title: string; intro: string | null; cover: string | null; published_at: string | null; created_at: string; updated_at: string }
interface ItemRow extends FilmRow { note: string | null; rating: number | null; tags: string; active: number; watched: number; private_note: string | null }

const listRow = (env: Env, id: string) => (SHORT_ID.test(id) ? env.DB.prepare("SELECT id, user_id, title, intro, cover, published_at, created_at, updated_at FROM lists WHERE id = ?1").bind(id).first<ListRow>() : null);

async function ownList(ctx: Ctx, id: string): Promise<ListRow> {
  const user = await requireUser(ctx);
  const row = await listRow(ctx.env, id);
  if (!row || row.user_id !== user.id) throw new HttpError(404, "list not found");
  return row;
}

/** Every entry of a list, as its author has it. */
async function itemsOf(env: Env, id: string) {
  const { results } = await env.DB.prepare(`SELECT ${FILM_COLUMNS}, i.note, i.rating, i.tags, i.active, i.watched, i.private_note FROM list_items i JOIN films f ON f.id = i.film_id WHERE i.list_id = ?1 ORDER BY i.position`).bind(id).all<ItemRow>();
  return results.map((r) => ({ film: filmOut(r), note: r.note, rating: r.rating, tags: JSON.parse(r.tags) as string[], active: r.active === 1, watched: r.watched === 1, private_note: r.private_note }));
}
/** The entries readers get: the ones on the public list, without what the author keeps for themselves. Also what the author's own "View" of a draft shows. */
const publicItems = async (env: Env, id: string) => (await itemsOf(env, id)).filter((i) => i.active).map(({ film, note, rating, tags }) => ({ film, note, rating, tags }));

const editable = async (env: Env, row: ListRow) => ({ list: { id: row.id, title: row.title, intro: row.intro, cover: row.cover, published: row.published_at !== null, updated_at: row.updated_at }, items: await itemsOf(env, row.id) });

export function registerLists(router: Router<Ctx>) {
  router.on("GET", "/api/me/lists", async (ctx) => {
    const user = await requireUser(ctx);
    const { results } = await ctx.env.DB.prepare(
      "SELECT l.id, l.title, l.cover, l.published_at, l.updated_at, (SELECT count(*) FROM list_items i WHERE i.list_id = l.id) AS films, (SELECT count(*) FROM list_items i WHERE i.list_id = l.id AND i.active = 1) AS shown, (SELECT count(*) FROM article_lists a WHERE a.list_id = l.id) AS articles FROM lists l WHERE l.user_id = ?1 ORDER BY l.updated_at DESC",
    ).bind(user.id).all<{ id: string; title: string; cover: string | null; published_at: string | null; updated_at: string; films: number; shown: number; articles: number }>();
    return json({ lists: results.map((r) => ({ id: r.id, title: r.title, cover: r.cover, published: r.published_at !== null, updated_at: r.updated_at, films: r.films, shown: r.shown, articles: r.articles })) });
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

  /** The whole list as the editor holds it. Every film must have a snapshot (POST /api/me/films adds one). */
  router.on("PUT", "/api/me/lists/:id", async (ctx, { id }) => {
    const row = await ownList(ctx, id);
    const body = await readJson<unknown>(ctx.request);
    const l = checked(() => parseList(body));
    const known = await filmsById(ctx.env, l.items.map((i) => i.film_id));
    const missing = l.items.findIndex((i) => !known.has(i.film_id));
    if (missing !== -1) throw new FieldError(`items.${missing}`, "unknown film");
    const now = new Date().toISOString();
    await ctx.env.DB.batch([
      ctx.env.DB.prepare("UPDATE lists SET title = ?2, intro = ?3, published_at = ?4, updated_at = ?5 WHERE id = ?1").bind(id, l.title, l.intro, l.published ? row.published_at ?? now : null, now),
      ctx.env.DB.prepare("DELETE FROM list_items WHERE list_id = ?1").bind(id),
      ...l.items.map((it, i) => ctx.env.DB.prepare("INSERT INTO list_items (list_id, film_id, position, note, rating, tags, active, watched, private_note) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9)").bind(id, it.film_id, i, it.note, it.rating, JSON.stringify(it.tags), it.active ? 1 : 0, it.watched ? 1 : 0, it.private_note)),
    ]);
    return json(await editable(ctx.env, (await listRow(ctx.env, id))!));
  });

  /** The items and the relations go explicitly: D1 does not run ON DELETE CASCADE everywhere (admin.ts). */
  router.on("DELETE", "/api/me/lists/:id", async (ctx, { id }) => {
    const row = await ownList(ctx, id);
    if (row.cover) await ctx.env.MEDIA.delete(coverKey(row.cover));
    await ctx.env.DB.batch([
      ctx.env.DB.prepare("DELETE FROM list_items WHERE list_id = ?1").bind(id),
      ctx.env.DB.prepare("DELETE FROM article_lists WHERE list_id = ?1").bind(id),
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
    assertBodySize(ctx.request, COVER_BYTES);
    const bytes = new Uint8Array(await ctx.request.arrayBuffer());
    if (bytes.byteLength === 0) throw new HttpError(400, "the image is empty");
    if (bytes.byteLength > COVER_BYTES) throw new HttpError(413, `the image is larger than ${COVER_BYTES / 1024 / 1024} MB`);
    const type = sniffImageType(bytes.subarray(0, 16));
    if (!type) throw new HttpError(415, "the image must be a JPEG, PNG or WebP");
    const cover = shortId(16);
    await ctx.env.MEDIA.put(coverKey(cover), bytes, { httpMetadata: { contentType: type }, customMetadata: { list_id: id } });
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

  /** A cover picture (issue #19): for everyone while its list is published, otherwise for the list's author alone. */
  router.on("GET", "/media/covers/:id", async (ctx, { id }) => {
    if (!SHORT_ID.test(id)) throw new HttpError(404, "not found");
    const row = await ctx.env.DB.prepare("SELECT user_id, published_at FROM lists WHERE cover = ?1").bind(id).first<{ user_id: string; published_at: string | null }>();
    if (!row) throw new HttpError(404, "not found");
    if (row.published_at !== null) return serveMedia(ctx, coverKey(id), "public");
    if ((await currentUser(ctx))?.id !== row.user_id) throw new HttpError(404, "not found");
    return serveMedia(ctx, coverKey(id), "private");
  });

  /**
   * A published list, for everyone; a draft only for its author (the editor's "View"). Only the
   * entries on the public list, and nothing the author keeps for themselves. Under each
   * film: the author's published articles related to both this list and that film. Articles related
   * to the list but to none of its films are listed once, for the list.
   */
  router.on("GET", "/api/lists/:id", async (ctx, { id }) => {
    const row = await listRow(ctx.env, id);
    const user = row && row.published_at === null ? await currentUser(ctx) : null;
    if (!row || (row.published_at === null && user?.id !== row.user_id)) throw new HttpError(404, "list not found");
    const [items, author, related] = await Promise.all([
      publicItems(ctx.env, id),
      ctx.env.DB.prepare("SELECT name FROM users WHERE id = ?1").bind(row.user_id).first<{ name: string }>(),
      ctx.env.DB.prepare(
        "SELECT a.id, a.live_title AS title, a.live_spoilers AS spoilers, (SELECT json_group_array(film_id) FROM article_films af WHERE af.article_id = a.id) AS films FROM articles a JOIN article_lists al ON al.article_id = a.id WHERE al.list_id = ?1 AND a.published_at IS NOT NULL AND a.live_body IS NOT NULL ORDER BY a.published_at",
      ).bind(id).all<{ id: string; title: string; spoilers: number; films: string }>(),
    ]);
    const onList = new Set(items.map((i) => i.film.id));
    const articles = related.results.map((a) => ({ id: a.id, title: a.title, spoilers: a.spoilers === 1, films: JSON.parse(a.films) as number[] }));
    const ref = ({ id, title, spoilers }: (typeof articles)[number]) => ({ id, title, spoilers });
    return json({
      list: { id: row.id, title: row.title, intro: row.intro, cover: row.cover, author: author?.name ?? "", published: row.published_at !== null, published_at: row.published_at, updated_at: row.updated_at },
      items: items.map((i) => ({ ...i, articles: articles.filter((a) => a.films.includes(i.film.id)).map(ref) })),
      articles: articles.filter((a) => !a.films.some((f) => onList.has(f))).map(ref),
    });
  });
}
