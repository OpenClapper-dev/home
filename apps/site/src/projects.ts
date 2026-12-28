/**
 * Projects with episodes (#36): a series of the author's own films, like "Ruinenlust". A project
 * has a name, a thumbnail and a description; an episode the same, and a film on YouTube (stored as
 * the video's id, packages/vocab). An episode is made by itself (POST …/episodes), so it has an id
 * a thumbnail can be stored under at once; the project is then saved whole, its episodes in order
 * by their ids, and an episode left out is deleted. A draft until published; its public address is
 * /project/<id>, which nothing on the site links to.
 *
 * An episode has two galleries (#52): stills from the film and photos from behind the scenes. A
 * picture is uploaded for its episode and stored at once, like a thumbnail (R2, covers/<id>); its
 * order, its gallery and its caption are saved with the project, and a picture left out of a
 * gallery that is sent is deleted. An episode has a public page of its own, /project/<id>/<episode>.
 */
import { GALLERIES, type Gallery, parseProject, PROJECT_LIMITS, SHORT_ID } from "@openclapper/home-vocab";
import { currentUser, requireUser, shortId } from "./auth.ts";
import { HttpError, json, readJson, type Router } from "./http.ts";
import type { Ctx, Env } from "./index.ts";
import { coverKey, putCover } from "./lists.ts";
import { checked, FieldError } from "./validate.ts";

interface ProjectRow { id: string; user_id: string; name: string; description: string | null; thumb: string | null; published_at: string | null; created_at: string; updated_at: string }
interface EpisodeRow { id: string; project_id: string; position: number; name: string; description: string | null; thumb: string | null; youtube: string | null }

const projectRow = (env: Env, id: string) => (SHORT_ID.test(id) ? env.DB.prepare("SELECT * FROM projects WHERE id = ?1").bind(id).first<ProjectRow>() : null);

async function ownProject(ctx: Ctx, id: string): Promise<ProjectRow> {
  const user = await requireUser(ctx);
  const row = await projectRow(ctx.env, id);
  if (!row || row.user_id !== user.id) throw new HttpError(404, "project not found");
  return row;
}

interface PictureRow { id: string; episode_id: string; gallery: Gallery; position: number; caption: string | null; width: number; height: number }
type Pictures = Map<string, PictureRow[]>;
const pictureOut = (p: PictureRow) => ({ id: p.id, caption: p.caption, width: p.width, height: p.height });
/** Every picture of a project's episodes, by episode, in order. */
async function picturesOf(env: Env, projectId: string): Promise<Pictures> {
  const { results } = await env.DB.prepare("SELECT x.id, x.episode_id, x.gallery, x.position, x.caption, x.width, x.height FROM episode_pictures x JOIN episodes e ON e.id = x.episode_id WHERE e.project_id = ?1 ORDER BY x.position, x.created_at").bind(projectId).all<PictureRow>();
  const out: Pictures = new Map();
  for (const r of results) out.set(r.episode_id, [...(out.get(r.episode_id) ?? []), r]);
  return out;
}
const episodeOut = (e: EpisodeRow, pictures: Pictures = new Map()) => ({ id: e.id, name: e.name, description: e.description, thumb: e.thumb, youtube: e.youtube, ...Object.fromEntries(GALLERIES.map((g) => [g, (pictures.get(e.id) ?? []).filter((p) => p.gallery === g).map(pictureOut)])) });
const episodesOut = async (env: Env, id: string) => { const pictures = await picturesOf(env, id); return (await episodesOf(env, id)).map((e) => episodeOut(e, pictures)); };
const episodesOf = async (env: Env, id: string) => (await env.DB.prepare("SELECT id, project_id, position, name, description, thumb, youtube FROM episodes WHERE project_id = ?1 ORDER BY position").bind(id).all<EpisodeRow>()).results;
const editable = async (env: Env, row: ProjectRow) => ({ project: { id: row.id, name: row.name, description: row.description, thumb: row.thumb, published: row.published_at !== null, updated_at: row.updated_at }, episodes: await episodesOut(env, row.id) });

async function ownEpisode(ctx: Ctx, id: string, episode: string): Promise<EpisodeRow> {
  await ownProject(ctx, id);
  const row = SHORT_ID.test(episode) ? await ctx.env.DB.prepare("SELECT id, project_id, position, name, description, thumb, youtube FROM episodes WHERE id = ?1 AND project_id = ?2").bind(episode, id).first<EpisodeRow>() : null;
  if (!row) throw new HttpError(404, "episode not found");
  return row;
}

export function registerProjects(router: Router<Ctx>) {
  router.on("GET", "/api/me/projects", async (ctx) => {
    const user = await requireUser(ctx);
    const { results } = await ctx.env.DB.prepare("SELECT p.id, p.name, p.thumb, p.published_at, p.updated_at, (SELECT count(*) FROM episodes e WHERE e.project_id = p.id) AS episodes FROM projects p WHERE p.user_id = ?1 ORDER BY p.updated_at DESC")
      .bind(user.id).all<{ id: string; name: string; thumb: string | null; published_at: string | null; updated_at: string; episodes: number }>();
    return json({ projects: results.map((r) => ({ id: r.id, name: r.name, thumb: r.thumb, published: r.published_at !== null, updated_at: r.updated_at, episodes: r.episodes })) });
  });

  /** A new draft: JSON { name }. */
  router.on("POST", "/api/me/projects", async (ctx) => {
    const user = await requireUser(ctx);
    const body = await readJson<unknown>(ctx.request);
    const p = checked(() => parseProject(body));
    const id = shortId();
    const now = new Date().toISOString();
    await ctx.env.DB.prepare("INSERT INTO projects (id, user_id, name, description, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?5)").bind(id, user.id, p.name, p.description, now).run();
    return json({ id }, 201);
  });

  router.on("GET", "/api/me/projects/:id", async (ctx, { id }) => json(await editable(ctx.env, await ownProject(ctx, id))));

  /**
   * The whole project as the editor holds it: its episodes in order, each by its id. An episode that
   * is not sent is deleted, with its thumbnail; one the project does not have is refused.
   */
  router.on("PUT", "/api/me/projects/:id", async (ctx, { id }) => {
    const row = await ownProject(ctx, id);
    const body = await readJson<unknown>(ctx.request);
    const p = checked(() => parseProject(body));
    const { env } = ctx;
    const have = await episodesOf(env, id);
    const unknown = p.episodes.findIndex((e) => !have.some((h) => h.id === e.id));
    if (unknown !== -1) throw new FieldError(`episodes.${unknown}`, "unknown episode");
    const gone = have.filter((h) => !p.episodes.some((e) => e.id === h.id));
    // The galleries: a picture must be its episode's own; one that a gallery which was sent leaves out goes, as do those of an episode that goes.
    const pictures = await picturesOf(env, id);
    const dropped: string[] = gone.flatMap((g) => (pictures.get(g.id) ?? []).map((x) => x.id));
    for (const [i, e] of p.episodes.entries()) {
      const mine = pictures.get(e.id) ?? [];
      for (const g of GALLERIES) {
        const foreign = (e[g] ?? []).findIndex((x) => !mine.some((m) => m.id === x.id));
        if (foreign !== -1) throw new FieldError(`episodes.${i}.${g}.${foreign}`, "unknown picture");
      }
      const kept = new Set(GALLERIES.flatMap((g) => (e[g] ?? []).map((x) => x.id)));
      dropped.push(...mine.filter((m) => e[m.gallery] !== null && !kept.has(m.id)).map((m) => m.id));
    }
    const objects = [...gone.flatMap((g) => (g.thumb ? [coverKey(g.thumb)] : [])), ...dropped.map(coverKey)];
    if (objects.length) await env.MEDIA.delete(objects);
    const now = new Date().toISOString();
    await env.DB.batch([
      env.DB.prepare("UPDATE projects SET name = ?2, description = ?3, published_at = ?4, updated_at = ?5 WHERE id = ?1").bind(id, p.name, p.description, p.published ? row.published_at ?? now : null, now),
      ...gone.map((g) => env.DB.prepare("DELETE FROM episodes WHERE id = ?1").bind(g.id)),
      ...p.episodes.map((e, i) => env.DB.prepare("UPDATE episodes SET position = ?2, name = ?3, description = ?4, youtube = ?5 WHERE id = ?1").bind(e.id, i, e.name, e.description, e.youtube)),
      ...dropped.map((x) => env.DB.prepare("DELETE FROM episode_pictures WHERE id = ?1").bind(x)),
      ...p.episodes.flatMap((e) => GALLERIES.flatMap((g) => (e[g] ?? []).map((x, n) => env.DB.prepare("UPDATE episode_pictures SET gallery = ?2, position = ?3, caption = ?4 WHERE id = ?1").bind(x.id, g, n, x.caption)))),
    ]);
    return json(await editable(env, (await projectRow(env, id))!));
  });

  /** The thumbnails and the galleries' pictures go first, then the rows; the episodes explicitly (D1 does not run ON DELETE CASCADE everywhere, admin.ts). */
  router.on("DELETE", "/api/me/projects/:id", async (ctx, { id }) => {
    const row = await ownProject(ctx, id);
    const thumbs = [row.thumb, ...(await episodesOf(ctx.env, id)).map((e) => e.thumb), ...[...(await picturesOf(ctx.env, id)).values()].flat().map((x) => x.id)].flatMap((t) => (t ? [coverKey(t)] : []));
    if (thumbs.length) await ctx.env.MEDIA.delete(thumbs);
    await ctx.env.DB.batch([ctx.env.DB.prepare("DELETE FROM episode_pictures WHERE episode_id IN (SELECT id FROM episodes WHERE project_id = ?1)").bind(id), ctx.env.DB.prepare("DELETE FROM episodes WHERE project_id = ?1").bind(id), ctx.env.DB.prepare("DELETE FROM projects WHERE id = ?1").bind(id)]);
    return json({ ok: true });
  });

  /** A new episode at the end, with a name to start from: it exists at once, so a thumbnail can be stored for it. */
  router.on("POST", "/api/me/projects/:id/episodes", async (ctx, { id }) => {
    await ownProject(ctx, id);
    const n = await ctx.env.DB.prepare("SELECT count(*) AS n, coalesce(max(position), -1) AS last FROM episodes WHERE project_id = ?1").bind(id).first<{ n: number; last: number }>();
    if (n!.n >= PROJECT_LIMITS.episodes) throw new HttpError(409, `at most ${PROJECT_LIMITS.episodes} episodes`);
    const episode: EpisodeRow = { id: shortId(), project_id: id, position: n!.last + 1, name: `Episode ${n!.n + 1}`, description: null, thumb: null, youtube: null };
    const now = new Date().toISOString();
    await ctx.env.DB.batch([
      ctx.env.DB.prepare("INSERT INTO episodes (id, project_id, position, name, created_at) VALUES (?1, ?2, ?3, ?4, ?5)").bind(episode.id, id, episode.position, episode.name, now),
      ctx.env.DB.prepare("UPDATE projects SET updated_at = ?2 WHERE id = ?1").bind(id, now),
    ]);
    return json({ episode: episodeOut(episode) }, 201);
  });

  /** The project's thumbnail: the body is the image; it replaces the one before, under a new id. Stored at once, apart from the project's Save. */
  router.on("PUT", "/api/me/projects/:id/thumb", async (ctx, { id }) => {
    const row = await ownProject(ctx, id);
    const thumb = await putCover(ctx, { project_id: id });
    await ctx.env.DB.prepare("UPDATE projects SET thumb = ?2, updated_at = ?3 WHERE id = ?1").bind(id, thumb, new Date().toISOString()).run();
    if (row.thumb) await ctx.env.MEDIA.delete(coverKey(row.thumb));
    return json({ thumb }, 201);
  });

  router.on("DELETE", "/api/me/projects/:id/thumb", async (ctx, { id }) => {
    const row = await ownProject(ctx, id);
    if (row.thumb) await ctx.env.MEDIA.delete(coverKey(row.thumb));
    await ctx.env.DB.prepare("UPDATE projects SET thumb = NULL, updated_at = ?2 WHERE id = ?1").bind(id, new Date().toISOString()).run();
    return json({ ok: true });
  });

  /** An episode's thumbnail, the same way. */
  router.on("PUT", "/api/me/projects/:id/episodes/:episode/thumb", async (ctx, { id, episode }) => {
    const row = await ownEpisode(ctx, id, episode);
    const thumb = await putCover(ctx, { project_id: id, episode_id: episode });
    await ctx.env.DB.prepare("UPDATE episodes SET thumb = ?2 WHERE id = ?1").bind(episode, thumb).run();
    if (row.thumb) await ctx.env.MEDIA.delete(coverKey(row.thumb));
    return json({ thumb }, 201);
  });

  router.on("DELETE", "/api/me/projects/:id/episodes/:episode/thumb", async (ctx, { id, episode }) => {
    const row = await ownEpisode(ctx, id, episode);
    if (row.thumb) await ctx.env.MEDIA.delete(coverKey(row.thumb));
    await ctx.env.DB.prepare("UPDATE episodes SET thumb = NULL WHERE id = ?1").bind(episode).run();
    return json({ ok: true });
  });

  /**
   * A picture into a gallery of an episode (#52): the body is the image, `?gallery=stills|bts&w=<px>&h=<px>` say
   * where it goes and how large it is (the page scaled it and knows). Stored at once, at the gallery's end.
   */
  router.on("POST", "/api/me/projects/:id/episodes/:episode/pictures", async (ctx, { id, episode }) => {
    await ownEpisode(ctx, id, episode);
    const q = new URL(ctx.request.url).searchParams;
    const gallery = q.get("gallery") as Gallery, width = Number(q.get("w")), height = Number(q.get("h"));
    if (!(GALLERIES as readonly string[]).includes(gallery)) throw new FieldError("gallery", "a gallery is stills or bts");
    if (![width, height].every((n) => Number.isInteger(n) && n > 0 && n <= 8000)) throw new FieldError("w", "the picture's size is missing");
    const n = await ctx.env.DB.prepare("SELECT count(*) AS n, coalesce(max(position), -1) AS last FROM episode_pictures WHERE episode_id = ?1 AND gallery = ?2").bind(episode, gallery).first<{ n: number; last: number }>();
    if (n!.n >= PROJECT_LIMITS.pictures) throw new HttpError(409, `at most ${PROJECT_LIMITS.pictures} pictures in a gallery`);
    const picture: PictureRow = { id: await putCover(ctx, { project_id: id, episode_id: episode, gallery }), episode_id: episode, gallery, position: n!.last + 1, caption: null, width, height };
    await ctx.env.DB.prepare("INSERT INTO episode_pictures (id, episode_id, gallery, position, width, height, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)").bind(picture.id, episode, gallery, picture.position, width, height, new Date().toISOString()).run();
    return json({ picture: pictureOut(picture) }, 201);
  });

  /** A published project, for everyone; a draft only for its author (the editor's "View"). */
  router.on("GET", "/api/projects/:id", async (ctx, { id }) => {
    const row = await projectRow(ctx.env, id);
    const user = row && row.published_at === null ? await currentUser(ctx) : null;
    if (!row || (row.published_at === null && user?.id !== row.user_id)) throw new HttpError(404, "project not found");
    const [episodes, author] = await Promise.all([episodesOut(ctx.env, id), ctx.env.DB.prepare("SELECT name FROM users WHERE id = ?1").bind(row.user_id).first<{ name: string }>()]);
    return json({
      project: { id: row.id, name: row.name, description: row.description, thumb: row.thumb, author: author?.name ?? "", published: row.published_at !== null, published_at: row.published_at, updated_at: row.updated_at },
      episodes,
    });
  });
}
