/**
 * Notes on a film while it runs (#35, apps/site/src/notes.ts). A clock is started with the film and
 * moved by seconds, or set by typing the time, when it has drifted; "Marker" stores a row at once with the clock's time and
 * nothing else, so nothing has to be written while the film runs. A row is filled in whenever there
 * is time (a short title, a description, whether a still is to be taken) and saves as it is typed.
 * A still uploaded on a row goes to the library with the film and the time filled in.
 *
 * The clock is the browser's (packages/vocab, notes.ts): kept in localStorage per film, so it
 * survives a reload and runs on while the page is closed.
 */
import { Banner, Button, Checkbox, cx, Icon, Spinner, TextArea, TextInput } from "@openclapper/home-ui";
import { type Clock, CLOCK_STEPS, clockAt, clockSet, clockStep, clockToggle, type Film, formatTimecode, type MarkerPatch, NOTE_LIMITS, parseTimecode } from "@openclapper/home-vocab";
import { useEffect, useRef, useState } from "preact/hooks";
import { api, day, stillUrl } from "./api.ts";
import { FilmSearch } from "./FilmSearch.tsx";
import { Poster } from "./parts.tsx";
import { ME, navigate } from "./route.ts";
import { uploadStill } from "./Stills.tsx";

interface NotesSummary { id: string; updated_at: string; film: Pick<Film, "id" | "title" | "year" | "poster_path">; markers: number; stills_due: number }
interface Marker { id: string; at: number; title: string | null; text: string | null; still: boolean; still_id: string | null }
interface FilmNotes { notes: { id: string; film: Film; updated_at: string }; markers: Marker[] }

/** A row's changes are sent this long after the last keystroke. */
const SAVE_AFTER_MS = 600;
const STOPPED: Clock = { base: 0, since: null };
const byTime = (a: Marker, b: Marker) => a.at - b.at;
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** The clock of one film's notes, kept in the browser. */
function useClock(id: string): [Clock, (next: Clock) => void] {
  const key = `notes-clock:${id}`;
  const [clock, setClock] = useState<Clock>(() => {
    try { const c = JSON.parse(localStorage.getItem(key) ?? "null") as Clock | null; return c && typeof c.base === "number" && (c.since === null || typeof c.since === "number") ? c : STOPPED; } catch { return STOPPED; }
  });
  return [clock, (next) => { try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* no storage: the clock lives as long as the page */ } setClock(next); }];
}

/** The films there are notes on, and the way to a new one. */
export function NotesList() {
  const [notes, setNotes] = useState<NotesSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ notes: NotesSummary[] }>("GET", "/api/me/notes").then((r) => setNotes(r.notes)).catch((e: Error) => setError(e.message)); }, []);
  const open = async (film: Film) => {
    try { navigate(`${ME}notes/${(await api<{ id: string }>("POST", "/api/me/notes", { film_id: film.id })).id}`); } catch (e) { setError((e as Error).message); }
  };
  if (!notes) return error ? <Banner tone="danger" title="Could not load" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;
  return (
    <main class="l-col">
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      <h1 class="l-h">My notes</h1>
      <p class="oc-meta">Notes on a film while it runs: a clock beside the film, and markers to come back to. Only you see them.</p>
      <section class="l-panel">
        <h3>Take notes on a film</h3>
        <FilmSearch label="Search the film" onPick={(film) => void open(film)} />
      </section>
      <div class="l-rows">
        {notes.length === 0 && <p class="oc-meta l-results__none">No notes yet.</p>}
        {notes.map((n) => (
          <div class="l-row" key={n.id}>
            <Poster film={n.film} size="sm" />
            <div class="l-row__grow"><a class="l-row__t1" href={`${ME}notes/${n.id}`}>{n.film.title}</a><div class="l-row__t2 oc-tnum">{[n.film.year, `${n.markers} ${n.markers === 1 ? "marker" : "markers"}`, n.stills_due ? `${n.stills_due} ${n.stills_due === 1 ? "still" : "stills"} to take` : "", `updated ${day(n.updated_at)}`].filter(Boolean).join(" · ")}</div></div>
            <a class="oc-btn oc-btn--sm" href={`${ME}notes/${n.id}`}>Open</a>
          </div>
        ))}
      </div>
    </main>
  );
}

/**
 * The clock's time, large. A click turns it into a field: type where the film is (1:23:45, 83:45 or
 * seconds), Enter takes it, Escape or leaving the field keeps the clock as it was.
 */
function ClockTime({ now, on, onSet }: { now: number; on: boolean; onSet: (seconds: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const leave = () => { setText(null); setBad(false); };
  const take = () => {
    let at: number | null = null;
    try { at = parseTimecode(text ?? ""); } catch { /* not a time */ }
    if (at === null) { setBad(true); return; }
    onSet(at);
    leave();
  };
  if (text === null) return <button type="button" class={cx("n-time", !on && "is-paused")} title="Click to type the time" aria-label={`The clock: ${formatTimecode(now)}. Type another time`} onClick={() => setText(formatTimecode(now))}><span>{formatTimecode(now)}</span><Icon name="edit" size={16} /></button>;
  return (
    <span class="n-time n-time--edit">
      <input class={cx("n-time__in", bad && "is-bad")} aria-label="Where the film is" aria-invalid={bad} inputMode="numeric" value={text} ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select(); } }}
        onInput={(e) => { setText(e.currentTarget.value); setBad(false); }} onBlur={leave}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); take(); } else if (e.key === "Escape") { e.preventDefault(); leave(); } }} />
      <small class={cx(bad && "is-bad")} role={bad ? "alert" : undefined}>{bad ? "A time looks like 1:23:45" : "Enter sets the clock, Esc leaves it"}</small>
    </span>
  );
}

/** One marker. Its time is typed like a still's (`1:23:45`) and taken over when the field is left. */
function Row({ m, fresh, busy, onChange, onUpload, onRemove }: { m: Marker; fresh: boolean; busy: boolean; onChange: (p: MarkerPatch) => void; onUpload: (file: File) => void; onRemove: () => void }) {
  const file = useRef<HTMLInputElement>(null);
  const [bad, setBad] = useState(false);
  const pending = m.id.startsWith("new-");
  const retime = (v: string) => {
    let at: number | null = null;
    try { at = parseTimecode(v); } catch { /* not a time */ }
    setBad(at === null);
    if (at !== null && at !== m.at) onChange({ at });
  };
  return (
    <div class={cx("n-row", fresh && "is-new")}>
      <TextInput key={m.at} className="n-row__time" aria-label="Time in the film" invalid={bad} disabled={pending} defaultValue={formatTimecode(m.at)} onBlur={(e) => retime(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} />
      <TextInput aria-label="Title" placeholder="Title" maxLength={NOTE_LIMITS.title} disabled={pending} value={m.title ?? ""} onInput={(e) => onChange({ title: e.currentTarget.value })} />
      <TextArea className="n-row__text" aria-label="Description" placeholder="Description" rows={1} maxLength={NOTE_LIMITS.text} disabled={pending} value={m.text ?? ""} onInput={(e) => onChange({ text: e.currentTarget.value })} />
      <span class="n-row__still">
        <Checkbox checked={m.still} disabled={pending} onChange={(still) => onChange({ still })}>Take still</Checkbox>
        {m.still_id
          ? <><a href={stillUrl(m.still_id, "full")} target="_blank" rel="noopener" title="Open the still"><img class="n-row__thumb" src={stillUrl(m.still_id, "thumb")} alt={`The still at ${formatTimecode(m.at)}`} loading="lazy" /></a><Button variant="quiet" size="sm" title="The still stays in the library" onClick={() => onChange({ still_id: null })}>Unlink</Button></>
          : m.still && <Button size="sm" icon="upload" loading={busy} disabled={pending} onClick={() => file.current?.click()}>Upload</Button>}
        <input ref={file} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) onUpload(f); }} />
      </span>
      <Button variant="quiet" icon="trash" label={`Delete the marker at ${formatTimecode(m.at)}`} disabled={pending} onClick={onRemove} />
    </div>
  );
}

export function NotesEditor({ id }: { id: string }) {
  const [data, setData] = useState<FilmNotes | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [clock, setClock] = useClock(id);
  const [, tick] = useState(0);
  const [fresh, setFresh] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [unsaved, setUnsaved] = useState(0);
  /** What was typed and is not sent yet, per marker; one timer for all of it. */
  const waiting = useRef(new Map<string, MarkerPatch>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const made = useRef(0);
  const on = clock.since !== null;

  useEffect(() => { api<FilmNotes>("GET", `/api/me/notes/${id}`).then(setData).catch((e: Error) => setError(e.message)); }, [id]);
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [on]);

  const setMarkers = (fn: (list: Marker[]) => Marker[]) => setData((d) => d && { ...d, markers: fn(d.markers) });
  const flush = async () => {
    clearTimeout(timer.current);
    const sent = [...waiting.current];
    waiting.current.clear();
    for (const [marker, patch] of sent) {
      try { await api("PATCH", `/api/me/notes/${id}/markers/${marker}`, patch); setError(null); } catch (e) { setError(`A change was not saved: ${(e as Error).message}`); }
    }
    setUnsaved(waiting.current.size);
  };
  const latest = useRef({ flush, mark: () => {}, toggle: () => {} });
  /** A change to a row: shown at once, sent a moment after the last one. A new time puts the row in its place. */
  const change = (m: Marker, p: MarkerPatch) => {
    setMarkers((list) => list.map((x) => (x.id === m.id ? { ...x, ...p } : x)).sort(byTime));
    waiting.current.set(m.id, { ...waiting.current.get(m.id), ...p });
    setUnsaved(waiting.current.size);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => void latest.current.flush(), SAVE_AFTER_MS);
  };
  /** The button pressed while the film runs: the row is there at once, the Worker gives it its id. */
  const mark = () => {
    const at = Math.floor(clockAt(clock, Date.now()));
    const temp = `new-${++made.current}`;
    setMarkers((list) => [...list, { id: temp, at, title: null, text: null, still: false, still_id: null }].sort(byTime));
    setFresh(temp);
    api<{ marker: Marker }>("POST", `/api/me/notes/${id}/markers`, { at })
      .then((r) => { setMarkers((list) => list.map((x) => (x.id === temp ? r.marker : x))); setFresh((f) => (f === temp ? r.marker.id : f)); setError(null); })
      .catch((e: Error) => { setMarkers((list) => list.filter((x) => x.id !== temp)); setError(`The marker at ${formatTimecode(at)} was not stored: ${e.message}`); });
  };
  const toggle = () => setClock(clockToggle(clock, Date.now()));
  latest.current = { flush, mark, toggle };

  const remove = async (m: Marker) => {
    if ((m.title || m.text || m.still_id) && !confirm(`Delete the marker at ${formatTimecode(m.at)}?${m.still_id ? " Its still stays in the library." : ""}`)) return;
    waiting.current.delete(m.id);
    try { await api("DELETE", `/api/me/notes/${id}/markers/${m.id}`); setMarkers((list) => list.filter((x) => x.id !== m.id)); setError(null); } catch (e) { setError((e as Error).message); }
  };
  /** The still of a marker: into the library with the film, the marker's time and its title as the caption, then linked to the row. */
  const upload = async (m: Marker, file: File) => {
    if (!data) return;
    setUploading(m.id);
    try {
      const still_id = await uploadStill(file, data.notes.film.id, { timecode: m.at, caption: m.title });
      await api("PATCH", `/api/me/notes/${id}/markers/${m.id}`, { still_id });
      setMarkers((list) => list.map((x) => (x.id === m.id ? { ...x, still_id } : x)));
      setError(null);
    } catch (e) { setError((e as Error).message); } finally { setUploading(null); }
  };
  const removeAll = async () => {
    if (!data || !confirm(`Delete the notes on "${data.notes.film.title}" with all their markers? Stills stay in the library.`)) return;
    try { await api("DELETE", `/api/me/notes/${id}`); try { localStorage.removeItem(`notes-clock:${id}`); } catch { /* no storage */ } navigate(`${ME}notes`); } catch (e) { setError((e as Error).message); }
  };

  // M sets a marker and Space starts or pauses, unless a field or a button has the keys. What is typed is sent before the page goes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey || document.querySelector("dialog[open]")) return;
      if (e.key === "m" || e.key === "M") { e.preventDefault(); latest.current.mark(); }
      else if (e.key === " " && !(e.target instanceof HTMLButtonElement) && !(e.target instanceof HTMLAnchorElement)) { e.preventDefault(); latest.current.toggle(); }
    };
    const leaving = () => { void latest.current.flush(); };
    addEventListener("keydown", onKey);
    addEventListener("pagehide", leaving);
    return () => { removeEventListener("keydown", onKey); removeEventListener("pagehide", leaving); leaving(); };
  }, []);

  if (!data) return error ? <Banner tone="danger" title="Could not load the notes" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;
  const { film } = data.notes, rows = data.markers;
  const now = clockAt(clock, Date.now());
  return (
    <main class="l-wide l-wide--one n-notes">
      <div class="l-actions">
        <a href={`${ME}notes`}>My notes</a><span class="l-grow" />
        <span class="oc-meta oc-tnum" role="status">{unsaved ? "Saving" : "Saved"}</span>
      </div>
      <header class="n-head">
        <Poster film={film} size="sm" />
        <div><h1 class="l-h">{film.title}</h1><p class="l-by oc-tnum">{[film.year, film.runtime ? `${film.runtime} min` : "", `${rows.length} ${rows.length === 1 ? "marker" : "markers"}`].filter(Boolean).join(" · ")}</p></div>
      </header>
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      <section class="n-clock" aria-label="Clock">
        <div class="n-clock__time">
          <ClockTime now={Math.floor(now)} on={on} onSet={(s) => setClock(clockSet(clock, s, Date.now()))} />
          <div class="n-clock__steps" role="group" aria-label="Move the clock, in seconds">
            {CLOCK_STEPS.map((d) => <Button key={d} onClick={() => setClock(clockStep(clock, d, Date.now()))} aria-label={`${d > 0 ? "Forward" : "Back"} ${Math.abs(d)} ${Math.abs(d) === 1 ? "second" : "seconds"}`}>{d > 0 ? `+${d}` : `−${-d}`}</Button>)}
          </div>
        </div>
        <button type="button" class={cx("n-cube", on && "is-on")} onClick={toggle} aria-pressed={on}><Icon name={on ? "pause" : "play"} size={32} /><b>{on ? "Pause" : now > 0 ? "Go on" : "Start"}</b><kbd class="oc-kbd">Space</kbd></button>
        <button type="button" class="n-cube n-cube--mark" onClick={mark}><Icon name="flag" size={32} /><b>Marker</b><kbd class="oc-kbd">M</kbd></button>
      </section>
      <div class="n-rows">
        {rows.length === 0 && <p class="oc-meta l-results__none">No markers yet. Start the clock with the film and press Marker whenever something is worth coming back to.</p>}
        {rows.map((m) => <Row key={m.id} m={m} fresh={m.id === fresh} busy={uploading === m.id} onChange={(p) => change(m, p)} onUpload={(f) => void upload(m, f)} onRemove={() => void remove(m)} />)}
      </div>
      <p class="oc-meta"><button type="button" class="oc-link" onClick={() => void removeAll()}>Delete these notes</button></p>
    </main>
  );
}
