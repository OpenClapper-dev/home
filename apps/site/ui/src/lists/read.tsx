/**
 * The public page of a list (/list/<id>), of an article (/article/<id>) and of a project
 * (/project/<id>): one static page that reads its data from the API (apps/site/src/pages.ts serves
 * it under the three paths).
 */
import "@openclapper/home-ui";
import { Banner, Button, Chip, cx, Icon, Modal, Select, StateBadge, TextInput } from "@openclapper/home-ui";
import { type Commentary, commentaryMarkers, CREW_LABEL, CREW_LEAD, CREW_ROLES, filmUrl, GALLERIES, type Gallery, GALLERY_LABEL, stillIds, youtubeEmbedUrl, youtubeWatchUrl } from "@openclapper/home-vocab";
import { render } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import "../site.css";
import "./lists.css";
import { api, coverUrl, day, type Episode, type Picture, type PublicArticle, type PublicList, type PublicProject, type StillInfo, stillUrl } from "./api.ts";
import { CommentaryView } from "./Commentary.tsx";
import { Bar, DocView, Foot, Poster, Stars } from "./parts.tsx";
import { Cast, Credits, crewOf, isPicked, namesOf, PeoplePicker, type PersonPick, ROLE_LABEL } from "./People.tsx";
import { ArticleSkeleton, ListSkeleton } from "./Skeleton.tsx";

const ORDERS = { list: "List order", oldest: "Release year, oldest first", newest: "Release year, newest first", rating: "Rating, highest first", title: "Title, A to Z" } as const;
type Order = keyof typeof ORDERS;

/** A year as typed: four digits, or two for the decade people mean ("60" is 1960, "05" is 2005). */
function year(text: string): number | null {
  const n = Number(text.trim());
  if (!text.trim() || !Number.isInteger(n) || n < 0) return null;
  return n >= 100 ? n : n >= 30 ? 1900 + n : 2000 + n;
}

/** How much of a commentary a list shows at first, and how much every "Show more" adds, in px (#51). */
const COMMENTARY_FIRST = 520, COMMENTARY_STEP = 700;

/**
 * A commentary under its entry on the list. A list is read from film to film, so a long commentary
 * shows its beginning: "Show more" goes on by a stretch, "Show all" to the end, and "Open on its own
 * page" gives it a page and a link of its own (/list/<id>/<film>) in a new tab.
 */
function CommentaryPanel({ commentary, stills, href, onOpen }: { commentary: Commentary; stills: Record<string, StillInfo>; href: string; onOpen: (id: string) => void }) {
  const [room, setRoom] = useState(COMMENTARY_FIRST);
  const [full, setFull] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  // Measured once it is on the page, and again when its pictures have their size.
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => setFull(el.scrollHeight);
    measure();
    const seen = new ResizeObserver(measure);
    seen.observe(el.firstElementChild ?? el);
    return () => seen.disconnect();
  }, []);
  // Not cut for a little: a button that reveals two more lines is worse than the lines.
  const cut = full > room + 120;
  const n = commentaryMarkers(commentary);
  return (
    <div class="l-crew c-read">
      <div class="c-read__top"><span class="oc-meta oc-tnum">Commentary{n > 0 && ` · ${n} ${n === 1 ? "marker" : "markers"}`}</span><a class="oc-btn oc-btn--quiet oc-btn--sm" href={href} target="_blank" rel="noopener"><Icon name="external" size={16} />Open on its own page</a></div>
      <div ref={box} class={cx("c-read__body", cut && "is-cut")} style={cut ? { maxHeight: `${room}px` } : undefined}><CommentaryView commentary={commentary} stills={stills} onOpen={onOpen} /></div>
      {cut && <div class="c-read__more"><Button icon="chevron-down" onClick={() => setRoom(room + COMMENTARY_STEP)}>Show more</Button><Button variant="quiet" onClick={() => setRoom(Infinity)}>Show all</Button></div>}
    </div>
  );
}

/** A still large, in a dialog: what a click on a commentary's still opens. */
function StillDialog({ still, onClose }: { still: StillInfo | null; onClose: () => void }) {
  return <Modal open={!!still} onClose={onClose} title={still?.film_title ?? ""}>{still && <img class="l-large" src={stillUrl(still.id, "full")} width={still.width} height={still.height} alt={still.caption ?? ""} />}</Modal>;
}

/**
 * A commentary alone, at its own address (/list/<id>/<film>, #51): the film, the title, the abstract and all of it.
 */
function CommentaryPage({ data, film }: { data: PublicList; film: number }) {
  const item = data.items.find((i) => i.film.id === film);
  const [open, setOpen] = useState<string | null>(null);
  if (!item?.commentary) return <main class="l-col"><h1>Not found</h1><p class="l-intro">There is no commentary at this address. <a href={`/list/${data.list.id}`}>{data.list.title}</a></p></main>;
  const { film: f, commentary: c } = item, n = commentaryMarkers(c);
  return (
    <main class="l-col l-col--list c-own">
      {!data.list.published && <p><StateBadge kind="soon">Draft: only you can see this page</StateBadge></p>}
      <p><a class="c-own__back" href={`/list/${data.list.id}`}><Icon name="arrow-left" size={16} />{data.list.title}</a></p>
      <header class="c-own__head">
        <Poster film={f} size="md" />
        <div><p class="oc-meta">Commentary on</p><p class="c-own__film"><a href={filmUrl(f.id)} rel="noopener" title={`${f.title} on TMDB`}>{f.title}</a> {f.year && <span class="oc-tnum">{f.year}</span>}</p><p class="oc-meta oc-tnum">{[f.directors.join(", "), f.runtime ? `${f.runtime} min` : ""].filter(Boolean).join(" · ")}</p></div>
      </header>
      <h1>{c.title || f.title}</h1>
      <p class="l-by">By <b>{data.list.author}</b>{n > 0 && <> · <span class="oc-tnum">{n} {n === 1 ? "marker" : "markers"}</span></>}</p>
      {c.abstract && <p class="l-intro">{c.abstract}</p>}
      <div class="c-read c-read--page"><CommentaryView commentary={c} stills={data.stills} onOpen={setOpen} /></div>
      <StillDialog still={open ? data.stills[open] ?? null : null} onClose={() => setOpen(null)} />
    </main>
  );
}

/**
 * A list as readers see it. They can search it, keep only the films of some years, with some tags or
 * with some people in the crew, and put it in another order; the number in front of a film stays its place in the author's order.
 */
function ListPage({ data }: { data: PublicList }) {
  const { list, items } = data;
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tags, setTags] = useState<string[]>([]);
  const [picks, setPicks] = useState<PersonPick[]>([]);
  /** Per film, which of its two lists of people is open: one at a time. */
  const [open, setOpen] = useState<Record<number, "commentary" | "cast" | "crew" | undefined>>({});
  const [order, setOrder] = useState<Order>("list");
  /** The still of a commentary that is open large. */
  const [still, setStill] = useState<string | null>(null);
  const allTags = useMemo(() => [...new Set(items.flatMap((i) => i.tags))].sort((a, b) => a.localeCompare(b)), [items]);
  const films = useMemo(() => items.map((i) => i.film), [items]);
  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean), lo = year(from), hi = year(to);
    const rows = items.map((item, i) => ({ item, n: i + 1 })).filter(({ item: { film, note, commentary, tags: own } }) => {
      const hay = [film.title, film.original_title, Object.values(namesOf(film)).flat().join(" "), film.year, note, commentary?.title, commentary?.abstract, own.join(" ")].filter(Boolean).join(" ").toLowerCase();
      if (!words.every((w) => hay.includes(w))) return false;
      if ((lo !== null || hi !== null) && (film.year === null || (lo !== null && film.year < lo) || (hi !== null && film.year > hi))) return false;
      if (!picks.every((p) => namesOf(film)[p.role]?.includes(p.name))) return false;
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
  }, [items, q, from, to, tags, picks, order]);
  const filtered = !!q.trim() || year(from) !== null || year(to) !== null || tags.length > 0 || picks.length > 0;
  const clear = () => { setQ(""); setFrom(""); setTo(""); setTags([]); setPicks([]); };
  const person = (p: PersonPick) => setPicks(isPicked(picks, p.role, p.name) ? picks.filter((x) => !(x.role === p.role && x.name === p.name)) : [...picks, p]);
  const toggle = (t: string) => setTags(tags.includes(t) ? tags.filter((x) => x !== t) : [...tags, t]);
  return (
    <main class="l-col l-col--list">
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
          <PeoplePicker films={films} picks={picks} onToggle={person} />
          {allTags.length > 0 && <div class="l-filter__row" role="group" aria-label="Tags">{allTags.map((t) => <Chip key={t} selected={tags.includes(t)} onToggle={() => toggle(t)}>{t}</Chip>)}</div>}
          {filtered && <div class="l-filter__row l-filter__count" role="status">{picks.map((p) => <Chip key={`${p.role} ${p.name}`} onRemove={() => person(p)}>{ROLE_LABEL[p.role]}: {p.name}</Chip>)}<span class="oc-tnum">{shown.length} of {items.length} films</span><button type="button" class="oc-link" onClick={clear}>Clear</button></div>}
        </form>
      )}
      <ol class="l-films">
        {shown.map(({ n, item: { film, note, commentary, rating, tags: own } }) => {
          const crew = crewOf(film), rest = CREW_ROLES.filter((r) => crew[r] && !CREW_LEAD.includes(r)), none = CREW_ROLES.filter((r) => !crew[r]), at = open[film.id];
          const show = (what: "commentary" | "cast" | "crew") => setOpen({ ...open, [film.id]: at === what ? undefined : what });
          const facts = [film.runtime ? `${film.runtime} min` : "", film.original_title ?? ""].filter(Boolean).join(" · ");
          return (
            <li class="l-film" key={film.id} value={n}>
              <span class="l-film__n" aria-hidden="true">{n}</span>
              <Poster film={film} size="xl" />
              <div class="l-film__body">
                <h2><a href={filmUrl(film.id)} rel="noopener" title={`${film.title} on TMDB`}>{film.title}</a> {film.year && <span class="l-film__year oc-tnum">{film.year}</span>}</h2>
                {facts && <p class="l-film__facts oc-tnum">{facts}</p>}
                {rating !== null && <Stars value={rating} />}
                <Credits crew={crew} roles={CREW_LEAD} picks={picks} onToggle={person} />
                {note && <p class="l-film__note">{note}</p>}
                {commentary && (commentary.title || commentary.abstract) && <p class="c-abstract">{commentary.title && <b>{commentary.title}</b>}{commentary.abstract}</p>}
                {own.length > 0 && <p class="l-tags">{own.map((t) => <Chip key={t} selected={tags.includes(t)} title={`Only films tagged ${t}`} onToggle={() => toggle(t)}>{t}</Chip>)}</p>}
                {(commentary || film.cast.length > 0 || rest.length > 0) && (
                  <div class="l-film__people" role="group" aria-label={`More on ${film.title}`}>
                    {commentary && <Button variant="quiet" icon="flag" iconAfter={at === "commentary" ? "chevron-up" : "chevron-down"} selected={at === "commentary"} aria-expanded={at === "commentary"} onClick={() => show("commentary")}>Commentary{commentaryMarkers(commentary) > 0 && <> <span class="l-film__count oc-tnum">{commentaryMarkers(commentary)}</span></>}</Button>}
                    {film.cast.length > 0 && <Button variant="quiet" icon="users" iconAfter={at === "cast" ? "chevron-up" : "chevron-down"} selected={at === "cast"} aria-expanded={at === "cast"} onClick={() => show("cast")}>Cast <span class="l-film__count oc-tnum">{film.cast.length}</span></Button>}
                    {rest.length > 0 && <Button variant="quiet" icon="slate" iconAfter={at === "crew" ? "chevron-up" : "chevron-down"} selected={at === "crew"} aria-expanded={at === "crew"} onClick={() => show("crew")}>Crew <span class="l-film__count oc-tnum">{CREW_ROLES.filter((r) => crew[r]).length}</span></Button>}
                  </div>
                )}
                {at === "commentary" && commentary && <CommentaryPanel commentary={commentary} stills={data.stills} href={`/list/${list.id}/${film.id}`} onOpen={setStill} />}
                {at === "cast" && <div class="l-crew"><Cast cast={film.cast} picks={picks} onToggle={person} /></div>}
                {at === "crew" && (
                  <div class="l-crew">
                    <Credits crew={crew} roles={rest} picks={picks} onToggle={person} cols />
                    {none.length > 0 && <p class="l-crew__none">TMDB names nobody for: {none.map((r) => CREW_LABEL[r].toLowerCase()).join(", ")}.</p>}
                  </div>
                )}
              </div>
            </li>
          );
        })}
      </ol>
      <StillDialog still={still ? data.stills[still] ?? null : null} onClose={() => setStill(null)} />
      {shown.length === 0 && items.length > 0 && <p class="l-by">No film on this list matches. <button type="button" class="oc-link" onClick={clear}>Clear the filters</button></p>}
    </main>
  );
}

function ArticlePage({ data }: { data: PublicArticle }) {
  const { article, films, stills } = data;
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
      {films.length > 0 && (
        <footer class="l-foot">
          {films.length > 0 && <div class="l-foot__part"><h2>{films.length === 1 ? "The film" : "The films"}</h2><div class="l-foot__films">{films.map((f) => <div class="l-kicker" key={f.id}><Poster film={f} size="md" /><span><b>{f.title}</b> <span class="oc-tnum">{f.year}</span>{f.directors.length > 0 && <small>{f.directors.join(", ")}</small>}</span></div>)}</div></div>}
        </footer>
      )}
      <Modal open={!!shown} onClose={() => setOpen(null)} title={shown?.film_title ?? ""}>
        {shown && <img class="l-large" src={stillUrl(shown.id, "full")} width={shown.width} height={shown.height} alt={shown.caption ?? ""} />}
      </Modal>
    </main>
  );
}

const paragraphs = (text: string) => text.split(/\n\s*\n/).map((p, i) => <p key={i}>{p}</p>);
const GALLERY_ICON = { stills: "frame", bts: "camera" } as const;
const episodeUrl = (project: string, episode: string) => `/project/${project}/${episode}`;

/**
 * An episode's film. It is on YouTube: its picture is ours, and the player is loaded only when the
 * reader presses play on it, so nothing is asked of YouTube before. The player then takes the picture's place.
 */
function EpisodeFilm({ e, playing, onPlay }: { e: Episode; playing: boolean; onPlay: () => void }) {
  if (playing && e.youtube) return <iframe class="p-ep__video" src={youtubeEmbedUrl(e.youtube)} title={e.name} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerpolicy="strict-origin-when-cross-origin" />;
  if (e.youtube) return <button type="button" class="p-ep__pic" onClick={onPlay} aria-label={`Play "${e.name}" (loads the film from YouTube)`}>{e.thumb && <img src={coverUrl(e.thumb)} alt="" loading="lazy" />}<span class="p-ep__play"><Icon name="play" size={24} /></span></button>;
  return <div class="p-ep__pic p-ep__pic--none">{e.thumb && <img src={coverUrl(e.thumb)} alt="" loading="lazy" />}</div>;
}
const EpisodeNote = ({ e, playing }: { e: Episode; playing: boolean }) => (e.youtube ? <p class="p-ep__note">{playing ? <a href={youtubeWatchUrl(e.youtube)} rel="noopener">Watch on YouTube</a> : "Playing loads the film from YouTube."}</p> : <p class="p-ep__note">Not online yet.</p>);

/**
 * A project and its episodes (#36). The project's page lists the episodes only: picture, film and
 * text, and "See more" on every one, which leads to the episode's own page with its galleries (#52).
 */
function ProjectPage({ data }: { data: PublicProject }) {
  const { project, episodes } = data;
  const [playing, setPlaying] = useState<string | null>(null);
  /** What waits behind "See more", beyond the film: "7 stills · 5 behind the scenes". */
  const more = (e: Episode) => [e.stills.length ? `${e.stills.length} ${e.stills.length === 1 ? "still" : "stills"}` : "", e.bts.length ? `${e.bts.length} behind the scenes` : ""].filter(Boolean).join(" · ");
  return (
    <main class="l-col l-col--project">
      {!project.published && <p><StateBadge kind="soon">Draft: only you can see this page</StateBadge></p>}
      {project.thumb && <img class="l-cover" src={coverUrl(project.thumb)} alt="" />}
      <h1>{project.name}</h1>
      <p class="l-by">By <b>{project.author}</b> · <span class="oc-tnum">{episodes.length} {episodes.length === 1 ? "episode" : "episodes"}</span></p>
      {project.description && <div class="l-intro p-text">{paragraphs(project.description)}</div>}
      <ol class="p-eps">
        {episodes.map((e, i) => (
          <li key={e.id} class={cx("p-ep", playing === e.id && "is-playing")}>
            <EpisodeFilm e={e} playing={playing === e.id} onPlay={() => setPlaying(e.id)} />
            <div class="p-ep__body">
              <p class="p-ep__n oc-tnum">Episode {i + 1}</p>
              <h2><a href={episodeUrl(project.id, e.id)}>{e.name}</a></h2>
              {e.description && <div class="p-text">{paragraphs(e.description)}</div>}
              <EpisodeNote e={e} playing={playing === e.id} />
              <div class="p-more"><a class="oc-btn" href={episodeUrl(project.id, e.id)}>See more<Icon name="arrow-right" /></a>{more(e) && <span class="oc-meta oc-tnum">{more(e)}</span>}</div>
            </div>
          </li>
        ))}
      </ol>
      {episodes.length === 0 && <p class="l-by">No episodes yet.</p>}
    </main>
  );
}

/**
 * One gallery of an episode as a carousel (#52): one picture in the middle, the one before and the one
 * after dimmed beside it. The arrows, a click on a neighbour and the arrow keys (with the carousel
 * focused) turn it; it goes round. Only the three pictures in view are asked for.
 */
function Carousel({ kind, pictures }: { kind: Gallery; pictures: Picture[] }) {
  const [i, setI] = useState(0);
  const n = pictures.length;
  if (!n) return null;
  const turn = (d: number) => setI((x) => (x + d + n) % n);
  const shot = pictures[i], before = pictures[(i - 1 + n) % n], after = pictures[(i + 1) % n];
  const key = (ev: KeyboardEvent) => { if (ev.key === "ArrowRight") { ev.preventDefault(); turn(1); } else if (ev.key === "ArrowLeft") { ev.preventDefault(); turn(-1); } };
  return (
    <section class={`p-car p-car--${kind}`} aria-roledescription="carousel" aria-label={GALLERY_LABEL[kind]} tabIndex={0} onKeyDown={key}>
      <h2><Icon name={GALLERY_ICON[kind]} size={16} />{GALLERY_LABEL[kind]} <span class="oc-tnum">{n}</span></h2>
      <div class="p-car__stage">
        {n > 2 && <button type="button" class="p-car__side p-car__side--before" onClick={() => turn(-1)} aria-label="The picture before" tabIndex={-1}><img src={coverUrl(before.id)} alt="" /></button>}
        <img key={shot.id} class="p-car__pic" src={coverUrl(shot.id)} width={shot.width} height={shot.height} alt={shot.caption ?? `${GALLERY_LABEL[kind]}, picture ${i + 1}`} />
        {n > 2 && <button type="button" class="p-car__side p-car__side--after" onClick={() => turn(1)} aria-label="The next picture" tabIndex={-1}><img src={coverUrl(after.id)} alt="" /></button>}
        {n > 1 && <><Button className="p-car__arrow p-car__arrow--before" icon="chevron-left" label="The picture before" onClick={() => turn(-1)} /><Button className="p-car__arrow p-car__arrow--after" icon="chevron-right" label="The next picture" onClick={() => turn(1)} /></>}
      </div>
      <p class="p-car__cap" aria-live="polite"><span>{shot.caption}</span><span class="oc-tnum oc-meta">{i + 1} of {n}</span></p>
      {n > 1 && <div class="p-car__dots" role="group" aria-label="Pictures">{pictures.map((x, k) => <button type="button" key={x.id} class={cx("p-car__dot", k === i && "is-current")} onClick={() => setI(k)} aria-label={`Picture ${k + 1}${x.caption ? `: ${x.caption}` : ""}`} aria-current={k === i ? "true" : undefined} />)}</div>}
    </section>
  );
}

/** An episode's own page (/project/<id>/<episode>, #52): its film large, its text, and the two galleries. */
function EpisodePage({ data, episode }: { data: PublicProject; episode: string }) {
  const { project, episodes } = data;
  const n = episodes.findIndex((e) => e.id === episode), e = episodes[n];
  const [playing, setPlaying] = useState(false);
  if (!e) return <main class="l-col"><h1>Not found</h1><p class="l-intro">There is no episode at this address. <a href={`/project/${project.id}`}>{project.name}</a></p></main>;
  const before = episodes[n - 1], after = episodes[n + 1];
  return (
    <main class="l-col l-col--project p-episode">
      {!project.published && <p><StateBadge kind="soon">Draft: only you can see this page</StateBadge></p>}
      <p><a class="p-back" href={`/project/${project.id}`}><Icon name="arrow-left" size={16} />{project.name}</a></p>
      <p class="p-ep__n oc-tnum">Episode {n + 1} of {episodes.length}</p>
      <h1>{e.name}</h1>
      <div class="p-episode__film"><EpisodeFilm e={e} playing={playing} onPlay={() => setPlaying(true)} /></div>
      <EpisodeNote e={e} playing={playing} />
      {e.description && <div class="l-intro p-text">{paragraphs(e.description)}</div>}
      {GALLERIES.map((g) => <Carousel key={g} kind={g} pictures={e[g]} />)}
      {(before || after) && (
        <nav class="p-next" aria-label="Episodes">
          {before ? <a href={episodeUrl(project.id, before.id)}><Icon name="arrow-left" size={16} /><span><small>Episode {n}</small>{before.name}</span></a> : <span />}
          {after && <a class="p-next__after" href={episodeUrl(project.id, after.id)}><span><small>Episode {n + 2}</small>{after.name}</span><Icon name="arrow-right" size={16} /></a>}
        </nav>
      )}
    </main>
  );
}

function Read() {
  const [, kind, id, part] = location.pathname.split("/");
  /** /list/<id>/<film>: the commentary on that film alone. /project/<id>/<episode>: that episode's own page. */
  const film = kind === "list" && part ? Number(part) : null;
  const episode = kind === "project" && part ? part : null;
  const [data, setData] = useState<PublicList | PublicArticle | PublicProject | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    api<PublicList | PublicArticle | PublicProject>("GET", `/api/${kind === "article" ? "articles" : kind === "project" ? "projects" : "lists"}/${encodeURIComponent(id ?? "")}`).then((d) => {
      setData(d);
      const entry = film !== null && "list" in d ? d.items.find((i) => i.film.id === film) : undefined;
      document.title = `${"list" in d ? (entry ? `${entry.commentary?.title || entry.film.title} · ${d.list.title}` : d.list.title) : "project" in d ? [d.episodes.find((x) => x.id === episode)?.name, d.project.name].filter(Boolean).join(" · ") : d.article.title || "Untitled"} · OpenClapper`;
    }).catch(() => setMissing(true));
  }, []);
  return (
    <div class="l-page">
      <Bar account />
      {missing && <main class="l-col"><h1>Not found</h1><p class="l-intro">There is no published {kind === "article" ? "article" : kind === "project" ? "project" : "list"} at this address.</p></main>}
      {!missing && !data && (kind === "article" ? <ArticleSkeleton /> : <ListSkeleton />)}
      {data && ("list" in data ? (film !== null ? <CommentaryPage data={data} film={film} /> : <ListPage data={data} />) : "project" in data ? (episode ? <EpisodePage data={data} episode={episode} /> : <ProjectPage data={data} />) : <ArticlePage data={data} />)}
      <Foot tmdb={kind !== "project"} />
    </div>
  );
}

render(<Read />, document.getElementById("app")!);
