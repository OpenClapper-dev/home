/**
 * The stills library (issue #16). A still belongs to its uploader and to one film; the images are in
 * R2 (MEDIA), private, and served by this Worker. Upload as in core's photos.ts: the browser makes
 * the two sizes, the body of each PUT is the image itself, and the type comes from its bytes.
 */
import { type Commentary, type Doc, LIST_LIMITS, parseTimecode, SHORT_ID, withoutStill } from "@openclapper/home-vocab";
import { currentUser, requireUser, shortId } from "./auth.ts";
import { filmsById } from "./films.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import { assertBodySize, sniffImageType } from "./images.ts";
import type { Ctx, Env } from "./index.ts";
import { checked } from "./validate.ts";

export const PARTS = ["full", "thumb"] as const;
type Part = (typeof PARTS)[number];
/** The page sends at most 2560 px wide and a 480 px thumbnail; the limits leave room above that. */
export const PART_BYTES: Record<Part, number> = { full: 5 * 1024 * 1024, thumb: 400 * 1024 };
const MAX_SIDE = 8000;

interface StillRow { id: string; user_id: string; film_id: number; type: string | null; thumb_type: string | null; width: number; height: number; bytes: number; caption: string | null; timecode: number | null; created_at: string }
export const stillKey = (id: string, part: Part) => `stills/${id}/${part}`;

async function ownStill(ctx: Ctx, id: string): Promise<StillRow> {
  const user = await requireUser(ctx);
  const row = SHORT_ID.test(id) ? await ctx.env.DB.prepare("SELECT * FROM stills WHERE id = ?1").bind(id).first<StillRow>() : null;
  if (!row || row.user_id !== user.id) throw new HttpError(404, "still not found");
  return row;
}

function caption(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string" || v.trim().length > LIST_LIMITS.caption) throw new HttpError(400, `a caption is text of at most ${LIST_LIMITS.caption} characters`);
  return v.trim() || null;
}

/** The stills among `ids`, as the pages show them: size, caption and the film they are from. */
export async function stillsOut(env: Env, ids: string[], userId?: string) {
  if (ids.length === 0) return {};
  const { results } = await env.DB.prepare(
    `SELECT s.id, s.user_id, s.film_id, s.width, s.height, s.caption, s.timecode, f.title AS film_title, f.year AS film_year FROM stills s JOIN films f ON f.id = s.film_id WHERE s.id IN (SELECT value FROM json_each(?1)) AND s.type IS NOT NULL AND s.thumb_type IS NOT NULL`,
  ).bind(JSON.stringify(ids)).all<{ id: string; user_id: string; film_id: number; width: number; height: number; caption: string | null; timecode: number | null; film_title: string; film_year: number | null }>();
  return Object.fromEntries(results.filter((r) => !userId || r.user_id === userId).map((r) => [r.id, { id: r.id, film_id: r.film_id, film_title: r.film_title, film_year: r.film_year, width: r.width, height: r.height, caption: r.caption, timecode: r.timecode }]));
}

export function registerStills(router: Router<Ctx>) {
  /** The whole library, newest first, with how many articles and commentaries show each still. */
  router.on("GET", "/api/me/stills", async (ctx) => {
    const user = await requireUser(ctx);
    const { results } = await ctx.env.DB.prepare(
      "SELECT s.id, s.film_id, s.width, s.height, s.bytes, s.caption, s.timecode, s.created_at, f.title AS film_title, f.year AS film_year, (SELECT count(*) FROM article_stills a WHERE a.still_id = s.id) + (SELECT count(*) FROM commentary_stills c WHERE c.still_id = s.id) AS used FROM stills s JOIN films f ON f.id = s.film_id WHERE s.user_id = ?1 AND s.type IS NOT NULL AND s.thumb_type IS NOT NULL ORDER BY s.created_at DESC",
    ).bind(user.id).all();
    return json({ stills: results });
  });

  /** JSON { film_id, width, height, caption?, timecode? }: the row; the two images follow as PUTs. */
  router.on("POST", "/api/me/stills", async (ctx) => {
    const user = await requireUser(ctx);
    const b = await readJson<{ film_id?: unknown; width?: unknown; height?: unknown; caption?: unknown; timecode?: unknown }>(ctx.request);
    const side = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v > 0 && v <= MAX_SIDE;
    if (!side(b.width) || !side(b.height)) throw new HttpError(400, "width and height must be the image's size in pixels");
    if (typeof b.film_id !== "number" || !(await filmsById(ctx.env, [b.film_id])).has(b.film_id)) throw new HttpError(400, "unknown film");
    const id = shortId(16);
    await ctx.env.DB.prepare("INSERT INTO stills (id, user_id, film_id, width, height, caption, timecode, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)").bind(id, user.id, b.film_id, b.width, b.height, caption(b.caption), checked(() => parseTimecode(b.timecode)), new Date().toISOString()).run();
    return json({ id }, 201);
  });

  /** One image of a still, `full` or `thumb`: the body is the image. Images never change once stored. */
  router.on("PUT", "/api/me/stills/:id/:part", async (ctx, { id, part }) => {
    if (!(PARTS as readonly string[]).includes(part)) throw new HttpError(404, "not found");
    const which = part as Part;
    const row = await ownStill(ctx, id);
    if ((which === "full" ? row.type : row.thumb_type) !== null) return json({ ok: true, already: true });
    assertBodySize(ctx.request, PART_BYTES[which]);
    const bytes = new Uint8Array(await ctx.request.arrayBuffer());
    if (bytes.byteLength === 0) throw new HttpError(400, "the image is empty");
    if (bytes.byteLength > PART_BYTES[which]) throw new HttpError(413, `the image is larger than ${Math.floor(PART_BYTES[which] / 1024)} KB`);
    const type = sniffImageType(bytes.subarray(0, 16));
    if (!type) throw new HttpError(415, "the image must be a JPEG, PNG or WebP");
    await ctx.env.MEDIA.put(stillKey(id, which), bytes, { httpMetadata: { contentType: type }, customMetadata: { user_id: row.user_id, film_id: String(row.film_id) } });
    if (which === "full") await ctx.env.DB.prepare("UPDATE stills SET type = ?2, bytes = ?3 WHERE id = ?1").bind(id, type, bytes.byteLength).run();
    else await ctx.env.DB.prepare("UPDATE stills SET thumb_type = ?2 WHERE id = ?1").bind(id, type).run();
    return json({ ok: true }, 201);
  });

  /**
   * JSON { caption?, timecode? }, each changed only when it is sent: the library's caption (the default
   * when the still is embedded) and where in the film the still is (seconds, or "1:23:45"; null clears it).
   */
  router.on("PATCH", "/api/me/stills/:id", async (ctx, { id }) => {
    const row = await ownStill(ctx, id);
    const b = await readJson<{ caption?: unknown; timecode?: unknown }>(ctx.request);
    const next = { caption: "caption" in b ? caption(b.caption) : row.caption, timecode: "timecode" in b ? checked(() => parseTimecode(b.timecode)) : row.timecode };
    await ctx.env.DB.prepare("UPDATE stills SET caption = ?2, timecode = ?3 WHERE id = ?1").bind(id, next.caption, next.timecode).run();
    return json({ ok: true, ...next });
  });

  /**
   * A still that an article or a commentary shows is not deleted by accident (#51): the answer is 409 with
   * every place that shows it (`uses`), which the page puts to its owner. With `?everywhere=1` it is
   * taken out of those places first: its block out of the article, the picture off the commentary's marker.
   */
  router.on("DELETE", "/api/me/stills/:id", async (ctx, { id }) => {
    await ownStill(ctx, id);
    const db = ctx.env.DB;
    const [articles, entries] = await Promise.all([
      db.prepare("SELECT a.id, a.title, a.body, a.published_at FROM article_stills s JOIN articles a ON a.id = s.article_id WHERE s.still_id = ?1").bind(id).all<{ id: string; title: string; body: string; published_at: string | null }>(),
      db.prepare("SELECT c.list_id, c.film_id, l.title AS list_title, l.published_at, f.title AS film_title, i.commentary_doc FROM commentary_stills c JOIN lists l ON l.id = c.list_id JOIN list_items i ON i.list_id = c.list_id AND i.film_id = c.film_id JOIN films f ON f.id = c.film_id WHERE c.still_id = ?1").bind(id).all<{ list_id: string; film_id: number; list_title: string; published_at: string | null; film_title: string; commentary_doc: string }>(),
    ]);
    const uses = [
      ...entries.results.map((e) => ({ kind: "commentary" as const, list_id: e.list_id, list: e.list_title, film: e.film_title, published: e.published_at !== null, at: (JSON.parse(e.commentary_doc) as Commentary).parts.flatMap((p) => (p.kind === "marker" && p.still === id ? [p.at] : []))[0] ?? null })),
      ...articles.results.map((a) => ({ kind: "article" as const, id: a.id, title: a.title || "Untitled", published: a.published_at !== null })),
    ];
    if (uses.length && new URL(ctx.request.url).searchParams.get("everywhere") !== "1") return json({ error: "this still is shown elsewhere", uses }, 409);
    await ctx.env.MEDIA.delete(PARTS.map((p) => stillKey(id, p)));
    await db.batch([
      ...articles.results.map((a) => db.prepare("UPDATE articles SET body = ?2 WHERE id = ?1").bind(a.id, JSON.stringify({ blocks: (JSON.parse(a.body) as Doc).blocks.filter((b) => !(b.type === "still" && b.id === id)) }))),
      ...entries.results.map((e) => db.prepare("UPDATE list_items SET commentary_doc = ?3 WHERE list_id = ?1 AND film_id = ?2").bind(e.list_id, e.film_id, JSON.stringify(withoutStill(JSON.parse(e.commentary_doc) as Commentary, id)))),
      db.prepare("DELETE FROM article_stills WHERE still_id = ?1").bind(id),
      db.prepare("DELETE FROM commentary_stills WHERE still_id = ?1").bind(id),
      // A marker it was uploaded for (notes.ts) is without its still again.
      db.prepare("UPDATE markers SET still_id = NULL WHERE still_id = ?1").bind(id),
      db.prepare("DELETE FROM stills WHERE id = ?1").bind(id),
    ]);
    return json({ ok: true });
  });

  /**
   * A still's image (issue #19): for everyone while a published article embeds it or the commentary of
   * an entry on the public side of a published list shows it (#51), otherwise for its uploader alone. Anyone else gets the 404 of an unknown id, so taking an article
   * offline stops its stills being served.
   */
  router.on("GET", "/media/stills/:id/:part", async (ctx, { id, part }) => {
    if (!SHORT_ID.test(id) || !(PARTS as readonly string[]).includes(part)) throw new HttpError(404, "not found");
    const row = await ctx.env.DB.prepare(
      // Only the uploader's own articles can embed a still (checked on save), so only theirs are looked through.
      `SELECT s.user_id, EXISTS (SELECT 1 FROM articles a, json_each(a.body, '$.blocks') b WHERE a.user_id = s.user_id AND a.published_at IS NOT NULL AND json_extract(b.value, '$.type') = 'still' AND json_extract(b.value, '$.id') = s.id) OR EXISTS (SELECT 1 FROM commentary_stills c JOIN lists l ON l.id = c.list_id JOIN list_items i ON i.list_id = c.list_id AND i.film_id = c.film_id WHERE c.still_id = s.id AND l.published_at IS NOT NULL AND i.active = 1) AS public FROM stills s WHERE s.id = ?1`,
    ).bind(id).first<{ user_id: string; public: number }>();
    if (!row) throw new HttpError(404, "not found");
    if (row.public) return serveMedia(ctx, stillKey(id, part as Part), "public");
    if ((await currentUser(ctx))?.id !== row.user_id) throw new HttpError(404, "not found");
    return serveMedia(ctx, stillKey(id, part as Part), "private");
  });

}

/**
 * An image from the bucket, as it is; conditional requests answer 304. A public image is cached for a
 * day, not for good: it stops being public when its article or list does, and should leave browsers
 * soon after. A private one is not kept at all.
 */
export async function serveMedia({ env, request }: Pick<Ctx, "env" | "request">, objectKey: string, audience: "public" | "private"): Promise<Response> {
  const obj = await env.MEDIA.get(objectKey, { onlyIf: request.headers });
  if (!obj) throw new HttpError(404, "not found");
  const headers = new Headers();
  obj.writeHttpMetadata(headers);
  headers.set("etag", obj.httpEtag);
  headers.set("cache-control", audience === "public" ? "public, max-age=86400" : "private, no-store");
  headers.set("x-content-type-options", "nosniff");
  if (!("body" in obj) || !obj.body) return new Response(null, { status: 304, headers });
  return new Response(obj.body, { headers });
}
