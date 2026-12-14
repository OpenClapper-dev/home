/**
 * The article editor: our own, on the document of blocks (packages/vocab, Doc), no Markdown and no
 * editor library. Every text block is its own editable element; the browser edits the text inside
 * it (typing, bold, italic, links), this code owns the blocks: Enter splits one, Backspace at its
 * start joins two, the toolbar changes its kind. A still is a block of its own, never text.
 * What leaves the editor is read from the DOM into spans, so pasted or injected markup cannot get
 * into a document. Known limits: a selection cannot span two blocks, and there is no undo across a
 * split or a join.
 */
import { Button } from "@openclapper/home-ui";
import { type Block, type Doc, isSafeHref, joinSpans, type Span, type TextBlock, type TextKind } from "@openclapper/home-vocab";
import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { type Still, stillUrl } from "./api.ts";

/** A block with a key of its own: a new key makes the element anew from its spans. */
interface Row { key: number; block: Block }
let nextKey = 1;
const row = (block: Block): Row => ({ key: nextKey++, block });
const emptyP = (): Row => row({ type: "p", spans: [] });

const PLACEHOLDER: Record<TextKind, string> = { p: "Write…", h: "Heading", quote: "Quote", li: "List item" };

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

function TextRow({ r, register, on }: { r: Row & { block: TextBlock }; register: (key: number, el: HTMLElement | null) => void; on: { input: (key: number) => void; key: (key: number, e: KeyboardEvent) => void; focus: (key: number) => void } }) {
  const ref = useRef<HTMLDivElement>(null);
  // Filled once: from then on the browser edits it, and this component never renders children into it.
  // The rows' layout effects run before the editor's own, so the element is registered when the caret is placed in it.
  useLayoutEffect(() => { fill(ref.current!, r.block.spans); register(r.key, ref.current); return () => register(r.key, null); }, []);
  return (
    <div ref={ref} class={`ed__b ed__b--${r.block.type}`} contentEditable role="textbox" aria-multiline="false" aria-label={PLACEHOLDER[r.block.type]} data-ph={PLACEHOLDER[r.block.type]} spellcheck
      onInput={() => on.input(r.key)} onKeyDown={(e) => on.key(r.key, e)} onFocus={() => on.focus(r.key)}
      onPaste={(e) => { e.preventDefault(); document.execCommand("insertText", false, (e.clipboardData?.getData("text/plain") ?? "").replace(/\s*\n+\s*/g, " ")); }}
      onDrop={(e) => e.preventDefault()} />
  );
}

export function Editor({ initial, onChange, library }: { initial: Doc; onChange: (doc: Doc) => void; library: Still[] }) {
  const [rows, setRows] = useState<Row[]>(() => (initial.blocks.length ? initial.blocks.map(row) : [emptyP()]));
  const [picking, setPicking] = useState(false);
  const els = useRef(new Map<number, HTMLElement>());
  const focused = useRef<number | null>(null);
  /** Where the caret goes once the next render made the elements. */
  const caret = useRef<{ key: number; offset: number } | null>(null);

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

  const at = (key: number) => rows.findIndex((r) => r.key === key);
  const isText = (r: Row | undefined): r is Row & { block: TextBlock } => !!r && r.block.type !== "still";
  /** The rows with one block's text as the DOM has it now. */
  const synced = (key: number): Row[] => rows.map((r) => (r.key === key && isText(r) ? { key, block: { type: r.block.type, spans: read(els.current.get(key)!) } } : r));

  const on = {
    input: (key: number) => commit(synced(key)),
    focus: (key: number) => { focused.current = key; },
    key: (key: number, e: KeyboardEvent) => {
      const el = els.current.get(key)!, i = at(key), cur = rows[i];
      if (!isText(cur)) return;
      const sel = getSelection()!;
      if (e.key === "Enter") {
        e.preventDefault();
        if (!sel.isCollapsed) sel.deleteFromDocument();
        const tail = document.createRange();
        tail.setStart(sel.focusNode!, sel.focusOffset);
        tail.setEnd(el, el.childNodes.length);
        const after = read(tail.extractContents()), before = read(el);
        // Enter on an empty heading, quote or list item leaves it: it becomes a paragraph.
        if (cur.block.type !== "p" && before.length === 0 && after.length === 0) { commit(rows.map((r) => (r.key === key ? { key, block: { type: "p", spans: [] } } : r))); return; }
        const added = row({ type: cur.block.type === "li" ? "li" : "p", spans: after });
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

  const currentKey = () => (focused.current !== null && at(focused.current) !== -1 ? focused.current : null);
  /** Bold, italic and links are the browser's own editing commands, inside the focused block. */
  const mark = (command: "bold" | "italic") => { const key = currentKey(); if (key === null) return; document.execCommand(command); commit(synced(key)); };
  const link = () => {
    const key = currentKey(), sel = getSelection();
    if (key === null || !sel || sel.isCollapsed) { alert("Select the text that should become a link first."); return; }
    const range = sel.getRangeAt(0);
    const typed = prompt("Link address (leave empty to remove the link)", "https://");
    if (typed === null) return;
    sel.removeAllRanges();
    sel.addRange(range);
    const href = /^[a-z]+:/i.test(typed.trim()) ? typed.trim() : `https://${typed.trim()}`;
    if (!typed.trim() || typed.trim() === "https://") document.execCommand("unlink");
    else if (isSafeHref(href)) document.execCommand("createLink", false, href);
    else { alert("A link must start with https://, http:// or mailto:"); return; }
    commit(synced(key));
  };
  const kind = (to: TextKind) => {
    const key = currentKey();
    if (key === null) return;
    caret.current = { key, offset: caretOffset(els.current.get(key)!) };
    commit(synced(key).map((r) => (r.key === key && isText(r) ? { key, block: { type: r.block.type === to ? "p" : to, spans: r.block.spans } } : r)));
  };
  /** A still goes after the block the caret was in, or at the end; a paragraph follows it so writing can go on. */
  const insertStill = (s: Still) => {
    const key = currentKey();
    const i = key === null ? rows.length - 1 : at(key);
    const base = key === null ? rows : synced(key);
    const next = base[i + 1];
    const follow = isText(next) ? [] : [emptyP()];
    if (follow[0]) caret.current = { key: follow[0].key, offset: 0 };
    commit([...base.slice(0, i + 1), row({ type: "still", id: s.id, caption: s.caption ?? "" }), ...follow, ...base.slice(i + 1)]);
    setPicking(false);
  };
  const move = (key: number, step: -1 | 1) => {
    const i = at(key), j = i + step;
    if (j < 0 || j >= rows.length) return;
    const next = [...rows];
    [next[i], next[j]] = [next[j], next[i]];
    commit(next);
  };
  const remove = (key: number) => { const next = rows.filter((r) => r.key !== key); commit(next.length ? next : [emptyP()]); };
  const caption = (key: number, text: string) => commit(rows.map((r) => (r.key === key && r.block.type === "still" ? { key, block: { ...r.block, caption: text } } : r)));
  const byId = new Map(library.map((s) => [s.id, s]));
  // The toolbar must not take the focus (and with it the selection) out of the text.
  const keep = (e: Event) => e.preventDefault();

  return (
    <div class="ed">
      <div class="ed__tools" role="toolbar" aria-label="Formatting">
        <Button kind="ghost" size="sm" onMouseDown={keep} onClick={() => mark("bold")} aria-label="Bold"><b>B</b></Button>
        <Button kind="ghost" size="sm" onMouseDown={keep} onClick={() => mark("italic")} aria-label="Italic"><i>I</i></Button>
        <Button kind="ghost" size="sm" onMouseDown={keep} onClick={() => kind("h")}>Heading</Button>
        <Button kind="ghost" size="sm" onMouseDown={keep} onClick={() => kind("quote")}>Quote</Button>
        <Button kind="ghost" size="sm" onMouseDown={keep} onClick={() => kind("li")}>List</Button>
        <Button kind="ghost" size="sm" onMouseDown={keep} onClick={link}>Link</Button>
        <Button kind="secondary" size="sm" onMouseDown={keep} onClick={() => setPicking(!picking)} aria-expanded={picking}>Still</Button>
      </div>
      {picking && (
        <div class="ed__pick">
          {library.length === 0 && <p class="meta">No stills yet. Upload some under <a href="#/stills">Stills</a>; relate the article to a film first to see that film's stills on top.</p>}
          {library.map((s) => <button type="button" key={s.id} onMouseDown={keep} onClick={() => insertStill(s)} title={`${s.film_title}${s.caption ? `: ${s.caption}` : ""}`}><img src={stillUrl(s.id, "thumb")} alt={s.caption ?? `Still from ${s.film_title}`} loading="lazy" /><span>{s.film_title}</span></button>)}
        </div>
      )}
      <div class="ed__doc">
        {rows.map((r) => isText(r)
          ? <TextRow key={r.key} r={r} register={(k, el) => { if (el) els.current.set(k, el); else els.current.delete(k); }} on={on} />
          : r.block.type === "still" && (
            <figure class="ed__still" key={r.key}>
              {byId.has(r.block.id) ? <img src={stillUrl(r.block.id, "full")} alt="" /> : <div class="ed__gone">This still is no longer in the library.</div>}
              <figcaption>
                <b>{byId.get(r.block.id)?.film_title}</b>
                <input class="ed__caption" value={r.block.caption} placeholder="Caption (optional)" maxLength={300} aria-label="Caption" onInput={(e) => caption(r.key, e.currentTarget.value)} />
                <Button kind="ghost" size="sm" onClick={() => move(r.key, -1)} aria-label="Move the still up">↑</Button>
                <Button kind="ghost" size="sm" onClick={() => move(r.key, 1)} aria-label="Move the still down">↓</Button>
                <Button kind="ghost" size="sm" onClick={() => remove(r.key)}>Remove</Button>
              </figcaption>
            </figure>
          ))}
      </div>
    </div>
  );
}
