/**
 * The public pages of a list and an article. Both are the same static page (ui/read.html), which
 * reads its data from the API; the Worker serves it under /list/<id> and /article/<id> and writes
 * the title into it, so a shared link has a name before any script ran. An unknown id, or someone
 * else's draft, gets the page too (it says "not found"), with a 404 status.
 */
import { SHORT_ID } from "@openclapper/home-vocab";
import { currentUser } from "./auth.ts";
import type { Router } from "./http.ts";
import type { Ctx } from "./index.ts";

async function page({ env, request, url }: Ctx, title: string | null, image: string | null = null): Promise<Response> {
  const shell = await env.ASSETS.fetch(new Request(new URL("/read", url), { headers: request.headers }));
  if (!shell.ok) return shell;
  const full = title ? `${title} · OpenClapper` : "Not found · OpenClapper";
  const out = new HTMLRewriter()
    .on("title", { element(e) { e.setInnerContent(full); } })
    .on('meta[property="og:title"]', { element(e) { e.setAttribute("content", title ?? "OpenClapper"); } })
    .on('meta[property="og:image"]', { element(e) { if (image) e.setAttribute("content", `${env.SITE_URL.replace(/\/$/, "")}${image}`); } })
    .on('meta[property="og:url"]', { element(e) { e.setAttribute("content", `${env.SITE_URL.replace(/\/$/, "")}${url.pathname}`); } })
    .transform(shell);
  return new Response(out.body, { status: title ? 200 : 404, headers: out.headers });
}

/** The title (and a list's cover) when the visitor may see the row: published, or the author's own draft. */
async function seen(ctx: Ctx, table: "lists" | "articles", id: string): Promise<{ title: string; cover: string | null } | null> {
  if (!SHORT_ID.test(id)) return null;
  // A published article is named by its approved copy.
  const row = await ctx.env.DB.prepare(table === "lists" ? "SELECT title, user_id, published_at, cover FROM lists WHERE id = ?1" : "SELECT CASE WHEN published_at IS NOT NULL AND live_body IS NOT NULL THEN live_title ELSE title END AS title, user_id, CASE WHEN live_body IS NOT NULL THEN published_at END AS published_at FROM articles WHERE id = ?1").bind(id).first<{ title: string; user_id: string; published_at: string | null; cover?: string | null }>();
  if (!row) return null;
  if (row.published_at === null && (await currentUser(ctx))?.id !== row.user_id) return null;
  return { title: row.title || "Untitled", cover: row.cover ?? null };
}

export function registerPages(router: Router<Ctx>) {
  /** A list with a cover shows it as the picture of a shared link. */
  router.on("GET", "/list/:id", async (ctx, { id }) => { const row = await seen(ctx, "lists", id); return page(ctx, row?.title ?? null, row?.cover ? `/media/covers/${row.cover}` : null); });
  router.on("GET", "/article/:id", async (ctx, { id }) => page(ctx, (await seen(ctx, "articles", id))?.title ?? null));
}
