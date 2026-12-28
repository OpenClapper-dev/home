/**
 * The commentary on a film on a list (#51): the author goes through the film by its markers, with a
 * still where they have one and text between. Its markers are copied from the notes on the film
 * (notes.ts) once; nothing is kept in step afterwards. Stored whole with its list entry.
 */
import { type Block, parseDoc, parseTimecode, SHORT_ID, type TextBlock } from "./lists.ts";
import { SubmissionError } from "./submissions.ts";

export const COMMENTARY_LIMITS = {
  title: 160,
  /** Shown on the list where a reader's note would be, so about as short. */
  abstract: 600,
  markerTitle: 160,
  markerText: 4000,
  /** Markers and text sections together. */
  parts: 300,
} as const;

/** The kinds of block a text section has: no headings (the markers' titles are the headings), and no stills or spaces. */
export const COMMENTARY_KINDS = ["p", "quote", "li", "ol"] as const;

/** A place in the film: its time, what happens there, and a still from the author's library. */
export interface CommentaryMarker { kind: "marker"; at: number; title: string | null; text: string | null; still: string | null }
/** Text between markers: paragraphs, quotes and lists, with bold and italic. No links. */
export interface CommentaryText { kind: "text"; blocks: TextBlock[] }
export type CommentaryPart = CommentaryMarker | CommentaryText;
export interface Commentary { title: string | null; abstract: string | null; parts: CommentaryPart[] }

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function line(v: unknown, field: string, max: number): string | null {
  if (v === undefined || v === null) return null;
  if (typeof v !== "string") throw new SubmissionError(field, `${field} must be text`);
  const t = v.trim();
  if (t.length > max) throw new SubmissionError(field, `longer than ${max} characters`);
  return t || null;
}

/** A plain text as a commentary of one text section, an empty line starting a paragraph: what a commentary was before #51, and what an import carries. */
export function commentaryFromText(text: string): Commentary | null {
  const blocks: TextBlock[] = text.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => ({ type: "p", spans: [{ text: p }] }));
  return blocks.length ? { title: null, abstract: null, parts: [{ kind: "text", blocks }] } : null;
}

/** A text section's blocks: what is not a commentary's is made one (a heading becomes a paragraph, a link its text), a still or a space is left out. */
function textBlocks(v: unknown, field: string): TextBlock[] {
  const blocks: Block[] = parseDoc({ blocks: v }, field).blocks;
  return blocks.filter((b): b is TextBlock => b.type !== "still" && b.type !== "space").map((b): TextBlock => ({
    type: (COMMENTARY_KINDS as readonly string[]).includes(b.type) ? b.type : "p",
    spans: b.spans.map(({ text, b: bold, i }) => ({ text, ...(bold ? { b: true as const } : {}), ...(i ? { i: true as const } : {}) })),
  })).filter((b) => b.spans.some((s) => s.text.trim()));
}

/**
 * A commentary as the API takes it. Nothing in it (no title, no abstract, no part with anything in it)
 * is no commentary: null. A string is taken as the plain text a commentary once was.
 */
export function parseCommentary(v: unknown, field = "commentary"): Commentary | null {
  if (v === undefined || v === null) return null;
  if (typeof v === "string") return commentaryFromText(v);
  if (!isRecord(v)) throw new SubmissionError(field, "expected a commentary");
  const raw = v.parts === undefined || v.parts === null ? [] : v.parts;
  if (!Array.isArray(raw)) throw new SubmissionError(`${field}.parts`, "parts must be a list");
  if (raw.length > COMMENTARY_LIMITS.parts) throw new SubmissionError(`${field}.parts`, `at most ${COMMENTARY_LIMITS.parts} markers and texts`);
  const parts: CommentaryPart[] = [];
  raw.forEach((p: unknown, i: number) => {
    const f = `${field}.parts.${i}`;
    if (!isRecord(p)) throw new SubmissionError(f, "expected a marker or a text");
    if (p.kind === "text") {
      const blocks = textBlocks(p.blocks, f);
      if (blocks.length) parts.push({ kind: "text", blocks });
    } else if (p.kind === "marker") {
      const at = parseTimecode(p.at, `${f}.at`);
      if (at === null) throw new SubmissionError(`${f}.at`, "a time in the film looks like 1:23:45");
      if (p.still !== undefined && p.still !== null && (typeof p.still !== "string" || !SHORT_ID.test(p.still))) throw new SubmissionError(`${f}.still`, "unknown still");
      parts.push({ kind: "marker", at, title: line(p.title, `${f}.title`, COMMENTARY_LIMITS.markerTitle), text: line(p.text, `${f}.text`, COMMENTARY_LIMITS.markerText), still: (p.still as string | null | undefined) ?? null });
    } else throw new SubmissionError(f, "expected a marker or a text");
  });
  const title = line(v.title, `${field}.title`, COMMENTARY_LIMITS.title), abstract = line(v.abstract, `${field}.abstract`, COMMENTARY_LIMITS.abstract);
  return title || abstract || parts.length ? { title, abstract, parts } : null;
}

/** The stills a commentary shows, each once, in order. */
export function commentaryStills(c: Commentary | null): string[] {
  const out: string[] = [];
  for (const p of c?.parts ?? []) if (p.kind === "marker" && p.still && !out.includes(p.still)) out.push(p.still);
  return out;
}

/** The commentary without a still that is gone from the library: its markers stay, without a picture. */
export function withoutStill(c: Commentary, still: string): Commentary {
  return { ...c, parts: c.parts.map((p) => (p.kind === "marker" && p.still === still ? { ...p, still: null } : p)) };
}

export const commentaryMarkers = (c: Commentary | null): number => (c?.parts ?? []).filter((p) => p.kind === "marker").length;
