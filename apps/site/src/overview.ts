/**
 * The owner's tables of what is on the site: every article and every list, whatever its state, so
 * the admin view shows the whole platform and not only what waits. Each is searched and paged here,
 * 50 rows a page: `?q=` (in title, author's name and email), `?state=`, `?page=` (from 1). Behind
 * Access like everything under /admin.
 */
import { type Doc, SHORT_ID, stillIds } from "@openclapper/home-vocab";
import { FILM_COLUMNS, filmOut, type FilmRow } from "./films.ts";
import { HttpError, json, type Router } from "./http.ts";
import type { Ctx } from "./index.ts";
import { stillsOut } from "./stills.ts";

export const PER_PAGE = 50;

/** What a table's request asks for. The search is matched without regard to case, as a plain part of the text. */
export function tableQuery(url: URL): { q: string; state: string; page: number; offset: number } {
  const page = Math.max(1, Math.min(10_000, Math.floor(Number(url.searchParams.get("page")) || 1)));
  return { q: (url.searchParams.get("q") ?? "").trim().toLowerCase().slice(0, 100), state: (url.searchParams.get("state") ?? "").trim().slice(0, 20), page, offset: (page - 1) * PER_PAGE };
}

/** One page of rows that are already in memory (the accounts, merged from two tables). */
export function pageOf<T>(rows: T[], page: number): { rows: T[]; total: number; page: number; per: number } {
  return { rows: rows.slice((page - 1) * PER_PAGE, page * PER_PAGE), total: rows.length, page, per: PER_PAGE };
}

/** Where an article stands, for the owner: review (it waits), returned (sent back, with its author), public, offline (approved, taken offline by its author), draft. */
const ARTICLE_STATE = "CASE WHEN a.submitted_at IS NOT NULL THEN 'review' WHEN a.returned_at IS NOT NULL THEN 'returned' WHEN a.live_body IS NOT NULL AND a.published_at IS NOT NULL THEN 'public' WHEN a.live_body IS NOT NULL THEN 'offline' ELSE 'draft' END";
const ARTICLE_FROM = `FROM articles a JOIN users u ON u.id = a.user_id WHERE (?1 = '' OR instr(lower(a.title), ?1) > 0 OR instr(lower(coalesce(a.live_title, '')), ?1) > 0 OR instr(lower(u.name), ?1) > 0 OR instr(lower(u.email), ?1) > 0) AND (?2 = '' OR ${ARTICLE_STATE} = ?2)`;
const LIST_STATE = "CASE WHEN l.published_at IS NOT NULL THEN 'public' ELSE 'draft' END";
const LIST_FROM = `FROM lists l JOIN users u ON u.id = l.user_id WHERE (?1 = '' OR instr(lower(l.title), ?1) > 0 OR instr(lower(u.name), ?1) > 0 OR instr(lower(u.email), ?1) > 0) AND (?2 = '' OR ${LIST_STATE} = ?2)`;

export function registerOverview(router: Router<Ctx>) {
  /** What waits for the owner, for the tabs' marks: requests to decide, articles to read, conversations with an answer he has not seen. */
  router.on("GET", "/admin/api/overview", async ({ env }) => {
    const row = await env.DB.prepare("SELECT (SELECT count(*) FROM signups WHERE status = 'pending' AND confirmed_at IS NOT NULL) AS decide, (SELECT count(*) FROM articles WHERE submitted_at IS NOT NULL) AS review, (SELECT count(*) FROM articles a WHERE EXISTS(SELECT 1 FROM review_messages m WHERE m.article_id = a.id AND m.author = 'author' AND m.created_at > coalesce(a.owner_seen_at, ''))) AS messages").first<{ decide: number; review: number; messages: number }>();
    return json(row);
  });

  /** Every article: what waits first (longest wait on top), then the latest changed. A draft shows by its title only. */
  router.on("GET", "/admin/api/articles", async ({ env, url }) => {
    const t = tableQuery(url);
    const [rows, total] = await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(
        `SELECT a.id, a.title, ${ARTICLE_STATE} AS state, a.live_body IS NOT NULL AS approved, a.submitted_at, a.published_at, a.updated_at, u.name AS author, u.email AS author_email,
          EXISTS(SELECT 1 FROM review_messages m WHERE m.article_id = a.id AND m.author = 'author' AND m.created_at > coalesce(a.owner_seen_at, '')) AS unread,
          (SELECT json_group_array(f.title) FROM article_films af JOIN films f ON f.id = af.film_id WHERE af.article_id = a.id) AS films
         ${ARTICLE_FROM} ORDER BY a.submitted_at IS NULL, a.submitted_at, a.returned_at IS NULL, a.updated_at DESC LIMIT ?3 OFFSET ?4`,
      ).bind(t.q, t.state, PER_PAGE, t.offset),
      env.DB.prepare(`SELECT count(*) AS n ${ARTICLE_FROM}`).bind(t.q, t.state),
    ]);
    return json({ rows: rows.results.map((r) => ({ ...r, approved: r.approved === 1, unread: r.unread === 1, films: JSON.parse(r.films as string) as string[] })), total: total.results[0].n, page: t.page, per: PER_PAGE });
  });

  /**
   * One article to read: what waits for review or was sent back (the working copy, which the
   * conversation is about), or else what is approved (that copy). A draft that was never submitted
   * is its author's alone: 404.
   */
  router.on("GET", "/admin/api/articles/:id", async ({ env }, { id }) => {
    const r = SHORT_ID.test(id) ? await env.DB.prepare("SELECT a.*, u.name AS author, u.email AS author_email FROM articles a JOIN users u ON u.id = a.user_id WHERE a.id = ?1").bind(id).first<{ id: string; title: string; body: string; spoilers: number; live_title: string | null; live_body: string | null; live_spoilers: number; submitted_at: string | null; returned_at: string | null; published_at: string | null; author: string; author_email: string }>() : null;
    if (!r || (!r.submitted_at && !r.returned_at && r.live_body === null)) throw new HttpError(404, "nothing to read: the article was not submitted");
    const waiting = r.submitted_at !== null || r.returned_at !== null;
    const body = JSON.parse(waiting ? r.body : r.live_body!) as Doc;
    const films = await env.DB.prepare(`SELECT ${FILM_COLUMNS} FROM article_films af JOIN films f ON f.id = af.film_id WHERE af.article_id = ?1`).bind(id).all<FilmRow>();
    return json({
      id: r.id, title: waiting ? r.title : r.live_title, body, spoilers: (waiting ? r.spoilers : r.live_spoilers) === 1, author: r.author, author_email: r.author_email,
      review: r.submitted_at !== null, returned: r.returned_at !== null, submitted_at: r.submitted_at, approved: r.live_body !== null, published: r.live_body !== null && r.published_at !== null,
      films: films.results.map(filmOut), stills: await stillsOut(env, stillIds(body)),
    });
  });

  /** Every list, the latest changed first. */
  router.on("GET", "/admin/api/lists", async ({ env, url }) => {
    const t = tableQuery(url);
    const [rows, total] = await env.DB.batch<Record<string, unknown>>([
      env.DB.prepare(`SELECT l.id, l.title, ${LIST_STATE} AS state, l.published_at, l.updated_at, u.name AS author, u.email AS author_email, (SELECT count(*) FROM list_items i WHERE i.list_id = l.id) AS films, (SELECT count(*) FROM article_lists al WHERE al.list_id = l.id) AS articles ${LIST_FROM} ORDER BY l.updated_at DESC LIMIT ?3 OFFSET ?4`).bind(t.q, t.state, PER_PAGE, t.offset),
      env.DB.prepare(`SELECT count(*) AS n ${LIST_FROM}`).bind(t.q, t.state),
    ]);
    return json({ rows: rows.results, total: total.results[0].n, page: t.page, per: PER_PAGE });
  });
}
