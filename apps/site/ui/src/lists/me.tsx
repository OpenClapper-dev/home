/**
 * The author's pages (/me/): sign in, my lists and articles, the two editors, the stills library,
 * the password. One page, the place in it kept in the hash (#/list/<id>, #/article/<id>, #/stills, #/account).
 */
import "@openclapper/home-ui";
import { Banner, Button, Field, Input, Spinner } from "@openclapper/home-ui";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import "../site.css";
import "./lists.css";
import { api, type ArticleSummary, coverUrl, day, type ListSummary, type User } from "./api.ts";
import { ArticleEditor } from "./ArticleEditor.tsx";
import { ListEditor } from "./ListEditor.tsx";
import { Bar } from "./parts.tsx";
import { Stills } from "./Stills.tsx";

function useHash(): string[] {
  const [hash, setHash] = useState(location.hash);
  useEffect(() => { const on = () => setHash(location.hash); addEventListener("hashchange", on); return () => removeEventListener("hashchange", on); }, []);
  return hash.replace(/^#\/?/, "").split("/");
}

function SignIn({ onUser }: { onUser: (u: User) => void }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    try { onUser((await api<{ user: User }>("POST", "/api/auth/login", { email, password })).user); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <main class="l-col l-col--narrow">
      <h1 class="l-h">Sign in</h1>
      <form class="l-stack" onSubmit={submit}>
        <Field label="Email" required>{(id) => <Input id={id} type="email" autoComplete="username" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}</Field>
        <Field label="Password" required>{(id) => <Input id={id} type="password" autoComplete="current-password" required value={password} onInput={(e) => setPassword(e.currentTarget.value)} />}</Field>
        {error && <Banner kind="danger" title="Could not sign in" role="alert">{error}</Banner>}
        <Button type="submit" loading={busy}>Sign in</Button>
        <p class="meta">There is no sign-up: accounts are made by the site's owner.</p>
      </form>
    </main>
  );
}

function Account({ user }: { user: User }) {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [done, setDone] = useState(false);
  const submit = async (e: Event) => {
    e.preventDefault();
    setErrors({});
    try { await api("POST", "/api/auth/password", { current, next }); setDone(true); setCurrent(""); setNext(""); } catch (err) { const a = err as ApiError; setErrors({ [a.field ?? "form"]: a.message }); }
  };
  return (
    <main class="l-col l-col--narrow">
      <h1 class="l-h">Account</h1>
      <p class="l-by">{user.name} · {user.email}</p>
      <form class="l-stack" onSubmit={submit}>
        <Field label="Current password" required error={errors.current}>{(id, invalid) => <Input id={id} invalid={invalid} type="password" autoComplete="current-password" required value={current} onInput={(e) => setCurrent(e.currentTarget.value)} />}</Field>
        <Field label="New password" required error={errors.next} help="At least 10 characters.">{(id, invalid) => <Input id={id} invalid={invalid} type="password" autoComplete="new-password" required value={next} onInput={(e) => setNext(e.currentTarget.value)} />}</Field>
        {errors.form && <Banner kind="danger" title="Not changed" role="alert">{errors.form}</Banner>}
        {done && <Banner kind="ok" title="Password changed" role="status">Your other sessions were signed out.</Banner>}
        <Button type="submit">Change password</Button>
      </form>
    </main>
  );
}

function Home() {
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [articles, setArticles] = useState<ArticleSummary[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    Promise.all([api<{ lists: ListSummary[] }>("GET", "/api/me/lists").then((r) => setLists(r.lists)), api<{ articles: ArticleSummary[] }>("GET", "/api/me/articles").then((r) => setArticles(r.articles))]).catch((e: Error) => setError(e.message));
  }, []);
  /** A new list starts as a draft with a placeholder title, in its editor. */
  const newList = async () => {
    try { location.hash = `#/list/${(await api<{ id: string }>("POST", "/api/me/lists", { title: "Untitled list" })).id}`; } catch (e) { setError((e as Error).message); }
  };
  const newArticle = async () => {
    try { location.hash = `#/article/${(await api<{ id: string }>("POST", "/api/me/articles")).id}`; } catch (e) { setError((e as Error).message); }
  };
  if (!lists) return error ? <Banner kind="danger" title="Could not load" role="alert">{error}</Banner> : <div class="status"><Spinner size="lg" /></div>;
  const state = (published: boolean) => <span class={`pill ${published ? "pill--ok" : "pill--soon"}`}>{published ? "Public" : "Draft"}</span>;
  return (
    <main class="l-col">
      {error && <Banner kind="danger" title="That did not work" role="alert">{error}</Banner>}
      <div class="l-actions"><h1 class="l-h">My lists</h1><span class="l-grow" /><Button onClick={() => void newList()}>New list</Button></div>
      <div class="l-rows">
        {lists.length === 0 && <p class="meta l-results__none">No lists yet.</p>}
        {lists.map((l) => (
          <div class="l-row" key={l.id}>
            {l.cover && <img class="l-cover l-cover--row" src={coverUrl(l.cover)} alt="" loading="lazy" />}
            <div class="l-row__grow"><a class="l-row__t1" href={`#/list/${l.id}`}>{l.title}</a><div class="l-row__t2 num">{l.films} {l.films === 1 ? "film" : "films"} · {l.articles} {l.articles === 1 ? "article" : "articles"} · updated {day(l.updated_at)}</div></div>
            {state(l.published)}<a class="f-btn f-btn--secondary f-btn--sm" href={`#/list/${l.id}`}>Edit</a><a class="f-btn f-btn--ghost f-btn--sm" href={`/list/${l.id}`}>View</a>
          </div>
        ))}
      </div>
      <div class="l-actions l-actions--next"><h1 class="l-h">My articles</h1><span class="l-grow" /><Button onClick={() => void newArticle()}>New article</Button></div>
      <div class="l-rows">
        {articles.length === 0 && <p class="meta l-results__none">No articles yet.</p>}
        {articles.map((a) => (
          <div class="l-row" key={a.id}>
            <div class="l-row__grow"><a class="l-row__t1" href={`#/article/${a.id}`}>{a.title || "Untitled"}</a><div class="l-row__t2 num">{[a.films.map((f) => `${f.title}${f.year ? ` (${f.year})` : ""}`).join(", ") || "no film", `${a.stills} ${a.stills === 1 ? "still" : "stills"}`, `on ${a.lists} ${a.lists === 1 ? "list" : "lists"}`, `updated ${day(a.updated_at)}`].join(" · ")}</div></div>
            {state(a.published)}<a class="f-btn f-btn--secondary f-btn--sm" href={`#/article/${a.id}`}>Edit</a><a class="f-btn f-btn--ghost f-btn--sm" href={`/article/${a.id}`}>View</a>
          </div>
        ))}
      </div>
    </main>
  );
}

function Me() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [page, id] = useHash();
  useEffect(() => { api<{ user: User }>("GET", "/api/me").then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);
  const signOut = async () => { await api("POST", "/api/auth/logout").catch(() => null); setUser(null); };
  const here = (p: string) => (page === p || (p === "" && (page === "list" || page === "article")) ? "is-here" : undefined);
  return (
    <div class="l-page">
      <Bar>{user && <><a class={here("")} href="#/">Lists and articles</a><a class={here("stills")} href="#/stills">Stills</a><a class={here("account")} href="#/account">{user.name}</a><button type="button" class="f-linkbtn" onClick={() => void signOut()}>Sign out</button></>}</Bar>
      {user === undefined && <div class="status"><Spinner size="lg" /></div>}
      {user === null && <SignIn onUser={setUser} />}
      {user && (page === "list" && id ? <ListEditor key={id} id={id} /> : page === "article" && id ? <ArticleEditor key={id} id={id} /> : page === "stills" ? <Stills /> : page === "account" ? <Account user={user} /> : <Home />)}
    </div>
  );
}

render(<Me />, document.getElementById("app")!);
