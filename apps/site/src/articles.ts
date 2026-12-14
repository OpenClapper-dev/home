/**
 * Articles (issue #16): a document of blocks (packages/vocab, Doc) by one author, related to any
 * number of films and of the author's lists, or to none. Saved whole, like a list. The stills the
 * body embeds are written to `article_stills` on save, so "is this still in use" is one lookup.
 *
 * Nothing an author writes is public before the owner has read it: this keeps machine-written filler
 * off the site, and is no judgement of what an article says. So an article is two things. The
 * working copy (title, body, spoilers) is what the author edits and saves. The approved copy
 * (live_*) is what everyone else reads; it is written only when the owner approves a submission
 * (/admin/api/reviews). An author submits the working copy for review; while it waits it cannot be
 * changed, only withdrawn. Approving a change to a published article replaces what is public;
 * until then the public keeps reading the approved copy. The rule is the same for every account.
 * The one exception is an author the owner marked as trusted (users.trusted): their submission is
 * approved at once, without the owner. Everything else stays as it is: the two copies, and that
 * nothing is public before it is published on purpose.
 * Author and owner talk about it in the article's conversation (thread.ts), where every step of the
 * review is a line too; sending an article back returns it to its author to change and submit again.
 */
import { type Doc, parseArticle, SHORT_ID, stillIds } from "@openclapper/home-vocab";
import { currentUser, requireUser, shortId } from "./auth.ts";
import { filmsById } from "./films.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { stillsOut } from "./stills.ts";
import { said, tellAuthor } from "./thread.ts";
import { checked, FieldError } from "./validate.ts";

interface ArticleRow {
  id: string; user_id: string; title: string; body: string; spoilers: number;
  /** The approved copy; live_body is NULL until the first approval. */
  live_title: string | null; live_body: string | null; live_spoilers: number;
  /** Public since; NULL: not public (never approved, or taken offline by its author). */
  published_at: string | null;
  /** Waiting for the owner since. */
  submitted_at: string | null;
  /** Sent back since: with its author, until it is submitted again. */
  returned_at: string | null;
  reviewed_at: string | null;
  /** From the query: how many lines the conversation has, and whether the owner wrote since the author last read it. */
  thread: number; unread: number;
  created_at: string; updated_at: string;
}

/** What every read of an article adds about its conversation. */
const TALK = "(SELECT count(*) FROM review_messages m WHERE m.article_id = a.id) AS thread, EXISTS(SELECT 1 FROM review_messages m WHERE m.article_id = a.id AND m.author = 'owner' AND m.created_at > coalesce(a.author_seen_at, '')) AS unread";
const articleRow = (env: Env, id: string) => (SHORT_ID.test(id) ? env.DB.prepare(`SELECT a.*, ${TALK} FROM articles a WHERE a.id = ?1`).bind(id).first<ArticleRow>() : null);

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

/**
 * Where an article stands, for its author: `approved` (an approved copy exists), `published` (it is
 * public), `review` (the working copy waits for the owner), `changed` (the working copy differs from
 * the approved one, so there is something to submit), `returned` (the owner sent it back), and of its
 * conversation: `thread` (there is one) and `unread` (the owner wrote since the author last read it).
 */
const standing = (r: Pick<ArticleRow, "title" | "body" | "spoilers" | "live_title" | "live_body" | "live_spoilers" | "published_at" | "submitted_at" | "returned_at" | "reviewed_at" | "thread" | "unread">) => ({
  approved: r.live_body !== null,
  published: r.published_at !== null,
  review: r.submitted_at !== null,
  submitted_at: r.submitted_at,
  /** When the approved copy was approved. */
  approved_at: r.live_body !== null ? r.reviewed_at : null,
  changed: r.live_body === null || r.title !== r.live_title || r.body !== r.live_body || r.spoilers !== r.live_spoilers,
  returned: r.returned_at !== null,
  thread: r.thread > 0,
  unread: r.unread === 1,
});

/** Whether the owner marked this author as trusted: their articles are public without a review. */
const isTrusted = async (env: Env, userId: string) => (await env.DB.prepare("SELECT trusted FROM users WHERE id = ?1").bind(userId).first<{ trusted: number }>())?.trusted === 1;

/** The working copy becomes the approved one and is public: what an approval does, and what a trusted author's own publishing does. */
const approval = (env: Env, id: string, now: string) =>
  env.DB.prepare("UPDATE articles SET live_title = title, live_body = body, live_spoilers = spoilers, published_at = coalesce(published_at, ?2), submitted_at = NULL, returned_at = NULL, reviewed_at = ?2 WHERE id = ?1").bind(id, now);

async function editable(env: Env, row: ArticleRow) {
  const rel = await relations(env, row.id);
  return { article: { id: row.id, title: row.title, body: JSON.parse(row.body) as Doc, spoilers: row.spoilers === 1, updated_at: row.updated_at, ...standing(row), trusted: await isTrusted(env, row.user_id) }, films: rel.films, lists: rel.lists.map((l) => l.id) };
}

export function registerArticles(router: Router<Ctx>) {
  router.on("GET", "/api/me/articles", async (ctx) => {
    const user = await requireUser(ctx);
    const { results } = await ctx.env.DB.prepare(
      `SELECT a.id, a.title, a.body, a.spoilers, a.live_title, a.live_body, a.live_spoilers, a.published_at, a.submitted_at, a.returned_at, a.reviewed_at, a.updated_at, ${TALK}, (SELECT json_group_array(json_object('id', f.id, 'title', f.title, 'year', f.year)) FROM article_films af JOIN films f ON f.id = af.film_id WHERE af.article_id = a.id) AS films, (SELECT count(*) FROM article_lists al WHERE al.article_id = a.id) AS lists, (SELECT count(*) FROM article_stills s WHERE s.article_id = a.id) AS stills FROM articles a WHERE a.user_id = ?1 ORDER BY a.updated_at DESC`,
    ).bind(user.id).all<ArticleRow & { films: string; lists: number; stills: number }>();
    return json({ articles: results.map((r) => ({ id: r.id, title: r.title, updated_at: r.updated_at, ...standing(r), films: JSON.parse(r.films) as { id: number; title: string; year: number | null }[], lists: r.lists, stills: r.stills })) });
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
   * The working copy, whole. Films need a snapshot; lists and embedded stills must be the author's
   * own. It makes nothing public: `published: false` takes a public article offline, `true` puts an
   * approved one back, and neither touches what was approved. While the article waits for review the
   * working copy is fixed (409): what the owner reads must be what gets approved.
   */
  router.on("PUT", "/api/me/articles/:id", async (ctx, { id }) => {
    const row = await ownArticle(ctx, id);
    const body = await readJson<unknown>(ctx.request, 1024 * 1024);
    const a = checked(() => parseArticle(body));
    const { env } = ctx;
    const text = JSON.stringify(a.body);
    if (row.submitted_at && (a.title !== row.title || text !== row.body || (a.spoilers ? 1 : 0) !== row.spoilers)) throw new HttpError(409, "the article is waiting for review; withdraw it to change it");
    if ((await filmsById(env, a.films)).size !== a.films.length) throw new FieldError("films", "unknown film");
    const lists = a.lists.length ? await env.DB.prepare("SELECT count(*) AS n FROM lists WHERE user_id = ?1 AND id IN (SELECT value FROM json_each(?2))").bind(row.user_id, JSON.stringify(a.lists)).first<{ n: number }>() : { n: 0 };
    if (lists!.n !== a.lists.length) throw new FieldError("lists", "unknown list");
    const stills = stillIds(a.body);
    if (Object.keys(await stillsOut(env, stills, row.user_id)).length !== stills.length) throw new FieldError("body", "the article embeds a still that is not in your library");
    const now = new Date().toISOString();
    // Public only with an approved copy: without one, `published` asks for nothing.
    const publishedAt = a.published && row.live_body !== null ? row.published_at ?? now : a.published ? row.published_at : null;
    await env.DB.batch([
      env.DB.prepare("UPDATE articles SET title = ?2, body = ?3, published_at = ?4, updated_at = ?5, spoilers = ?6 WHERE id = ?1").bind(id, a.title, text, publishedAt, now, a.spoilers ? 1 : 0),
      env.DB.prepare("DELETE FROM article_films WHERE article_id = ?1").bind(id),
      env.DB.prepare("DELETE FROM article_lists WHERE article_id = ?1").bind(id),
      env.DB.prepare("DELETE FROM article_stills WHERE article_id = ?1").bind(id),
      ...a.films.map((f) => env.DB.prepare("INSERT INTO article_films (article_id, film_id) VALUES (?1, ?2)").bind(id, f)),
      ...a.lists.map((l) => env.DB.prepare("INSERT INTO article_lists (article_id, list_id) VALUES (?1, ?2)").bind(id, l)),
      ...stills.map((s, i) => env.DB.prepare("INSERT INTO article_stills (article_id, still_id, position) VALUES (?1, ?2, ?3)").bind(id, s, i)),
    ]);
    return json(await editable(env, (await articleRow(env, id))!));
  });

  /**
   * Hands the working copy to the owner. It needs a title, and something that is not approved already.
   * For a trusted author this is publishing: the working copy is approved at once.
   */
  router.on("POST", "/api/me/articles/:id/submit", async (ctx, { id }) => {
    const row = await ownArticle(ctx, id);
    if (!row.title.trim()) throw new FieldError("title", "an article needs a title before it goes to review");
    if (!standing(row).changed) throw new HttpError(409, "this version is approved already");
    const now = new Date().toISOString();
    if (await isTrusted(ctx.env, row.user_id)) await ctx.env.DB.batch([approval(ctx.env, id, now), ...(row.thread ? [said(ctx.env, id, "system", "Published by its author (a trusted account).", now)] : [])]);
    else if (!row.submitted_at) await ctx.env.DB.batch([
      ctx.env.DB.prepare("UPDATE articles SET submitted_at = ?2, returned_at = NULL WHERE id = ?1").bind(id, now),
      said(ctx.env, id, "system", row.thread ? "Submitted again for review." : "Submitted for review.", now),
    ]);
    return json(await editable(ctx.env, (await articleRow(ctx.env, id))!));
  });

  /** Takes the submission back, so the article can be changed again. */
  router.on("POST", "/api/me/articles/:id/withdraw", async (ctx, { id }) => {
    const row = await ownArticle(ctx, id);
    if (row.submitted_at) await ctx.env.DB.batch([ctx.env.DB.prepare("UPDATE articles SET submitted_at = NULL WHERE id = ?1").bind(id), said(ctx.env, id, "system", "Withdrawn by the author.")]);
    return json(await editable(ctx.env, (await articleRow(ctx.env, id))!));
  });

  router.on("DELETE", "/api/me/articles/:id", async (ctx, { id }) => {
    await ownArticle(ctx, id);
    await ctx.env.DB.batch([
      ...["article_films", "article_lists", "article_stills", "review_messages"].map((t) => ctx.env.DB.prepare(`DELETE FROM ${t} WHERE article_id = ?1`).bind(id)),
      ctx.env.DB.prepare("DELETE FROM articles WHERE id = ?1").bind(id),
    ]);
    return json({ ok: true });
  });

  /**
   * A published article, for everyone: its approved copy. An article that is not public is its
   * author's alone: they read the working copy (the editor's "View"). Only published lists are named.
   */
  router.on("GET", "/api/articles/:id", async (ctx, { id }) => {
    const row = await articleRow(ctx.env, id);
    const published = !!row && row.published_at !== null && row.live_body !== null;
    const user = row && !published ? await currentUser(ctx) : null;
    if (!row || (!published && user?.id !== row.user_id)) throw new HttpError(404, "article not found");
    const body = JSON.parse(published ? row.live_body! : row.body) as Doc;
    const [rel, author, stills] = await Promise.all([
      relations(ctx.env, id),
      ctx.env.DB.prepare("SELECT name FROM users WHERE id = ?1").bind(row.user_id).first<{ name: string }>(),
      stillsOut(ctx.env, stillIds(body)),
    ]);
    return json({
      article: { id: row.id, title: published ? row.live_title! : row.title, body, author: author?.name ?? "", published, spoilers: (published ? row.live_spoilers : row.spoilers) === 1, published_at: row.published_at, updated_at: row.updated_at },
      films: rel.films, lists: rel.lists.filter((l) => l.published).map(({ id, title }) => ({ id, title })), stills,
    });
  });

  // ---------- The owner's reading, behind Access like everything under /admin ----------

  // What waits is listed and read through the owner's table of articles (overview.ts); here is the decision.

  /** Whom a decision is told to. */
  const authorOf = (env: Env, userId: string) => env.DB.prepare("SELECT email, name FROM users WHERE id = ?1").bind(userId).first<{ email: string; name: string }>();

  /** The working copy becomes the approved one and is public; the author is told by mail. */
  router.on("POST", "/admin/api/reviews/:id/approve", async (ctx, { id }) => {
    const { env } = ctx;
    const row = await articleRow(env, id);
    if (!row || !row.submitted_at) throw new HttpError(404, "nothing to review");
    const now = new Date().toISOString();
    await env.DB.batch([
      approval(env, id, now),
      said(env, id, "system", "Approved and published.", now),
    ]);
    const author = await authorOf(env, row.user_id);
    if (author) await tellAuthor(ctx, { id, title: row.title, ...author }, "approved");
    return json({ ok: true });
  });

  /**
   * JSON { note? }: back to its author to change and submit again; the note, when there is one, is
   * the owner's message in the conversation. What is public stays as it is. The author is told by mail.
   */
  router.on("POST", "/admin/api/reviews/:id/return", async (ctx, { id }) => {
    const { env } = ctx;
    const b = await readJson<{ note?: unknown }>(ctx.request);
    const note = typeof b.note === "string" ? b.note.trim().slice(0, 2000) : "";
    const row = await articleRow(env, id);
    if (!row || !row.submitted_at) throw new HttpError(404, "nothing to review");
    const now = new Date();
    await env.DB.batch([
      env.DB.prepare("UPDATE articles SET submitted_at = NULL, returned_at = ?2, reviewed_at = ?2 WHERE id = ?1").bind(id, now.toISOString()),
      ...(note ? [said(env, id, "owner", note, now.toISOString())] : []),
      said(env, id, "system", "Sent back to the author.", new Date(now.getTime() + 1).toISOString()),
    ]);
    const author = await authorOf(env, row.user_id);
    if (author) await tellAuthor(ctx, { id, title: row.title, ...author }, "returned");
    return json({ ok: true });
  });
}
