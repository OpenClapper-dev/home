// Prototype: a commentary on a list entry, built from the notes on the film. The markers of the notes are copied in
// once (nothing is kept in step afterwards); between them go plain text sections with bold, italic, quotes and lists.
// An entry has a reader's note or a commentary, never both. Fixture data; nothing is saved.
import "@site/lists/lists.css";
import "./commentary.css";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { Badge, Banner, Button, Checkbox, cx, Icon, Modal, Segmented, TextArea, TextInput } from "@openclapper/home-ui";
import { defineBoard } from "../board";
import { Pic, type Shot } from "./parts/pic";

const FILM = { title: "Once Upon a Time in the West", year: 1968, by: "Sergio Leone", runtime: 166 };
interface Marker { id: string; at: number; title: string; text: string; still: Shot | null }
type Part = ({ kind: "marker" } & Marker) | { kind: "text"; id: string; html: string };

const shot = (id: string, tone: number, caption: string): Shot => ({ id, ratio: 2.35, tone, caption });
/** The notes on the film (/me/notes): what "from my notes" copies. */
const NOTES: Marker[] = [
  { id: "m1", at: 252, title: "The fly", text: "Sound only for minutes: the windmill, the fly, the water on the hat.", still: shot("s1", 4, "Jack Elam and the fly") },
  { id: "m2", at: 791, title: "Harmonica arrives", text: "The train leaves and he is simply there. No cut announces him.", still: shot("s2", 2, "Three men, one harmonica") },
  { id: "m3", at: 1338, title: "", text: "", still: null },
  { id: "m4", at: 2910, title: "Crane over the station", text: "The camera climbs over the roof as the score comes in: the town is revealed with the music, not before it.", still: shot("s3", 6, "Flagstone from above") },
  { id: "m5", at: 5647, title: "Frank's face", text: "Fonda cast against everything he had played. The close-up holds until the blue eyes stop being kind.", still: null },
  { id: "m6", at: 9120, title: "The duel", text: "The flashback is withheld until the last possible second.", still: shot("s4", 8, "The arch") },
];
const TITLE = "Two and a half hours of waiting";
const ABSTRACT = "Leone stretches every arrival until the wait is the scene. Six places where the film shows how.";
const OPENING = "<p>I watched it again in <b>one sitting</b>, with the clock running. What follows are the places I stopped at, in the film's order.</p>";
const MIDDLE = "<blockquote>The rhythm of the film was intended to create the sensation of the last gasps that a person takes just before dying.</blockquote><p>Leone's line fits the middle hour best: <i>nothing</i> happens faster than it has to.</p><ul><li>the railway advances a few metres a day</li><li>Jill unpacks, and decides to stay</li></ul>";
const FULL: Part[] = [
  { kind: "text", id: "t1", html: OPENING },
  { kind: "marker", ...NOTES[0] }, { kind: "marker", ...NOTES[1] }, { kind: "marker", ...NOTES[3] },
  { kind: "text", id: "t2", html: MIDDLE },
  { kind: "marker", ...NOTES[4] }, { kind: "marker", ...NOTES[5] },
];

const two = (n: number) => String(n).padStart(2, "0");
const fmt = (s: number) => `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}`;
const counts = (parts: Part[]) => {
  const m = parts.filter((p) => p.kind === "marker"), s = m.filter((p) => p.kind === "marker" && p.still).length, t = parts.length - m.length;
  return [`${m.length} ${m.length === 1 ? "marker" : "markers"}`, s ? `${s} ${s === 1 ? "still" : "stills"}` : "", t ? `${t} ${t === 1 ? "text" : "texts"}` : ""].filter(Boolean).join(" · ");
};

/** The time of a marker, the same mark wherever a commentary shows one: a flag and the timecode in the mono face. */
function Time({ at }: { at: number }) {
  return <span class="cm-time"><Icon name="flag" size={12} /><span class="oc-tnum">{fmt(at)}</span></span>;
}

/** Choosing which markers of the notes to copy. All are ticked; one without a title and a description is left out by default. */
function FromNotes({ open, onClose, onCopy, taken }: { open: boolean; onClose: () => void; onCopy: (m: Marker[]) => void; taken: string[] }) {
  const [picked, setPicked] = useState<Set<string>>(new Set(NOTES.filter((m) => m.title || m.text).map((m) => m.id)));
  const free = NOTES.filter((m) => !taken.includes(m.id));
  const chosen = free.filter((m) => picked.has(m.id));
  return (
    <Modal open={open} onClose={onClose} title={`From my notes on ${FILM.title}`} wide>
      <div class="cm-pick">
        <p>The markers are <b>copied</b> into the commentary. Later changes to the notes do not arrive here, and changes here do not go back.</p>
        <div class="cm-pick__rows">
          {free.length === 0 && <p class="oc-meta">Every marker of the notes is in the commentary already.</p>}
          {free.map((m) => (
            <label key={m.id} class="cm-pick__row">
              <Checkbox checked={picked.has(m.id)} onChange={(on) => { const n = new Set(picked); if (on) n.add(m.id); else n.delete(m.id); setPicked(n); }} aria-label={`Copy the marker at ${fmt(m.at)}`} />
              <Time at={m.at} />
              <span class="cm-pick__text">{m.title ? <b>{m.title}</b> : <span class="oc-meta">No title</span>}{m.text && <span>{m.text}</span>}</span>
              {m.still && <span class="cm-pick__still"><Pic shot={m.still} fill /></span>}
            </label>
          ))}
        </div>
        <div class="l-actions"><span class="l-grow" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" disabled={!chosen.length} onClick={() => { onCopy(chosen); onClose(); }}>Copy {chosen.length} {chosen.length === 1 ? "marker" : "markers"}</Button></div>
      </div>
    </Modal>
  );
}

/** The entry in the list editor: a reader's note, or a commentary. */
function Entry() {
  const [mode, setMode] = useState("note");
  const [note, setNote] = useState("The one to start with.");
  const [parts, setParts] = useState<Part[] | null>(null);
  const [picking, setPicking] = useState(false);
  return (
    <div class="site cm cm-pad">
      <div class="l-rows cm-box">
        <div class="l-row l-row--top is-public is-watched">
          <span class="l-poster l-poster--lg" aria-hidden="true">OU</span>
          <div class="l-row__grow l-stack l-stack--tight">
            <div class="l-row__t1">{FILM.title} <span class="oc-meta oc-tnum">{FILM.year} · {FILM.by}</span> <Badge tone="success" icon="check">Watched</Badge></div>
            <Segmented label="For readers" value={parts ? "commentary" : mode} disabled={!!parts} onChange={setMode} options={[{ value: "note", label: "Reader's note", icon: "note" }, { value: "commentary", label: "Commentary", icon: "flag" }]} />
            {!parts && mode === "note" && <TextArea className="l-note" aria-label="Note" placeholder="A note readers see (optional)" rows={2} value={note} onInput={(e) => setNote(e.currentTarget.value)} />}
            {!parts && mode === "commentary" && (
              <div class="cm-start">
                <p>A commentary goes through the film by its markers, with stills and text between them. Readers open it on this entry.</p>
                <div class="l-actions">
                  <Button variant="primary" icon="notes" onClick={() => setPicking(true)}>From my notes <span class="oc-tnum">({NOTES.length} markers)</span></Button>
                  <Button icon="plus" onClick={() => setParts([])}>Start empty</Button>
                </div>
                {note.trim() && <p class="oc-meta"><Icon name="info" size={12} /> This entry has a reader's note. It is removed once the commentary is made: an entry has one or the other.</p>}
              </div>
            )}
            {parts && (
              <div class="cm-card">
                <div class="cm-card__text"><b>{TITLE}</b><span>{ABSTRACT}</span><span class="oc-meta oc-tnum">{counts(parts)}</span></div>
                <Button icon="edit">Edit</Button>
                <Button variant="quiet" onClick={() => { if (confirm("Remove the commentary from this entry? The notes it came from stay.")) { setParts(null); setMode("note"); setNote(""); } }}>Remove</Button>
              </div>
            )}
          </div>
        </div>
      </div>
      <FromNotes open={picking} onClose={() => setPicking(false)} taken={[]} onCopy={(m) => setParts(m.map((x) => ({ kind: "marker" as const, ...x })))} />
    </div>
  );
}

/**
 * A text section: the browser edits it, the four buttons are all the formatting there is. No headings, no links.
 * In the prototype the browser's own commands do the work; the real one would be the article editor with only
 * these kinds of block (paragraph, quote, list) and bold and italic.
 */
function Text({ html }: { html: string }) {
  const first = useRef(html);
  const run = (cmd: string, arg?: string) => (e: MouseEvent) => { e.preventDefault(); document.execCommand(cmd, false, arg); };
  const quote = (e: MouseEvent) => {
    e.preventDefault();
    const inQuote = !!(getSelection()?.anchorNode?.parentElement?.closest("blockquote"));
    document.execCommand("formatBlock", false, inQuote ? "p" : "blockquote");
  };
  return (
    <div class="cm-text">
      <div class="cm-text__bar" role="toolbar" aria-label="Format">
        <button type="button" title="Bold" onMouseDown={run("bold")}><b>B</b></button>
        <button type="button" title="Italic" onMouseDown={run("italic")}><i>I</i></button>
        <button type="button" title="Quote" onMouseDown={quote}>“</button>
        <button type="button" title="List" onMouseDown={run("insertUnorderedList")}><Icon name="list" size={16} /></button>
      </div>
      <div class="cm-text__body cm-prose" contentEditable data-placeholder="Write…" dangerouslySetInnerHTML={{ __html: first.current }} />
    </div>
  );
}

let made = 0;
function Editor() {
  const [parts, setParts] = useState<Part[]>(FULL);
  const [picking, setPicking] = useState(false);
  const patch = (id: string, next: Partial<Marker>) => setParts((l) => l.map((p) => (p.id === id && p.kind === "marker" ? { ...p, ...next } : p)));
  const move = (i: number, d: -1 | 1) => setParts((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const insert = (i: number, p: Part) => setParts((l) => [...l.slice(0, i), p, ...l.slice(i)]);
  const gap = (i: number) => (
    <div class="cm-gap">
      <Button variant="quiet" size="sm" icon="plus" onClick={() => insert(i, { kind: "text", id: `t-new${++made}`, html: "<p><br></p>" })}>Text</Button>
      <Button variant="quiet" size="sm" icon="flag" onClick={() => insert(i, { kind: "marker", id: `m-new${++made}`, at: 0, title: "", text: "", still: null })}>Marker</Button>
    </div>
  );
  return (
    <div class="site cm">
      <main class="l-wide l-wide--one">
        <div class="l-actions"><a href="#" onClick={(e) => e.preventDefault()}>Westerns worth the detour</a><span class="l-grow" /><span class="oc-meta" role="status">Saved</span><Button icon="notes" onClick={() => setPicking(true)}>From my notes</Button></div>
        <header class="n-head"><span class="l-poster l-poster--sm" aria-hidden="true">OU</span><div><p class="oc-meta">Commentary on</p><h1 class="l-h">{FILM.title}</h1><p class="l-by oc-tnum">{FILM.year} · {FILM.runtime} min · {counts(parts)}</p></div></header>
        <label class="oc-field"><span class="oc-field__label">Title</span><TextInput size="lg" defaultValue={TITLE} /></label>
        <label class="oc-field"><span class="oc-field__label">Abstract<span class="oc-field__req">shown on the list, where the reader's note would be</span></span><TextArea rows={2} defaultValue={ABSTRACT} /></label>
        <div class="cm-parts">
          {gap(0)}
          {parts.map((p, i) => (
            <div key={p.id} class="cm-slot">
              <div class={cx("cm-part", `cm-part--${p.kind}`)}>
                {p.kind === "marker" ? (
                  <>
                    <label class="cm-part__time"><Icon name="flag" size={16} /><TextInput aria-label="Time in the film" defaultValue={fmt(p.at)} /></label>
                    <div class="cm-part__fields">
                      <TextInput aria-label="Title" placeholder="Title" value={p.title} onInput={(e) => patch(p.id, { title: e.currentTarget.value })} />
                      <TextArea aria-label="Description" placeholder="Description" rows={2} value={p.text} onInput={(e) => patch(p.id, { text: e.currentTarget.value })} />
                    </div>
                    <div class="cm-part__still">
                      {p.still ? <><span class="cm-part__pic"><Pic shot={p.still} fill /></span><Button variant="quiet" size="sm" onClick={() => patch(p.id, { still: null })}>Take out</Button></> : <Button size="sm" icon="image" onClick={() => patch(p.id, { still: shot(`n${++made}`, (made % 8) + 1, "A still") })}>Add a still</Button>}
                    </div>
                  </>
                ) : <Text html={p.html} />}
                <div class="cm-part__ctl">
                  <Button variant="quiet" size="sm" icon="arrow-up" label="Move up" disabled={i === 0} onClick={() => move(i, -1)} />
                  <Button variant="quiet" size="sm" icon="arrow-down" label="Move down" disabled={i === parts.length - 1} onClick={() => move(i, 1)} />
                  <Button variant="quiet" size="sm" icon="trash" label={p.kind === "marker" ? `Delete the marker at ${fmt(p.at)}` : "Delete the text"} onClick={() => setParts((l) => l.filter((x) => x.id !== p.id))} />
                </div>
              </div>
              {gap(i + 1)}
            </div>
          ))}
        </div>
      </main>
      <FromNotes open={picking} onClose={() => setPicking(false)} taken={parts.map((p) => p.id)} onCopy={(m) => setParts((l) => [...l, ...m.map((x) => ({ kind: "marker" as const, ...x }))])} />
    </div>
  );
}

/** The parts of a commentary as readers get them: markers down one line, each with its time, and text between. */
function Line() {
  return (
    <ol class="cm-line">
      {FULL.map((p) => p.kind === "marker" ? (
        <li key={p.id} class="cm-at">
          <Time at={p.at} />
          <div class="cm-at__body">
            {p.title && <h3>{p.title}</h3>}
            {p.text && <p>{p.text}</p>}
            {p.still && <button type="button" class="cm-at__still" aria-label={`Open the still: ${p.still.caption}`}><Pic shot={p.still} /></button>}
          </div>
        </li>
      ) : <li key={p.id} class="cm-between cm-prose" dangerouslySetInnerHTML={{ __html: p.html }} />)}
    </ol>
  );
}

/** How much of a commentary a list shows at first, and how much each "Show more" adds, in px. */
const FIRST = 520, STEP = 700;

/**
 * The commentary on its entry of the public list. A list is read from film to film, so a long commentary shows its
 * beginning; "Show more" goes on by a stretch, "Show all" to the end, and it has a page of its own for a new tab.
 */
function Reading() {
  const [open, setOpen] = useState(true);
  const [room, setRoom] = useState(FIRST);
  const [full, setFull] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { if (box.current) setFull(box.current.scrollHeight); }, [open]);
  const cut = full > room + 80;
  return (
    <div class="l-page site cm">
      <main class="l-col l-col--list">
        <ol class="l-films">
          <li class="l-film" value={1}>
            <span class="l-film__n" aria-hidden="true">1</span>
            <span class="l-poster l-poster--xl" aria-hidden="true">OU</span>
            <div class="l-film__body">
              <h2>{FILM.title} <span class="l-film__year oc-tnum">{FILM.year}</span></h2>
              <p class="l-film__facts oc-tnum">{FILM.runtime} min · C'era una volta il West</p>
              <p class="cm-abstract"><b>{TITLE}</b>{ABSTRACT}</p>
              <div class="l-film__people" role="group">
                <Button variant="quiet" icon="flag" iconAfter={open ? "chevron-up" : "chevron-down"} selected={open} aria-expanded={open} onClick={() => setOpen(!open)}>Commentary <span class="l-film__count oc-tnum">5</span></Button>
                <Button variant="quiet" icon="users" iconAfter="chevron-down">Cast <span class="l-film__count oc-tnum">24</span></Button>
                <Button variant="quiet" icon="slate" iconAfter="chevron-down">Crew <span class="l-film__count oc-tnum">9</span></Button>
              </div>
            </div>
            {open && (
              <div class="cm-read">
                <div class="cm-read__top"><span class="oc-meta">Commentary · <span class="oc-tnum">5 markers</span></span><a class="oc-btn oc-btn--quiet oc-btn--sm" href="#/frame/commentary/own-page" target="_blank" rel="noopener"><Icon name="external" size={16} />Open on its own page</a></div>
                <div ref={box} class={cx("cm-read__body", cut && "is-cut")} style={cut ? { maxHeight: `${room}px` } : undefined}><Line /></div>
                {cut && <div class="cm-read__more"><Button icon="chevron-down" onClick={() => setRoom(room + STEP)}>Show more</Button><Button variant="quiet" onClick={() => setRoom(Infinity)}>Show all</Button></div>}
              </div>
            )}
          </li>
          <li class="l-film" value={2}>
            <span class="l-film__n" aria-hidden="true">2</span>
            <span class="l-poster l-poster--xl" aria-hidden="true">TS</span>
            <div class="l-film__body"><h2>The Searchers <span class="l-film__year oc-tnum">1956</span></h2><p class="l-film__facts oc-tnum">119 min</p><p class="l-film__note">The door at the start and the door at the end.</p></div>
          </li>
        </ol>
      </main>
    </div>
  );
}

/** The commentary alone, at its own link: what "Open on its own page" shows in a new tab. */
function OwnPage() {
  return (
    <div class="l-page site cm">
      <main class="l-col l-col--list cm-own">
        <p><a href="#" class="cm-own__back" onClick={(e) => e.preventDefault()}><Icon name="arrow-left" size={16} />Westerns worth the detour</a></p>
        <header class="cm-own__head">
          <span class="l-poster l-poster--md" aria-hidden="true">OU</span>
          <div><p class="oc-meta">Commentary on</p><p class="cm-own__film">{FILM.title} <span class="oc-tnum">{FILM.year}</span></p><p class="oc-meta oc-tnum">{FILM.by} · {FILM.runtime} min</p></div>
        </header>
        <h1>{TITLE}</h1>
        <p class="l-by">By <b>Mara Lind</b> · <span class="oc-tnum">5 markers</span></p>
        <p class="l-intro">{ABSTRACT}</p>
        <div class="cm-read cm-read--page"><Line /></div>
      </main>
    </div>
  );
}

/** Deleting a still that a commentary or an article shows. */
function DeleteStill() {
  const [open, setOpen] = useState(true);
  const [gone, setGone] = useState(false);
  return (
    <div class="site cm cm-pad">
      <h1 class="l-h">Stills</h1>
      <div class="cm-stills">
        {!gone && <div class="cm-stills__item"><Pic shot={shot("d1", 4, "Jack Elam and the fly")} /><div class="l-actions"><span class="oc-meta oc-tnum">0:04:12</span><span class="l-grow" /><Button variant="quiet" size="sm" icon="trash" onClick={() => setOpen(true)}>Delete</Button></div></div>}
        <div class="cm-stills__item"><Pic shot={shot("d2", 2, "Three men")} /><div class="l-actions"><span class="oc-meta oc-tnum">0:13:11</span></div></div>
        <div class="cm-stills__item"><Pic shot={shot("d3", 6, "Flagstone")} /><div class="l-actions"><span class="oc-meta oc-tnum">0:48:30</span></div></div>
      </div>
      <Modal open={open} onClose={() => setOpen(false)} title="Delete this still?">
        <div class="cm-pick">
          <Banner tone="warning" title="It is shown in two places">It will be gone from both. The texts around it stay.</Banner>
          <ul class="cm-uses">
            <li><Icon name="flag" size={16} /><span>The commentary on <b>{FILM.title}</b> in the list "Westerns worth the detour", at <Time at={252} /></span></li>
            <li><Icon name="file-text" size={16} /><span>The article <b>"What silence costs"</b> (public)</span></li>
          </ul>
          <div class="l-actions"><span class="l-grow" /><Button onClick={() => setOpen(false)}>Keep it</Button><Button variant="danger" icon="trash" onClick={() => { setGone(true); setOpen(false); }}>Delete the still</Button></div>
        </div>
      </Modal>
    </div>
  );
}

export default defineBoard({
  name: "Commentary from notes",
  rows: [
    {
      heading: "On the entry: a reader's note or a commentary",
      note: <p>One switch per entry. Under "Commentary": take the markers over from the notes on that film, or start empty. Making the commentary removes the reader's note; the commentary's abstract takes its place on the public list. Press "From my notes" to see the copy step (the marker without title and description is not ticked).</p>,
      frames: [{ id: "entry", title: "The entry in the list editor", size: { w: 1000, h: 520 }, Component: Entry }],
    },
    {
      heading: "The commentary's editor",
      note: <p>Title, abstract, then the parts in the order the reader gets them: <b>markers</b> (time, title, description, an optional still) and <b>text</b> between them, with bold, italic, quote and list only. Parts are added in the gaps, moved by the arrows. "From my notes" offers the markers that are not in the commentary yet. A copy: the notes and the commentary do not follow each other afterwards. The notes are one set per film today, so there is no choosing between several.</p>,
      frames: [{ id: "editor", title: "Editing a commentary", size: { w: 1100, h: 1500 }, Component: Editor }],
    },
    {
      heading: "As readers see it",
      note: <p>The abstract stands where the reader's note stood. The commentary opens under the entry, whatever its length, but a long one shows its beginning only: <b>Show more</b> goes on by a stretch, <b>Show all</b> to the end, so the list stays quick to go through. <b>Open on its own page</b> opens the commentary alone in a new tab, at a link of its own. Every marker carries its time the same way (a flag and the timecode on the accent), down one line; text sections sit between them without a time.</p>,
      frames: [
        { id: "read", title: "On the public list", size: { w: 1280, h: 1400 }, Component: Reading },
        { id: "own-page", title: "On its own page", size: { w: 1280, h: 2300 }, Component: OwnPage },
        { id: "read-phone", title: "On the phone", size: "phone", device: true, Component: Reading },
      ],
    },
    {
      heading: "Deleting a still that is in use",
      note: <p>Before a still is deleted, the dialog names every commentary and article that shows it. Deleting takes it out of them.</p>,
      frames: [{ id: "delete-still", title: "The question", size: { w: 760, h: 560 }, Component: DeleteStill }],
    },
  ],
});
