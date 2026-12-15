/**
 * The author's pages, each under its own address: /me/lists and /me/lists/<id>, /me/articles and
 * /me/articles/<id>, /me/stills, /me/account. One page (route.ts); signed out, every address shows the
 * sign-in. /me/password/<token> is where the link in an account mail leads: a password is set there, signed in or not; /me/delete/<token> likewise is where the account's deletion is confirmed.
 */
import "@openclapper/home-ui";
import { Banner, Button, Field, PasswordInput, Spinner, StateBadge, TextInput } from "@openclapper/home-ui";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import "../site.css";
import { useTurnstile } from "../turnstile.ts";
import "./lists.css";
import { api, type ArticleSummary, coverUrl, day, type ListSummary, type User } from "./api.ts";
import { ArticleEditor } from "./ArticleEditor.tsx";
import { ListEditor } from "./ListEditor.tsx";
import { ArticleState, Bar, noteAccount } from "./parts.tsx";
import { ME, navigate, useRoute } from "./route.ts";
import { Stills } from "./Stills.tsx";

/**
 * "I forgot my password": the address, the bot check, and a mail with a link to set a new one. The
 * answer is the same whether the address has an account or not.
 */
function Forgot({ onBack }: { onBack: () => void }) {
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const ts = useTurnstile("forgot");
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!ts.token) { setError("The bot check has not finished yet; give it a moment."); return; }
    setBusy(true);
    try { await api("POST", "/api/auth/forgot", { email, turnstile: ts.token }); setDone(true); setError(null); } catch (err) { setError((err as Error).message); } finally { setBusy(false); ts.reset(); }
  };
  return (
    <main class="l-col l-col--narrow">
      <h1 class="l-h">Forgot your password?</h1>
      {done
        ? <Banner tone="success" title="Look into your mail" role="status">If {email} has an account here, a mail with a link to set a new password is on its way. The link works once, for 7 days. No mail? Check the spam folder, then try again in ten minutes.</Banner>
        : (
          <form class="l-stack" onSubmit={submit}>
            <p class="l-by">Give the email address of your account and we mail you a link to set a new password.</p>
            <Field label="Email" required>{(id) => <TextInput id={id} type="email" autoComplete="username" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}</Field>
            <div class="turnstile" ref={ts.ref} />
            {(error || ts.failed) && <Banner tone="danger" title={error ?? "The bot check could not load"} role="alert">{ts.failed && !error ? "Reload the page and try again." : undefined}</Banner>}
            <Button variant="primary" type="submit" loading={busy}>Mail me the link</Button>
          </form>
        )}
      <p class="oc-meta"><button type="button" class="oc-link" onClick={onBack}>Back to the sign-in</button></p>
    </main>
  );
}

function SignIn({ onUser }: { onUser: (u: User) => void }) {
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    try { onUser((await api<{ user: User }>("POST", "/api/auth/login", { email, password })).user); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  if (forgot) return <Forgot onBack={() => setForgot(false)} />;
  return (
    <main class="l-col l-col--narrow">
      <h1 class="l-h">Sign in</h1>
      <form class="l-stack" onSubmit={submit}>
        <Field label="Email" required>{(id) => <TextInput id={id} type="email" autoComplete="username" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}</Field>
        <Field label="Password" required>{(id) => <PasswordInput id={id} autoComplete="current-password" required value={password} onInput={(e) => setPassword(e.currentTarget.value)} />}</Field>
        {error && <Banner tone="danger" title="Could not sign in" role="alert">{error}</Banner>}
        <Button variant="primary" type="submit" loading={busy}>Sign in</Button>
        <p class="oc-meta"><button type="button" class="oc-link" onClick={() => setForgot(true)}>Forgot your password?</button></p>
        <p class="oc-meta">No account yet? <a href="/join">Ask for one</a>: every account is approved by a person.</p>
      </form>
    </main>
  );
}

/**
 * Setting a password through the link in a mail (a new account, or a forgotten password). The link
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
    try { onUser((await api<{ user: User }>("POST", `/api/auth/password-link/${encodeURIComponent(token)}`, { password })).user); navigate(`${ME}lists`, true); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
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
      <DeleteAccount user={user} />
    </main>
  );
}

/** Asks for the link that deletes the account. The password now and the mail after it: a browser left signed in is not enough. */
function DeleteAccount({ user }: { user: User }) {
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try { await api("POST", "/api/me/delete", { password }); setSent(true); setPassword(""); } catch (err) { const a = err as ApiError; setErrors({ [a.field ?? "form"]: a.message }); } finally { setBusy(false); }
  };
  return (
    <section class="l-stack l-delete">
      <h2>Delete your account</h2>
      <p>This deletes your account and everything in it for good: your lists, articles and stills, public ones too. Your username is free again. We mail you a link to confirm; nothing is deleted before that.</p>
      <p class="oc-meta">The alpha notification is separate: <a href="/privacy#remove">remove your address there</a>.</p>
      {sent
        ? <Banner tone="success" title="Check your mail" role="status">A link to confirm is on its way to {user.email}. It works for 24 hours.</Banner>
        : (
          <form class="l-stack" onSubmit={submit}>
            <Field label="Your password" required error={errors.password}>{(id, invalid) => <PasswordInput id={id} invalid={invalid} autoComplete="current-password" required value={password} onInput={(e) => setPassword(e.currentTarget.value)} />}</Field>
            {errors.form && <Banner tone="danger" title={errors.form} role="alert" />}
            <Button type="submit" variant="danger" loading={busy}>Mail me the link</Button>
          </form>
        )}
    </section>
  );
}

/** Where the mailed link leads, signed in or not: opening it deletes nothing, the button does (a mail scanner opens links too). */
function ConfirmDelete({ token, onGone }: { token: string; onGone: () => void }) {
  const [who, setWho] = useState<{ name: string; email: string } | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const [gone, setGone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const path = `/api/auth/delete-link/${encodeURIComponent(token)}`;
  useEffect(() => { api<{ name: string; email: string }>("GET", path).then(setWho).catch(() => setWho(null)); }, [token]);
  const remove = async () => {
    setBusy(true);
    try { await api("POST", path); setGone(true); onGone(); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  if (gone) return <main class="l-col l-col--narrow"><h1 class="l-h">Your account is deleted</h1><p class="l-by">So are your lists, articles and stills. Thank you for having been here. <a href="/community">To the community</a></p></main>;
  if (who === undefined) return <div class="status"><Spinner size={24} /></div>;
  if (who === null) return <main class="l-col l-col--narrow"><h1 class="l-h">This link does not work any more</h1><p class="l-by">It was used already, replaced by a newer one, or it is older than 24 hours. You can ask for a new one on your <a href={`${ME}account`}>Account page</a>.</p></main>;
  return (
    <main class="l-col l-col--narrow">
      <h1 class="l-h">Delete your account?</h1>
      <p class="l-by"><b>{who.name}</b> · {who.email}</p>
      <p>Your account, lists, articles and stills are deleted for good, public ones too. This cannot be undone.</p>
      {error && <Banner tone="danger" title={error} role="alert" />}
      <div class="l-actions"><Button variant="danger" loading={busy} onClick={() => void remove()}>Delete my account</Button><a href={`${ME}lists`}>Keep it</a></div>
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
            <div class="l-row__grow"><a class="l-row__t1" href={`${ME}lists/${l.id}`}>{l.title}</a><div class="l-row__t2 oc-tnum">{l.films} {l.films === 1 ? "film" : "films"}{l.shown < l.films && `, ${l.shown} on the public list`} · {l.articles} {l.articles === 1 ? "article" : "articles"} · updated {day(l.updated_at)}</div></div>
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
      <p class="oc-meta">An article is public once the maintainer has read it: write it, then submit it for review from its editor.</p>
      <div class="l-rows">
        {articles.length === 0 && <p class="oc-meta l-results__none">No articles yet.</p>}
        {articles.map((a) => (
          <div class="l-row" key={a.id}>
            <div class="l-row__grow"><a class="l-row__t1" href={`${ME}articles/${a.id}`}>{a.title || "Untitled"}</a><div class="l-row__t2 oc-tnum">{[a.films.map((f) => `${f.title}${f.year ? ` (${f.year})` : ""}`).join(", ") || "no film", `${a.stills} ${a.stills === 1 ? "still" : "stills"}`, `on ${a.lists} ${a.lists === 1 ? "list" : "lists"}`, `updated ${day(a.updated_at)}`].join(" · ")}</div></div>
            <ArticleState a={a} /><a class="oc-btn oc-btn--sm" href={`${ME}articles/${a.id}`}>Edit</a><a class="oc-btn oc-btn--quiet oc-btn--sm" href={`/article/${a.id}`}>View</a>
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
  // /me/ itself is the lists.
  useEffect(() => { if (!page) navigate(`${ME}lists`, true); }, [page]);
  const signOut = async () => { noteAccount(null); await api("POST", "/api/auth/logout").catch(() => null); setUser(null); };
  /** An address a mail leads to, with its own page whoever is signed in. */
  const mailed = (page === "password" || page === "delete") && !!id;
  const tab = (to: string, label: string) => <a class={page === to ? "is-here" : undefined} aria-current={page === to ? "page" : undefined} href={`${ME}${to}`}>{label}</a>;
  return (
    <div class="l-page">
      <Bar>{user && <><a href="/community">Community</a>{tab("lists", "Lists")}{tab("articles", "Articles")}{tab("stills", "Stills")}{tab("account", user.name)}<button type="button" class="oc-link" onClick={() => void signOut()}>Sign out</button></>}</Bar>
      {page === "password" && id && <SetPassword token={id} onUser={setUser} />}
      {page === "delete" && id && <ConfirmDelete token={id} onGone={() => setUser(null)} />}
      {!mailed && user === undefined && <div class="status"><Spinner size={24} /></div>}
      {!mailed && user === null && <SignIn onUser={setUser} />}
      {!mailed && user && (page === "lists" && id ? <ListEditor key={id} id={id} /> : page === "articles" && id ? <ArticleEditor key={id} id={id} /> : page === "articles" ? <Articles /> : page === "stills" ? <Stills /> : page === "account" ? <Account user={user} /> : <Lists />)}
    </div>
  );
}

render(<Me />, document.getElementById("app")!);
