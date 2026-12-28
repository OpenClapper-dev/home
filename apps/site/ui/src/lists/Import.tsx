/**
 * Films into a list from JSON: for someone who has a list elsewhere (talked through with an AI
 * assistant, say) and should not have to search every film again. Best effort, and never a guess
 * (matchImport in packages/vocab): a film found by its title and year is ticked for the author to
 * confirm, one that could be several is theirs to choose, one not found is shown as that. Nothing is
 * on the list before they say so, and then it is an unsaved change like any other.
 *
 * Every film is one search of TMDB through the Worker, and one more request when it is added. They
 * go one at a time with a pause between, slower than they could: an import must not flood TMDB.
 */
import { Badge, Banner, Button, Checkbox, cx, Modal, Radio, TextArea } from "@openclapper/home-ui";
import { commentaryFromText, type Film, IMPORT_MAX, type ImportEntry, type ImportMatch, LIST_LIMITS, matchImport, parseImport, type SubmissionError } from "@openclapper/home-vocab";
import { useRef, useState } from "preact/hooks";
import { api, type OwnItem, type SearchHit } from "./api.ts";
import { Poster } from "./parts.tsx";

/** Between two requests to the film database. */
const PAUSE_MS = 350;
const pause = () => new Promise((r) => setTimeout(r, PAUSE_MS));

const EXAMPLE = `{
  "films": [
    { "title": "The Searchers", "year": 1956 },
    { "title": "Rio Bravo", "year": 1959, "rating": 9, "tags": ["Hawks"],
      "note": "A note readers see.", "watched": true, "public": false,
      "private_note": "Only for you." }
  ]
}`;

/** An imported film after its search. `pick` is the film the author stands by: set for an exact match, theirs to set where there is a choice. */
interface Row { entry: ImportEntry; match: ImportMatch<SearchHit> | { kind: "id" } | { kind: "taken" } | { kind: "failed"; why: string }; pick: number | null }
const GROUPS = [
  ["choose", "To choose", "Several films could be meant. Pick the one, or leave it out."],
  ["none", "Not found", "The film database has nothing under this title. Add these by the search, after the import."],
  ["failed", "Not looked up", "The search failed for these. Try the import again for them."],
  ["exact", "Found", "One film with this title and year. Untick what is not the one you meant."],
  ["id", "By TMDB id", "Named by their id: added as they are."],
  ["taken", "Already on the list", "Left out: on the list already, or named twice in the import."],
] as const;

/** Roughly how long a run of that many requests takes: the pause, and what a request itself takes. */
const took = (n: number) => { const s = (n * (PAUSE_MS + 250)) / 1000; return s < 50 ? `${Math.max(5, Math.round(s / 5) * 5)} seconds` : s < 90 ? "a minute" : `${Math.round(s / 60)} minutes`; };
const named = (e: ImportEntry) => (e.title ? `${e.title}${e.year ? ` (${e.year})` : ""}` : `TMDB ${e.tmdb}`);
const hitLine = (h: SearchHit) => <><b>{h.title}</b> <span class="oc-meta oc-tnum">{[h.year, h.original_title].filter(Boolean).join(" · ")}</span></>;

export function Import({ open, onClose, taken, room, onAdd }: { open: boolean; onClose: () => void; taken: number[]; room: number; onAdd: (items: OwnItem[]) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<Row[] | null>(null);
  /** A run of requests under way: looking the films up, or adding the chosen ones. */
  const [busy, setBusy] = useState<{ what: "search" | "add"; done: number; of: number } | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  /** Closing the dialog, or starting over, ends the run that is under way. */
  const run = useRef(0);
  const file = useRef<HTMLInputElement>(null);
  const reset = () => { run.current++; setRows(null); setBusy(null); setError(null); setFailed([]); };
  const close = () => { reset(); setText(""); onClose(); };

  const look = async () => {
    let entries: ImportEntry[];
    try { entries = parseImport(JSON.parse(text)); } catch (e) {
      setError(e instanceof SyntaxError ? `This is not JSON: ${e.message}` : `${(e as SubmissionError).field}: ${(e as Error).message}`);
      return;
    }
    if (entries.length > room) { setError(`A list holds ${LIST_LIMITS.items} films; this one has room for ${room} more, and the import has ${entries.length}.`); return; }
    setError(null);
    const mine = ++run.current, out: Row[] = [];
    setBusy({ what: "search", done: 0, of: entries.length });
    for (const entry of entries) {
      if (entry.tmdb !== null) out.push({ entry, match: taken.includes(entry.tmdb) ? { kind: "taken" } : { kind: "id" }, pick: taken.includes(entry.tmdb) ? null : entry.tmdb });
      else {
        try {
          const hits = (await api<{ results: SearchHit[] }>("GET", `/api/me/films/search?q=${encodeURIComponent(entry.title!)}`)).results;
          const match = matchImport(entry, hits);
          if (match.kind === "exact" && (taken.includes(match.hit.id) || out.some((r) => r.pick === match.hit.id))) out.push({ entry, match: { kind: "taken" }, pick: null });
          else out.push({ entry, match, pick: match.kind === "exact" ? match.hit.id : null });
        } catch (e) { out.push({ entry, match: { kind: "failed", why: (e as Error).message }, pick: null }); }
        if (mine !== run.current) return;
        await pause();
      }
      if (mine !== run.current) return;
      setBusy({ what: "search", done: out.length, of: entries.length });
    }
    setRows(out);
    setBusy(null);
  };

  const picked = rows?.filter((r) => r.pick !== null) ?? [];
  const choose = (i: number, pick: number | null) => setRows(rows!.map((r, k) => (k === i ? { ...r, pick } : r)));
  const add = async () => {
    const mine = ++run.current, items: OwnItem[] = [], lost: string[] = [], seen = new Set(taken);
    setBusy({ what: "add", done: 0, of: picked.length });
    for (const [n, r] of picked.entries()) {
      if (!seen.has(r.pick!)) {
        try {
          const film = (await api<{ film: Film }>("POST", "/api/me/films", { id: r.pick })).film;
          seen.add(film.id);
          // A commentary in an import is plain text: one text section. An entry has a note or a commentary, so the note gives way.
          const commentary = r.entry.commentary ? commentaryFromText(r.entry.commentary) : null;
          items.push({ film, note: commentary ? null : r.entry.note, commentary, rating: r.entry.rating, tags: r.entry.tags, active: r.entry.active, seen: r.entry.watched ? 1 : 0, private_note: r.entry.private_note });
        } catch (e) { lost.push(`${named(r.entry)}: ${(e as Error).message}`); }
        if (mine !== run.current) return;
        await pause();
      }
      if (mine !== run.current) return;
      setBusy({ what: "add", done: n + 1, of: picked.length });
    }
    if (items.length) onAdd(items);
    setBusy(null);
    if (lost.length) { setFailed(lost); setRows(null); } else close();
  };

  return (
    <Modal open={open} onClose={close} title="Import films" wide>
      {failed.length > 0 && <Banner tone="warning" title="The rest is on the list. These could not be added:">{failed.map((f) => <div key={f}>{f}</div>)}</Banner>}
      {busy && (
        <div class="im__busy" role="status">
          <p><b>{busy.what === "search" ? "Looking the films up" : "Adding the films"}</b> <span class="oc-tnum">{busy.done} of {busy.of}</span></p>
          <div class="oc-progress" role="progressbar" aria-valuemin={0} aria-valuemax={busy.of} aria-valuenow={busy.done}><div class="oc-progress__bar" style={{ width: `${busy.of ? (busy.done / busy.of) * 100 : 0}%` }} /></div>
          <p class="oc-meta">One film at a time, with a pause between: the film database is not ours to flood. {busy.of > 1 && `${busy.of} films take about ${took(busy.of)}.`}</p>
          <div><Button onClick={reset}>Stop</Button></div>
        </div>
      )}
      {!busy && !rows && (
        <>
          <p>Paste a list of films as JSON, or choose a file. Each film needs its <b>title</b> and should have its <b>year</b>: without the year a title alone is rarely sure. Everything else is optional. At most <span class="oc-tnum">{IMPORT_MAX}</span> films at a time.</p>
          <details class="im__format"><summary>The format</summary><pre>{EXAMPLE}</pre><p class="oc-meta">A plain list of films works too, and so does <code>"tmdb": 3114</code> in place of title and year. <code>rating</code> is in half stars, 1 to 10.</p></details>
          <TextArea aria-label="The films, as JSON" className="im__text" rows={10} spellcheck={false} placeholder={EXAMPLE} value={text} onInput={(e) => { setText(e.currentTarget.value); setError(null); }} />
          {error && <Banner tone="danger" title="This cannot be imported" role="alert">{error}</Banner>}
          <div class="l-actions">
            <Button onClick={() => file.current?.click()}>Choose a file</Button>
            <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { const f = e.currentTarget.files?.[0]; e.currentTarget.value = ""; if (f) void f.text().then((t) => { setText(t); setError(null); }); }} />
            <span class="l-grow" /><Button variant="quiet" onClick={close}>Cancel</Button><Button variant="primary" disabled={!text.trim()} onClick={() => void look()}>Look the films up</Button>
          </div>
        </>
      )}
      {!busy && rows && (
        <>
          <p class="oc-tnum" role="status">{GROUPS.map(([kind, label]) => [label, rows.filter((r) => r.match.kind === kind).length] as const).filter(([, n]) => n > 0).map(([label, n]) => `${n} ${label.toLowerCase()}`).join(" · ")}</p>
          <div class="im__rows">
            {GROUPS.map(([kind, label, help]) => {
              const group = rows.map((r, i) => ({ r, i })).filter(({ r }) => r.match.kind === kind);
              if (group.length === 0) return null;
              return (
                <section key={kind} class="im__group">
                  <h3>{label} <Badge count>{group.length}</Badge></h3>
                  <p class="oc-meta">{help}</p>
                  {group.map(({ r, i }) => (
                    <div key={i} class={cx("im__row", r.pick !== null && "is-in")}>
                      {r.match.kind === "exact" && <Checkbox checked={r.pick !== null} onChange={(on) => choose(i, on && r.match.kind === "exact" ? r.match.hit.id : null)}><Poster film={r.match.hit} size="sm" /><span>{hitLine(r.match.hit)}</span></Checkbox>}
                      {r.match.kind === "id" && <Checkbox checked={r.pick !== null} onChange={(on) => choose(i, on ? r.entry.tmdb : null)}><span><b>{named(r.entry)}</b></span></Checkbox>}
                      {r.match.kind === "choose" && (
                        <fieldset class="im__choice">
                          <legend>{named(r.entry)}</legend>
                          {r.match.hits.map((h) => <Radio key={h.id} name={`import-${i}`} value={String(h.id)} checked={r.pick === h.id} disabled={taken.includes(h.id)} onChange={() => choose(i, h.id)}><Poster film={h} size="sm" /><span>{hitLine(h)}{taken.includes(h.id) && <span class="oc-meta"> · on the list</span>}</span></Radio>)}
                          <Radio name={`import-${i}`} value="" checked={r.pick === null} onChange={() => choose(i, null)}><span>None of these</span></Radio>
                        </fieldset>
                      )}
                      {(r.match.kind === "none" || r.match.kind === "taken") && <span>{named(r.entry)}</span>}
                      {r.match.kind === "failed" && <span>{named(r.entry)} <span class="oc-meta">· {r.match.why}</span></span>}
                    </div>
                  ))}
                </section>
              );
            })}
          </div>
          <div class="l-actions"><Button variant="quiet" onClick={reset}>Back</Button><span class="l-grow" /><Button variant="quiet" onClick={close}>Cancel</Button><Button variant="primary" disabled={picked.length === 0} onClick={() => void add()}>Add {picked.length} {picked.length === 1 ? "film" : "films"} to the list</Button></div>
        </>
      )}
    </Modal>
  );
}
