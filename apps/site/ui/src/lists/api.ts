/** The lists API (apps/site/src/lists.ts, articles.ts, stills.ts, films.ts, auth.ts), same origin, with the session cookie. */
import type { Commentary, Doc, Film, ListOrder } from "@openclapper/home-vocab";
import { ApiError } from "../api.ts";

export async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const raw = body instanceof Blob;
  const res = await fetch(path, { method, credentials: "same-origin", headers: { accept: "application/json", ...(body !== undefined && !raw ? { "content-type": "application/json" } : {}) }, body: body === undefined ? undefined : raw ? body : JSON.stringify(body) });
  const data = (await res.json().catch(() => null)) as ({ error?: string; field?: string } & T) | null;
  if (!res.ok) throw new ApiError(res.status, data?.error ?? `HTTP ${res.status}`, data?.field ?? null);
  return data as T;
}

export interface User { id: string; email: string; name: string }
export interface SearchHit { id: number; title: string; original_title: string | null; year: number | null; poster_path: string | null }
/** An entry has a `note` or a `commentary` (the author going through the film by its markers, #51), never both. */
export interface Item { film: Film; note: string | null; commentary: Commentary | null; rating: number | null; tags: string[] }
/**
 * An entry as its author has it: with what is theirs alone (on the public list or hidden, a private note, and how often
 * they watched the film: `seen`, 0 for not yet). `seen` and `rating` are the film's, the same on every list (#50).
 */
export interface OwnItem extends Item { active: boolean; seen: number; private_note: string | null }
export interface ListSummary { id: string; title: string; cover: string | null; published: boolean; updated_at: string; films: number; shown: number; /** "watched": the one list that is always there. */ kind: string | null }
export interface EditableList { list: { id: string; title: string; intro: string | null; cover: string | null; published: boolean; updated_at: string; kind: string | null }; items: OwnItem[]; /** The list's orders (#60): one at least, exactly one of them the main order, each with every film of the list. */ orders: ListOrder[] }
export interface ArticleSummary { id: string; title: string; published: boolean; updated_at: string; films: { id: number; title: string; year: number | null }[]; stills: number }
export interface EditableArticle { article: { id: string; title: string; body: Doc; spoilers: boolean; published: boolean; updated_at: string }; films: Film[] }
/** A still as the library lists it; `used`: how many articles and commentaries show it. */
export interface Still { id: string; film_id: number; film_title: string; film_year: number | null; width: number; height: number; bytes: number; caption: string | null; timecode: number | null; used: number }
/** A still as a page shows it. */
export interface StillInfo { id: string; film_id: number; film_title: string; film_year: number | null; width: number; height: number; caption: string | null; timecode: number | null }
export interface PublicList { list: { id: string; title: string; intro: string | null; cover: string | null; author: string; published: boolean; published_at: string | null; updated_at: string }; items: Item[]; /** The stills the commentaries show. */ stills: Record<string, StillInfo> }
export interface PublicArticle { article: { id: string; title: string; body: Doc; author: string; published: boolean; spoilers: boolean; published_at: string | null; updated_at: string }; films: Film[]; stills: Record<string, StillInfo> }
/** A picture of an episode's gallery (#52): its image is at coverUrl(id). */
export interface Picture { id: string; caption: string | null; width: number; height: number }
/** An episode of a project: `youtube` is the video's id, or null while it is not online; its two galleries, each in order. */
export interface Episode { id: string; name: string; description: string | null; thumb: string | null; youtube: string | null; stills: Picture[]; bts: Picture[] }
export interface ProjectSummary { id: string; name: string; thumb: string | null; published: boolean; updated_at: string; episodes: number }
export interface EditableProject { project: { id: string; name: string; description: string | null; thumb: string | null; published: boolean; updated_at: string }; episodes: Episode[] }
export interface PublicProject { project: { id: string; name: string; description: string | null; thumb: string | null; author: string; published: boolean; published_at: string | null; updated_at: string }; episodes: Episode[] }

/** The editors save by themselves this often, when something changed. */
export const AUTOSAVE_MS = 60_000;

export const coverUrl = (cover: string) => `/media/covers/${cover}`;
export const stillUrl = (id: string, part: "full" | "thumb") => `/media/stills/${id}/${part}`;
export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "");
/** Where a still is shown, as the Worker says it when the still is to be deleted (#51). */
export type StillUse = { kind: "commentary"; list_id: string; list: string; film: string; published: boolean; at: number | null } | { kind: "article"; id: string; title: string; published: boolean };
