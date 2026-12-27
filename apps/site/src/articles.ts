/**
 * Articles (issue #16): a document of blocks (packages/vocab, Doc) by one author, related to any
 * number of films and of the author's lists, or to none. Saved whole, like a list, and like a list a
 * draft until its author publishes it: there is no review (#33). The stills the body embeds are
 * written to `article_stills` on save, so "is this still in use" is one lookup.
 */
import { type Doc, parseArticle, SHORT_ID, stillIds } from "@openclapper/home-vocab";
import { currentUser, requireUser, shortId } from "./auth.ts";
import { filmsById } from "./films.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { stillsOut } from "./stills.ts";
import { checked, FieldError } from "./validate.ts";

interface ArticleRow { id: string; user_id: string; title: string; body: string; spoilers: number; published_at: string | null; created_at: string; updated_at: string }

const articleRow = (env: Env, id: string) => (SHORT_ID.test(id) ? env.DB.prepare("SELECT * FROM articles WHERE id = ?1").bind(id).first<ArticleRow>() : null);

async function ownArticle(ctx: Ctx, id: string): Promise<ArticleRow> {
  const user = await requireUser(ctx);
  const row = await articleRow(ctx.env, id);
  if (!row || row.user_id !== user.id) throw new HttpError(404, "article not found");
  return row;
}

async function relations(env: Env, id: string) {
  const [films, lists] = await env.DB.batch<{ id: number | string; title?: string; published_at?: string | null }>([
    env.DB.prepare("SELECT film_id AS id FROM article_films WHERE article_id = ?1").bind(id),
    env.DB.prepare("SELECT l.id, l.title, l.published_at FROM article_lists al JOIN lists l ON l.id = al.list_id WHERE al.article_id = ?1 ORDER BY l.title").bind(id),
  ]);
  const byId = await filmsById(env, films.results.map((f) => f.id as number));
  return { films: [...byId.values()], lists: lists.results.map((l) => ({ id: l.id as string, title: l.title!, published: l.published_at !== null })) };
}

async function editable(env: Env, row: ArticleRow) {
  const rel = await relations(env, row.id);
  return { article: { id: row.id, title: row.title, body: JSON.parse(row.body) as Doc, spoilers: row.spoilers === 1, published: row.published_at !== null, updated_at: row.updated_at }, films: rel.films, lists: rel.lists.map((l) => l.id) };
}

export function registerArticles(router: Router<Ctx>) {
  router.on("GET", "/api/me/articles", async (ctx) => {
    const user = await requireUser(ctx);
    const { results } = await ctx.env.DB.prepare(
      "SELECT a.id, a.title, a.published_at, a.updated_at, (SELECT json_group_array(json_object('id', f.id, 'title', f.title, 'year', f.year)) FROM article_films af JOIN films f ON f.id = af.film_id WHERE af.article_id = a.id) AS films, (SELECT count(*) FROM article_lists al WHERE al.article_id = a.id) AS lists, (SELECT count(*) FROM article_stills s WHERE s.article_id = a.id) AS stills FROM articles a WHERE a.user_id = ?1 ORDER BY a.updated_at DESC",
    ).bind(user.id).all<{ id: string; title: string; published_at: string | null; updated_at: string; films: string; lists: number; stills: number }>();
    return json({ articles: results.map((r) => ({ id: r.id, title: r.title, published: r.published_at !== null, updated_at: r.updated_at, films: JSON.parse(r.films) as { id: number; title: string; year: number | null }[], lists: r.lists, stills: r.stills })) });
  });

  /** A new, empty draft. */
  router.on("POST", "/api/me/articles", async (ctx) => {
    const user = await requireUser(ctx);
    const id = shortId();
    const now = new Date().toISOString();
    await ctx.env.DB.prepare("INSERT INTO articles (id, user_id, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)").bind(id, user.id, now).run();
    return json({ id }, 201);
  });

  router.on("GET", "/api/me/articles/:id", async (ctx, { id }) => json(await editable(ctx.env, await ownArticle(ctx, id))));

  /**
   * The whole article as the editor holds it. Films need a snapshot; lists and embedded stills must
   * be the author's own. `published` makes it public or a draft again; a public article needs a title.
   */
  router.on("PUT", "/api/me/articles/:id", async (ctx, { id }) => {
    const row = await ownArticle(ctx, id);
    const body = await readJson<unknown>(ctx.request, 1024 * 1024);
    const a = checked(() => parseArticle(body));
    const { env } = ctx;
    if (a.published && !a.title.trim()) throw new FieldError("title", "an article needs a title before it is published");
    if ((await filmsById(env, a.films)).size !== a.films.length) throw new FieldError("films", "unknown film");
    const lists = a.lists.length ? await env.DB.prepare("SELECT count(*) AS n FROM lists WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))").bind(row.user_id, JSON.stringify(a.lists)).first<{ n: number }>() : { n: 0 };
    if (lists!.n !== a.lists.length) throw new FieldError("lists", "unknown list");
    const stills = stillIds(a.body);
    if (Object.keys(await stillsOut(env, stills, row.user_id)).length !== stills.length) throw new FieldError("body", "the article embeds a still that is not in your library");
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("UPDATE articles SET title = ?2, body = ?3, published_at = ?4, updated_at = ?5, spoilers = ?6 WHERE id = ?1").bind(id, a.title, JSON.stringify(a.body), a.published ? row.published_at ?? now : null, now, a.spoilers ? 1 : 0),
      env.DB.prepare("DELETE FROM article_films WHERE article_id = ?1").bind(id),
      env.DB.prepare("DELETE FROM article_lists WHERE article_id = ?1").bind(id),
      env.DB.prepare("DELETE FROM article_stills WHERE article_id = ?1").bind(id),
      ...a.films.map((f) => env.DB.prepare("INSERT INTO article_films (article_id, film_id) VALUES (?1, ?2)").bind(id, f)),
      ...a.lists.map((l) => env.DB.prepare("INSERT INTO article_lists (article_id, list_id) VALUES (?1, ?2)").bind(id, l)),
      ...stills.map((s, i) => env.DB.prepare("INSERT INTO article_stills (article_id, still_id, position) VALUES (?1, ?2, ?3)").bind(id, s, i)),
    ]);
    return json(await editable(env, (await articleRow(env, id))!));
  });

  /** The relations go explicitly: D1 does not run ON DELETE CASCADE everywhere (admin.ts). */
  router.on("DELETE", "/api/me/articles/:id", async (ctx, { id }) => {
    await ownArticle(ctx, id);
    await ctx.env.DB.batch([
      ...["article_films", "article_lists", "article_stills"].map((t) => ctx.env.DB.prepare(`DELETE FROM ${t} WHERE article_id = ?1`).bind(id)),
      ctx.env.DB.prepare("DELETE FROM articles WHERE id = ?1").bind(id),
    ]);
    return json({ ok: true });
  });

  /** A published article, for everyone; a draft only for its author (the editor's "View"). Only published lists are named. */
  router.on("GET", "/api/articles/:id", async (ctx, { id }) => {
    const row = await articleRow(ctx.env, id);
    const published = !!row && row.published_at !== null;
    const user = row && !published ? await currentUser(ctx) : null;
    if (!row || (!published && user?.id !== row.user_id)) throw new HttpError(404, "article not found");
    const body = JSON.parse(row.body) as Doc;
    const [rel, author, stills] = await Promise.all([
      relations(ctx.env, id),
      ctx.env.DB.prepare("SELECT name FROM users WHERE id = ?1").bind(row.user_id).first<{ name: string }>(),
      stillsOut(ctx.env, stillIds(body)),
    ]);
    return json({
      article: { id: row.id, title: row.title, body, author: author?.name ?? "", published, spoilers: row.spoilers === 1, published_at: row.published_at, updated_at: row.updated_at },
      films: rel.films, lists: rel.lists.filter((l) => l.published).map(({ id, title }) => ({ id, title })), stills,
    });
  });
}
