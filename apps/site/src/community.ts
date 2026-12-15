/**
 * The community page's data (issue #16): what is published, newest first, by authors who are not
 * blocked. Lists carry what a card shows (cover, or the first posters when there is none), articles
 * what a row shows. Read by everyone; nothing here asks TMDB.
 */
import { json, type Router } from "./http.ts";
import type { Ctx } from "./index.ts";

/** The page shows this many of a kind at most; there is no paging yet. */
const LIMIT = 60;

export function registerCommunity(router: Router<Ctx>) {
  router.on("GET", "/api/community/lists", async ({ env }) => {
    const { results } = await env.DB.prepare(
      `SELECT l.id, l.title, l.intro, l.cover, l.updated_at, u.name AS author,
        (SELECT count(*) FROM list_items i WHERE i.list_id = l.id AND i.active = 1) AS films,
        (SELECT json_group_array(p) FROM (SELECT f.poster_path AS p FROM list_items i JOIN films f ON f.id = i.film_id WHERE i.list_id = l.id AND i.active = 1 AND f.poster_path IS NOT NULL ORDER BY i.position LIMIT 5)) AS posters
       FROM lists l JOIN users u ON u.id = l.user_id WHERE l.published_at IS NOT NULL AND u.status = 'active' ORDER BY l.updated_at DESC LIMIT ?1`,
    ).bind(LIMIT).all<{ id: string; title: string; intro: string | null; cover: string | null; updated_at: string; author: string; films: number; posters: string }>();
    return json({ lists: results.map((r) => ({ ...r, posters: JSON.parse(r.posters) as string[] })) });
  });

  router.on("GET", "/api/community/articles", async ({ env }) => {
    const { results } = await env.DB.prepare(
      `SELECT a.id, a.live_title AS title, a.live_spoilers AS spoilers, a.published_at, u.name AS author,
        (SELECT json_group_array(f.title) FROM article_films af JOIN films f ON f.id = af.film_id WHERE af.article_id = a.id) AS films
       FROM articles a JOIN users u ON u.id = a.user_id WHERE a.published_at IS NOT NULL AND a.live_body IS NOT NULL AND u.status = 'active' ORDER BY a.published_at DESC LIMIT ?1`,
    ).bind(LIMIT).all<{ id: string; title: string; spoilers: number; published_at: string; author: string; films: string }>();
    return json({ articles: results.map((r) => ({ ...r, spoilers: r.spoilers === 1, films: JSON.parse(r.films) as string[] })) });
  });
}
