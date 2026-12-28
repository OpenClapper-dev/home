/**
 * Projects with episodes (#36) as the API takes them and the author's pages send them. An episode's
 * film is on YouTube: what is stored is the video's id, read from any of the addresses YouTube gives
 * for it, so the page builds the player's address itself and nothing else can be embedded.
 */
import { SHORT_ID } from "./lists.ts";
import { SubmissionError } from "./submissions.ts";

export const PROJECT_LIMITS = {
  name: 160,
  description: 4000,
  episodes: 200,
  /** Pictures in one gallery of an episode. */
  pictures: 40,
  caption: 300,
} as const;

/** The two galleries of an episode (#52): stills from the film, and photos from behind the scenes. */
export const GALLERIES = ["stills", "bts"] as const;
export type Gallery = (typeof GALLERIES)[number];
export const GALLERY_LABEL: Record<Gallery, string> = { stills: "Stills", bts: "Behind the scenes" };
/** A picture of a gallery as it is saved with its project: which one, and its caption. Its image was uploaded before. */
export interface PictureInput { id: string; caption: string | null }

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const YOUTUBE_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"];

/**
 * The id of a video from what a person pastes: a watch address, a short one (youtu.be), an embed,
 * shorts or live address, or the id itself. Null when it is none of these.
 */
export function youtubeId(v: string): string | null {
  const s = v.trim();
  if (YOUTUBE_ID.test(s)) return s;
  let url: URL;
  try { url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { return null; }
  const host = url.hostname.toLowerCase();
  let id: string | null = null;
  if (host === "youtu.be") id = url.pathname.slice(1).split("/")[0];
  else if (YOUTUBE_HOSTS.includes(host)) {
    const [, first, second] = url.pathname.split("/");
    if (first === "watch") id = url.searchParams.get("v");
    else if (first === "embed" || first === "shorts" || first === "live" || first === "v") id = second ?? null;
  }
  return id && YOUTUBE_ID.test(id) ? id : null;
}

/** Where a video is watched on YouTube, and what the page's player loads (the domain that sets no cookie before play). */
export const youtubeWatchUrl = (id: string) => `https://www.youtube.com/watch?v=${id}`;
export const youtubeEmbedUrl = (id: string) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`;

export interface EpisodeInput {
  /** The episode's id: episodes are made one by one (POST …/episodes) and saved with the project by their ids. */
  id: string;
  name: string;
  description: string | null;
  /** The video's id on YouTube, or null: not online yet. */
  youtube: string | null;
  /** The galleries, each in order; a picture that is left out is deleted. Null: not sent, the gallery stays as it is. */
  stills: PictureInput[] | null;
  bts: PictureInput[] | null;
}
export interface ProjectInput {
  name: string;
  description: string | null;
  published: boolean;
  /** In order. An episode that is left out is deleted. */
  episodes: EpisodeInput[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function text(v: unknown, field: string, max: number): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new SubmissionError(field, `${field} must be text`);
  const t = v.trim();
  if (t.length > max) throw new SubmissionError(field, `longer than ${max} characters`);
  return t || null;
}

function pictures(v: unknown, field: string, taken: Set<string>): PictureInput[] | null {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v)) throw new SubmissionError(field, "a gallery is a list of pictures");
  if (v.length > PROJECT_LIMITS.pictures) throw new SubmissionError(field, `at most ${PROJECT_LIMITS.pictures} pictures in a gallery`);
  return v.map((p: unknown, i: number): PictureInput => {
    const f = `${field}.${i}`;
    if (!isRecord(p) || typeof p.id !== "string" || !SHORT_ID.test(p.id) || taken.has(p.id)) throw new SubmissionError(f, "unknown picture");
    taken.add(p.id);
    return { id: p.id, caption: text(p.caption, `${f}.caption`, PROJECT_LIMITS.caption) };
  });
}

export function parseProject(v: unknown): ProjectInput {
  if (!isRecord(v)) throw new SubmissionError("body", "expected an object");
  const name = text(v.name, "name", PROJECT_LIMITS.name);
  if (!name) throw new SubmissionError("name", "the project needs a name");
  const raw = v.episodes === undefined || v.episodes === null ? [] : v.episodes;
  if (!Array.isArray(raw)) throw new SubmissionError("episodes", "episodes must be a list");
  if (raw.length > PROJECT_LIMITS.episodes) throw new SubmissionError("episodes", `at most ${PROJECT_LIMITS.episodes} episodes`);
  const seen = new Set<string>();
  const episodes = raw.map((e: unknown, i: number): EpisodeInput => {
    const f = `episodes.${i}`;
    if (!isRecord(e)) throw new SubmissionError(f, "expected an object");
    if (typeof e.id !== "string" || !SHORT_ID.test(e.id) || seen.has(e.id)) throw new SubmissionError(f, "unknown episode");
    seen.add(e.id);
    const epName = text(e.name, `${f}.name`, PROJECT_LIMITS.name);
    if (!epName) throw new SubmissionError(`${f}.name`, "an episode needs a name");
    let youtube: string | null = null;
    if (e.youtube !== undefined && e.youtube !== null && e.youtube !== "") {
      youtube = typeof e.youtube === "string" ? youtubeId(e.youtube) : null;
      if (!youtube) throw new SubmissionError(`${f}.youtube`, "this is not the address of a video on YouTube");
    }
    const taken = new Set<string>();
    return { id: e.id, name: epName, description: text(e.description, `${f}.description`, PROJECT_LIMITS.description), youtube, stills: pictures(e.stills, `${f}.stills`, taken), bts: pictures(e.bts, `${f}.bts`, taken) };
  });
  return { name, description: text(v.description, "description", PROJECT_LIMITS.description), published: v.published === true, episodes };
}
