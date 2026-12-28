/**
 * The article editor: our own, on the document of blocks (packages/vocab, Doc), no Markdown and no
 * editor library. Every text block is its own editable element; the browser edits the text inside
 * it (typing, bold, italic, links), this code owns the blocks: Enter splits one, Backspace at its
 * start joins two, the toolbar or the menu on a right click changes its kind. A still and a space
 * are blocks of their own, never text. What leaves the editor is read from the DOM into spans, so pasted or
 * injected markup cannot get into a document. Known limits: a selection cannot span two blocks, and
 * there is no undo across a split or a join.
 */
import { Button, cx, TextInput } from "@openclapper/home-ui";
import { type Block, COMMENTARY_KINDS, type Doc, formatTimecode, isSafeHref, isTextBlock, joinSpans, type SpaceSize, SPACES, type Span, type TextBlock, type TextKind } from "@openclapper/home-vocab";
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { type Still, stillUrl } from "./api.ts";

/** A block with a key of its own: a new key makes the element anew from its spans. */
interface Row { key: number; block: Block }
let nextKey = 1;
const row = (block: Block): Row => ({ key: nextKey++, block });
const emptyP = (): Row => row({ type: "p", spans: [] });

/**
 * The editor's own icons, drawn for it on a 24 grid in the line weight of the text: no icon library.
 * Bold, italic and the headings are letters, as everywhere.
 */
const svg = (children: ComponentChildren) => <svg class="ed__ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">{children}</svg>;
const letters = (text: string, style?: string) => <span class={`ed__ico ed__ico--text ${style ?? ""}`} aria-hidden="true">{text}</span>;
const lines = <path d="M10 6.5h10M10 12h10M10 17.5h10" />;
const ICON = {
  bold: letters("B", "ed__ico--bold"),
  italic: letters("I", "ed__ico--italic"),
  // Two links of a chain.
  link: svg(<><path d="M10.5 13.5a4 4 0 0 0 5.7 0l2.6-2.6a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M13.5 10.5a4 4 0 0 0-5.7 0l-2.6 2.6a4 4 0 0 0 5.7 5.7l1-1" /></>),
  // A pilcrow.
  p: svg(<path d="M18 4h-7.5a4 4 0 0 0 0 8H13M13 4v16M17 4v16" />),
  h1: letters("H1"),
  h2: letters("H2"),
  h3: letters("H3"),
  quote: letters("“", "ed__ico--quote"),
  li: svg(<>{lines}<path d="M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01" stroke-width="3" /></>),
  // The numbers as three short strokes of growing weight would not read; they are a 1, a 2 and a 3 in outline.
  ol: svg(<>{lines}<path d="M3.6 5.2 5 4.5v4" stroke-width="1.5" /><path d="M3.5 10.8c.3-.6 2.5-.8 2.3.5-.1.8-2.3 1.6-2.3 2.5h2.5" stroke-width="1.5" /><path d="M3.5 15.8h2.3l-1.3 1.6c1.7 0 1.8 2.3 0 2.3-.5 0-.9-.2-1.1-.5" stroke-width="1.5" /></>),
  // Two lines pushed apart: a space.
  space: svg(<path d="M4 4.5h16M4 19.5h16M12 8.5v7M9.5 10.5 12 8l2.5 2.5M9.5 13.5 12 16l2.5-2.5" />),
  // A frame with a horizon: a still.
  still: svg(<><rect x="3" y="5" width="18" height="14" rx="2" /><circle cx="8.5" cy="10" r="1.3" /><path d="m4 17.5 5-4.5 3.5 3 3-3.5 5 5.5" /></>),
} as const;

/** The kinds of text block, as the toolbar and the menu name them. */
const KINDS: { kind: TextKind; label: string; placeholder: string }[] = [
  { kind: "p", label: "Paragraph", placeholder: "Write…" },
  { kind: "h1", label: "Heading 1", placeholder: "Heading 1" },
  { kind: "h2", label: "Heading 2", placeholder: "Heading 2" },
  { kind: "h3", label: "Heading 3", placeholder: "Heading 3" },
  { kind: "quote", label: "Quote", placeholder: "Quote" },
  { kind: "li", label: "Bullet list", placeholder: "List item" },
  { kind: "ol", label: "Numbered list", placeholder: "List item" },
];
const PLACEHOLDER = Object.fromEntries(KINDS.map((k) => [k.kind, k.placeholder])) as Record<TextKind, string>;
const isListKind = (k: TextKind) => k === "li" || k === "ol";

/** Spans into DOM nodes, built element by element. */
function fill(el: HTMLElement, spans: Span[]) {
  el.textContent = "";
  for (const s of spans) {
    let node: Node = document.createTextNode(s.text);
    const wrap = (tag: string) => { const w = document.createElement(tag); w.appendChild(node); node = w; return w; };
    if (s.i) wrap("i");
    if (s.b) wrap("b");
    if (s.href) (wrap("a") as HTMLAnchorElement).href = s.href;
    el.appendChild(node);
  }
}

/** The DOM of a block back into spans: only text, bold, italic and safe links survive. */
function read(root: Node): Span[] {
  const out: Span[] = [];
  const walk = (node: Node, marks: Omit<Span, "text">) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent ?? "").replace(/ /g, " ").replace(/\n/g, " ");
      if (text) out.push({ text, ...marks });
      return;
    }
    if (!(node instanceof HTMLElement) && !(node instanceof DocumentFragment)) return;
    const m = { ...marks };
    if (node instanceof HTMLElement) {
      const tag = node.tagName;
      if (tag === "B" || tag === "STRONG" || /^(bold|[6-9]00)$/.test(node.style.fontWeight)) m.b = true;
      if (tag === "I" || tag === "EM" || node.style.fontStyle === "italic") m.i = true;
      if (tag === "A") { const href = node.getAttribute("href") ?? ""; if (isSafeHref(href)) m.href = href; }
    }
    node.childNodes.forEach((c) => walk(c, m));
  };
  walk(root, {});
  return joinSpans(out);
}

const textLength = (spans: Span[]) => spans.reduce((n, s) => n + s.text.length, 0);

/** How many characters of the block are before the caret. */
function caretOffset(el: HTMLElement): number {
  const sel = getSelection();
  if (!sel || sel.rangeCount === 0 || !el.contains(sel.focusNode)) return 0;
  const r = document.createRange();
  r.selectNodeContents(el);
  r.setEnd(sel.focusNode!, sel.focusOffset);
  return r.toString().length;
}

function placeCaret(el: HTMLElement, offset: number) {
  el.focus();
  const r = document.createRange();
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let left = offset, node = walker.nextNode(), last: Node | null = null;
  while (node) {
    const len = node.textContent!.length;
    if (left <= len) { r.setStart(node, left); r.collapse(true); break; }
    left -= len; last = node; node = walker.nextNode();
  }
  if (!node) { if (last) r.setStart(last, last.textContent!.length); else r.setStart(el, 0); r.collapse(true); }
  const sel = getSelection()!;
  sel.removeAllRanges();
  sel.addRange(r);
}

/** What someone types as a link address: a bare "example.org" means https. Null when it is not a safe address. */
function address(typed: string): string | null {
  const t = typed.trim();
  if (!t) return null;
  const href = /^[a-z][a-z0-9+.-]*:/i.test(t) ? t : `https://${t}`;
  return isSafeHref(href) ? href : null;
}

/** The link the node is inside of, within the block. */
function linkAround(node: Node | null, el: HTMLElement): HTMLAnchorElement | null {
  for (let n = node; n && n !== el; n = n.parentNode) if (n instanceof HTMLAnchorElement) return n;
  return null;
}

interface RowEvents { input: (key: number) => void; key: (key: number, e: KeyboardEvent) => void; focus: (key: number) => void }

function TextRow({ r, register, on }: { r: Row & { block: TextBlock }; register: (key: number, el: HTMLElement | null) => void; on: RowEvents }) {
  const ref = useRef<HTMLDivElement>(null);
  // Filled once: from then on the browser edits it, and this component never renders children into it.
  // The rows' layout effects run before the editor's own, so the element is registered when the caret is placed in it.
  useLayoutEffect(() => { fill(ref.current!, r.block.spans); register(r.key, ref.current); return () => register(r.key, null); }, []);
  /** Plain text only. An address pasted onto selected text makes that text a link to it. */
  const paste = (e: ClipboardEvent) => {
    e.preventDefault();
    const text = (e.clipboardData?.getData("text/plain") ?? "").replace(/\s*\n+\s*/g, " ");
    const sel = getSelection();
    if (sel && !sel.isCollapsed && /^https?:\/\/\S+$/i.test(text.trim()) && isSafeHref(text.trim())) document.execCommand("createLink", false, text.trim());
    else document.execCommand("insertText", false, text);
  };
  return (
    <div ref={ref} data-key={r.key} class={`ed__b ed__b--${r.block.type}`} contentEditable role="textbox" aria-multiline="false" aria-label={PLACEHOLDER[r.block.type]} data-ph={PLACEHOLDER[r.block.type]} spellcheck
      onInput={() => on.input(r.key)} onKeyDown={(e) => on.key(r.key, e)} onFocus={() => on.focus(r.key)} onPaste={paste} onDrop={(e) => e.preventDefault()} />
  );
}

/** The library in a dialog: every still under its film, the related films first, narrowed by a search. */
export function StillPicker({ library, onPick, onClose }: { library: Still[]; onPick: (s: Still) => void; onClose: () => void }) {
  const [q, setQ] = useState("");
  const input = useRef<HTMLSpanElement>(null);
  useEffect(() => { input.current?.querySelector("input")?.focus(); }, []);
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const groups = new Map<number, { title: string; year: number | null; stills: Still[] }>();
  for (const s of library) {
    if (!words.every((w) => `${s.film_title} ${s.film_year ?? ""} ${s.caption ?? ""}`.toLowerCase().includes(w))) continue;
    if (!groups.has(s.film_id)) groups.set(s.film_id, { title: s.film_title, year: s.film_year, stills: [] });
    groups.get(s.film_id)!.stills.push(s);
  }
  return (
    <div class="oc-scrim oc-scrim--fixed ed__overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }} onKeyDown={(e) => { if (e.key === "Escape") { e.stopPropagation(); onClose(); } }}>
      <div class="oc-dialog ed__stills" role="dialog" aria-modal="true" aria-label="Insert a still">
        <div class="oc-dialog__head"><h2 class="oc-dialog__title">Insert a still</h2><Button variant="quiet" size="sm" icon="close" label="Close" onClick={onClose} /></div>
        <div class="oc-dialog__body">
          <span ref={input}><TextInput type="search" aria-label="Search stills" placeholder="Search by film or caption" value={q} onInput={(e) => setQ(e.currentTarget.value)} /></span>
          {library.length === 0 && <p class="oc-meta">No stills yet. Upload some under <a href="/me/stills">Stills</a>.</p>}
          {library.length > 0 && groups.size === 0 && <p class="oc-meta">No still matches.</p>}
          {[...groups].map(([id, g]) => (
            <section class="ed__group" key={id}>
              <h3>{g.title} <span class="oc-meta oc-tnum">{g.year}</span></h3>
              <div class="ed__thumbs">{g.stills.map((s) => <button type="button" key={s.id} onClick={() => onPick(s)}><img src={stillUrl(s.id, "thumb")} alt={s.caption ?? `Still from ${s.film_title}`} loading="lazy" style={{ aspectRatio: `${s.width} / ${s.height}` }} /><span>{s.caption ?? "No caption"}</span></button>)}</div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}

/** What is open on top of the text: the menu of a right click, the link's address, or the stills. */
type Open = { type: "menu"; x: number; y: number } | { type: "link"; x: number; y: number; href: string; linked: boolean } | { type: "still" } | null;

/**
 * `onActive` is told which block the caret is in (its place in the document), so the preview can follow.
 * `plain` is the text of a commentary (#51): paragraph, quote and the two lists, bold and italic; no headings, links, stills or spaces.
 */
export function Editor({ initial, onChange, library, onActive, plain }: { initial: Doc; onChange: (doc: Doc) => void; library: Still[]; onActive?: (index: number) => void; plain?: boolean }) {
  const kinds = plain ? KINDS.filter((k) => (COMMENTARY_KINDS as readonly string[]).includes(k.kind)) : KINDS;
  const [rows, setRows] = useState<Row[]>(() => (initial.blocks.length ? initial.blocks.map(row) : [emptyP()]));
  const [open, setOpen] = useState<Open>(null);
  /** The block the caret was last in, as state: the toolbar shows its kind. */
  const [active, setActive] = useState<number | null>(null);
  const [linkText, setLinkText] = useState("");
  const [linkError, setLinkError] = useState(false);
  const els = useRef(new Map<number, HTMLElement>());
  const focused = useRef<number | null>(null);
  /** Where the caret goes once the next render made the elements. */
  const caret = useRef<{ key: number; offset: number } | null>(null);
  /** The selection as it was when the link's address was asked for: typing the address takes the focus away. */
  const saved = useRef<Range | null>(null);
  const pop = useRef<HTMLDivElement>(null);

  const commit = (next: Row[]) => { setRows(next); onChange({ blocks: next.map((r) => r.block) }); };
  // A layout effect: it runs with the render, before the next key is handled. A plain effect waits for
  // a paint, and what is typed until then would still land in the old block.
  useLayoutEffect(() => {
    const c = caret.current;
    if (!c) return;
    caret.current = null;
    const el = els.current.get(c.key);
    if (el) placeCaret(el, c.offset);
  });
  // The menu and the link's address close on a press outside them, on Escape, and when the page moves under them.
  useEffect(() => {
    if (!open || open.type === "still") return;
    const away = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setOpen(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setOpen(null); restore(); } };
    const moved = () => setOpen(null);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    addEventListener("scroll", moved, { passive: true });
    addEventListener("resize", moved);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); removeEventListener("scroll", moved); removeEventListener("resize", moved); };
  }, [open]);
  useEffect(() => { if (open?.type === "link") pop.current?.querySelector("input")?.select(); }, [open]);
  // The caret's block by its place in the document, which changes when blocks are added above it.
  const told = useRef(-1);
  useEffect(() => {
    const index = active === null ? -1 : rows.findIndex((r) => r.key === active);
    if (index !== -1 && index !== told.current) { told.current = index; onActive?.(index); }
  });

  const at = (key: number) => rows.findIndex((r) => r.key === key);
  const isText = (r: Row | undefined): r is Row & { block: TextBlock } => !!r && isTextBlock(r.block);
  /** The rows with one block's text as the DOM has it now. */
  const synced = (key: number): Row[] => rows.map((r) => (r.key === key && isText(r) ? { key, block: { type: r.block.type, spans: read(els.current.get(key)!) } } : r));
  const currentKey = () => (focused.current !== null && at(focused.current) !== -1 ? focused.current : null);
  /** Focus and selection back where they were before the address was typed. */
  function restore() {
    const key = currentKey(), range = saved.current;
    if (key === null || !range) return;
    els.current.get(key)?.focus();
    const sel = getSelection()!;
    sel.removeAllRanges();
    sel.addRange(range);
  }

  /** Asks for the address of a link on the selection; inside a link, for that link as a whole. */
  const askLink = () => {
    const key = currentKey(), sel = getSelection();
    if (key === null || !sel || sel.rangeCount === 0) return;
    const el = els.current.get(key)!;
    if (!el.contains(sel.focusNode)) placeCaret(el, textLength(read(el)));
    let range = sel.getRangeAt(0);
    const link = linkAround(sel.focusNode, el) ?? linkAround(sel.anchorNode, el);
    if (link) { range = document.createRange(); range.selectNodeContents(link); sel.removeAllRanges(); sel.addRange(range); }
    saved.current = range.cloneRange();
    const box = range.getClientRects()[0] ?? el.getBoundingClientRect();
    setLinkText(link?.getAttribute("href") ?? "");
    setLinkError(false);
    setOpen({ type: "link", x: Math.max(8, Math.min(box.left, innerWidth - 360)), y: Math.min(box.bottom + 8, innerHeight - 120), href: link?.getAttribute("href") ?? "", linked: !!link });
  };
  /** The address onto the selection; with nothing selected the address itself is written and linked. An empty address removes the link. */
  const applyLink = (typed: string) => {
    const key = currentKey();
    if (key === null) return;
    const href = address(typed);
    if (typed.trim() && !href) { setLinkError(true); return; }
    restore();
    if (!href) document.execCommand("unlink");
    else {
      const sel = getSelection()!;
      if (sel.isCollapsed) {
        document.execCommand("insertText", false, href);
        const node = sel.focusNode;
        if (node && node.nodeType === Node.TEXT_NODE && sel.focusOffset >= href.length) { const r = document.createRange(); r.setStart(node, sel.focusOffset - href.length); r.setEnd(node, sel.focusOffset); sel.removeAllRanges(); sel.addRange(r); }
      }
      document.execCommand("createLink", false, href);
      getSelection()!.collapseToEnd();
    }
    setOpen(null);
    commit(synced(key));
  };

  const on: RowEvents = {
    input: (key) => commit(synced(key)),
    focus: (key) => { focused.current = key; setActive(key); },
    key: (key, e) => {
      const el = els.current.get(key)!, i = at(key), cur = rows[i];
      if (!isText(cur)) return;
      const sel = getSelection()!;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); if (!plain) askLink(); return; }
      if (e.key === "Enter") {
        e.preventDefault();
        if (!sel.isCollapsed) sel.deleteFromDocument();
        const tail = document.createRange();
        tail.setStart(sel.focusNode!, sel.focusOffset);
        tail.setEnd(el, el.childNodes.length);
        const after = read(tail.extractContents()), before = read(el);
        // Enter on an empty heading, quote or list item leaves it: it becomes a paragraph.
        if (cur.block.type !== "p" && before.length === 0 && after.length === 0) { commit(rows.map((r) => (r.key === key ? { key, block: { type: "p", spans: [] } } : r))); return; }
        // A list goes on with the next item; after anything else comes a paragraph.
        const added = row({ type: isListKind(cur.block.type) ? cur.block.type : "p", spans: after });
        caret.current = { key: added.key, offset: 0 };
        commit([...rows.slice(0, i), { key, block: { type: cur.block.type, spans: before } }, added, ...rows.slice(i + 1)]);
      } else if (e.key === "Backspace" && sel.isCollapsed && caretOffset(el) === 0) {
        e.preventDefault();
        if (cur.block.type !== "p") { commit(synced(key).map((r) => (r.key === key && isText(r) ? { key, block: { type: "p", spans: r.block.spans } } : r))); return; }
        const prev = rows[i - 1];
        if (!isText(prev)) return; // a still above is removed with its own button
        const joined = row({ type: prev.block.type, spans: joinSpans([...prev.block.spans, ...read(el)]) });
        caret.current = { key: joined.key, offset: textLength(prev.block.spans) };
        commit([...rows.slice(0, i - 1), joined, ...rows.slice(i + 1)]);
      } else if ((e.key === "ArrowUp" && caretOffset(el) === 0) || (e.key === "ArrowDown" && caretOffset(el) === textLength(read(el)))) {
        // The browser does not move the caret from one editable element into the next.
        const step = e.key === "ArrowUp" ? -1 : 1;
        let j = i + step;
        while (rows[j] && !isText(rows[j])) j += step;
        const to = rows[j];
        if (!isText(to)) return;
        e.preventDefault();
        placeCaret(els.current.get(to.key)!, step === -1 ? textLength(to.block.spans) : 0);
      }
    },
  };

  /** Bold and italic are the browser's own editing commands, inside the focused block. */
  const mark = (command: "bold" | "italic") => { const key = currentKey(); if (key === null) return; document.execCommand(command); commit(synced(key)); };
  const kind = (to: TextKind) => {
    const key = currentKey();
    if (key === null) return;
    caret.current = { key, offset: caretOffset(els.current.get(key)!) };
    commit(synced(key).map((r) => (r.key === key && isText(r) ? { key, block: { type: to, spans: r.block.spans } } : r)));
  };
  /** A still or a space goes after the block the caret was in, or at the end; a paragraph follows it so writing can go on. */
  const insertSpace = () => insert({ type: "space", size: "m" });
  const insertStill = (s: Still) => insert({ type: "still", id: s.id, caption: s.caption ?? "" });
  const insert = (block: Block) => {
    const key = currentKey();
    const i = key === null ? rows.length - 1 : at(key);
    const base = key === null ? rows : synced(key);
    const next = base[i + 1];
    const follow = isText(next) ? [] : [emptyP()];
    caret.current = { key: (follow[0] ?? next).key, offset: 0 };
    commit([...base.slice(0, i + 1), row(block), ...follow, ...base.slice(i + 1)]);
    setOpen(null);
  };
  const move = (key: number, step: -1 | 1) => {
    const i = at(key), j = i + step;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const remove = (key: number) => { const next = rows.filter((r) => r.key !== key); commit(next.length ? next : [emptyP()]); };
  const size = (key: number, to: SpaceSize) => commit(rows.map((r) => (r.key === key && r.block.type === "space" ? { key, block: { type: "space", size: to } } : r)));
  const caption = (key: number, text: string) => commit(rows.map((r) => (r.key === key && r.block.type === "still" ? { key, block: { ...r.block, caption: text } } : r)));
  const byId = new Map(library.map((s) => [s.id, s]));
  // The toolbar and the menu must not take the focus (and with it the selection) out of the text.
  const keep = (e: Event) => e.preventDefault();
  const activeRow = active === null ? undefined : rows[at(active)];
  const activeKind = isText(activeRow) ? activeRow.block.type : null;

  /** A right click in the text opens our menu where the pointer is; on a still, the browser's own stays. */
  const menu = (e: MouseEvent) => {
    const block = (e.target as HTMLElement).closest<HTMLElement>(".ed__b");
    if ((e.target as HTMLElement).closest(".ed__still, .ed__space") || e.shiftKey) return;
    e.preventDefault();
    if (block) { const key = Number(block.dataset.key); if (focused.current !== key) { focused.current = key; setActive(key); placeCaret(block, textLength(read(block))); } }
    else if (currentKey() === null) { const last = [...rows].reverse().find(isText); if (last) placeCaret(els.current.get(last.key)!, textLength(last.block.spans)); }
    setOpen({ type: "menu", x: Math.max(8, Math.min(e.clientX, innerWidth - 232)), y: Math.max(8, Math.min(e.clientY, innerHeight - 452)) });
  };
  const item = (icon: ComponentChildren, label: string, run: () => void, on = false) => <button type="button" role="menuitem" class={cx("ed__item", on && "is-on")} aria-current={on || undefined} onMouseDown={keep} onClick={() => { setOpen(null); run(); }}>{icon}<span>{label}</span></button>;
  const tool = (icon: ComponentChildren, label: string, run: () => void, on?: boolean, hint?: string) => <button type="button" class={cx("ed__tool", on && "is-on")} aria-label={label} aria-pressed={on} title={hint ? `${label} (${hint})` : label} onMouseDown={keep} onClick={run}>{icon}</button>;

  return (
    <div class="ed">
      <div class="ed__tools" role="toolbar" aria-label="Formatting">
        {tool(ICON.bold, "Bold", () => mark("bold"), undefined, "Ctrl+B")}
        {tool(ICON.italic, "Italic", () => mark("italic"), undefined, "Ctrl+I")}
        {!plain && tool(ICON.link, "Link", askLink, undefined, "Ctrl+K")}
        <span class="ed__sep" />
        {kinds.map((k) => tool(ICON[k.kind], k.label, () => kind(k.kind), activeKind === k.kind))}
        {!plain && <><span class="ed__sep" />
          {tool(ICON.still, "Insert a still", () => setOpen({ type: "still" }))}
          {tool(ICON.space, "Insert a space", insertSpace)}</>}
      </div>
      <div class="ed__doc" onContextMenu={menu}>
        {rows.map((r) => isText(r)
          ? <TextRow key={r.key} r={r} register={(k, el) => { if (el) els.current.set(k, el); else els.current.delete(k); }} on={on} />
          : r.block.type === "space" ? (
            <div class={`ed__space ed__space--${r.block.size}`} key={r.key} role="group" aria-label="Space">
              <span class="ed__space-name">{ICON.space}Space</span>
              {SPACES.map((s) => <button type="button" key={s} class={cx("ed__tool", r.block.type === "space" && r.block.size === s && "is-on")} aria-pressed={r.block.type === "space" && r.block.size === s} aria-label={`Size ${s.toUpperCase()}`} onClick={() => size(r.key, s)}>{letters(s.toUpperCase())}</button>)}
              <span class="l-grow" />
              <Button variant="quiet" size="sm" icon="arrow-up" label="Move the space up" onClick={() => move(r.key, -1)} />
              <Button variant="quiet" size="sm" icon="arrow-down" label="Move the space down" onClick={() => move(r.key, 1)} />
              <Button variant="quiet" size="sm" onClick={() => remove(r.key)}>Remove</Button>
            </div>
          ) : r.block.type === "still" && (
            <figure class="ed__still" key={r.key}>
              {byId.has(r.block.id) ? <img src={stillUrl(r.block.id, "full")} alt="" /> : <div class="ed__gone">This still is no longer in the library.</div>}
              <figcaption>
                <b>{byId.get(r.block.id)?.film_title}</b>
                {typeof byId.get(r.block.id)?.timecode === "number" && <span class="oc-meta oc-tnum">{formatTimecode(byId.get(r.block.id)!.timecode!)}</span>}
                <input class="ed__caption" value={r.block.caption} placeholder="Caption (optional)" maxLength={300} aria-label="Caption" onInput={(e) => caption(r.key, e.currentTarget.value)} />
                <Button variant="quiet" size="sm" icon="arrow-up" label="Move the still up" onClick={() => move(r.key, -1)} />
                <Button variant="quiet" size="sm" icon="arrow-down" label="Move the still down" onClick={() => move(r.key, 1)} />
                <Button variant="quiet" size="sm" onClick={() => remove(r.key)}>Remove</Button>
              </figcaption>
            </figure>
          ))}
      </div>
      {open?.type === "menu" && (
        <div ref={pop} class="ed__menu" role="menu" aria-label="Formatting" style={{ left: `${open.x}px`, top: `${open.y}px` }}>
          {item(ICON.bold, "Bold", () => mark("bold"))}
          {item(ICON.italic, "Italic", () => mark("italic"))}
          {!plain && item(ICON.link, "Link…", askLink)}
          <hr />
          {kinds.map((k) => item(ICON[k.kind], k.label, () => kind(k.kind), activeKind === k.kind))}
          {!plain && <><hr />
            {item(ICON.still, "Insert a still…", () => setOpen({ type: "still" }))}
            {item(ICON.space, "Insert a space", insertSpace)}</>}
        </div>
      )}
      {open?.type === "link" && (
        <div ref={pop} class="ed__link" role="dialog" aria-label="Link" style={{ left: `${open.x}px`, top: `${open.y}px` }}>
          <form onSubmit={(e) => { e.preventDefault(); applyLink(linkText); }}>
            <TextInput aria-label="Link address" placeholder="https://" invalid={linkError} value={linkText} onInput={(e) => { setLinkText(e.currentTarget.value); setLinkError(false); }} />
            <Button variant="primary" type="submit" size="sm">{open.linked ? "Change" : "Link"}</Button>
            {open.linked && <Button size="sm" variant="quiet" onClick={() => applyLink("")}>Remove</Button>}
          </form>
          {linkError && <p class="ed__link-error" role="alert">An address starts with https://, http:// or mailto:</p>}
        </div>
      )}
      {open?.type === "still" && <StillPicker library={library} onPick={insertStill} onClose={() => { setOpen(null); const key = currentKey(); if (key !== null) els.current.get(key)?.focus(); }} />}
    </div>
  );
}
