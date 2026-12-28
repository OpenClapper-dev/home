/**
 * The commentary on a list entry (#51, packages/vocab commentary.ts): the author goes through the
 * film by its markers, with a still where there is one and text between. Its markers are copied
 * from the notes on the film once ("From my notes"); the notes and the commentary do not follow
 * each other afterwards. Here: the editor (in a dialog of the list's editor, saved with the list),
 * the copy step, and the commentary as readers get it.
 */
import { Banner, Button, Checkbox, cx, Icon, Modal, Spinner, TextArea, TextInput } from "@openclapper/home-ui";
import { type Commentary, COMMENTARY_LIMITS, type CommentaryMarker, commentaryMarkers, type CommentaryPart, commentaryStills, type Film, formatTimecode, parseTimecode } from "@openclapper/home-vocab";
import { useEffect, useRef, useState } from "preact/hooks";
import { api, type Still, type StillInfo, stillUrl } from "./api.ts";
import { Editor, StillPicker } from "./Editor.tsx";
import { DocView } from "./parts.tsx";
import { ME } from "./route.ts";

/** The time of a marker, the same mark wherever a commentary shows one: a flag and the timecode. */
export function MarkerTime({ at }: { at: number }) {
  return <span class="c-time"><Icon name="flag" size={12} /><span class="oc-tnum">{formatTimecode(at)}</span></span>;
}

/** "5 markers · 3 stills · 2 texts": what a commentary holds, for the entry's card. */
export function commentaryCounts(c: Commentary): string {
  const m = commentaryMarkers(c), s = commentaryStills(c).length, t = c.parts.length - m;
  return [`${m} ${m === 1 ? "marker" : "markers"}`, s ? `${s} ${s === 1 ? "still" : "stills"}` : "", t ? `${t} ${t === 1 ? "text" : "texts"}` : ""].filter(Boolean).join(" · ");
}

export const isEmptyCommentary = (c: Commentary) => !c.title?.trim() && !c.abstract?.trim() && c.parts.length === 0;

/** The parts as readers get them: markers down one line, each with its time; text between them without one. */
export function CommentaryView({ commentary, stills, onOpen }: { commentary: Commentary; stills: Record<string, StillInfo>; onOpen?: (id: string) => void }) {
  return (
    <ol class="c-line">
      {commentary.parts.map((p, i) => p.kind === "marker" ? (
        <li key={i} class="c-at">
          <MarkerTime at={p.at} />
          <div class="c-at__body">
            {p.title && <h3>{p.title}</h3>}
            {p.text && <p>{p.text}</p>}
            {p.still && stills[p.still] && (
              <button type="button" class="c-at__still" onClick={() => onOpen?.(p.still!)} aria-label={`Open the still at ${formatTimecode(p.at)}`}>
                <img src={stillUrl(p.still, "thumb")} alt={stills[p.still].caption ?? p.title ?? ""} loading="lazy" style={{ aspectRatio: `${stills[p.still].width} / ${stills[p.still].height}` }} />
              </button>
            )}
          </div>
        </li>
      ) : <li key={i} class="c-between"><DocView doc={{ blocks: p.blocks }} stills={{}} /></li>)}
    </ol>
  );
}

interface NoteMarker { id: string; at: number; title: string | null; text: string | null; still_id: string | null }

/**
 * Choosing which markers of the notes on the film to copy. All are ticked but those without a title
 * and a description, and those whose time the commentary has already.
 */
function FromNotes({ film, have, onClose, onCopy }: { film: Film; have: number[]; onClose: () => void; onCopy: (markers: CommentaryMarker[]) => void }) {
  const [markers, setMarkers] = useState<NoteMarker[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [picked, setPicked] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    void (async () => {
      try {
        const all = (await api<{ notes: { id: string; film: { id: number } }[] }>("GET", "/api/me/notes")).notes;
        const mine = all.find((n) => n.film.id === film.id);
        const list = mine ? (await api<{ markers: NoteMarker[] }>("GET", `/api/me/notes/${mine.id}`)).markers : [];
        setMarkers(list);
        setPicked(new Set(list.filter((m) => (m.title || m.text || m.still_id) && !have.includes(m.at)).map((m) => m.id)));
      } catch (e) { setError((e as Error).message); }
    })();
  }, []);
  const chosen = (markers ?? []).filter((m) => picked.has(m.id));
  return (
    <Modal open onClose={onClose} title={`From my notes on ${film.title}`} wide>
      <div class="c-pick">
        <p>The markers are <b>copied</b> into the commentary. Later changes to the notes do not arrive here, and changes here do not go back.</p>
        {error && <Banner tone="danger" title="Could not load the notes" role="alert">{error}</Banner>}
        {!markers && !error && <div class="status"><Spinner size={24} /></div>}
        {markers?.length === 0 && <p class="oc-meta">There are no notes on this film yet. <a href={`${ME}notes`} target="_blank" rel="noopener">Take notes</a> while it runs, then come back.</p>}
        {markers && markers.length > 0 && (
          <div class="c-pick__rows">
            {markers.map((m) => (
              <label key={m.id} class="c-pick__row">
                <Checkbox checked={picked.has(m.id)} onChange={(on) => { const n = new Set(picked); if (on) n.add(m.id); else n.delete(m.id); setPicked(n); }} aria-label={`Copy the marker at ${formatTimecode(m.at)}`} />
                <MarkerTime at={m.at} />
                <span class="c-pick__text">{m.title ? <b>{m.title}</b> : <span class="oc-meta">No title</span>}{m.text && <span>{m.text}</span>}{have.includes(m.at) && <span class="oc-meta">The commentary has a marker at this time already.</span>}</span>
                {m.still_id && <img class="c-pick__still" src={stillUrl(m.still_id, "thumb")} alt="" loading="lazy" />}
              </label>
            ))}
          </div>
        )}
        <div class="l-actions"><span class="l-grow" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!chosen.length} onClick={() => { onCopy(chosen.map((m) => ({ kind: "marker", at: m.at, title: m.title, text: m.text, still: m.still_id }))); onClose(); }}>Copy {chosen.length} {chosen.length === 1 ? "marker" : "markers"}</Button></div>
      </div>
    </Modal>
  );
}

/** A part with a key of its own: a text section's editor keeps what is typed while parts move round it. */
interface Row { key: number; part: CommentaryPart }
let nextKey = 1;
const row = (part: CommentaryPart): Row => ({ key: nextKey++, part });

/** One marker in the editor. Its time is typed like a still's (`1:23:45`) and taken over when the field is left. */
function MarkerRow({ m, stills, onChange, onStill }: { m: CommentaryMarker; stills: boolean; onChange: (next: Partial<CommentaryMarker>) => void; onStill: () => void }) {
  const [bad, setBad] = useState(false);
  const retime = (v: string) => {
    let at: number | null = null;
    try { at = parseTimecode(v); } catch { /* not a time */ }
    setBad(at === null);
    if (at !== null && at !== m.at) onChange({ at });
  };
  return (
    <>
      <label class="c-part__time"><Icon name="flag" size={16} /><TextInput key={m.at} aria-label="Time in the film" invalid={bad} defaultValue={formatTimecode(m.at)} onBlur={(e) => retime(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} /></label>
      <div class="c-part__fields">
        <TextInput aria-label="Title" placeholder="Title" maxLength={COMMENTARY_LIMITS.markerTitle} value={m.title ?? ""} onInput={(e) => onChange({ title: e.currentTarget.value })} />
        <TextArea aria-label="Description" placeholder="Description" rows={2} maxLength={COMMENTARY_LIMITS.markerText} value={m.text ?? ""} onInput={(e) => onChange({ text: e.currentTarget.value })} />
      </div>
      <div class="c-part__still">
        {m.still
          ? <><img class="c-part__pic" src={stillUrl(m.still, "thumb")} alt="The marker's still" loading="lazy" /><span><Button variant="quiet" size="sm" onClick={onStill}>Change</Button><Button variant="quiet" size="sm" onClick={() => onChange({ still: null })}>Take out</Button></span></>
          : <Button size="sm" icon="image" disabled={!stills} title={stills ? undefined : "No stills of this film in your library yet"} onClick={onStill}>Add a still</Button>}
      </div>
    </>
  );
}

/**
 * The commentary's editor: title, abstract, then the parts in the order the reader gets them. Parts
 * are added in the gaps between them and moved by the arrows. Every change goes to the list's editor
 * at once, which saves it with the list. `pick` opens the copy from the notes straight away.
 */
export function CommentaryEditor({ film, value, library, pick, onChange }: { film: Film; value: Commentary | null; library: Still[]; pick?: boolean; onChange: (c: Commentary) => void }) {
  const [title, setTitle] = useState(value?.title ?? "");
  const [abstract, setAbstract] = useState(value?.abstract ?? "");
  const [rows, setRows] = useState<Row[]>(() => (value?.parts ?? []).map(row));
  const [picking, setPicking] = useState(!!pick);
  const [stillFor, setStillFor] = useState<number | null>(null);
  const latest = useRef({ title, abstract, rows });
  const mine = library.filter((s) => s.film_id === film.id);
  const emit = (next: Partial<{ title: string; abstract: string; rows: Row[] }>) => {
    const now = latest.current = { ...latest.current, ...next };
    if (next.title !== undefined) setTitle(next.title);
    if (next.abstract !== undefined) setAbstract(next.abstract);
    if (next.rows) setRows(next.rows);
    onChange({ title: now.title || null, abstract: now.abstract || null, parts: now.rows.map((r) => r.part) });
  };
  const patch = (key: number, part: CommentaryPart) => emit({ rows: latest.current.rows.map((r) => (r.key === key ? { key, part } : r)) });
  const move = (i: number, d: -1 | 1) => { const n = [...rows]; [n[i], n[i + d]] = [n[i + d], n[i]]; emit({ rows: n }); };
  const insert = (i: number, part: CommentaryPart) => emit({ rows: [...rows.slice(0, i), row(part), ...rows.slice(i)] });
  /** Copied markers go where their time puts them among the markers there are; text sections stay where they are. */
  const copy = (markers: CommentaryMarker[]) => {
    const next = [...latest.current.rows];
    for (const m of [...markers].sort((a, b) => a.at - b.at)) {
      let at = next.length;
      for (let i = 0; i < next.length; i++) { const p = next[i].part; if (p.kind === "marker" && p.at > m.at) { at = i; break; } }
      next.splice(at, 0, row(m));
    }
    emit({ rows: next });
  };
  const gap = (i: number) => (
    <div class="c-gap">
      <Button variant="quiet" size="sm" icon="plus" onClick={() => insert(i, { kind: "text", blocks: [] })}>Text</Button>
      <Button variant="quiet" size="sm" icon="flag" onClick={() => insert(i, { kind: "marker", at: 0, title: null, text: null, still: null })}>Marker</Button>
    </div>
  );
  return (
    <div class="c-edit">
      <div class="l-actions"><p class="oc-meta oc-tnum">{[film.year, film.runtime ? `${film.runtime} min` : "", commentaryCounts({ title: null, abstract: null, parts: rows.map((r) => r.part) })].filter(Boolean).join(" · ")}</p><span class="l-grow" /><Button icon="notes" onClick={() => setPicking(true)}>From my notes</Button></div>
      <label class="oc-field"><span class="oc-field__label">Title</span><TextInput size="lg" maxLength={COMMENTARY_LIMITS.title} value={title} onInput={(e) => emit({ title: e.currentTarget.value })} /></label>
      <label class="oc-field"><span class="oc-field__label">Abstract<span class="oc-field__req">shown on the list, where the reader's note would be</span></span><TextArea rows={2} maxLength={COMMENTARY_LIMITS.abstract} value={abstract} onInput={(e) => emit({ abstract: e.currentTarget.value })} /></label>
      <div class="c-parts">
        {gap(0)}
        {rows.length === 0 && <p class="oc-meta l-results__none">Nothing yet. Copy the markers from your notes on the film, or add a text or a marker here.</p>}
        {rows.map((r, i) => (
          <div key={r.key} class="c-slot">
            <div class={cx("c-part", `c-part--${r.part.kind}`)}>
              {r.part.kind === "marker"
                ? <MarkerRow m={r.part} stills={mine.length > 0} onChange={(next) => r.part.kind === "marker" && patch(r.key, { ...r.part, ...next })} onStill={() => setStillFor(r.key)} />
                : <Editor plain initial={{ blocks: r.part.blocks }} library={[]} onChange={(doc) => patch(r.key, { kind: "text", blocks: doc.blocks.filter((b) => b.type !== "still" && b.type !== "space") })} />}
              <div class="c-part__ctl">
                <Button variant="quiet" size="sm" icon="arrow-up" label="Move up" disabled={i === 0} onClick={() => move(i, -1)} />
                <Button variant="quiet" size="sm" icon="arrow-down" label="Move down" disabled={i === rows.length - 1} onClick={() => move(i, 1)} />
                <Button variant="quiet" size="sm" icon="trash" label={r.part.kind === "marker" ? `Delete the marker at ${formatTimecode(r.part.at)}` : "Delete the text"} onClick={() => emit({ rows: rows.filter((x) => x.key !== r.key) })} />
              </div>
            </div>
            {gap(i + 1)}
          </div>
        ))}
      </div>
      {picking && <FromNotes film={film} have={rows.flatMap((r) => (r.part.kind === "marker" ? [r.part.at] : []))} onClose={() => setPicking(false)} onCopy={copy} />}
      {stillFor !== null && <StillPicker library={mine} onClose={() => setStillFor(null)} onPick={(s) => { const r = latest.current.rows.find((x) => x.key === stillFor); if (r?.part.kind === "marker") patch(r.key, { ...r.part, still: s.id }); setStillFor(null); }} />}
    </div>
  );
}
