// Prototype: three changes to lists. The one list that is always there (every film its owner has watched), changing
// "on the public list" and "watched" for many entries at once, and tags as a combo box that offers the tags there
// already are. Fixture data; nothing is saved.
import "@site/lists/lists.css";
import "./lists.css";
import { useMemo, useRef, useState } from "preact/hooks";
import { Badge, Button, Checkbox, Chip, cx, Icon, Segmented, Switch } from "@openclapper/home-ui";
import { defineBoard } from "../board";

/** `seen` is how often the film was watched: with the rating it belongs to the film, the same in every list. Tags and "on the public list" belong to the entry. */
interface Item { id: number; title: string; year: number; by: string; active: boolean; seen: number; tags: string[] }
const START: Item[] = [
  { id: 1, title: "Once Upon a Time in the West", year: 1968, by: "Sergio Leone", active: true, seen: 4, tags: ["Italian", "widescreen"] },
  { id: 2, title: "The Searchers", year: 1956, by: "John Ford", active: true, seen: 2, tags: ["Monument Valley", "widescreen"] },
  { id: 3, title: "McCabe & Mrs. Miller", year: 1971, by: "Robert Altman", active: true, seen: 1, tags: ["revisionist", "snow"] },
  { id: 4, title: "The Great Silence", year: 1968, by: "Sergio Corbucci", active: false, seen: 0, tags: ["Italian", "snow"] },
  { id: 5, title: "Johnny Guitar", year: 1954, by: "Nicholas Ray", active: false, seen: 0, tags: [] },
  { id: 6, title: "Dead Man", year: 1995, by: "Jim Jarmusch", active: true, seen: 3, tags: ["revisionist", "black and white"] },
  { id: 7, title: "Meek's Cutoff", year: 2010, by: "Kelly Reichardt", active: false, seen: 1, tags: ["revisionist"] },
  { id: 8, title: "Ride the High Country", year: 1962, by: "Sam Peckinpah", active: false, seen: 0, tags: [] },
  { id: 9, title: "The Shooting", year: 1966, by: "Monte Hellman", active: false, seen: 0, tags: [] },
  { id: 10, title: "Day of the Outlaw", year: 1959, by: "André de Toth", active: true, seen: 1, tags: ["snow", "black and white"] },
];
const SHOW = {
  all: { label: "All", keep: (): boolean => true },
  public: { label: "Public", keep: (it: Item) => it.active },
  hidden: { label: "Hidden", keep: (it: Item) => !it.active },
  watched: { label: "Watched", keep: (it: Item) => it.seen > 0 },
  towatch: { label: "To watch", keep: (it: Item) => it.seen === 0 },
} as const;
type Show = keyof typeof SHOW;

/**
 * Tags as a combo box. What is typed is looked up among the tags there are, whatever the casing; picking one takes
 * it as it is written there, so "SNOW" becomes "snow". Only a text no tag matches is offered as a new one.
 */
function TagBox({ tags, known, onChange, label }: { tags: string[]; known: Map<string, number>; onChange: (t: string[]) => void; label: string }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const q = text.trim().replace(/\s+/g, " ");
  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const options = useMemo(() => {
    const found = [...known].filter(([t]) => !has(t) && t.toLowerCase().includes(q.toLowerCase())).sort((a, b) => Number(b[0].toLowerCase().startsWith(q.toLowerCase())) - Number(a[0].toLowerCase().startsWith(q.toLowerCase())) || b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, 6).map(([tag, n]) => ({ tag, n, fresh: false }));
    const exact = [...known.keys()].some((t) => t.toLowerCase() === q.toLowerCase());
    return q && !exact && !has(q) ? [...found, { tag: q, n: 0, fresh: true }] : found;
  }, [known, tags, q]);
  const pick = (t: string) => { onChange([...tags, t]); setText(""); setAt(0); input.current?.focus(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((n) => Math.min(options.length - 1, n + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((n) => Math.max(0, n - 1)); }
    else if (e.key === "Enter" || e.key === ",") { e.preventDefault(); if (open && options[at]) pick(options[at].tag); }
    else if (e.key === "Escape" && open) { e.preventDefault(); setOpen(false); }
    else if (e.key === "Backspace" && !text && tags.length) onChange(tags.slice(0, -1));
  };
  const shown = open && options.length > 0;
  return (
    <div class="lb-tags">
      <div class="l-tags l-tags--edit">
        {tags.map((t) => <Chip key={t} title={`The tag ${t}`} onRemove={() => onChange(tags.filter((x) => x !== t))}>{t}</Chip>)}
        <input ref={input} class="l-tags__in" role="combobox" aria-expanded={shown} aria-autocomplete="list" aria-label={label} placeholder={tags.length ? "Add a tag" : "Add a tag: type to find one"} maxLength={40} value={text}
          onInput={(e) => { setText(e.currentTarget.value); setOpen(true); setAt(0); }} onFocus={() => setOpen(true)} onBlur={() => setOpen(false)} onKeyDown={key} />
      </div>
      {shown && (
        <ul class="lb-tags__menu" role="listbox">
          {options.map((o, i) => (
            // mousedown, so the field keeps the focus and the list stays open for the next tag
            <li key={o.tag} role="option" aria-selected={i === at} class={cx("lb-tags__opt", i === at && "is-at")} onMouseDown={(e) => { e.preventDefault(); pick(o.tag); }} onMouseEnter={() => setAt(i)}>
              {o.fresh ? <><Icon name="plus" size={12} /><span>New tag <b>{o.tag}</b></span></> : <><Icon name="tag" size={12} /><span>{o.tag}</span><span class="oc-meta oc-tnum">{o.n} {o.n === 1 ? "film" : "films"}</span></>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Editor() {
  const [items, setItems] = useState(START);
  const [show, setShow] = useState<Show>("all");
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const last = useRef<number | null>(null);
  const shown = items.filter(SHOW[show].keep);
  const chosen = shown.filter((it) => picked.has(it.id));
  const known = useMemo(() => {
    const m = new Map<string, number>();
    for (const it of items) for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  }, [items]);
  const set = (ids: number[], next: Partial<Item>) => setItems((l) => l.map((it) => (ids.includes(it.id) ? { ...it, ...next } : it)));
  /** A tick with Shift held takes every entry between this one and the one ticked before. */
  const tick = (id: number, on: boolean, shift: boolean) => {
    const next = new Set(picked);
    const a = shown.findIndex((it) => it.id === last.current), b = shown.findIndex((it) => it.id === id);
    const range = shift && a >= 0 ? shown.slice(Math.min(a, b), Math.max(a, b) + 1).map((it) => it.id) : [id];
    for (const x of range) { if (on) next.add(x); else next.delete(x); }
    last.current = id;
    setPicked(next);
  };
  const all = shown.length > 0 && chosen.length === shown.length;
  const bulk = (next: Partial<Item>) => set(chosen.map((it) => it.id), next);
  return (
    <div class="site lb">
      <main class="l-wide l-wide--one">
        <div class="l-actions"><a href="#" onClick={(e) => e.preventDefault()}>My lists</a><span class="l-grow" /><span class="oc-meta">Unsaved changes</span><Button variant="primary">Save</Button></div>
        <h1 class="l-h">Westerns worth the detour</h1>
        <p class="oc-meta lb-global"><Icon name="world" size={12} /> Watched, how often, and the rating belong to the film: changed here, they change in every list it is on. Tags and "on the public list" belong to this list.</p>
        <div class="l-show"><Segmented label="Show" value={show} onChange={(v) => setShow(v as Show)} options={(Object.keys(SHOW) as Show[]).map((k) => ({ value: k, label: `${SHOW[k].label} ${items.filter(SHOW[k].keep).length}` }))} /></div>
        <div class={cx("lb-bulk", chosen.length > 0 && "is-on")} role="toolbar" aria-label="Change the ticked entries">
          <Checkbox checked={all} indeterminate={chosen.length > 0 && !all} onChange={(on) => setPicked(on ? new Set(shown.map((it) => it.id)) : new Set())}>{chosen.length ? <b class="oc-tnum">{chosen.length} ticked</b> : <>Tick all <span class="oc-tnum">{shown.length}</span> shown</>}</Checkbox>
          {chosen.length > 0 && (
            <>
              <span class="lb-bulk__set"><span class="oc-meta">Public list</span><Button size="sm" icon="eye" onClick={() => bulk({ active: true })}>Show</Button><Button size="sm" icon="eye-off" onClick={() => bulk({ active: false })}>Hide</Button></span>
              <span class="lb-bulk__set"><span class="oc-meta">Watched</span><Button size="sm" icon="check" title="Films not watched yet count once; the others keep their count" onClick={() => setItems((all) => all.map((it) => (chosen.includes(it) && it.seen === 0 ? { ...it, seen: 1 } : it)))}>Watched</Button><Button size="sm" icon="clock" onClick={() => bulk({ seen: 0 })}>To watch</Button></span>
              <Button variant="quiet" size="sm" onClick={() => setPicked(new Set())}>Clear</Button>
            </>
          )}
          {chosen.length === 0 && <span class="oc-meta">Tick entries to change "on the public list" or "watched" for all of them at once. Shift takes a range.</span>}
        </div>
        <div class="l-rows lb-rows">
          {shown.length === 0 && <p class="oc-meta l-results__none">No film under "{SHOW[show].label}".</p>}
          {shown.map((it) => (
            <div key={it.id} class={cx("l-row lb-row", it.active ? "is-public" : "is-hidden", it.seen > 0 ? "is-watched" : "is-towatch", picked.has(it.id) && "is-ticked")}>
              <span onClick={(e) => { if (e.shiftKey) { e.preventDefault(); tick(it.id, !picked.has(it.id), true); } }}><Checkbox checked={picked.has(it.id)} aria-label={`Tick ${it.title}`} onChange={(on) => tick(it.id, on, false)} /></span>
              <span class="oc-tnum oc-meta lb-row__n">{items.indexOf(it) + 1}</span>
              <div class="l-row__grow l-stack l-stack--tight">
                <div class="l-row__t1">{it.title} <span class="oc-meta oc-tnum">{it.year} · {it.by}</span>{" "}{it.seen > 0 ? <Badge tone="success" icon="check">Watched{it.seen > 1 && <span class="oc-tnum"> {it.seen}×</span>}</Badge> : <Badge tone="warning" icon="clock">To watch</Badge>}{!it.active && <>{" "}<Badge icon="eye-off">Hidden</Badge></>}</div>
                <div class="l-own">
                  <Switch checked={it.active} onChange={(active) => set([it.id], { active })}>On the public list</Switch>
                  <span class="lb-seen" role="group" aria-label={`How often I watched ${it.title}`}>
                    <Checkbox checked={it.seen > 0} onChange={(on) => set([it.id], { seen: on ? 1 : 0 })}>Watched</Checkbox>
                    <Button size="sm" icon="minus" label="Once less" disabled={it.seen === 0} onClick={() => set([it.id], { seen: it.seen - 1 })} />
                    <output class="lb-seen__n oc-tnum">{it.seen}×</output>
                    <Button size="sm" icon="plus" label="Once more" onClick={() => set([it.id], { seen: it.seen + 1 })} />
                  </span>
                </div>
                <TagBox tags={it.tags} known={known} onChange={(tags) => set([it.id], { tags })} label={`Tags for ${it.title}`} />
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

const LISTS = [
  { title: "Westerns worth the detour", films: 108, published: true, updated: "12 Dec 2026" },
  { title: "Films shot in one room", films: 23, published: false, updated: "3 Dec 2026" },
];

function Overview() {
  return (
    <div class="site lb">
      <main class="l-wide l-wide--one">
        <div class="l-actions"><h1 class="l-h">My lists</h1><span class="l-grow" /><Button variant="primary" icon="plus">New list</Button></div>
        <div class="l-rows">
          <div class="l-row lb-fixed">
            <span class="lb-fixed__mark" aria-hidden="true"><Icon name="eye" size={20} /></span>
            <div class="l-row__grow"><a class="l-row__t1" href="#" onClick={(e) => e.preventDefault()}>Watched</a><div class="l-row__t2 oc-tnum">Every film you have watched · 412 films · updated 27 Dec 2026</div></div>
            <Badge icon="lock">Always there</Badge>
            <Badge tone="warning" icon="clock">Draft</Badge>
            <a class="oc-btn oc-btn--sm" href="#" onClick={(e) => e.preventDefault()}>Open</a>
          </div>
          {LISTS.map((l) => (
            <div class="l-row" key={l.title}>
              <span class="lb-fixed__mark lb-fixed__mark--plain" aria-hidden="true"><Icon name="list" size={20} /></span>
              <div class="l-row__grow"><a class="l-row__t1" href="#" onClick={(e) => e.preventDefault()}>{l.title}</a><div class="l-row__t2 oc-tnum">{l.films} films · updated {l.updated}</div></div>
              {l.published ? <Badge tone="success" icon="check">Public</Badge> : <Badge tone="warning" icon="clock">Draft</Badge>}
              <a class="oc-btn oc-btn--sm" href="#" onClick={(e) => e.preventDefault()}>Open</a>
            </div>
          ))}
        </div>
        <p class="oc-meta">"Watched" is made with your account and starts empty. It cannot be renamed or deleted; apart from that it is a list like the others: order, tags, notes, commentaries, and it can be published. A film you mark as watched on any other list appears here by itself.</p>
      </main>
    </div>
  );
}

export default defineBoard({
  name: "Lists: Watched, bulk edit, tags",
  rows: [
    {
      heading: "The list that is always there",
      note: <p>Every user has one list named <b>Watched</b> from the start, first among their lists. Its name is fixed and it cannot be deleted. A film marked as watched on any list is put here by itself.</p>,
      frames: [{ id: "overview", title: "My lists", size: { w: 960, h: 460 }, Component: Overview }],
    },
    {
      heading: "Many entries at once, and tags from a combo box",
      note: <p><b>Per film, everywhere</b>: whether it is watched, how often (minus and plus beside the tick; 0 is "to watch", the tick sets 1) and the rating are the film's and the same in every list. <b>Bulk edit</b>: tick entries (Shift for a range, or "Tick all shown" together with the Show filter, e.g. Hidden), then Show, Hide, Watched or To watch for all of them. <b>Tags</b> belong to the list: typing in a tag field offers the tags this list has, with how many films carry each; casing does not matter and the tag is taken as it is written ("SNOW" picks "snow"). Only a text that matches no tag is offered as "New tag". Try "sn" or "REV". The rows are shortened to what these changes touch.</p>,
      frames: [
        { id: "editor", title: "The list editor", size: { w: 1100, h: 1000 }, Component: Editor },
        { id: "phone", title: "On the phone", size: "phone", device: true, Component: Editor },
      ],
    },
  ],
});
