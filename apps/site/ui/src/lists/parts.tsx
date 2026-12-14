/** What the public pages and the author's pages share: the bar, a poster, a film's credit line, and a document rendered. */
import { type Block, type Doc, type Film, formatTimecode, isTextBlock, posterUrl, type Span } from "@openclapper/home-vocab";
import { cx, IconButton, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import type { ComponentChildren } from "preact";
import { stillUrl, type StillInfo } from "./api.ts";

export function Bar({ children }: { children?: ComponentChildren }) {
  const [theme, setTheme] = useTheme();
  return (
    <header class="l-top">
      <a class="top__brand" href="/"><img src="/icons/favicon.svg" alt="" width="22" height="22" />OpenClapper</a>
      <nav class="l-top__nav">{children}<IconButton icon={THEME_ICON[theme]} label={THEME_LABEL[theme]} onClick={() => setTheme(THEME_CYCLE[theme])} /></nav>
    </header>
  );
}

/** TMDB's terms ask for this notice wherever its data shows. */
export function Foot() {
  return (
    <footer class="foot">
      <span>Film data and posters from <a href="https://www.themoviedb.org/" rel="noopener">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
      <a href="/privacy">Privacy</a>
    </footer>
  );
}

const initials = (title: string) => title.replace(/^(the|a|an)\s+/i, "").split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");

/** The poster from TMDB's image server; a film without one shows its initials. */
export function Poster({ film, size }: { film: Pick<Film, "title" | "poster_path">; size?: "sm" }) {
  return (
    <span class={cx("l-poster", size && `l-poster--${size}`)} aria-hidden="true">
      {film.poster_path ? <img src={posterUrl(film.poster_path, size ? "w92" : "w185")} alt="" loading="lazy" /> : initials(film.title)}
    </span>
  );
}

export const credit = (f: Film) => [f.directors.join(", "), f.runtime ? `${f.runtime} min` : "", f.original_title ?? ""].filter(Boolean).join(" · ");

function SpanView({ s }: { s: Span }) {
  let node: ComponentChildren = s.text;
  if (s.i) node = <i>{node}</i>;
  if (s.b) node = <b>{node}</b>;
  if (s.href) node = <a href={s.href} rel="noopener nofollow">{node}</a>;
  return <>{node}</>;
}
const spans = (list: Span[]) => list.map((s, i) => <SpanView key={i} s={s} />);

export function StillFigure({ still, caption, onOpen }: { still: StillInfo; caption: string; onOpen?: (id: string) => void }) {
  const img = <img src={stillUrl(still.id, "full")} width={still.width} height={still.height} alt={caption || `Still from ${still.film_title}`} loading="lazy" />;
  return (
    <figure class="l-fig">
      {onOpen ? <button type="button" class="l-fig__open" onClick={() => onOpen(still.id)} aria-label="Open the still large">{img}</button> : img}
      <figcaption><b>{still.film_title}</b>{still.timecode !== null && <> · <span class="num" title="Time in the film">{formatTimecode(still.timecode)}</span></>}{caption && ` · ${caption}`}</figcaption>
    </figure>
  );
}

/**
 * A document as the reader sees it. Consecutive items of one kind become one list; a still that is
 * gone leaves nothing. The article's title is the page's h1, so the three heading levels are h2 to h4.
 * Every element carries the place of its block (data-b): the editor's preview scrolls to it.
 */
export function DocView({ doc, stills, onOpen }: { doc: Doc; stills: Record<string, StillInfo>; onOpen?: (id: string) => void }) {
  const out: ComponentChildren[] = [];
  let items: { b: Block; i: number }[] = [];
  const flush = () => {
    if (!items.length) return;
    const lis = items.map(({ b, i }) => <li key={i} data-b={i}>{isTextBlock(b) && spans(b.spans)}</li>);
    out.push(items[0].b.type === "ol" ? <ol key={`l${out.length}`}>{lis}</ol> : <ul key={`l${out.length}`}>{lis}</ul>);
    items = [];
  };
  doc.blocks.forEach((b, i) => {
    if (b.type === "li" || b.type === "ol") { if (items.length && items[0].b.type !== b.type) flush(); items.push({ b, i }); return; }
    flush();
    if (b.type === "still") { const s = stills[b.id]; if (s) out.push(<div key={i} data-b={i}><StillFigure still={s} caption={b.caption} onOpen={onOpen} /></div>); }
    else if (b.type === "space") out.push(<div key={i} data-b={i} class={`l-space l-space--${b.size}`} aria-hidden="true" />);
    else if (b.spans.length === 0) return;
    else if (b.type === "h1") out.push(<h2 key={i} data-b={i}>{spans(b.spans)}</h2>);
    else if (b.type === "h2") out.push(<h3 key={i} data-b={i}>{spans(b.spans)}</h3>);
    else if (b.type === "h3") out.push(<h4 key={i} data-b={i}>{spans(b.spans)}</h4>);
    else if (b.type === "quote") out.push(<blockquote key={i} data-b={i}>{spans(b.spans)}</blockquote>);
    else out.push(<p key={i} data-b={i}>{spans(b.spans)}</p>);
  });
  flush();
  return <div class="l-article">{out}</div>;
}
