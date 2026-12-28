/**
 * Notes on a film (#35) as the API takes them and the author's page sends them: a marker's place in
 * the film and what is written to it later.
 */
import { parseTimecode, SHORT_ID } from "./lists.ts";
import { SubmissionError } from "./submissions.ts";

export const NOTE_LIMITS = {
  title: 160,
  text: 4000,
  /** Markers on one film. */
  markers: 2000,
} as const;

/** The steps the clock is moved by to sync it with the film again, in seconds. */
export const CLOCK_STEPS = [-30, -15, -1, 1, 15, 30] as const;

/** What can be changed on a marker; a field that is not sent stays as it is. */
export interface MarkerPatch {
  /** Where in the film, in seconds. */
  at?: number;
  title?: string | null;
  text?: string | null;
  /** A still is to be taken here. */
  still?: boolean;
  /** The still uploaded for it (in the library), or null to let go of it. */
  still_id?: string | null;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function text(v: unknown, field: string, max: number): string | null {
  if (v === null) return null;
  if (typeof v !== "string") throw new SubmissionError(field, `${field} must be text`);
  const t = v.trim();
  if (t.length > max) throw new SubmissionError(field, `longer than ${max} characters`);
  return t || null;
}

/** A marker's place: seconds, or a time as it is typed (`1:23:45`). A marker always has one. */
export function parseMarkerAt(v: unknown, field = "at"): number {
  const at = parseTimecode(v, field);
  if (at === null) throw new SubmissionError(field, "a time in the film looks like 1:23:45");
  return at;
}

export function parseMarkerPatch(v: unknown): MarkerPatch {
  if (!isRecord(v)) throw new SubmissionError("body", "expected an object");
  const out: MarkerPatch = {};
  if (v.at !== undefined) out.at = parseMarkerAt(v.at);
  if (v.title !== undefined) out.title = text(v.title, "title", NOTE_LIMITS.title);
  if (v.text !== undefined) out.text = text(v.text, "text", NOTE_LIMITS.text);
  if (v.still !== undefined) { if (typeof v.still !== "boolean") throw new SubmissionError("still", "still must be true or false"); out.still = v.still; }
  if (v.still_id !== undefined) {
    if (v.still_id !== null && (typeof v.still_id !== "string" || !SHORT_ID.test(v.still_id))) throw new SubmissionError("still_id", "unknown still");
    out.still_id = v.still_id as string | null;
  }
  return out;
}

/** The clock as the page keeps it: the seconds counted up to the last start, pause or step, and when it was started (null: paused). */
export interface Clock { base: number; since: number | null }

/** What the clock shows at `now` (ms), in seconds; never below zero. */
export const clockAt = (c: Clock, now: number): number => Math.max(0, c.base + (c.since === null ? 0 : (now - c.since) / 1000));
/** Started, or paused where it stands. */
export const clockToggle = (c: Clock, now: number): Clock => (c.since === null ? { base: c.base, since: now } : { base: clockAt(c, now), since: null });
/** Moved by `seconds` (a step, either way), running on if it ran. */
export const clockStep = (c: Clock, seconds: number, now: number): Clock => ({ base: Math.max(0, clockAt(c, now) + seconds), since: c.since === null ? null : now });
/** Set to `seconds` (a time that was typed), running on if it ran. */
export const clockSet = (c: Clock, seconds: number, now: number): Clock => ({ base: Math.max(0, seconds), since: c.since === null ? null : now });
