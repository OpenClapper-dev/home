/** What the public pages and the author's pages share: the bar, a poster, a film's credit line, and a document rendered. */
import { type Block, type Doc, type Film, formatTimecode, isTextBlock, posterUrl, RATING_MAX, type Span } from "@openclapper/home-vocab";
import { Button, cx, StateBadge, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { stillUrl, type StillInfo } from "./api.ts";

/**
 * Who is signed in, as the public pages can know it without asking the Worker on every visit: the
 * author's pages note the name in localStorage when someone signs in and take it away on signing out.
 * The session itself is an HttpOnly cookie; this is only what the bar shows. When a name is noted the
 * bar asks the Worker once whether the session still holds (it may have run out, or ended elsewhere);
 * a visitor without a note causes no request.
 */
const ACCOUNT = "account";
export function noteAccount(name: string | null) {
  try { if (name) localStorage.setItem(ACCOUNT, name); else localStorage.removeItem(ACCOUNT); } catch { /* no storage: the bar offers the sign-in */ }
}
const notedAccount = () => { try { return localStorage.getItem(ACCOUNT); } catch { return null; } };

/** The account in the bar: the signed-in name as a pill into the author's pages, or the ways in. */
function AccountLinks() {
  const [name, setName] = useState(notedAccount);
  useEffect(() => {
    if (!name) return;
    fetch("/api/me", { credentials: "same-origin", headers: { accept: "application/json" } })
      .then(async (res) => {
        if (res.status === 401) { noteAccount(null); setName(null); return; }
        const user = res.ok ? ((await res.json()) as { user?: { name?: string } }).user : null;
        if (user?.name && user.name !== name) { noteAccount(user.name); setName(user.name); }
      })
      .catch(() => { /* offline: the note stands */ });
  }, []);
  if (!name) return <><a href="/me/lists">Sign in</a><a class="oc-btn oc-btn--sm" href="/join">Sign up</a></>;
  return (
    <a class="l-account" href="/me/lists" title="Your lists, articles and stills">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8.5" r="3.5" /><path d="M5 19.5c.8-3.400 3.600-5 7-5s6.200 1.600 7 5" /></svg>
      {name}
    </a>
  );
}

/** `site`: the public pages name the site's two parts in the bar, with the one the page belongs to marked, and the account. */
export function Bar({ children, site }: { children?: ComponentChildren; site?: "community" }) {
  const [theme, setTheme] = useTheme();
  return (
    <header class="l-top">
      <a class="brand" href="/"><img src="/icons/favicon.svg" alt="" width="22" height="22" />OpenClapper</a>
      <nav class="l-top__nav">{site && <><a href="/app">Application</a><a class="is-here" aria-current="true" href="/community">Community</a></>}{children}{site && <AccountLinks />}<Button variant="quiet" icon={THEME_ICON[theme]} label={THEME_LABEL[theme]} onClick={() => setTheme(THEME_CYCLE[theme])} /></nav>
    </header>
  );
}

/** Why everything here is in English, in the owner's words: said where people write. */
/** Why everything here is in English: bare, for a place that frames it itself. */
export function EnglishText() {
  return <p><b>This is an English-language platform.</b> Please write lists and articles in English. I am not a native speaker myself (I am German); English is simply the language most of us share, so everyone here can read everything.</p>;
}
export function EnglishNote() {
  return <div class="l-say"><EnglishText /></div>;
}

/** What the review of an article is and is not, in the owner's words: bare, for a place that frames it itself. */
export function ReviewText() {
  return (
    <>
      <p><b>New accounts start as untrusted: I read their articles before they are public.</b> There is one reason: to keep AI slop off this platform. Lists are not reviewed.</p>
      <p>I will not change your text, and I do not judge your opinions. This is not censorship.</p>
      <p>I do my best not to turn anything down outright. If I am not sure about something, I write to you and we talk it through.</p>
      <p>This is not forever. I cannot say after how many articles, but once I see that you are not publishing slop, I mark your account as trusted, and from then on you publish without me looking first.</p>
    </>
  );
}
/** The same, as a note: said before an article is submitted. */
export function ReviewNote() {
  return <div class="l-say"><ReviewText /></div>;
}

/** An article's state as a pill, the same in the list of articles and in the editor. */
export function ArticleState({ a, dirty = false }: { a: { approved: boolean; published: boolean; review: boolean; changed: boolean; returned: boolean; unread: boolean }; dirty?: boolean }) {
  const message = a.unread && <StateBadge kind="soon">New message</StateBadge>;
  if (a.review) return <>{message}<StateBadge kind="soon">In review</StateBadge></>;
  if (a.returned) return <>{message}<StateBadge kind="soon">{a.published ? "Public · changes sent back" : "Sent back to you"}</StateBadge></>;
  if (a.published) return <>{message}<StateBadge kind="ok">{a.changed || dirty ? "Public · changes not reviewed" : "Public"}</StateBadge></>;
  if (a.approved) return <>{message}<StateBadge kind="later">Offline</StateBadge></>;
  return <>{message}<StateBadge kind="later">Draft</StateBadge></>;
}

/** TMDB's terms ask for its logo and this notice wherever its data shows; the logo is theirs, unchanged, and smaller than our own mark. */
export function Foot() {
  return (
    <footer class="foot">
      <a class="foot__tmdb" href="https://www.themoviedb.org/" rel="noopener"><img src="/icons/tmdb.svg" alt="TMDB" width="77" height="10" /></a>
      <span>Film data and posters from <a href="https://www.themoviedb.org/" rel="noopener">TMDB</a>. This product uses the TMDB API but is not endorsed or certified by TMDB.</span>
      <a href="/privacy">Privacy</a>
    </footer>
  );
}

const initials = (title: string) => title.replace(/^(the|a|an)\s+/i, "").split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");

/** The poster from TMDB's image server, in four sizes; a film without one shows its initials. */
export function Poster({ film, size }: { film: Pick<Film, "title" | "poster_path">; size?: "sm" | "md" | "lg" }) {
  return (
    <span class={cx("l-poster", size && `l-poster--${size}`)} aria-hidden="true">
      {film.poster_path ? <img src={posterUrl(film.poster_path, size === "sm" ? "w92" : size === "lg" ? "w342" : "w185")} alt="" loading="lazy" /> : initials(film.title)}
    </span>
  );
}

/** A five-pointed star on a 24 grid, drawn for this page. */
const STAR = "M12 2.5 14.35 8.76 21.04 9.06 15.8 13.24 17.58 19.69 12 16 6.42 19.69 8.2 13.24 2.96 9.06 9.65 8.76Z";
const STARS = RATING_MAX / 2;
/** Five stars, `halves` of them filled by the half (a rating is kept in half stars). */
function StarRow({ halves }: { halves: number }) {
  return (
    <>
      {Array.from({ length: STARS }, (_, i) => {
        const part = Math.max(0, Math.min(2, halves - i * 2));
        return <svg key={i} class="l-star" viewBox="0 0 24 24" aria-hidden="true"><path class="l-star__rim" d={STAR} />{part > 0 && <path class={part === 1 ? "l-star__fill l-star__fill--half" : "l-star__fill"} d={STAR} />}</svg>;
      })}
    </>
  );
}
const starsText = (halves: number) => `${halves / 2} of ${STARS} stars`;

/** A rating as readers see it. */
export function Stars({ value }: { value: number }) {
  return <span class="l-stars" role="img" aria-label={starsText(value)} title={starsText(value)}><StarRow halves={value} /></span>;
}

/**
 * A rating as its author sets it: point at a star's left or right half and click; clicking the
 * rating that is set takes it away. With the keyboard it is a slider: arrows move by half a star.
 */
export function StarInput({ value, onChange, label }: { value: number | null; onChange: (v: number | null) => void; label: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const at = (e: MouseEvent) => { const box = (e.currentTarget as HTMLElement).getBoundingClientRect(); return Math.max(1, Math.min(RATING_MAX, Math.ceil(((e.clientX - box.left) / box.width) * RATING_MAX))); };
  const key = (e: KeyboardEvent) => {
    const now = value ?? 0;
    const next = e.key === "ArrowRight" || e.key === "ArrowUp" ? now + 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? now - 1 : e.key === "Home" || e.key === "Delete" || e.key === "Backspace" ? 0 : e.key === "End" ? RATING_MAX : null;
    if (next === null) return;
    e.preventDefault();
    const v = Math.max(0, Math.min(RATING_MAX, next));
    onChange(v === 0 ? null : v);
  };
  return (
    <span class="l-stars l-stars--input" role="slider" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={STARS} aria-valuenow={(value ?? 0) / 2} aria-valuetext={value ? starsText(value) : "no rating"}
      title={value ? `${starsText(value)}: click it again to remove` : "Click a star, left half for a half star"}
      onMouseMove={(e) => setHover(at(e))} onMouseLeave={() => setHover(null)} onClick={(e) => { const v = at(e); onChange(v === value ? null : v); setHover(null); }} onKeyDown={key}>
      <StarRow halves={hover ?? value ?? 0} />
    </span>
  );
}

/** A film's line under its title: who directed it, who shot it (DP: the director of photography), how long it is, its original title. */
export const credit = (f: Film) => [f.directors.join(", "), f.cinematographers.length ? `DP ${f.cinematographers.join(", ")}` : "", f.runtime ? `${f.runtime} min` : "", f.original_title ?? ""].filter(Boolean).join(" · ");

function SpanView({ s }: { s: Span }) {
  let node: ComponentChildren = s.text;
  if (s.i) node = <i>{node}</i>;
  if (s.b) node = <b>{node}</b>;
  if (s.href) node = <a href={s.href} rel="noopener nofollow">{node}</a>;
  return <>{node}</>;
}
const spans = (list: Span[]) => list.map((s, i) => <SpanView key={i} s={s} />);

/** Where an image of a still is read: the public address, or the admin's own for a review. */
export type StillSrc = (id: string, part: "full" | "thumb") => string;

export function StillFigure({ still, caption, onOpen, src = stillUrl }: { still: StillInfo; caption: string; onOpen?: (id: string) => void; src?: StillSrc }) {
  const img = <img src={src(still.id, "full")} width={still.width} height={still.height} alt={caption || `Still from ${still.film_title}`} loading="lazy" />;
  return (
    <figure class="l-fig">
      {onOpen ? <button type="button" class="l-fig__open" onClick={() => onOpen(still.id)} aria-label="Open the still large">{img}</button> : img}
      <figcaption><b>{still.film_title}</b>{still.timecode !== null && <> · <span class="oc-tnum" title="Time in the film">{formatTimecode(still.timecode)}</span></>}{caption && ` · ${caption}`}</figcaption>
    </figure>
  );
}

/**
 * A document as the reader sees it. Consecutive items of one kind become one list; a still that is
 * gone leaves nothing. The article's title is the page's h1, so the three heading levels are h2 to h4.
 * Every element carries the place of its block (data-b): the editor's preview scrolls to it.
 */
export function DocView({ doc, stills, onOpen, src }: { doc: Doc; stills: Record<string, StillInfo>; onOpen?: (id: string) => void; src?: StillSrc }) {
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
    if (b.type === "still") { const s = stills[b.id]; if (s) out.push(<div key={i} data-b={i}><StillFigure still={s} caption={b.caption} onOpen={onOpen} src={src} /></div>); }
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
