/**
 * Film lists and articles (issue #16) as the API takes them and the author's pages send them. An
 * article's body is a document of blocks, not markup: the editor writes it, the page renders it,
 * and neither ever handles HTML from a person. New block kinds are added here first.
 */
import { SubmissionError } from "./submissions.ts";
import { type Commentary, parseCommentary } from "./commentary.ts";
import { type ListOrder, parseOrders } from "./orders.ts";

export const LIST_LIMITS = {
  title: 160,
  intro: 2000,
  note: 2000,
  commentary: 6000,
  items: 500,
  tags: 12,
  tag: 40,
  caption: 300,
  blocks: 400,
  blockText: 8000,
  href: 2000,
  relations: 50,
} as const;

/** The author's own rating of a film on a list, in half stars: whole numbers, 1 to this (five stars). */
export const RATING_MAX = 10;
/** How often a film can be said to have been watched. */
export const SEEN_MAX = 999;
/** The name of the one list every user has from the start (#50): fixed. */
export const WATCHED_TITLE = "Watched";

/** Ids of lists, articles and stills: short, random, lowercase (the Worker makes them). */
export const SHORT_ID = /^[a-z0-9]{8,24}$/;

/**
 * The roles of a film's crew that the site keeps: the heads of department and the few others people
 * look for, in the order they are shown. TMDB has many more jobs and fills them unevenly (a gaffer
 * is named on few films), so every role is optional on every film.
 */
export const CREW_ROLES = ["director", "cinematography", "writer", "music", "editing", "production_design", "art_direction", "set_decoration", "costume", "makeup_hair", "gaffer", "key_grip", "sound", "sound_design", "producer", "casting", "first_ad", "vfx", "stunts"] as const;
export type CrewRole = (typeof CREW_ROLES)[number];
export type Crew = Partial<Record<CrewRole, string[]>>;
export const CREW_LABEL: Record<CrewRole, string> = {
  director: "Director", cinematography: "Cinematography", writer: "Writer", music: "Music", editing: "Editing", production_design: "Production design", art_direction: "Art direction",
  set_decoration: "Set decoration", costume: "Costume", makeup_hair: "Makeup and hair", gaffer: "Gaffer", key_grip: "Key grip", sound: "Sound", sound_design: "Sound design", producer: "Producer",
  casting: "Casting", first_ad: "First assistant director", vfx: "Visual effects", stunts: "Stunts",
};
/** An actor and the character played, as TMDB has it; some entries have no character. */
export interface CastMember { name: string; character: string | null }
/** The four credits a film shows before its crew is opened. */
export const CREW_LEAD: readonly CrewRole[] = ["director", "cinematography", "writer", "music"];

/** A film as the site keeps it (the TMDB snapshot). */
export interface Film {
  id: number;
  title: string;
  original_title: string | null;
  year: number | null;
  directors: string[];
  /** Who TMDB names for each role, the director among them. Best effort: a role TMDB names nobody for is absent, and a film stored before the crew was kept has none until the cron fetched it again. */
  crew: Crew;
  /** The first actors TMDB bills, in billing order. Empty when TMDB has none, or for a film stored before the cast was kept. */
  cast: CastMember[];
  runtime: number | null;
  poster_path: string | null;
}

/** Posters stay on TMDB's image server; only the path is stored. */
export const posterUrl = (path: string, size: "w92" | "w185" | "w342" | "w500" = "w185") => `https://image.tmdb.org/t/p/${size}${path}`;
/** A film's page on TMDB: the id is TMDB's, so the address needs no request. */
export const filmUrl = (id: number) => `https://www.themoviedb.org/movie/${id}`;

// ---------- The document ----------

/** A run of text with its marks; `href` makes it a link. */
export interface Span {
  text: string;
  b?: true;
  i?: true;
  href?: string;
}
export const TEXT_KINDS = ["p", "h1", "h2", "h3", "quote", "li", "ol"] as const;
/**
 * Paragraph, three levels of heading (under the article's title), quote, and an item of a bullet
 * list (li) or a numbered one (ol); consecutive items of one kind render as one list.
 */
export type TextKind = (typeof TEXT_KINDS)[number];
export interface TextBlock { type: TextKind; spans: Span[] }
/** A still from the author's library, with the caption it carries in this article. */
export interface StillBlock { type: "still"; id: string; caption: string }
export const SPACES = ["s", "m", "l"] as const;
export type SpaceSize = (typeof SPACES)[number];
/** Empty room between two blocks, in one of three sizes. Empty paragraphs are not shown, so room is asked for. */
export interface SpaceBlock { type: "space"; size: SpaceSize }
export type Block = TextBlock | StillBlock | SpaceBlock;
export const isTextBlock = (b: Block): b is TextBlock => b.type !== "still" && b.type !== "space";

/** Where in its film a still is, in seconds. Typed as 1:23:45, 83:45 or plain seconds; shown as h:mm:ss. */
export const TIMECODE_MAX = 24 * 3600 - 1;
export function parseTimecode(v: unknown, field = "timecode"): number | null {
  if (v === undefined || v === null || v === "") return null;
  let seconds: number;
  if (typeof v === "number") seconds = v;
  else if (typeof v === "string" && /^\d{1,5}(:[0-5]?\d){0,2}$/.test(v.trim())) seconds = v.trim().split(":").reduce((n, part) => n * 60 + Number(part), 0);
  else throw new SubmissionError(field, "a time in the film looks like 1:23:45");
  if (!Number.isInteger(seconds) || seconds < 0 || seconds > TIMECODE_MAX) throw new SubmissionError(field, "a time in the film looks like 1:23:45");
  return seconds;
}
export function formatTimecode(seconds: number): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${Math.floor(seconds / 3600)}:${two(Math.floor(seconds / 60) % 60)}:${two(seconds % 60)}`;
}
export interface Doc { blocks: Block[] }

export const EMPTY_DOC: Doc = { blocks: [] };

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Links leave the site only over http(s) or as mail: never a script or data URL. */
export const isSafeHref = (v: string) => /^(https?:\/\/|mailto:)[^\s]+$/i.test(v) && v.length <= LIST_LIMITS.href;

function span(v: unknown, field: string): Span | null {
  if (!isRecord(v) || typeof v.text !== "string") throw new SubmissionError(field, "expected a run of text");
  if (!v.text) return null;
  const out: Span = { text: v.text };
  if (v.b === true) out.b = true;
  if (v.i === true) out.i = true;
  if (v.href !== undefined && v.href !== null) {
    if (typeof v.href !== "string" || !isSafeHref(v.href)) throw new SubmissionError(field, "a link must start with https://, http:// or mailto:");
    out.href = v.href;
  }
  return out;
}

const sameMarks = (a: Span, b: Span) => a.b === b.b && a.i === b.i && a.href === b.href;

/** Runs with the same marks are joined, so a document does not grow with every edit. */
export function joinSpans(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && sameMarks(last, s)) last.text += s.text;
    else if (s.text) out.push({ ...s });
  }
  return out;
}

export function parseDoc(v: unknown, field = "body"): Doc {
  if (!isRecord(v) || !Array.isArray(v.blocks)) throw new SubmissionError(field, "expected a document");
  if (v.blocks.length > LIST_LIMITS.blocks) throw new SubmissionError(field, `at most ${LIST_LIMITS.blocks} blocks`);
  const blocks: Block[] = v.blocks.map((b: unknown, i: number): Block => {
    const f = `${field}.${i}`;
    if (!isRecord(b)) throw new SubmissionError(f, "expected a block");
    if (b.type === "still") {
      if (typeof b.id !== "string" || !SHORT_ID.test(b.id)) throw new SubmissionError(f, "unknown still");
      const caption = typeof b.caption === "string" ? b.caption.trim() : "";
      if (caption.length > LIST_LIMITS.caption) throw new SubmissionError(f, `the caption is longer than ${LIST_LIMITS.caption} characters`);
      return { type: "still", id: b.id, caption };
    }
    if (b.type === "space") {
      if (!(SPACES as readonly string[]).includes(b.size as string)) throw new SubmissionError(f, "a space is s, m or l");
      return { type: "space", size: b.size as SpaceSize };
    }
    if (!(TEXT_KINDS as readonly string[]).includes(b.type as string)) throw new SubmissionError(f, "unknown kind of block");
    if (!Array.isArray(b.spans)) throw new SubmissionError(f, "expected text");
    const spans = joinSpans(b.spans.map((s: unknown) => span(s, f)).filter((s): s is Span => s !== null));
    if (spans.reduce((n, s) => n + s.text.length, 0) > LIST_LIMITS.blockText) throw new SubmissionError(f, `a block is longer than ${LIST_LIMITS.blockText} characters`);
    return { type: b.type as TextKind, spans };
  });
  return { blocks };
}

/** The stills a document embeds, in order, each once. */
export function stillIds(doc: Doc): string[] {
  const out: string[] = [];
  for (const b of doc.blocks) if (b.type === "still" && !out.includes(b.id)) out.push(b.id);
  return out;
}

// ---------- A list ----------

export interface ListItemInput {
  film_id: number;
  /** A short note readers see. An entry has a note or a commentary, never both: with a commentary the note is null. */
  note: string | null;
  /** The author going through the film by its markers (commentary.ts, #51). Readers open it on the entry. */
  commentary: Commentary | null;
  rating: number | null;
  tags: string[];
  /** On the public list. A hidden entry stays on the list for its author and is left out of everything public. */
  active: boolean;
  /** Whether the author has watched the film: theirs, never public, and the film's, not the entry's (#50): the same on every list. */
  watched: boolean;
  /** How often they watched it, where that is said; null leaves the count to `watched` (once at least, or not at all). */
  seen: number | null;
  /** A note for the author alone, beside `note`, which readers see. */
  private_note: string | null;
}
export interface ListInput {
  title: string;
  intro: string | null;
  published: boolean;
  items: ListItemInput[];
  /** The orders of the list (#60), or null when none were sent: the items are then in the main order as they come. */
  orders: ListOrder[] | null;
}

function text(v: unknown, field: string, max: number): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new SubmissionError(field, `${field} must be text`);
  const t = v.trim();
  if (t.length > max) throw new SubmissionError(field, `longer than ${max} characters`);
  return t || null;
}

const filmId = (v: unknown, field: string): number => {
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1) throw new SubmissionError(field, "unknown film");
  return v;
};

/** Free tags: trimmed, without a leading #, deduplicated without regard to case. */
export function parseTags(v: unknown, field: string): string[] {
  const raw = v === undefined || v === null ? [] : v;
  if (!Array.isArray(raw)) throw new SubmissionError(field, "tags must be a list");
  const out: string[] = [];
  for (const x of raw) {
    if (typeof x !== "string") throw new SubmissionError(field, "a tag must be text");
    const t = x.trim().replace(/^#+/, "").replace(/\s+/g, " ");
    if (!t) continue;
    if (t.length > LIST_LIMITS.tag) throw new SubmissionError(field, `a tag is longer than ${LIST_LIMITS.tag} characters`);
    if (!out.some((o) => o.toLowerCase() === t.toLowerCase())) out.push(t);
  }
  if (out.length > LIST_LIMITS.tags) throw new SubmissionError(field, `at most ${LIST_LIMITS.tags} tags`);
  return out;
}

/**
 * One spelling per tag in a list (#48): a tag that differs only in casing from one an earlier entry
 * carries takes that entry's spelling. Tags belong to their list, so nothing is compared across lists.
 */
export function unifyTags<T extends { tags: string[] }>(items: T[]): T[] {
  const spelling = new Map<string, string>();
  return items.map((it) => {
    const tags = it.tags.map((t) => { const k = t.toLowerCase(); if (!spelling.has(k)) spelling.set(k, t); return spelling.get(k)!; });
    return tags.every((t, i) => t === it.tags[i]) ? it : { ...it, tags };
  });
}

export function parseList(v: unknown): ListInput {
  if (!isRecord(v)) throw new SubmissionError("body", "expected an object");
  const title = text(v.title, "title", LIST_LIMITS.title);
  if (!title) throw new SubmissionError("title", "the list needs a title");
  const raw = v.items === undefined || v.items === null ? [] : v.items;
  if (!Array.isArray(raw)) throw new SubmissionError("items", "items must be a list");
  if (raw.length > LIST_LIMITS.items) throw new SubmissionError("items", `at most ${LIST_LIMITS.items} films`);
  const seen = new Set<number>();
  const items = raw.map((it: unknown, i: number): ListItemInput => {
    const f = `items.${i}`;
    if (!isRecord(it)) throw new SubmissionError(f, "expected an object");
    const film_id = filmId(it.film_id, f);
    if (seen.has(film_id)) throw new SubmissionError(f, "this film is on the list twice");
    seen.add(film_id);
    let rating: number | null = null;
    if (it.rating !== undefined && it.rating !== null) {
      if (typeof it.rating !== "number" || !Number.isInteger(it.rating) || it.rating < 1 || it.rating > RATING_MAX) throw new SubmissionError(`${f}.rating`, `a rating is a whole number of half stars, 1 to ${RATING_MAX}`);
      rating = it.rating;
    }
    let times: number | null = null;
    if (it.seen !== undefined && it.seen !== null) {
      if (typeof it.seen !== "number" || !Number.isInteger(it.seen) || it.seen < 0 || it.seen > SEEN_MAX) throw new SubmissionError(`${f}.seen`, `how often a film was watched is a whole number, 0 to ${SEEN_MAX}`);
      times = it.seen;
    }
    const commentary = parseCommentary(it.commentary, `${f}.commentary`);
    return { film_id, note: commentary ? null : text(it.note, `${f}.note`, LIST_LIMITS.note), commentary, rating, tags: parseTags(it.tags, `${f}.tags`), active: it.active !== false, watched: times !== null ? times > 0 : it.watched === true, seen: times, private_note: text(it.private_note, `${f}.private_note`, LIST_LIMITS.note) };
  });
  return { title, intro: text(v.intro, "intro", LIST_LIMITS.intro), published: v.published === true, items: unifyTags(items), orders: parseOrders(v.orders, items.map((it) => it.film_id)) };
}

// ---------- An article ----------

export interface ArticleInput {
  title: string;
  body: Doc;
  published: boolean;
  /** Spoiler alert: the page shows the article only after the reader said they know. */
  spoilers: boolean;
  /** The films it names: any number, also none. */
  films: number[];
}

export function parseArticle(v: unknown): ArticleInput {
  if (!isRecord(v)) throw new SubmissionError("body", "expected an object");
  const title = text(v.title, "title", LIST_LIMITS.title) ?? "";
  // Public, or a draft: the author's own choice, as for a list.
  const published = v.published === true;
  const films: number[] = [];
  const rawFilms = v.films === undefined || v.films === null ? [] : v.films;
  if (!Array.isArray(rawFilms) || rawFilms.length > LIST_LIMITS.relations) throw new SubmissionError("films", "films must be a list");
  for (const f of rawFilms) { const id = filmId(f, "films"); if (!films.includes(id)) films.push(id); }
  return { title, body: parseDoc(v.body ?? EMPTY_DOC), published, spoilers: v.spoilers === true, films };
}

// ---------- Importing films into a list ----------

/** A list is imported at most this many films at a time: every one of them is looked up on TMDB. */
export const IMPORT_MAX = 200;

/** A film as an import names it: by its title and, to tell it from others of that title, its year; or by its TMDB id. The rest is what an entry of a list can carry. */
export interface ImportEntry {
  title: string | null;
  year: number | null;
  tmdb: number | null;
  note: string | null;
  commentary: string | null;
  rating: number | null;
  tags: string[];
  active: boolean;
  watched: boolean;
  private_note: string | null;
}

/**
 * The films of an import: JSON that is a list of films, or an object with one under `films`. A film
 * is `{ title, year }` (`name` is read as the title, since exports of other tools say that) or
 * `{ tmdb }`; `note`, `commentary`, `rating` (half stars, 1 to 10), `tags`, `watched`, `public` and `private_note`
 * are optional. Strict about its shape, so a mistake is named with its place instead of half a list
 * coming in.
 */
export function parseImport(v: unknown): ImportEntry[] {
  const raw = Array.isArray(v) ? v : isRecord(v) ? v.films : undefined;
  if (!Array.isArray(raw)) throw new SubmissionError("films", "expected a list of films, or an object with a list under \"films\"");
  if (raw.length === 0) throw new SubmissionError("films", "the list of films is empty");
  if (raw.length > IMPORT_MAX) throw new SubmissionError("films", `at most ${IMPORT_MAX} films at a time; this has ${raw.length}`);
  return raw.map((it: unknown, i: number): ImportEntry => {
    const f = `films.${i}`;
    if (!isRecord(it)) throw new SubmissionError(f, "expected an object");
    const title = text(it.title ?? it.name, `${f}.title`, LIST_LIMITS.title);
    const tmdb = it.tmdb === undefined || it.tmdb === null ? null : filmId(it.tmdb, `${f}.tmdb`);
    if (!title && tmdb === null) throw new SubmissionError(f, "a film needs a title or a tmdb id");
    let year: number | null = null;
    if (it.year !== undefined && it.year !== null) {
      if (typeof it.year !== "number" || !Number.isInteger(it.year) || it.year < 1870 || it.year > 2200) throw new SubmissionError(`${f}.year`, "a year is a whole number, like 1956");
      year = it.year;
    }
    let rating: number | null = null;
    if (it.rating !== undefined && it.rating !== null) {
      if (typeof it.rating !== "number" || !Number.isInteger(it.rating) || it.rating < 1 || it.rating > RATING_MAX) throw new SubmissionError(`${f}.rating`, `a rating is a whole number of half stars, 1 to ${RATING_MAX}`);
      rating = it.rating;
    }
    return { title, year, tmdb, note: text(it.note, `${f}.note`, LIST_LIMITS.note), commentary: text(it.commentary, `${f}.commentary`, LIST_LIMITS.commentary), rating, tags: parseTags(it.tags, `${f}.tags`), active: it.public !== false && it.active !== false, watched: it.watched === true, private_note: text(it.private_note, `${f}.private_note`, LIST_LIMITS.note) };
  });
}

/** What a search of the film database gives back for a title, as far as matching needs it. */
export interface ImportHit { id: number; title: string; original_title: string | null; year: number | null }
/** How an imported film stands after the search: one film that is it, several it could be, or nothing. */
export type ImportMatch<H extends ImportHit> = { kind: "exact"; hit: H } | { kind: "choose"; hits: H[] } | { kind: "none" };

const sameTitle = (a: string, b: string | null) => !!b && a.toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{N}]/gu, "") === b.toLowerCase().replace(/&/g, "and").replace(/[^\p{L}\p{N}]/gu, "");

/**
 * Best effort, and never a guess: a film is matched by itself only when exactly one hit has its
 * title (or original title) and its year. Without a year, or with anything less sure, the likely
 * hits are offered to choose from: those within a year of it first.
 */
export function matchImport<H extends ImportHit>(entry: Pick<ImportEntry, "title" | "year">, hits: H[]): ImportMatch<H> {
  if (hits.length === 0 || !entry.title) return { kind: "none" };
  const title = entry.title;
  if (entry.year !== null) {
    const sure = hits.filter((h) => h.year === entry.year && (sameTitle(title, h.title) || sameTitle(title, h.original_title)));
    if (sure.length === 1) return { kind: "exact", hit: sure[0] };
  }
  const near = entry.year === null ? [] : hits.filter((h) => h.year !== null && Math.abs(h.year - entry.year!) <= 1);
  return { kind: "choose", hits: [...near, ...hits.filter((h) => !near.includes(h))].slice(0, 5) };
}
