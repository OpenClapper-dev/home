/**
 * The public pages of a list, an article and a project. All are the same static page (ui/read.html), which
 * reads its data from the API; the Worker serves it under /list/<id>, /list/<id>/<film> (a commentary alone), /article/<id>, /project/<id> and /project/<id>/<episode> and writes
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

/** The title (and a list's cover or a project's thumbnail) when the visitor may see the row: published, or the author's own draft. */
async function seen(ctx: Ctx, table: "lists" | "articles" | "projects", id: string): Promise<{ title: string; cover: string | null } | null> {
  if (!SHORT_ID.test(id)) return null;
  const row = await ctx.env.DB.prepare(table === "lists" ? "SELECT title, user_id, published_at, cover FROM lists WHERE id = ?1" : table === "projects" ? "SELECT name AS title, user_id, published_at, thumb AS cover FROM projects WHERE id = ?1" : "SELECT title, user_id, published_at FROM articles WHERE id = ?1").bind(id).first<{ title: string; user_id: string; published_at: string | null; cover?: string | null }>();
  if (!row) return null;
  if (row.published_at === null && (await currentUser(ctx))?.id !== row.user_id) return null;
  return { title: row.title || "Untitled", cover: row.cover ?? null };
}

export function registerPages(router: Router<Ctx>) {
  /** A list with a cover shows it as the picture of a shared link. */
  router.on("GET", "/list/:id", async (ctx, { id }) => { const row = await seen(ctx, "lists", id); return page(ctx, row?.title ?? null, row?.cover ? `/media/covers/${row.cover}` : null); });
  /** A commentary alone (#51): the list's page, which shows the one entry. A film that is not on the list's public side gets "not found" there. */
  router.on("GET", "/list/:id/:film", async (ctx, { id, film }) => {
    const row = /^\d{1,10}$/.test(film) ? await seen(ctx, "lists", id) : null;
    const entry = row && await ctx.env.DB.prepare("SELECT f.title FROM list_items i JOIN films f ON f.id = i.film_id WHERE i.list_id = ?1 AND i.film_id = ?2 AND i.active = 1 AND (i.commentary_doc IS NOT NULL OR i.commentary IS NOT NULL)").bind(id, Number(film)).first<{ title: string }>();
    return page(ctx, row && entry ? `${entry.title} · ${row.title}` : null, row?.cover ? `/media/covers/${row.cover}` : null);
  });
  router.on("GET", "/article/:id", async (ctx, { id }) => page(ctx, (await seen(ctx, "articles", id))?.title ?? null));
  router.on("GET", "/project/:id", async (ctx, { id }) => { const row = await seen(ctx, "projects", id); return page(ctx, row?.title ?? null, row?.cover ? `/media/covers/${row.cover}` : null); });
  /** An episode's own page (#52): the project's page, showing the one episode, with its name in the title and its thumbnail as the picture of a shared link. */
  router.on("GET", "/project/:id/:episode", async (ctx, { id, episode }) => {
    const row = SHORT_ID.test(episode) ? await seen(ctx, "projects", id) : null;
    const ep = row && await ctx.env.DB.prepare("SELECT name, thumb FROM episodes WHERE id = ?1 AND project_id = ?2").bind(episode, id).first<{ name: string; thumb: string | null }>();
    const picture = ep?.thumb ?? row?.cover;
    return page(ctx, row && ep ? `${ep.name} · ${row.title}` : null, picture ? `/media/covers/${picture}` : null);
  });
}
