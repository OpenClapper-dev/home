/**
 * One list as its author edits it: title, introduction, the films in order with an optional note, a
 * rating and free tags. Saved whole. A list has one or more named orders (#60): the editor is in one of them at a
 * time, and one is the main order, the one readers get. Entries can be ticked to change "on the public list" or "watched" for many at once. A film is moved by dragging its handle onto another row (the
 * browser's own drag and drop, which a mouse has and a touch screen has not) or with the two arrows.
 * Saved by the button and by itself once a minute.
 */
import { Badge, Banner, Button, Checkbox, Chip, cx, Field, Icon, Modal, Segmented, Select, Spinner, StateBadge, Switch, TextArea, TextInput } from "@openclapper/home-ui";
import { type Film, LIST_LIMITS, type ListOrder, ORDER_LIMITS, orderFilms, SEEN_MAX } from "@openclapper/home-vocab";
import { Component } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import { api, AUTOSAVE_MS, coverUrl, type EditableList, type OwnItem, type Still } from "./api.ts";
import { commentaryCounts, CommentaryEditor, isEmptyCommentary } from "./Commentary.tsx";
import { FilmSearch } from "./FilmSearch.tsx";
import { Poster, StarInput } from "./parts.tsx";
import { Import } from "./Import.tsx";
import { newOrderId, OrderName } from "./Orders.tsx";
import { Reorder } from "./Reorder.tsx";
import { ME, navigate } from "./route.ts";
import { scaled } from "./Stills.tsx";

/**
 * Tags as a combo box (#48). What is typed is looked up among the tags the list has, whatever the
 * casing; picking one takes it as it is written there, so a list keeps one spelling per tag. Only a
 * text no tag matches is offered as a new one. Enter or a comma takes the marked option.
 */
function Tags({ tags, known, onChange, label }: { tags: string[]; known: Map<string, number>; onChange: (t: string[]) => void; label: string }) {
  const [text, setText] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const q = text.trim().replace(/^#+/, "").replace(/\s+/g, " "), lower = q.toLowerCase();
  const has = (t: string) => tags.some((x) => x.toLowerCase() === t.toLowerCase());
  const full = tags.length >= LIST_LIMITS.tags;
  const found = full ? [] : [...known].filter(([t]) => !has(t) && t.toLowerCase().includes(lower))
    .sort((a, b) => Number(b[0].toLowerCase().startsWith(lower)) - Number(a[0].toLowerCase().startsWith(lower)) || b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 6).map(([tag, n]) => ({ tag, n, fresh: false }));
  const options = q && !full && !has(q) && ![...known.keys()].some((t) => t.toLowerCase() === lower) ? [...found, { tag: q, n: 0, fresh: true }] : found;
  const pick = (t: string) => { onChange([...tags, t]); setText(""); setAt(0); input.current?.focus(); };
  const key = (e: KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setAt((n) => Math.min(options.length - 1, n + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setAt((n) => Math.max(0, n - 1)); }
    else if (e.key === "Enter" || e.key === ",") { e.preventDefault(); if (q && options[at]) pick(options[at].tag); }
    else if (e.key === "Escape" && open) { e.preventDefault(); setOpen(false); }
    else if (e.key === "Backspace" && !text && tags.length) onChange(tags.slice(0, -1));
  };
  const shown = open && options.length > 0;
  return (
    <div class="l-tagbox">
      <div class="l-tags l-tags--edit">
        {tags.map((t) => <Chip key={t} title={`The tag ${t}`} onRemove={() => onChange(tags.filter((x) => x !== t))}>{t}</Chip>)}
        <input ref={input} class="l-tags__in" role="combobox" aria-expanded={shown} aria-autocomplete="list" aria-label={label} placeholder={full ? "No more tags" : "Add a tag"} disabled={full && !text} maxLength={LIST_LIMITS.tag} value={text}
          onInput={(e) => { setText(e.currentTarget.value); setOpen(true); setAt(0); }} onFocus={() => setOpen(true)} onBlur={() => { setOpen(false); setText(""); }} onKeyDown={key} />
      </div>
      {shown && (
        <ul class="l-tagbox__menu" role="listbox">
          {options.map((o, i) => (
            // mousedown, so the field keeps the focus and the list stays open for the next tag
            <li key={o.tag} role="option" aria-selected={i === at} class={cx("l-tagbox__opt", i === at && "is-at")} onMouseDown={(e) => { e.preventDefault(); pick(o.tag); }} onMouseEnter={() => setAt(i)}>
              {o.fresh ? <><Icon name="plus" size={12} /><span>New tag <b>{o.tag}</b></span></> : <><Icon name="tag" size={12} /><span>{o.tag}</span><span class="oc-meta oc-tnum">{o.n} {o.n === 1 ? "film" : "films"}</span></>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/**
 * A cover picture: wide, optional. It is scaled in the browser to at most 1920 px and stored at once,
 * apart from the Save of what it belongs to. `path` is where it is put and deleted (a list's cover,
 * or the thumbnail of a project or an episode, Projects.tsx), `name` the field the Worker answers.
 */
export function Cover({ path, name = "cover", cover, hint, onChange }: { path: string; name?: "cover" | "thumb"; cover: string | null; hint: string; onChange: (cover: string | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const take = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const bitmap = await createImageBitmap(file).catch(() => { throw new Error("this is not an image the browser can read"); });
      const { blob } = await scaled(bitmap, 1920, 0.86);
      bitmap.close();
      onChange((await api<Record<string, string>>("PUT", path, blob))[name]);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };
  const remove = async () => { try { await api("DELETE", path); onChange(null); } catch (e) { setError((e as Error).message); } };
  return (
    <div class="oc-field">
      <span class="oc-field__label">Thumbnail<span class="oc-field__req">optional</span></span>
      {cover && <img class="l-cover" src={coverUrl(cover)} alt="" />}
      <div class="l-actions">
        <Button size="sm" loading={busy} onClick={() => input.current?.click()}>{cover ? "Replace" : "Choose a picture"}</Button>
        {cover && <Button variant="quiet" size="sm" onClick={() => void remove()}>Remove</Button>}
        <span class="oc-meta">{hint}</span>
      </div>
      {error && <div class="oc-field__error" role="alert"><Icon name="warning" size={12} />{error}</div>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={(e) => { void take(e.currentTarget.files?.[0]); e.currentTarget.value = ""; }} />
    </div>
  );
}

/** What an entry asks of the editor: by the entry's index `i` among the list's entries, or, for moving it, by its place `n` in the order the editor is in. */
interface Actions {
  item(i: number, next: Partial<OwnItem>): void;
  move(n: number, step: -1 | 1): void;
  remove(i: number): void;
  over(e: DragEvent, n: number): void;
  drop(): void;
  grab(n: number): void;
  release(): void;
  /** Ticks or unticks an entry for a change to many (#49); with `range`, every entry shown between it and the one ticked before. */
  tick(i: number, on: boolean, range: boolean): void;
  /** Opens the commentary of an entry in its editor (#51); with `pick`, on the copy from the notes. */
  comment(i: number, pick: boolean): void;
}
/**
 * What readers get on an entry: a short note, or a commentary (#51), never both. The commentary is
 * made and changed in its own editor; here it shows as a card. Choosing "Commentary" on an entry
 * with a note says that the note goes once the commentary is made.
 */
function ForReaders({ it, onChange, onEdit }: { it: OwnItem; onChange: (next: Partial<OwnItem>) => void; onEdit: (pick: boolean) => void }) {
  const [mode, setMode] = useState(it.commentary ? "commentary" : "note");
  const c = it.commentary;
  const choose = (to: string) => {
    if (to === "note" && c && !confirm(`Remove the commentary on "${it.film.title}" from this entry? The notes it came from stay.`)) return;
    if (to === "note" && c) onChange({ commentary: null });
    setMode(to);
  };
  return (
    <div class="l-stack l-stack--tight">
      <Segmented label={`For readers of ${it.film.title}`} value={c ? "commentary" : mode} onChange={choose} options={[{ value: "note", label: "Reader's note", icon: "note" }, { value: "commentary", label: "Commentary", icon: "flag" }]} />
      {!c && mode === "note" && <TextArea className="l-note" aria-label={`Note for ${it.film.title}`} placeholder="A note readers see (optional)" rows={2} maxLength={LIST_LIMITS.note} value={it.note ?? ""} onInput={(e) => onChange({ note: e.currentTarget.value })} />}
      {!c && mode === "commentary" && (
        <div class="c-start">
          <p>A commentary goes through the film by its markers, with stills and text between them. Readers open it on this entry.</p>
          <div class="l-actions"><Button variant="primary" icon="notes" onClick={() => onEdit(true)}>From my notes</Button><Button icon="plus" onClick={() => onEdit(false)}>Start empty</Button></div>
          {it.note?.trim() && <p class="oc-meta"><Icon name="info" size={12} /> This entry has a reader's note. It is removed once the commentary is made: an entry has one or the other.</p>}
        </div>
      )}
      {c && (
        <div class="c-card">
          <div class="c-card__text"><b>{c.title || "Commentary without a title"}</b>{c.abstract && <span>{c.abstract}</span>}<span class="oc-meta oc-tnum">{commentaryCounts(c)}</span></div>
          <Button icon="edit" onClick={() => onEdit(false)}>Edit</Button>
          <Button variant="quiet" onClick={() => choose("note")}>Remove</Button>
        </div>
      )}
    </div>
  );
}

interface EntryProps { it: OwnItem; i: number; /** The entry's place in the order the editor is in. */ n: number; last: boolean; free: boolean; mark: string; act: Actions; /** The list's tags with how many entries carry each. */ known: Map<string, number>; ticked: boolean }

/**
 * One entry of the list in the editor. A list has a hundred of them and a keystroke in one changes
 * only that one, so an entry is rendered again only when something of its own is different: its
 * data, its place, whether it can be moved, how a drag marks it.
 */
class Entry extends Component<EntryProps> {
  shouldComponentUpdate(next: EntryProps) {
    const now = this.props;
    return next.it !== now.it || next.i !== now.i || next.n !== now.n || next.last !== now.last || next.free !== now.free || next.mark !== now.mark || next.known !== now.known || next.ticked !== now.ticked;
  }
  render({ it, i, n, last, free, mark, act, known, ticked }: EntryProps) {
    return (
      <div class={cx("l-row l-row--top", it.active ? "is-public" : "is-hidden", it.seen > 0 ? "is-watched" : "is-towatch", ticked && "is-ticked", mark)} onDragOver={(e) => act.over(e, n)} onDrop={(e) => { e.preventDefault(); act.drop(); }}>
        {/* A click with Shift takes the range; the tick itself is then set by `tick`, not by the box. */}
        <span class="l-tick" onClick={(e) => { if (e.shiftKey) { e.preventDefault(); act.tick(i, !ticked, true); } }}><Checkbox checked={ticked} aria-label={`Tick ${it.film.title}`} onChange={(on) => act.tick(i, on, false)} /></span>
        <span class={cx("l-grip", !free && "is-off")} draggable={free} title={free ? "Drag to move" : undefined} aria-hidden="true"
          onDragStart={(e) => { e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", it.film.title); e.dataTransfer!.setDragImage(e.currentTarget.parentElement!, 16, 16); act.grab(n); }}
          onDragEnd={() => act.release()}><Icon name="grip" /></span>
        <div class="l-order"><Button variant="quiet" size="sm" icon="arrow-up" label={`Move ${it.film.title} up`} disabled={n === 0 || !free} onClick={() => act.move(n, -1)} /><span class="oc-tnum oc-meta">{n + 1}</span><Button variant="quiet" size="sm" icon="arrow-down" label={`Move ${it.film.title} down`} disabled={last || !free} onClick={() => act.move(n, 1)} /></div>
        <Poster film={it.film} size="lg" />
        <div class="l-row__grow l-stack l-stack--tight">
          <div class="l-row__t1">{it.film.title} <span class="oc-meta oc-tnum">{[it.film.year, it.film.directors.join(", ")].filter(Boolean).join(" · ")}</span>{" "}{it.seen > 0 ? <Badge tone="success" icon="check">Watched{it.seen > 1 && <span class="oc-tnum"> {it.seen}×</span>}</Badge> : <Badge tone="warning" icon="clock">To watch</Badge>}{!it.active && <>{" "}<Badge icon="eye-off">Hidden</Badge></>}</div>
          <div class="l-own">
            <Switch checked={it.active} onChange={(active) => act.item(i, { active })}>On the public list</Switch>
            <span class="l-seen" role="group" aria-label={`How often I watched ${it.film.title}`}>
              <Checkbox checked={it.seen > 0} onChange={(on) => act.item(i, { seen: on ? 1 : 0 })}>Watched</Checkbox>
              <Button size="sm" icon="minus" label="Once less" disabled={it.seen === 0} onClick={() => act.item(i, { seen: it.seen - 1 })} />
              <output class="l-seen__n oc-tnum">{it.seen}×</output>
              <Button size="sm" icon="plus" label="Once more" disabled={it.seen >= SEEN_MAX} onClick={() => act.item(i, { seen: it.seen + 1 })} />
            </span>
          </div>
          <div class="l-rate">
            <StarInput value={it.rating} onChange={(rating) => act.item(i, { rating })} label={`My rating of ${it.film.title}`} />
            <Tags tags={it.tags} known={known} onChange={(tags) => act.item(i, { tags })} label={`Tags for ${it.film.title}`} />
          </div>
          <ForReaders it={it} onChange={(next) => act.item(i, next)} onEdit={(pick) => act.comment(i, pick)} />
          <label class="l-private"><span class="l-private__label"><Icon name="lock" size={12} />Private note: only you see it</span>
            <TextArea className="l-note" rows={2} maxLength={LIST_LIMITS.note} value={it.private_note ?? ""} onInput={(e) => act.item(i, { private_note: e.currentTarget.value || null })} />
          </label>
        </div>
        <Button variant="quiet" size="sm" onClick={() => act.remove(i)}>Remove</Button>
      </div>
    );
  }
}

/** The parts of a list its author can look at by themselves: by whether an entry is public, and by whether they have watched it. */
const SHOW = {
  all: { label: "All", keep: (): boolean => true },
  public: { label: "Public", keep: (it: OwnItem) => it.active },
  hidden: { label: "Hidden", keep: (it: OwnItem) => !it.active },
  watched: { label: "Watched", keep: (it: OwnItem) => it.seen > 0 },
  towatch: { label: "To watch", keep: (it: OwnItem) => it.seen === 0 },
} as const;
type Show = keyof typeof SHOW;
/** Ways to look at the order the editor is in. Anything but the first moves nothing; it can be kept as a new order. A film without a year goes last. */
const VIEW = {
  mine: { label: "As the order is", by: null },
  oldest: { label: "Release year, oldest first", by: (a: OwnItem, b: OwnItem) => (a.film.year ?? Infinity) - (b.film.year ?? Infinity) },
  newest: { label: "Release year, newest first", by: (a: OwnItem, b: OwnItem) => (b.film.year ?? -Infinity) - (a.film.year ?? -Infinity) },
  title: { label: "Title, A to Z", by: (a: OwnItem, b: OwnItem) => a.film.title.localeCompare(b.film.title) },
} as const;
type View = keyof typeof VIEW;

export function ListEditor({ id }: { id: string }) {
  const [data, setData] = useState<EditableList | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** While a row is dragged: which one, and the gap it would drop into (0 = above the first row). */
  const [drag, setDrag] = useState<{ from: number; gap: number } | null>(null);
  /** Which entries the editor shows. Anything but all of them is a look at a part of the list: its order is not changed there. */
  const [show, setShow] = useState<Show>("all");
  const [ordering, setOrdering] = useState(false);
  /** The order the editor is in (#60), by its id; the main order until another is chosen. */
  const [current, setCurrent] = useState<string | null>(null);
  const [naming, setNaming] = useState<"new" | "rename" | null>(null);
  const pills = useRef<HTMLDivElement>(null);
  const [importing, setImporting] = useState(false);
  /** The entries ticked for a change to many, by film; and the one ticked last, where a Shift range starts. */
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const lastTick = useRef<number | null>(null);
  /** The entry whose commentary is open in its editor (#51), by film; the stills library is asked for when the first one opens. */
  const [commenting, setCommenting] = useState<{ film: number; pick: boolean } | null>(null);
  const [library, setLibrary] = useState<Still[] | null>(null);
  /** How the editor shows the order it is in. Anything but as it is is only a way to look at it: nothing is moved. */
  const [view, setView] = useState<View>("mine");
  /** Changes are counted, so a save knows whether more came in while it ran. */
  const version = useRef(0);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  /** Autosave: once a minute, when something changed. The latest save is reached through a ref. */
  const auto = useRef<() => void>(() => {});
  // What an entry can do. `act` is the same object for the life of the editor, so an entry that did not change is not rendered again (Entry); it reaches the functions of the latest render through `live`.
  const live = useRef<Actions | null>(null);
  const act = useRef<Actions>({
    item: (i, next) => live.current?.item(i, next), move: (i, step) => live.current?.move(i, step), remove: (i) => live.current?.remove(i),
    over: (e, i) => live.current?.over(e, i), drop: () => live.current?.drop(), grab: (i) => live.current?.grab(i), release: () => live.current?.release(), tick: (i, on, range) => live.current?.tick(i, on, range), comment: (i, pick) => live.current?.comment(i, pick),
  }).current;
  useEffect(() => { const t = setInterval(() => auto.current(), AUTOSAVE_MS); return () => clearInterval(t); }, []);
  // Leaving the editor inside the page (another tab of it) does not unload anything: what is unsaved is saved then.
  useEffect(() => () => auto.current(), []);
  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  useEffect(() => { api<EditableList>("GET", `/api/me/lists/${id}`).then(setData).catch((e: Error) => setError(e.message)); }, [id]);
  // The tags of the list with their counts; made anew only when a tag changed, so typing a note does not redraw every entry.
  const tagKey = (data?.items ?? []).map((it) => it.tags.join("\u0001")).join("\u0002");
  const known = useMemo(() => { const m = new Map<string, number>(); for (const it of data?.items ?? []) for (const t of it.tags) m.set(t, (m.get(t) ?? 0) + 1); return m; }, [tagKey]);
  // The row of orders stays at the top while the list scrolls; the bar for ticked entries stays under it, however tall the row is.
  const some = (data?.items.length ?? 0) > 0;
  useEffect(() => {
    const el = pills.current;
    if (!el) return;
    const ro = new ResizeObserver(() => el.parentElement?.style.setProperty("--l-orders-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => ro.disconnect();
  }, [some]);
  if (!data) return error ? <Banner tone="danger" title="Could not load the list" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;

  const { list, items, orders } = data;
  const change = (next: Partial<EditableList["list"]>, nextItems: OwnItem[] = items, nextOrders: ListOrder[] = orders) => { version.current++; setData({ list: { ...list, ...next }, items: nextItems, orders: nextOrders }); setDirty(true); };
  const item = (i: number, next: Partial<OwnItem>) => change({}, items.map((it, k) => (k === i ? { ...it, ...next } : it)));
  const mainOrder = orders.find((o) => o.main) ?? orders[0];
  const order = orders.find((o) => o.id === current) ?? mainOrder;
  const isMain = order.id === mainOrder.id;
  /** The films of the order the editor is in, and where each entry is: its index among the entries by its film, its place in the order by its index. */
  const films = orderFilms(order.films, items.map((it) => it.film.id));
  const at = new Map(items.map((it, i) => [it.film.id, i]));
  const place = new Map(films.map((f, n) => [at.get(f)!, n]));
  const setFilms = (next: number[]) => change({}, items, orders.map((o) => (o.id === order.id ? { ...o, films: next } : o)));
  const move = (n: number, step: -1 | 1) => { const next = [...films]; [next[n], next[n + step]] = [next[n + step], next[n]]; setFilms(next); };
  /** Entries are moved only where the whole order is shown as it is. */
  const free = show === "all" && view === "mine";
  /** The indexes of the entries, as they are shown: in the order the editor is in, or that order looked at another way. */
  const by = VIEW[view].by;
  const sorted = films.map((f) => at.get(f)!).sort((a, b) => (by ? by(items[a], items[b]) : 0) || place.get(a)! - place.get(b)!);
  /** A new order from the films as they are looked at now, all of them; the editor goes into it. */
  const createOrder = (name: string, asMain: boolean) => {
    const made: ListOrder = { id: newOrderId(), name, main: asMain, films: sorted.map((i) => items[i].film.id) };
    change({}, items, [...orders.map((o) => (asMain ? { ...o, main: false } : o)), made]);
    setCurrent(made.id);
    setView("mine");
    setNaming(null);
  };
  const removeOrder = () => {
    if (!confirm(`Delete the order "${order.name}"? The films stay on the list; only this way of ordering them goes.`)) return;
    change({}, items, orders.filter((o) => o.id !== order.id));
    setCurrent(null);
    setView("mine");
  };
  const comment = (i: number, pick: boolean) => {
    setCommenting({ film: items[i].film.id, pick });
    if (!library) api<{ stills: Still[] }>("GET", "/api/me/stills").then((r) => setLibrary(r.stills)).catch(() => setLibrary([]));
  };
  const commented = commenting ? items.findIndex((it) => it.film.id === commenting.film) : -1;
  /** The entries as they are shown now: what "Tick all" and a Shift range go by. */
  const shown = sorted.filter((i) => SHOW[show].keep(items[i]));
  const chosen = shown.filter((i) => picked.has(items[i].film.id));
  const tick = (i: number, on: boolean, range: boolean) => {
    const next = new Set(picked);
    const a = shown.indexOf(items.findIndex((it) => it.film.id === lastTick.current)), b = shown.indexOf(i);
    for (const k of range && a >= 0 && b >= 0 ? shown.slice(Math.min(a, b), Math.max(a, b) + 1) : [i]) { if (on) next.add(items[k].film.id); else next.delete(items[k].film.id); }
    lastTick.current = items[i].film.id;
    setPicked(next);
  };
  /** One change for every ticked entry that is shown. */
  const bulk = (next: (it: OwnItem) => Partial<OwnItem>) => { const ids = new Set(chosen.map((i) => items[i].film.id)); change({}, items.map((it) => (ids.has(it.film.id) ? { ...it, ...next(it) } : it))); };
  /**
   * New entries, with what is known of their films already (#50): a film watched or rated on another list comes with
   * that. What an import says goes on top: its rating, and "watched" as once at least.
   */
  const add = async (more: OwnItem[]) => {
    let facts: Record<string, { seen: number; rating: number | null }> = {};
    try { facts = (await api<{ facts: typeof facts }>("GET", `/api/me/facts?films=${more.map((it) => it.film.id).join(",")}`)).facts; } catch { /* the entries are added as they came; a save says what went wrong */ }
    // A new film goes to the end of every order.
    setData((d) => {
      if (!d) return d;
      const fresh = more.filter((it) => !d.items.some((x) => x.film.id === it.film.id)).map((it) => ({ ...it, seen: Math.max(it.seen, facts[it.film.id]?.seen ?? 0), rating: it.rating ?? facts[it.film.id]?.rating ?? null }));
      return { ...d, items: [...d.items, ...fresh], orders: d.orders.map((o) => ({ ...o, films: [...o.films, ...fresh.map((it) => it.film.id)] })) };
    });
    version.current++;
    setDirty(true);
  };
  /** The row at the place `from` goes into the gap `gap`, counted in the order as it is before the move. */
  const drop = () => {
    if (drag && drag.gap !== drag.from && drag.gap !== drag.from + 1) {
      const next = [...films];
      const [moved] = next.splice(drag.from, 1);
      next.splice(drag.gap > drag.from ? drag.gap - 1 : drag.gap, 0, moved);
      setFilms(next);
    }
    setDrag(null);
  };
  const over = (e: DragEvent, n: number) => {
    if (!drag) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const gap = e.clientY < box.top + box.height / 2 ? n : n + 1;
    if (gap !== drag.gap) setDrag({ from: drag.from, gap });
  };
  const save = async (published = list.published) => {
    setBusy(true);
    const sent = version.current;
    try {
      const saved = await api<EditableList>("PUT", `/api/me/lists/${id}`, { title: list.title, intro: list.intro, published, items: items.map((it) => ({ film_id: it.film.id, note: it.note, commentary: it.commentary, rating: it.rating, tags: it.tags, active: it.active, seen: it.seen, private_note: it.private_note })), orders: orders.map((o) => ({ ...o, films: orderFilms(o.films, items.map((it) => it.film.id)) })) });
      // What was typed while the save ran stays; only what the save decided comes back.
      setData((d) => d && { ...d, list: { ...d.list, published: saved.list.published, updated_at: saved.list.updated_at } });
      setDirty(version.current !== sent);
      setSavedAt(new Date());
      setError(null);
    } catch (e) { const a = e as ApiError; setError(a.field ? `${a.message} (${a.field})` : a.message); } finally { setBusy(false); }
  };
  auto.current = () => { if (dirty && !busy && !drag) void save(); };
  const remove = async () => {
    if (!confirm(`Delete the list "${list.title}"? Its notes and commentaries go with it. Stills stay in the library.`)) return;
    try { await api("DELETE", `/api/me/lists/${id}`); navigate(`${ME}lists`); } catch (e) { setError((e as Error).message); }
  };

  /** How a drag marks the row at the place `n`. */
  const mark = (n: number) => cx(drag?.from === n && "is-dragged", drag && drag.gap === n && drag.from !== n && drag.from !== n - 1 && "is-gap-above", drag && drag.gap === n + 1 && n === items.length - 1 && drag.from !== n && "is-gap-below");
  live.current = { item, move, remove: (i) => change({}, items.filter((_, k) => k !== i), orders.map((o) => ({ ...o, films: o.films.filter((f) => f !== items[i].film.id) }))), over, drop, grab: (n) => setDrag({ from: n, gap: n }), release: () => setDrag(null), tick, comment };
  return (
    <main class="l-wide l-wide--list">
      <div class="l-actions">
        <a href={`${ME}lists`}>My lists</a><span class="l-grow" />
        <span class="oc-meta oc-tnum" role="status">{dirty ? "Unsaved changes" : savedAt ? `Saved ${savedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "Saved"}</span>
        <StateBadge kind={list.published ? "ok" : "soon"}>{list.published ? "Public" : "Draft"}</StateBadge>
        <a class="oc-btn oc-btn--quiet" href={`/list/${id}`} target="_blank" rel="noopener">View</a>
        <Button disabled={busy} onClick={() => void save(!list.published)}>{list.published ? "Unpublish" : "Publish"}</Button>
        <Button variant="primary" loading={busy} disabled={!dirty} onClick={() => void save()}>Save</Button>
      </div>
      {error && <Banner tone="danger" title="Not saved" role="alert">{error}</Banner>}
      <div class="l-two">
        <div class="l-stack">
          {list.kind === "watched"
            ? <div><h1 class="l-h">{list.title} <Badge icon="lock">Always there</Badge></h1><p class="oc-meta">Every film you have watched. A film you mark as watched on any list is put here by itself; taking a watched film off this list says you have not watched it. The list cannot be renamed or deleted; apart from that it is a list like the others.</p></div>
            : <Field label="Title" required>{(fid) => <TextInput id={fid} size="lg" maxLength={LIST_LIMITS.title} value={list.title} onInput={(e) => change({ title: e.currentTarget.value })} />}</Field>}
          <Cover path={`/api/me/lists/${id}/cover`} hint="A wide picture works best: it is shown in a wide frame above the title, and when the list is shared." cover={list.cover} onChange={(cover) => setData((d) => d && { ...d, list: { ...d.list, cover } })} />
          <Field label="Introduction">{(fid) => <TextArea id={fid} className="l-short" maxLength={LIST_LIMITS.intro} value={list.intro ?? ""} onInput={(e) => change({ intro: e.currentTarget.value })} />}</Field>
          {items.length > 0 && (
            <p class="oc-meta l-global"><Icon name="world" size={12} /><span>Watched, how often, and the rating belong to the film: changed here, they change on every list it is on. Tags, notes and "on the public list" belong to this list.</span></p>
          )}
          {some && (
            <div class="l-orders" ref={pills} role="radiogroup" aria-label="The order you are working in">
              <span class="l-orders__label">Order</span>
              {orders.map((o) => (
                <button key={o.id} type="button" role="radio" aria-checked={o.id === order.id} class={cx("l-pill", o.id === order.id && "is-on")} onClick={() => { setCurrent(o.id); setView("mine"); }}>
                  {o.main && <Icon name="star" size={12} />}<span>{o.name}</span>{o.main && <span class="l-pill__main">main</span>}
                </button>
              ))}
              <Button size="sm" icon="plus" disabled={orders.length >= ORDER_LIMITS.orders} title={orders.length >= ORDER_LIMITS.orders ? `A list has at most ${ORDER_LIMITS.orders} orders` : undefined} onClick={() => setNaming("new")}>New order</Button>
            </div>
          )}
          {some && (
            <div class={cx("l-ordstate", isMain && "is-main")}>
              <div class="l-ordstate__line">
                <Icon name={isMain ? "star" : "lock"} />
                <p>You are working in <b>{order.name}</b>. {isMain
                  ? <>It is the <b>main order</b>: readers of the public list see the films in it.</>
                  : <>Only you see it. Readers see the main order, <b>{mainOrder.name}</b>.</>}</p>
              </div>
              <div class="l-actions">
                <Button icon="sort" disabled={items.length < 2} onClick={() => setOrdering(true)}>Rearrange</Button>
                {!isMain && <Button icon="star" onClick={() => change({}, items, orders.map((o) => ({ ...o, main: o.id === order.id })))}>Make it the main order</Button>}
                <Button variant="quiet" icon="edit" onClick={() => setNaming("rename")}>Rename</Button>
                <Button variant="quiet" icon="trash" disabled={isMain} title={isMain ? "The main order cannot be deleted. Make another order the main one first." : undefined} onClick={removeOrder}>Delete</Button>
              </div>
              <Reorder open={ordering} onClose={() => setOrdering(false)} name={order.name} main={isMain} items={films.map((f) => items[at.get(f)!])} onChange={(next) => setFilms(next.map((it) => it.film.id))} />
              {naming === "new" && <OrderName title="New order" taken={orders.map((o) => o.name)} action="Create the order" onClose={() => setNaming(null)} onDone={createOrder}
                from={`Starts as the ${items.length} films are now: "${order.name}"${view === "mine" ? ", as it is" : `, sorted by ${VIEW[view].label.toLowerCase()}`}.${show === "all" ? "" : " The films the filter does not show are in it too."} After that it is an order of its own: moving a film in one order moves it in no other.`} />}
              {naming === "rename" && <OrderName title={`Rename the order "${order.name}"`} start={order.name} taken={orders.filter((o) => o.id !== order.id).map((o) => o.name)} action="Rename" onClose={() => setNaming(null)} onDone={(name) => { change({}, items, orders.map((o) => (o.id === order.id ? { ...o, name } : o))); setNaming(null); }} />}
            </div>
          )}
          {some && (
            <div class="l-show">
              <Segmented label="Show" value={show} onChange={(v) => setShow(v as Show)} options={(Object.keys(SHOW) as Show[]).map((k) => ({ value: k, label: `${SHOW[k].label} ${items.filter(SHOW[k].keep).length}` }))} />
              <label class="l-sortby"><span>Look at it sorted by</span><Select aria-label="Look at it sorted by" options={(Object.keys(VIEW) as View[]).map((k) => ({ value: k, label: VIEW[k].label }))} value={view} onChange={(v) => setView(v as View)} /></label>
              {view === "mine" && show !== "all" && <span class="oc-meta">A part of "{order.name}": films are moved under "All", or with Rearrange.</span>}
            </div>
          )}
          {some && view !== "mine" && (
            <div class="l-look">
              <Icon name="eye" />
              <p><b>{order.name}</b>, looked at by {VIEW[view].label.toLowerCase()}. Nothing in the order is moved: the numbers are still the places in "{order.name}".</p>
              <Button variant="primary" icon="plus" disabled={orders.length >= ORDER_LIMITS.orders} onClick={() => setNaming("new")}>New order from this</Button>
              <Button variant="quiet" onClick={() => setView("mine")}>Back to the order</Button>
            </div>
          )}
          {items.length > 1 && (
            <div class={cx("l-bulk", chosen.length > 0 && "is-on")} role="toolbar" aria-label="Change the ticked entries">
              <Checkbox checked={shown.length > 0 && chosen.length === shown.length} indeterminate={chosen.length > 0 && chosen.length < shown.length} onChange={(on) => setPicked(on ? new Set(shown.map((i) => items[i].film.id)) : new Set())}>{chosen.length ? <b class="oc-tnum">{chosen.length} ticked</b> : <>Tick all <span class="oc-tnum">{shown.length}</span> shown</>}</Checkbox>
              {chosen.length > 0 ? (
                <>
                  <span class="l-bulk__set"><span>Public list</span><Button size="sm" icon="eye" onClick={() => bulk(() => ({ active: true }))}>Show</Button><Button size="sm" icon="eye-off" onClick={() => bulk(() => ({ active: false }))}>Hide</Button></span>
                  <span class="l-bulk__set"><span>Watched</span><Button size="sm" icon="check" title="Films not watched yet count once; the others keep their count" onClick={() => bulk((it) => ({ seen: Math.max(it.seen, 1) }))}>Watched</Button><Button size="sm" icon="clock" onClick={() => bulk(() => ({ seen: 0 }))}>To watch</Button></span>
                  <Button variant="quiet" size="sm" onClick={() => setPicked(new Set())}>Clear</Button>
                </>
              ) : <span class="oc-meta">Tick entries to change "on the public list" or "watched" for all of them at once. Shift takes a range.</span>}
            </div>
          )}
          <div class="l-rows">
            {items.length === 0 && <p class="oc-meta l-results__none">No films yet. Search on the right and add the first one.</p>}
            {items.length > 0 && !items.some(SHOW[show].keep) && <p class="oc-meta l-results__none">No film under "{SHOW[show].label}".</p>}
            {sorted.map((i) => SHOW[show].keep(items[i]) && (
              <Entry key={items[i].film.id} known={known} ticked={picked.has(items[i].film.id)} it={items[i]} i={i} n={place.get(i)!} last={place.get(i) === items.length - 1} free={free} act={act} mark={mark(place.get(i)!)} />
            ))}
          </div>
          {list.kind === "watched" ? null : <p class="oc-meta"><button type="button" class="oc-link" onClick={() => void remove()}>Delete this list</button></p>}
        </div>
        <Modal open={commented !== -1} onClose={() => setCommenting(null)} title={commented !== -1 ? `Commentary on ${items[commented].film.title}` : ""} wide>
          {commented !== -1 && commenting && (library
            // Made anew per entry; what it holds goes to the entry at once. An empty one is none, and leaves the note alone.
            ? <><CommentaryEditor key={commenting.film} film={items[commented].film} value={items[commented].commentary} library={library} pick={commenting.pick} onChange={(c) => item(commented, isEmptyCommentary(c) ? { commentary: null } : { commentary: c, note: null })} /><div class="l-actions c-done"><span class="oc-meta">Saved with the list.</span><span class="l-grow" /><Button variant="primary" onClick={() => setCommenting(null)}>Done</Button></div></>
            : <div class="status"><Spinner size={24} /></div>)}
        </Modal>
        <aside class="l-panel">
          <h3>Add a film</h3>
          <FilmSearch taken={items.map((it) => it.film.id)} onPick={(film: Film) => void add([{ film, note: null, commentary: null, rating: null, tags: [], active: true, seen: 0, private_note: null }])} />
          <div class="l-import">
            <p class="oc-meta">Have the list elsewhere already? Bring its films in from JSON.</p>
            <div><Button icon="upload" disabled={items.length >= LIST_LIMITS.items} onClick={() => setImporting(true)}>Import films</Button></div>
          </div>
          <Import open={importing} onClose={() => setImporting(false)} taken={items.map((it) => it.film.id)} room={LIST_LIMITS.items - items.length} onAdd={(more) => void add(more)} />
        </aside>
      </div>
    </main>
  );
}
