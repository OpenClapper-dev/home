/** The lists API (apps/site/src/lists.ts, articles.ts, stills.ts, films.ts, auth.ts), same origin, with the session cookie. */
import type { Doc, Film } from "@openclapper/home-vocab";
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
export interface Item { film: Film; note: string | null; rating: number | null; tags: string[] }
/** An entry as its author has it: with what is theirs alone (on the public list or hidden, watched, a private note). */
export interface OwnItem extends Item { active: boolean; watched: boolean; private_note: string | null }
export interface ListSummary { id: string; title: string; cover: string | null; published: boolean; updated_at: string; films: number; shown: number; articles: number }
export interface EditableList { list: { id: string; title: string; intro: string | null; cover: string | null; published: boolean; updated_at: string }; items: OwnItem[] }
/**
 * Where an article stands (apps/site/src/articles.ts): an approved copy exists, it is public, the
 * working copy waits for the owner, the working copy differs from the approved one, the owner sent it
 * back, there is a conversation about it, and the owner wrote in it since the author last read it.
 */
export interface Standing { approved: boolean; published: boolean; review: boolean; submitted_at: string | null; approved_at: string | null; changed: boolean; returned: boolean; thread: boolean; unread: boolean }
export interface ArticleSummary extends Standing { id: string; title: string; updated_at: string; films: { id: number; title: string; year: number | null }[]; lists: number; stills: number }
/** `trusted`: the owner trusts this author, whose articles are public without a review. */
export interface EditableArticle { article: Standing & { id: string; title: string; body: Doc; spoilers: boolean; updated_at: string; trusted: boolean }; films: Film[]; lists: string[] }
/** A still as the library lists it. */
export interface Still { id: string; film_id: number; film_title: string; film_year: number | null; width: number; height: number; bytes: number; caption: string | null; timecode: number | null; used: number }
/** A still as a page shows it. */
export interface StillInfo { id: string; film_id: number; film_title: string; film_year: number | null; width: number; height: number; caption: string | null; timecode: number | null }
export interface Ref { id: string; title: string; spoilers?: boolean }
export interface PublicList { list: { id: string; title: string; intro: string | null; cover: string | null; author: string; published: boolean; published_at: string | null; updated_at: string }; items: (Item & { articles: Ref[] })[]; articles: Ref[] }
export interface PublicArticle { article: { id: string; title: string; body: Doc; author: string; published: boolean; spoilers: boolean; published_at: string | null; updated_at: string }; films: Film[]; lists: Ref[]; stills: Record<string, StillInfo> }

/** The editors save by themselves this often, when something changed. */
export const AUTOSAVE_MS = 60_000;

export const coverUrl = (cover: string) => `/media/covers/${cover}`;
export const stillUrl = (id: string, part: "full" | "thumb") => `/media/stills/${id}/${part}`;
export const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "");
