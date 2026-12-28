/**
 * One list as its author edits it: title, introduction, the films in order with an optional note, a
 * rating and free tags. Saved whole. Entries can be ticked to change "on the public list" or "watched" for many at once. A film is moved by dragging its handle onto another row (the
 * browser's own drag and drop, which a mouse has and a touch screen has not) or with the two arrows.
 * Saved by the button and by itself once a minute.
 */
import { Badge, Banner, Button, Checkbox, Chip, cx, Field, Icon, Modal, Segmented, Select, Spinner, StateBadge, Switch, TextArea, TextInput } from "@openclapper/home-ui";
import { type Film, LIST_LIMITS, SEEN_MAX } from "@openclapper/home-vocab";
import { Component } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import { api, AUTOSAVE_MS, coverUrl, type EditableList, type OwnItem, type Still } from "./api.ts";
import { commentaryCounts, CommentaryEditor, isEmptyCommentary } from "./Commentary.tsx";
import { FilmSearch } from "./FilmSearch.tsx";
import { Poster, StarInput } from "./parts.tsx";
import { Import } from "./Import.tsx";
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

/** What an entry asks of the editor, by the entry's place in the list. */
interface Actions {
  item(i: number, next: Partial<OwnItem>): void;
  move(i: number, step: -1 | 1): void;
  remove(i: number): void;
  over(e: DragEvent, i: number): void;
  drop(): void;
  grab(i: number): void;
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

interface EntryProps { it: OwnItem; i: number; last: boolean; free: boolean; mark: string; act: Actions; /** The list's tags with how many entries carry each. */ known: Map<string, number>; ticked: boolean }

/**
 * One entry of the list in the editor. A list has a hundred of them and a keystroke in one changes
 * only that one, so an entry is rendered again only when something of its own is different: its
 * data, its place, whether it can be moved, how a drag marks it.
 */
class Entry extends Component<EntryProps> {
  shouldComponentUpdate(next: EntryProps) {
    const now = this.props;
    return next.it !== now.it || next.i !== now.i || next.last !== now.last || next.free !== now.free || next.mark !== now.mark || next.known !== now.known || next.ticked !== now.ticked;
  }
  render({ it, i, last, free, mark, act, known, ticked }: EntryProps) {
    return (
      <div class={cx("l-row l-row--top", it.active ? "is-public" : "is-hidden", it.seen > 0 ? "is-watched" : "is-towatch", ticked && "is-ticked", mark)} onDragOver={(e) => act.over(e, i)} onDrop={(e) => { e.preventDefault(); act.drop(); }}>
        {/* A click with Shift takes the range; the tick itself is then set by `tick`, not by the box. */}
        <span class="l-tick" onClick={(e) => { if (e.shiftKey) { e.preventDefault(); act.tick(i, !ticked, true); } }}><Checkbox checked={ticked} aria-label={`Tick ${it.film.title}`} onChange={(on) => act.tick(i, on, false)} /></span>
        <span class={cx("l-grip", !free && "is-off")} draggable={free} title={free ? "Drag to move" : undefined} aria-hidden="true"
          onDragStart={(e) => { e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", it.film.title); e.dataTransfer!.setDragImage(e.currentTarget.parentElement!, 16, 16); act.grab(i); }}
          onDragEnd={() => act.release()}><Icon name="grip" /></span>
        <div class="l-order"><Button variant="quiet" size="sm" icon="arrow-up" label={`Move ${it.film.title} up`} disabled={i === 0 || !free} onClick={() => act.move(i, -1)} /><span class="oc-tnum oc-meta">{i + 1}</span><Button variant="quiet" size="sm" icon="arrow-down" label={`Move ${it.film.title} down`} disabled={last || !free} onClick={() => act.move(i, 1)} /></div>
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
/** The orders to look at a list in. A film without a year goes last. */
const VIEW = {
  mine: { label: "My order", by: null },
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
  const [importing, setImporting] = useState(false);
  /** The entries ticked for a change to many, by film; and the one ticked last, where a Shift range starts. */
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());
  const lastTick = useRef<number | null>(null);
  /** The entry whose commentary is open in its editor (#51), by film; the stills library is asked for when the first one opens. */
  const [commenting, setCommenting] = useState<{ film: number; pick: boolean } | null>(null);
  const [library, setLibrary] = useState<Still[] | null>(null);
  /** The order the editor shows the entries in. Anything but the list's own is only a way to look at it: nothing is moved. */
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
  if (!data) return error ? <Banner tone="danger" title="Could not load the list" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;

  const { list, items } = data;
  const change = (next: Partial<EditableList["list"]>, nextItems: OwnItem[] = items) => { version.current++; setData({ list: { ...list, ...next }, items: nextItems }); setDirty(true); };
  const item = (i: number, next: Partial<OwnItem>) => change({}, items.map((it, k) => (k === i ? { ...it, ...next } : it)));
  const move = (i: number, step: -1 | 1) => { const next = [...items]; [next[i], next[i + step]] = [next[i + step], next[i]]; change({}, next); };
  /** Entries are moved only where the whole list is shown in its own order. */
  const free = show === "all" && view === "mine";
  /** The places of the entries, in the order they are shown. */
  const by = VIEW[view].by;
  const sorted = items.map((_, i) => i).sort((a, b) => (by ? by(items[a], items[b]) : 0) || a - b);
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
    setData((d) => d && { ...d, items: [...d.items, ...more.filter((it) => !d.items.some((x) => x.film.id === it.film.id)).map((it) => ({ ...it, seen: Math.max(it.seen, facts[it.film.id]?.seen ?? 0), rating: it.rating ?? facts[it.film.id]?.rating ?? null }))] });
    version.current++;
    setDirty(true);
  };
  /** The row at `from` goes into the gap `gap`, counted in the list as it is before the move. */
  const drop = () => {
    if (drag && drag.gap !== drag.from && drag.gap !== drag.from + 1) {
      const next = [...items];
      const [moved] = next.splice(drag.from, 1);
      next.splice(drag.gap > drag.from ? drag.gap - 1 : drag.gap, 0, moved);
      change({}, next);
    }
    setDrag(null);
  };
  const over = (e: DragEvent, i: number) => {
    if (!drag) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const gap = e.clientY < box.top + box.height / 2 ? i : i + 1;
    if (gap !== drag.gap) setDrag({ from: drag.from, gap });
  };
  const save = async (published = list.published) => {
    setBusy(true);
    const sent = version.current;
    try {
      const saved = await api<EditableList>("PUT", `/api/me/lists/${id}`, { title: list.title, intro: list.intro, published, items: items.map((it) => ({ film_id: it.film.id, note: it.note, commentary: it.commentary, rating: it.rating, tags: it.tags, active: it.active, seen: it.seen, private_note: it.private_note })) });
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

  live.current = { item, move, remove: (i) => change({}, items.filter((_, k) => k !== i)), over, drop, grab: (i) => setDrag({ from: i, gap: i }), release: () => setDrag(null), tick, comment };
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
          {items.length > 0 && (
            <div class="l-show">
              <Segmented label="Show" value={show} onChange={(v) => setShow(v as Show)} options={(Object.keys(SHOW) as Show[]).map((k) => ({ value: k, label: `${SHOW[k].label} ${items.filter(SHOW[k].keep).length}` }))} />
              {items.length > 1 && <Button icon="sort" onClick={() => setOrdering(true)}>Order</Button>}
              <Select aria-label="Sorted by" options={(Object.keys(VIEW) as View[]).map((k) => ({ value: k, label: VIEW[k].label }))} value={view} onChange={(v) => setView(v as View)} />
              {!free && <span class="oc-meta">{view === "mine" ? "The order is changed under \"All\", or with Order." : "Only a way to look at the list: its own order stays, and is changed under \"My order\" or with Order."}</span>}
              <Reorder open={ordering} onClose={() => setOrdering(false)} items={items} onChange={(next) => change({}, next)} />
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
              <Entry key={items[i].film.id} known={known} ticked={picked.has(items[i].film.id)} it={items[i]} i={i} last={i === items.length - 1} free={free} act={act}
                mark={cx(drag?.from === i && "is-dragged", drag && drag.gap === i && drag.from !== i && drag.from !== i - 1 && "is-gap-above", drag && drag.gap === i + 1 && i === items.length - 1 && drag.from !== i && "is-gap-below")} />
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
