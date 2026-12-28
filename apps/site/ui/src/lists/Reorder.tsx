/**
 * An order of a long list (#60: the one the editor is in), in a dialog: every film on one line (title, year, director) so a hundred
 * of them can be gone through, and four ways to move one: drag it, step it up or down, send it to
 * the top or the bottom, or type the place it should have. Each move is a change of the list like
 * any other in the editor, saved with it.
 */
import { Badge, Button, cx, Icon, Modal, SearchInput } from "@openclapper/home-ui";
import { useEffect, useRef, useState } from "preact/hooks";
import type { OwnItem } from "./api.ts";

export function Reorder({ open, onClose, name, main, items, onChange }: { open: boolean; onClose: () => void; /** The order's name, and whether it is the main one. */ name: string; main: boolean; /** The entries in that order. */ items: OwnItem[]; onChange: (items: OwnItem[]) => void }) {
  const [drag, setDrag] = useState<{ from: number; gap: number } | null>(null);
  /** The film moved or found last: marked, and brought into view. */
  const [at, setAt] = useState<number | null>(null);
  const [find, setFind] = useState("");
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => { if (at !== null) list.current?.querySelector(`[data-film="${at}"]`)?.scrollIntoView({ block: "nearest" }); }, [at, items]);
  /** Puts the film at `from` at place `to` (both counted from 0). */
  const place = (from: number, to: number) => {
    const target = Math.max(0, Math.min(items.length - 1, to));
    if (target === from) return;
    const next = [...items];
    const [moved] = next.splice(from, 1);
    next.splice(target, 0, moved);
    setAt(moved.film.id);
    onChange(next);
  };
  const over = (e: DragEvent, i: number) => {
    if (!drag) return;
    e.preventDefault();
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const gap = e.clientY < box.top + box.height / 2 ? i : i + 1;
    if (gap !== drag.gap) setDrag({ ...drag, gap });
  };
  const drop = () => { if (drag) place(drag.from, drag.gap > drag.from ? drag.gap - 1 : drag.gap); setDrag(null); };
  const seek = (text: string) => {
    setFind(text);
    const words = text.toLowerCase().split(/\s+/).filter(Boolean);
    const hit = words.length ? items.find((it) => words.every((w) => `${it.film.title} ${it.film.year ?? ""} ${it.film.directors.join(" ")}`.toLowerCase().includes(w))) : null;
    setAt(hit ? hit.film.id : null);
  };
  /** A place typed into a row's number: on Enter or on leaving the field. Anything that is not a place puts the number back. */
  const typed = (el: HTMLInputElement, i: number) => {
    const n = Number(el.value);
    if (Number.isInteger(n) && n >= 1) place(i, n - 1);
    el.value = String(i + 1);
  };
  return (
    <Modal open={open} onClose={onClose} title={`Rearrange the order "${name}"`} wide>
      <div class="ro__top">
        <SearchInput aria-label="Find a film" placeholder="Find a film" value={find} onChange={seek} />
        {main ? <Badge tone="accent" icon="star">Main order: readers see it</Badge> : <Badge icon="lock">Only you see this order</Badge>}
        <span class="oc-meta">Drag a film, use its arrows, or type its place and press Enter.</span>
      </div>
      <ol class="ro" ref={list}>
        {items.map((it, i) => (
          <li key={it.film.id} data-film={it.film.id} class={cx("ro__row", !it.active && "is-hidden", it.seen > 0 ? "is-watched" : "is-towatch", at === it.film.id && "is-at", drag?.from === i && "is-dragged", drag && drag.gap === i && drag.from !== i && drag.from !== i - 1 && "is-gap-above", drag && drag.gap === i + 1 && i === items.length - 1 && drag.from !== i && "is-gap-below")}
            onDragOver={(e) => over(e, i)} onDrop={(e) => { e.preventDefault(); drop(); }}>
            <span class="ro__grip" draggable title="Drag to move" aria-hidden="true"
              onDragStart={(e) => { e.dataTransfer!.effectAllowed = "move"; e.dataTransfer!.setData("text/plain", it.film.title); e.dataTransfer!.setDragImage(e.currentTarget.parentElement!, 16, 16); setDrag({ from: i, gap: i }); }}
              onDragEnd={() => setDrag(null)}><Icon name="grip" /></span>
            <input class="ro__n oc-tnum" key={`${it.film.id} ${i}`} defaultValue={String(i + 1)} inputMode="numeric" maxLength={4} aria-label={`Place of ${it.film.title}`} title="Type a place and press Enter"
              onFocus={(e) => e.currentTarget.select()} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); typed(e.currentTarget, i); } }} onBlur={(e) => typed(e.currentTarget, i)} />
            <span class="ro__film"><b>{it.film.title}</b> <span class="oc-meta oc-tnum">{[it.film.year, it.film.directors.join(", ")].filter(Boolean).join(" · ")}</span></span>
            <span class="ro__move">
              <Button variant="quiet" size="sm" title={`Move ${it.film.title} to the top`} disabled={i === 0} onClick={() => place(i, 0)}>Top</Button>
              <Button variant="quiet" size="sm" icon="arrow-up" label={`Move ${it.film.title} up`} disabled={i === 0} onClick={() => place(i, i - 1)} />
              <Button variant="quiet" size="sm" icon="arrow-down" label={`Move ${it.film.title} down`} disabled={i === items.length - 1} onClick={() => place(i, i + 1)} />
              <Button variant="quiet" size="sm" title={`Move ${it.film.title} to the bottom`} disabled={i === items.length - 1} onClick={() => place(i, items.length - 1)}>Bottom</Button>
            </span>
          </li>
        ))}
      </ol>
      <div class="l-actions"><span class="oc-meta oc-tnum">{items.length} films in "{name}"</span><span class="l-grow" /><Button variant="primary" onClick={onClose}>Done</Button></div>
    </Modal>
  );
}
