/**
 * The author's pages, each under its own address: /me/ (what is public, with its links), /me/lists and /me/lists/<id>, /me/articles and
 * /me/articles/<id>, /me/stills, /me/notes and /me/notes/<id>, /me/projects and /me/projects/<id>, /me/account. One page (route.ts); signed out, every address shows the
 * sign-in. /me/password/<token> is where the link in an account mail leads: a password is set there, signed in or not.
 */
import "@openclapper/home-ui";
import { Banner, Button, Field, PasswordInput, Spinner, StateBadge, TextInput } from "@openclapper/home-ui";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import "../site.css";
import "./lists.css";
import { api, type ArticleSummary, coverUrl, day, type ListSummary, type User } from "./api.ts";
import { ArticleEditor } from "./ArticleEditor.tsx";
import { ListEditor } from "./ListEditor.tsx";
import { NotesEditor, NotesList } from "./Notes.tsx";
import { Overview } from "./Overview.tsx";
import { ProjectEditor, Projects } from "./Projects.tsx";
import { Bar, noteAccount } from "./parts.tsx";
import { ME, navigate, useRoute } from "./route.ts";
import { Stills } from "./Stills.tsx";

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
        <Field label="Email" required>{(id) => <TextInput id={id} type="email" autoComplete="username" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}</Field>
        <Field label="Password" required>{(id) => <PasswordInput id={id} autoComplete="current-password" required value={password} onInput={(e) => setPassword(e.currentTarget.value)} />}</Field>
        {error && <Banner tone="danger" title="Could not sign in" role="alert">{error}</Banner>}
        <Button variant="primary" type="submit" loading={busy}>Sign in</Button>
      </form>
    </main>
  );
}

/**
 * Setting a password through the link in a mail (a new account, or a new password). The link
 * works once; setting the password signs in.
 */
function SetPassword({ token, onUser }: { token: string; onUser: (u: User) => void }) {
  const [who, setWho] = useState<{ name: string; email: string } | null | undefined>(undefined);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { api<{ name: string; email: string }>("GET", `/api/auth/password-link/${encodeURIComponent(token)}`).then(setWho).catch(() => setWho(null)); }, [token]);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    try { onUser((await api<{ user: User }>("POST", `/api/auth/password-link/${encodeURIComponent(token)}`, { password })).user); navigate(ME, true); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  if (who === undefined) return <div class="status"><Spinner size={24} /></div>;
  if (who === null) return <main class="l-col l-col--narrow"><h1 class="l-h">This link does not work any more</h1><p class="l-by">It was used already, or it is older than 7 days. Ask the maintainer for a new one, or <a href={`${ME}lists`}>sign in</a> if you have set a password.</p></main>;
  return (
    <main class="l-col l-col--narrow">
      <h1 class="l-h">Set your password</h1>
      <p class="l-by">For <b>{who.name}</b> · {who.email}</p>
      <form class="l-stack" onSubmit={submit}>
        {/* The address, for the browser's password manager. */}
        <input type="email" autoComplete="username" value={who.email} readOnly hidden />
        <Field label="Password" required error={error} help="At least 10 characters.">{(id, invalid) => <PasswordInput id={id} invalid={invalid} autoComplete="new-password" required minLength={10} value={password} onInput={(e) => setPassword(e.currentTarget.value)} />}</Field>
        <Button variant="primary" type="submit" loading={busy}>Set the password and sign in</Button>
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
        <Field label="Current password" required error={errors.current}>{(id, invalid) => <PasswordInput id={id} invalid={invalid} autoComplete="current-password" required value={current} onInput={(e) => setCurrent(e.currentTarget.value)} />}</Field>
        <Field label="New password" required error={errors.next} help="At least 10 characters.">{(id, invalid) => <PasswordInput id={id} invalid={invalid} autoComplete="new-password" required value={next} onInput={(e) => setNext(e.currentTarget.value)} />}</Field>
        {errors.form && <Banner tone="danger" title="Not changed" role="alert">{errors.form}</Banner>}
        {done && <Banner tone="success" title="Password changed" role="status">Your other sessions were signed out.</Banner>}
        <Button variant="primary" type="submit">Change password</Button>
      </form>
    </main>
  );
}

const state = (published: boolean) => <StateBadge kind={published ? "ok" : "soon"}>{published ? "Public" : "Draft"}</StateBadge>;

function Lists() {
  const [lists, setLists] = useState<ListSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ lists: ListSummary[] }>("GET", "/api/me/lists").then((r) => setLists(r.lists)).catch((e: Error) => setError(e.message)); }, []);
  /** A new list starts as a draft with a placeholder title, in its editor. */
  const create = async () => {
    try { navigate(`${ME}lists/${(await api<{ id: string }>("POST", "/api/me/lists", { title: "Untitled list" })).id}`); } catch (e) { setError((e as Error).message); }
  };
  if (!lists) return error ? <Banner tone="danger" title="Could not load" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;
  return (
    <main class="l-col">
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      <div class="l-actions"><h1 class="l-h">My lists</h1><span class="l-grow" /><Button variant="primary" onClick={() => void create()}>New list</Button></div>
      <div class="l-rows">
        {lists.length === 0 && <p class="oc-meta l-results__none">No lists yet.</p>}
        {lists.map((l) => (
          <div class="l-row" key={l.id}>
            {l.cover && <img class="l-cover l-cover--row" src={coverUrl(l.cover)} alt="" loading="lazy" />}
            <div class="l-row__grow"><a class="l-row__t1" href={`${ME}lists/${l.id}`}>{l.title}</a><div class="l-row__t2 oc-tnum">{l.films} {l.films === 1 ? "film" : "films"}{l.shown < l.films && `, ${l.shown} on the public list`} · updated {day(l.updated_at)}</div></div>
            {state(l.published)}<a class="oc-btn oc-btn--sm" href={`${ME}lists/${l.id}`}>Edit</a><a class="oc-btn oc-btn--quiet oc-btn--sm" href={`/list/${l.id}`}>View</a>
          </div>
        ))}
      </div>
    </main>
  );
}

function Articles() {
  const [articles, setArticles] = useState<ArticleSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ articles: ArticleSummary[] }>("GET", "/api/me/articles").then((r) => setArticles(r.articles)).catch((e: Error) => setError(e.message)); }, []);
  const create = async () => {
    try { navigate(`${ME}articles/${(await api<{ id: string }>("POST", "/api/me/articles")).id}`); } catch (e) { setError((e as Error).message); }
  };
  if (!articles) return error ? <Banner tone="danger" title="Could not load" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;
  return (
    <main class="l-col">
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      <div class="l-actions"><h1 class="l-h">My articles</h1><span class="l-grow" /><Button variant="primary" onClick={() => void create()}>New article</Button></div>
      <div class="l-rows">
        {articles.length === 0 && <p class="oc-meta l-results__none">No articles yet.</p>}
        {articles.map((a) => (
          <div class="l-row" key={a.id}>
            <div class="l-row__grow"><a class="l-row__t1" href={`${ME}articles/${a.id}`}>{a.title || "Untitled"}</a><div class="l-row__t2 oc-tnum">{[a.films.map((f) => `${f.title}${f.year ? ` (${f.year})` : ""}`).join(", ") || "no film", `${a.stills} ${a.stills === 1 ? "still" : "stills"}`, `updated ${day(a.updated_at)}`].join(" · ")}</div></div>
            {state(a.published)}<a class="oc-btn oc-btn--sm" href={`${ME}articles/${a.id}`}>Edit</a><a class="oc-btn oc-btn--quiet oc-btn--sm" href={`/article/${a.id}`}>View</a>
          </div>
        ))}
      </div>
    </main>
  );
}

function Me() {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [page, id] = useRoute();
  useEffect(() => { api<{ user: User }>("GET", "/api/me").then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);
  // What the public pages' bar shows follows what is known here.
  useEffect(() => { if (user !== undefined) noteAccount(user?.name ?? null); }, [user]);
  const signOut = async () => { noteAccount(null); await api("POST", "/api/auth/logout").catch(() => null); setUser(null); };
  /** An address a mail leads to, with its own page whoever is signed in. */
  const mailed = page === "password" && !!id;
  const tab = (to: string, label: string) => <a class={page === to ? "is-here" : undefined} aria-current={page === to ? "page" : undefined} href={`${ME}${to}`}>{label}</a>;
  return (
    <div class="l-page">
      <Bar>{user && <><a class={!page ? "is-here" : undefined} aria-current={!page ? "page" : undefined} href={ME}>Public</a>{tab("lists", "Lists")}{tab("articles", "Articles")}{tab("stills", "Stills")}{tab("notes", "Notes")}{tab("projects", "Projects")}{tab("account", user.name)}<button type="button" class="oc-link" onClick={() => void signOut()}>Sign out</button></>}</Bar>
      {page === "password" && id && <SetPassword token={id} onUser={setUser} />}
      {!mailed && user === undefined && <div class="status"><Spinner size={24} /></div>}
      {!mailed && user === null && <SignIn onUser={setUser} />}
      {!mailed && user && (page === "lists" && id ? <ListEditor key={id} id={id} /> : page === "articles" && id ? <ArticleEditor key={id} id={id} /> : page === "articles" ? <Articles /> : page === "stills" ? <Stills /> : page === "notes" && id ? <NotesEditor key={id} id={id} /> : page === "notes" ? <NotesList /> : page === "projects" && id ? <ProjectEditor key={id} id={id} /> : page === "projects" ? <Projects /> : page === "account" ? <Account user={user} /> : page === "lists" ? <Lists /> : <Overview />)}
    </div>
  );
}

render(<Me />, document.getElementById("app")!);
