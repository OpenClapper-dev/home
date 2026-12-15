/**
 * The public page of a list (/list/<id>) and of an article (/article/<id>): one static page that
 * reads its data from the API (apps/site/src/pages.ts serves it under both paths).
 */
import "@openclapper/home-ui";
import { Banner, Button, Chip, Modal, Select, StateBadge, TextInput } from "@openclapper/home-ui";
import { filmUrl, stillIds } from "@openclapper/home-vocab";
import { render } from "preact";
import { useEffect, useMemo, useState } from "preact/hooks";
import "../site.css";
import "./lists.css";
import { api, coverUrl, day, type PublicArticle, type PublicList, stillUrl } from "./api.ts";
import { Bar, credit, DocView, Foot, Poster, Stars } from "./parts.tsx";
import { ArticleSkeleton, ListSkeleton } from "./Skeleton.tsx";

const ORDERS = { list: "List order", oldest: "Release year, oldest first", newest: "Release year, newest first", rating: "Rating, highest first", title: "Title, A to Z" } as const;
type Order = keyof typeof ORDERS;

/** A year as typed: four digits, or two for the decade people mean ("60" is 1960, "05" is 2005). */
function year(text: string): number | null {
  const n = Number(text.trim());
  if (!text.trim() || !Number.isInteger(n) || n < 0) return null;
  return n >= 100 ? n : n >= 30 ? 1900 + n : 2000 + n;
}

/**
 * A list as readers see it. They can search it, keep only the films of some years or with some tags,
 * and put it in another order; the number in front of a film stays its place in the author's order.
 */
function ListPage({ data }: { data: PublicList }) {
  const { list, items, articles } = data;
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [director, setDirector] = useState("");
  const [dp, setDp] = useState("");
  const [order, setOrder] = useState<Order>("list");
  const allTags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b)), [items]);
  /** The people to narrow the list to: everyone credited on it, by name. */
  const people = (of: (f: PublicList["items"][number]["film"]) => string[]) => [...new Set(items.flatMap((i) => of(i.film)))].sort((a, b) => a.localeCompare(b));
  const directors = useMemo(() => people((f) => f.directors), [items]);
  const dps = useMemo(() => people((f) => f.cinematographers), [items]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), lo = year(from), hi = year(to);
    const rows = items.map((item, i) => ({ item, n: i + 1 })).filter(({ item: { film, note, tags: own } }) => {
      const hay = [film.title, film.original_title, film.directors.join(" "), film.cinematographers.join(" "), film.year, note, own.join(" ")].filter(Boolean).join(" ").toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
      if ((lo !== null || hi !== null) && (film.year === null || (lo !== null && film.year < lo) || (hi !== null && film.year > hi))) return false;
      if ((director && !film.directors.includes(director)) || (dp && !film.cinematographers.includes(dp))) return false;
      return tags.every((t) => own.includes(t));
    });
    // Films without a year or a rating go last in the orders that need one.
    const by: Record<Order, (a: (typeof rows)[number], b: (typeof rows)[number]) => number> = {
      list: (a, b) => a.n - b.n,
      oldest: (a, b) => (a.item.film.year ?? Infinity) - (b.item.film.year ?? Infinity) || a.n - b.n,
      newest: (a, b) => (b.item.film.year ?? -Infinity) - (a.item.film.year ?? -Infinity) || a.n - b.n,
      rating: (a, b) => (b.item.rating ?? -Infinity) - (a.item.rating ?? -Infinity) || a.n - b.n,
      title: (a, b) => a.item.film.title.localeCompare(b.item.film.title) || a.n - b.n,
    };
    return rows.sort(by[order]);
  }, [items, q, from, to, tags, director, dp, order]);
  const filtered = !!q.trim() || year(from) !== null || year(to) !== null || tags.length > 0 || !!director || !!dp;
  const clear = () => { setQ(""); setFrom(""); setTo(""); setTags([]); setDirector(""); setDp(""); };
  const toggle = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);
  return (
    <main class="l-col">
      {!list.published && <p><StateBadge kind="soon">Draft: only you can see this page</StateBadge></p>}
      {list.cover && <img class="l-cover" src={coverUrl(list.cover)} alt="" />}
      <h1>{list.title}</h1>
      <p class="l-by">A list by <b>{list.author}</b> · <span class="oc-tnum">{items.length} {items.length === 1 ? "film" : "films"}</span> · updated <span class="oc-tnum">{day(list.updated_at)}</span></p>
      {list.intro && <p class="l-intro">{list.intro}</p>}
      {items.length > 1 && (
        <form class="l-filter" role="search" onSubmit={(e) => e.preventDefault()}>
          <div class="l-filter__row">
            <TextInput type="search" aria-label="Search this list" placeholder="Search this list" value={q} onInput={(e) => setQ(e.currentTarget.value)} />
            <span class="l-filter__years">Years <TextInput aria-label="From year" placeholder="1960" inputMode="numeric" maxLength={4} value={from} onInput={(e) => setFrom(e.currentTarget.value)} /> to <TextInput aria-label="To year" placeholder="1969" inputMode="numeric" maxLength={4} value={to} onInput={(e) => setTo(e.currentTarget.value)} /></span>
            <Select className="l-filter__order" aria-label="Order" options={(Object.keys(ORDERS) as Order[]).map((o) => ({ value: o, label: ORDERS[o] }))} value={order} onChange={(o) => setOrder(o as Order)} />
          </div>
          {(directors.length > 1 || dps.length > 1) && (
            <div class="l-filter__row">
              {directors.length > 1 && <Select className="l-filter__who" aria-label="Director" options={[{ value: "", label: "Any director" }, ...directors.map((d) => ({ value: d, label: d }))]} value={director} onChange={setDirector} />}
              {dps.length > 1 && <Select className="l-filter__who" aria-label="Cinematographer" options={[{ value: "", label: "Any cinematographer" }, ...dps.map((d) => ({ value: d, label: d }))]} value={dp} onChange={setDp} />}
            </div>
          )}
          {allTags.length > 0 && <div class="l-filter__row" role="group" aria-label="Tags">{allTags.map((t) => <Chip key={t} selected={tags.includes(t)} onToggle={() => toggle(t)}>{t}</Chip>)}</div>}
          {filtered && <div class="l-filter__row l-filter__count" role="status"><span class="oc-tnum">{shown.length} of {items.length} films</span><button type="button" class="oc-link" onClick={clear}>Clear</button></div>}
        </form>
      )}
      <ol class="l-films">
        {shown.map(({ n, item: { film, note, rating, tags: own, articles: about } }) => (
          <li class="l-film" key={film.id} value={n}>
            <span class="l-film__n" aria-hidden="true">{n}</span>
            <Poster film={film} size="lg" />
            <div class="l-film__body">
              <h2><a href={filmUrl(film.id)} rel="noopener" title={`${film.title} on TMDB`}>{film.title}</a> {film.year && <span class="l-film__year oc-tnum">{film.year}</span>}</h2>
              <p class="l-film__credit">{credit(film)}</p>
              {rating !== null && <Stars value={rating} />}
              {own.length > 0 && <p class="l-tags">{own.map((t) => <Chip key={t} selected={tags.includes(t)} title={`Only films tagged ${t}`} onToggle={() => toggle(t)}>{t}</Chip>)}</p>}
              {note && <p class="l-film__note">{note}</p>}
              {about.map((a) => <a class="l-film__more" key={a.id} href={`/article/${a.id}`}>Jump to the article{about.length > 1 && `: ${a.title}`}{a.spoilers && <span class="l-spoil"> · spoilers</span>}</a>)}
            </div>
          </li>
        ))}
      </ol>
      {shown.length === 0 && items.length > 0 && <p class="l-by">No film on this list matches. <button type="button" class="oc-link" onClick={clear}>Clear the filters</button></p>}
      {articles.length > 0 && (
        <section class="l-more">
          <h2>More on this list</h2>
          <ul>{articles.map((a) => <li key={a.id}><a href={`/article/${a.id}`}>{a.title}</a>{a.spoilers && <span class="l-spoil"> · spoilers</span>}</li>)}</ul>
        </section>
      )}
    </main>
  );
}

function ArticlePage({ data }: { data: PublicArticle }) {
  const { article, films, lists, stills } = data;
  const [open, setOpen] = useState<string | null>(null);
  // Asked on every visit: the answer is not kept anywhere.
  const [aware, setAware] = useState(!article.spoilers);
  const embedded = stillIds(article.body).map((id) => stills[id]).filter(Boolean);
  const shown = open ? stills[open] : null;
  return (
    <main class="l-col">
      {!article.published && <p><StateBadge kind="soon">Draft: only you can see this page</StateBadge></p>}
      <h1>{article.title || "Untitled"}</h1>
      <p class="l-by">By <b>{article.author}</b>{article.published_at && <> · <span class="oc-tnum">{day(article.published_at)}</span></>}</p>
      {!aware && <Banner tone="warning" title="Spoiler alert" role="alert" action={<Button variant="primary" onClick={() => setAware(true)}>Show the article</Button>}>This article gives away what happens in {films.length ? films.map((f) => f.title).join(", ") : "the films it talks about"}.</Banner>}
      {aware && <DocView doc={article.body} stills={stills} onOpen={setOpen} />}
      {aware && embedded.length > 1 && (
        <section class="l-more">
          <h2>All stills in this article</h2>
          <div class="l-strip">{embedded.map((s) => <button type="button" key={s.id} onClick={() => setOpen(s.id)} aria-label={`Open the still from ${s.film_title}`}><img src={stillUrl(s.id, "thumb")} alt="" loading="lazy" style={{ aspectRatio: `${s.width} / ${s.height}` }} /></button>)}</div>
        </section>
      )}
      {(films.length > 0 || lists.length > 0) && (
        <footer class="l-foot">
          {films.length > 0 && <div class="l-foot__part"><h2>{films.length === 1 ? "The film" : "The films"}</h2><div class="l-foot__films">{films.map((f) => <div class="l-kicker" key={f.id}><Poster film={f} size="md" /><span><b>{f.title}</b> <span class="oc-tnum">{f.year}</span>{f.directors.length > 0 && <small>{f.directors.join(", ")}</small>}</span></div>)}</div></div>}
          {lists.length > 0 && <div class="l-foot__part"><h2>{lists.length === 1 ? "On the list" : "On the lists"}</h2><ul>{lists.map((l) => <li key={l.id}><a href={`/list/${l.id}`}>{l.title}</a></li>)}</ul></div>}
        </footer>
      )}
      <Modal open={!!shown} onClose={() => setOpen(null)} title={shown?.film_title ?? ""}>
        {shown && <img class="l-large" src={stillUrl(shown.id, "full")} width={shown.width} height={shown.height} alt={shown.caption ?? ""} />}
      </Modal>
    </main>
  );
}

function Read() {
  const [, kind, id] = location.pathname.split("/");
  const [data, setData] = useState<PublicList | PublicArticle | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    api<PublicList | PublicArticle>("GET", `/api/${kind === "article" ? "articles" : "lists"}/${encodeURIComponent(id ?? "")}`).then((d) => {
      setData(d);
      document.title = `${"list" in d ? d.list.title : d.article.title || "Untitled"} · OpenClapper`;
    }).catch(() => setMissing(true));
  }, []);
  return (
    <div class="l-page">
      <Bar site="community" />
      {missing && <main class="l-col"><h1>Not found</h1><p class="l-intro">There is no published {kind === "article" ? "article" : "list"} at this address.</p></main>}
      {!missing && !data && (kind === "article" ? <ArticleSkeleton /> : <ListSkeleton />)}
      {data && ("list" in data ? <ListPage data={data} /> : <ArticlePage data={data} />)}
      <Foot />
    </div>
  );
}

render(<Read />, document.getElementById("app")!);
