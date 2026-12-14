/**
 * The public page of a list (/list/<id>) and of an article (/article/<id>): one static page that
 * reads its data from the API (apps/site/src/pages.ts serves it under both paths).
 */
import "@openclapper/home-ui";
import { Banner, Button, Modal, Spinner } from "@openclapper/home-ui";
import { stillIds } from "@openclapper/home-vocab";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import "../site.css";
import "./lists.css";
import { api, day, type PublicArticle, type PublicList, stillUrl } from "./api.ts";
import { Bar, credit, DocView, Foot, Poster } from "./parts.tsx";

function ListPage({ data }: { data: PublicList }) {
  const { list, items, articles } = data;
  return (
    <main class="l-col">
      {!list.published && <p class="pill pill--soon">Draft: only you can see this page</p>}
      <h1>{list.title}</h1>
      <p class="l-by">A list by <b>{list.author}</b> · <span class="num">{items.length} {items.length === 1 ? "film" : "films"}</span> · updated <span class="num">{day(list.updated_at)}</span></p>
      {list.intro && <p class="l-intro">{list.intro}</p>}
      <ol class="l-films">
        {items.map(({ film, note, rating, tags, articles: about }) => (
          <li class="l-film" key={film.id}>
            <Poster film={film} />
            <div class="l-film__body">
              <h2>{film.title} {film.year && <span class="l-film__year num">{film.year}</span>}</h2>
              <p class="l-film__credit">{credit(film)}</p>
              {(rating !== null || tags.length > 0) && <p class="l-tags">{rating !== null && <span class="l-rating num" aria-label={`Rated ${rating} out of 10`}>{rating}<small>/10</small></span>}{tags.map((t) => <span class="l-tag" key={t}>{t}</span>)}</p>}
              {note && <p class="l-film__note">{note}</p>}
              {about.map((a) => <a class="l-film__more" key={a.id} href={`/article/${a.id}`}>Jump to the article{about.length > 1 && `: ${a.title}`}{a.spoilers && <span class="l-spoil"> · spoilers</span>}</a>)}
            </div>
          </li>
        ))}
      </ol>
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
      {!article.published && <p class="pill pill--soon">Draft: only you can see this page</p>}
      {films.map((f) => <div class="l-kicker" key={f.id}><Poster film={f} size="sm" /><span><b>{f.title}</b> <span class="num">{f.year}</span>{credit(f) && ` · ${credit(f)}`}</span></div>)}
      <h1>{article.title || "Untitled"}</h1>
      <p class="l-by">By <b>{article.author}</b>{article.published_at && <> · <span class="num">{day(article.published_at)}</span></>}{lists.map((l, i) => <span key={l.id}>{i === 0 ? " · on the list " : ", "}<a href={`/list/${l.id}`}>{l.title}</a></span>)}</p>
      {!aware && <Banner kind="warn" title="Spoiler alert" role="alert" action={<Button onClick={() => setAware(true)}>Show the article</Button>}>This article gives away what happens in {films.length ? films.map((f) => f.title).join(", ") : "the films it talks about"}.</Banner>}
      {aware && <DocView doc={article.body} stills={stills} onOpen={setOpen} />}
      {aware && embedded.length > 1 && (
        <section class="l-more">
          <h2>All stills in this article</h2>
          <div class="l-strip">{embedded.map((s) => <button type="button" key={s.id} onClick={() => setOpen(s.id)} aria-label={`Open the still from ${s.film_title}`}><img src={stillUrl(s.id, "thumb")} alt="" loading="lazy" style={{ aspectRatio: `${s.width} / ${s.height}` }} /></button>)}</div>
        </section>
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
      <Bar><a href="/me/">My lists</a></Bar>
      {missing && <main class="l-col"><h1>Not found</h1><p class="l-intro">There is no published {kind === "article" ? "article" : "list"} at this address.</p></main>}
      {!missing && !data && <div class="status"><Spinner size="lg" /></div>}
      {data && ("list" in data ? <ListPage data={data} /> : <ArticlePage data={data} />)}
      <Foot />
    </div>
  );
}

render(<Read />, document.getElementById("app")!);
