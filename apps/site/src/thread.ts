/**
 * The conversation about an article in review (issue #16), between its author and the owner. It
 * starts when the article is first submitted and stays with it through every round: the owner asks,
 * the author answers, and the steps of the review (submitted, sent back, approved) are lines in it.
 *
 * Messages are rows in D1, and the pages ask for new ones every few seconds while the conversation
 * is open. No Durable Object and no socket: a review is slow talk between two people, often days
 * apart, so what matters is that the other one learns of a message, which a mail does (to the
 * author; the owner sees it marked in /admin).
 */
import { SHORT_ID } from "@openclapper/home-vocab";
import { requireUser } from "./auth.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { sendReviewMail } from "./mail.ts";

export const MESSAGE_MAX = 2000;
type From = "owner" | "author" | "system";

/** A line of the conversation, as a statement for a batch: the steps of a review are written with the change they describe. */
export const said = (env: Env, articleId: string, from: From, text: string, at = new Date().toISOString()) =>
  env.DB.prepare("INSERT INTO review_messages (id, article_id, author, text, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(crypto.randomUUID(), articleId, from, text, at);

const messages = async (env: Env, articleId: string) =>
  (await env.DB.prepare("SELECT id, author AS \"from\", text, created_at FROM review_messages WHERE article_id = ?1 ORDER BY created_at, rowid").bind(articleId).all<{ id: string; from: From; text: string; created_at: string }>()).results;

function text(v: unknown): string {
  const t = typeof v === "string" ? v.trim() : "";
  if (!t) throw new HttpError(400, "write something first");
  if (t.length > MESSAGE_MAX) throw new HttpError(400, `a message has at most ${MESSAGE_MAX} characters`);
  return t;
}

interface Row { id: string; user_id: string; title: string; author_seen_at: string | null; email: string; name: string; thread: number }
const article = (env: Env, id: string) =>
  (SHORT_ID.test(id) ? env.DB.prepare("SELECT a.id, a.user_id, a.title, a.author_seen_at, u.email, u.name, (SELECT count(*) FROM review_messages m WHERE m.article_id = a.id) AS thread FROM articles a JOIN users u ON u.id = a.user_id WHERE a.id = ?1").bind(id).first<Row>() : null);

/** Tells the author by mail; a failed mail is logged and fails nothing: the message is in the conversation either way. */
export async function tellAuthor(ctx: Pick<Ctx, "env" | "mail">, a: { id: string; title: string; email: string; name: string }, kind: "message" | "approved" | "returned"): Promise<void> {
  try {
    await sendReviewMail(ctx.mail, ctx.env, a.email, a.name, a.title || "Untitled", `${ctx.env.SITE_URL.replace(/\/$/, "")}/${kind === "approved" ? `article/${a.id}` : `me/articles/${a.id}`}`, kind);
  } catch (err) { console.error(`review mail (${kind}) failed`, err); }
}

export function registerThread(router: Router<Ctx>) {
  /** The author reads the conversation; reading marks it as seen. */
  router.on("GET", "/api/me/articles/:id/messages", async (ctx, { id }) => {
    const user = await requireUser(ctx);
    const a = await article(ctx.env, id);
    if (!a || a.user_id !== user.id) throw new HttpError(404, "article not found");
    await ctx.env.DB.prepare("UPDATE articles SET author_seen_at = ?2 WHERE id = ?1").bind(id, new Date().toISOString()).run();
    return json({ messages: await messages(ctx.env, id) });
  });

  /** JSON { text }: the author writes. There is a conversation once the article was submitted. */
  router.on("POST", "/api/me/articles/:id/messages", async (ctx, { id }) => {
    const user = await requireUser(ctx);
    const a = await article(ctx.env, id);
    if (!a || a.user_id !== user.id) throw new HttpError(404, "article not found");
    const b = await readJson<{ text?: unknown }>(ctx.request);
    if (!a.thread) throw new HttpError(409, "the conversation starts when the article is submitted for review");
    await said(ctx.env, id, "author", text(b.text)).run();
    return json({ messages: await messages(ctx.env, id) }, 201);
  });

  /** The owner reads the conversation; reading marks it as seen. */
  router.on("GET", "/admin/api/reviews/:id/messages", async ({ env }, { id }) => {
    if (!(await article(env, id))) throw new HttpError(404, "article not found");
    await env.DB.prepare("UPDATE articles SET owner_seen_at = ?2 WHERE id = ?1").bind(id, new Date().toISOString()).run();
    return json({ messages: await messages(env, id) });
  });

  /**
   * JSON { text }: the owner writes. The author gets a mail for the first message they have not seen
   * yet, not for every one that follows it.
   */
  router.on("POST", "/admin/api/reviews/:id/messages", async (ctx, { id }) => {
    const a = await article(ctx.env, id);
    if (!a) throw new HttpError(404, "article not found");
    const b = await readJson<{ text?: unknown }>(ctx.request);
    if (!a.thread) throw new HttpError(409, "the conversation starts when the article is submitted for review");
    const unseen = await ctx.env.DB.prepare("SELECT 1 FROM review_messages WHERE article_id = ?1 AND author = 'owner' AND created_at > ?2 LIMIT 1").bind(id, a.author_seen_at ?? "").first();
    await said(ctx.env, id, "owner", text(b.text)).run();
    if (!unseen) await tellAuthor(ctx, a, "message");
    return json({ messages: await messages(ctx.env, id) }, 201);
  });
}
