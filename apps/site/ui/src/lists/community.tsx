/**
 * The community page: /community (the newest list large, then lists and articles), and the full sets
 * at /community/lists and /community/articles. One static page under the three addresses; it reads
 * what is published from /api/community/*.
 */
import "@openclapper/home-ui";
import { Banner, Icon } from "@openclapper/home-ui";
import { posterUrl } from "@openclapper/home-vocab";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import "../site.css";
import "./lists.css";
import { api, coverUrl, day } from "./api.ts";
import { Bar, Foot } from "./parts.tsx";
import { CommunitySkeleton } from "./Skeleton.tsx";

interface ListCard { id: string; title: string; intro: string | null; cover: string | null; updated_at: string; author: string; films: number; posters: string[] }
interface ArticleRow { id: string; title: string; spoilers: boolean; published_at: string; author: string; films: string[] }

const films = (n: number) => `${n} ${n === 1 ? "film" : "films"}`;

/** A list's picture: its cover, or without one its first posters in a row. */
function Picture({ list }: { list: ListCard }) {
  if (list.cover) return <img class="l-cover" src={coverUrl(list.cover)} alt="" loading="lazy" />;
  return <span class="c-posters" aria-hidden="true">{list.posters.map((p) => <img key={p} src={posterUrl(p, "w185")} alt="" loading="lazy" />)}</span>;
}

function Card({ list }: { list: ListCard }) {
  return (
    <a class="c-card" href={`/list/${list.id}`}>
      <Picture list={list} />
      <h3>{list.title}</h3>
      <p>by {list.author} · <span class="oc-tnum">{films(list.films)}</span></p>
    </a>
  );
}

function Row({ article }: { article: ArticleRow }) {
  return (
    <a class="c-art" href={`/article/${article.id}`}>
      <h3>{article.title}</h3>
      <p>{article.author} · <span class="oc-tnum">{day(article.published_at)}</span>{article.films.length > 0 && ` · ${article.films.join(", ")}`}{article.spoilers && <span class="l-spoil"> · spoilers</span>}</p>
    </a>
  );
}

function Community() {
  const tab = location.pathname.replace(/\/$/, "").split("/")[2] ?? "";
  const [lists, setLists] = useState<ListCard[] | null>(null);
  const [articles, setArticles] = useState<ArticleRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([
      api<{ lists: ListCard[] }>("GET", "/api/community/lists").then((r) => setLists(r.lists)),
      api<{ articles: ArticleRow[] }>("GET", "/api/community/articles").then((r) => setArticles(r.articles)),
    ]).catch((e: Error) => setError(e.message));
  }, []);
  const here = (t: string) => (tab === t ? "page" as const : undefined);
  const [lead, ...rest] = lists ?? [];
  return (
    <div class="l-page">
      <Bar site="community" />
      <main class="c-hub">
        <header>
          <h1><img src="/icons/community.svg" alt="" width="52" height="52" />Community</h1>
          <p>Film lists and articles by the people who make and watch films.</p>
        </header>
        <nav class="tabs" aria-label="Community"><a aria-current={here("")} href="/community">Latest</a><a aria-current={here("lists")} href="/community/lists">Lists</a><a aria-current={here("articles")} href="/community/articles">Articles</a></nav>
        {error && <Banner tone="danger" title="Could not load" role="alert">{error}</Banner>}
        {!error && (!lists || !articles) && <CommunitySkeleton tab={tab} />}
        {lists && articles && tab === "" && (
          <>
            {lead && (
              <a class="c-lead" href={`/list/${lead.id}`}>
                <Picture list={lead} />
                <div><span class="c-kicker">List · <span class="oc-tnum">{films(lead.films)}</span></span><h2>{lead.title}</h2>{lead.intro && <p>{lead.intro}</p>}<p class="l-by">by <b>{lead.author}</b> · updated <span class="oc-tnum">{day(lead.updated_at)}</span></p></div>
              </a>
            )}
            {rest.length > 0 && <section class="c-sec"><div class="c-sec__head"><h2>Lists</h2><a href="/community/lists">All lists<Icon name="arrow-right" /></a></div><div class="c-cards">{rest.slice(0, 3).map((l) => <Card key={l.id} list={l} />)}</div></section>}
            {articles.length > 0 && <section class="c-sec"><div class="c-sec__head"><h2>Articles</h2><a href="/community/articles">All articles<Icon name="arrow-right" /></a></div><div class="c-arts">{articles.slice(0, 6).map((a) => <Row key={a.id} article={a} />)}</div></section>}
            {lists.length === 0 && articles.length === 0 && <p class="l-intro">Nothing is published yet.</p>}
          </>
        )}
        {lists && tab === "lists" && (lists.length ? <div class="c-cards">{lists.map((l) => <Card key={l.id} list={l} />)}</div> : <p class="l-intro">No list is published yet.</p>)}
        {articles && tab === "articles" && (articles.length ? <div class="c-arts">{articles.map((a) => <Row key={a.id} article={a} />)}</div> : <p class="l-intro">No article is published yet.</p>)}
      </main>
      <Foot />
    </div>
  );
}

render(<Community />, document.getElementById("app")!);
