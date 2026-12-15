/**
 * The owner's view (apps/site/src/admin.ts, signup.ts, overview.ts, articles.ts), behind Cloudflare
 * Access. One tab per table: the alpha notifications, the accounts (requests for one and users, in
 * one list), every article and every list. Each table is searched, filtered and paged by the Worker,
 * 50 rows a page, so the view holds whatever the site grows to; nothing leaves a table when it is
 * decided, it only changes its state.
 */
import { Banner, Button, Field, Icon, IconButton, Input, Modal, Spinner, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import type { Doc, Film } from "@openclapper/home-vocab";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { StillInfo } from "../lists/api.ts";
import "../lists/lists.css";
import { DocView } from "../lists/parts.tsx";
import { Thread } from "../lists/Thread.tsx";

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, credentials: "same-origin", headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } });
  // Access sends its login page when the session ran out: go through it again.
  if (res.redirected) { location.reload(); throw new Error("signed out"); }
  const body = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}
const post = <T,>(path: string, body: unknown = {}) => api<T>(path, { method: "POST", body: JSON.stringify(body) });
const patch = <T,>(path: string, body: unknown) => api<T>(path, { method: "PATCH", body: JSON.stringify(body) });

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "");

// ---------- One table, as every tab uses it ----------

interface Page<T> { rows: T[]; total: number; page: number; per: number }
interface TableState<T> { data: (Page<T> & Record<string, unknown>) | null; error: string | null; reload: () => Promise<void>; q: string; setQ: (q: string) => void; state: string; setState: (s: string) => void; page: number; setPage: (p: number) => void }

/**
 * A table's rows as the Worker pages them: the search (held back a moment while typing), the state
 * filter and the page go into the request; an older answer never replaces a newer one.
 */
function useTable<T>(path: string, rowsOf: (body: Record<string, unknown>) => T[] = (b) => b.rows as T[]): TableState<T> {
  const [q, setQ] = useState("");
  const [asked, setAsked] = useState("");
  const [state, setState] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<TableState<T>["data"]>(null);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  useEffect(() => { const t = setTimeout(() => { setAsked(q.trim()); setPage(1); }, 250); return () => clearTimeout(t); }, [q]);
  const load = async () => {
    const mine = ++turn.current;
    try {
      const body = await api<Record<string, unknown>>(`${path}?${new URLSearchParams({ q: asked, state, page: String(page) })}`);
      if (mine === turn.current) { setData({ ...body, rows: rowsOf(body), total: body.total as number, page: body.page as number, per: body.per as number }); setError(null); }
    } catch (e) { if (mine === turn.current) setError((e as Error).message); }
  };
  useEffect(() => { void load(); }, [asked, state, page]);
  return { data, error, reload: load, q, setQ, state, setState: (s) => { setState(s); setPage(1); }, page, setPage };
}

/** Search, the state filter, the count and the pages, above a table. */
function Toolbar<T>({ t, states, label, children }: { t: TableState<T>; states: Record<string, string>; label: string; children?: ComponentChildren }) {
  const d = t.data;
  const from = d && d.total ? (d.page - 1) * d.per + 1 : 0, to = d ? Math.min(d.total, d.page * d.per) : 0;
  return (
    <div class="tbar">
      <Input type="search" aria-label={`Search ${label}`} placeholder={`Search ${label}`} value={t.q} onInput={(e) => t.setQ(e.currentTarget.value)} />
      <select class="l-select tbar__state" aria-label="State" value={t.state} onChange={(e) => t.setState(e.currentTarget.value)}>
        <option value="">Every state</option>
        {Object.entries(states).map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
      {children}
      <span class="grow" />
      <span class="num meta" role="status">{d ? (d.total ? `${from}–${to} of ${d.total}` : "nothing found") : ""}</span>
      <Button size="sm" kind="secondary" disabled={!d || d.page <= 1} onClick={() => t.setPage(t.page - 1)}>Previous</Button>
      <Button size="sm" kind="secondary" disabled={!d || to >= d.total} onClick={() => t.setPage(t.page + 1)}>Next</Button>
    </div>
  );
}

function Table({ head, empty, error, loaded, children }: { head: string[]; empty: boolean; error: string | null; loaded: boolean; children: ComponentChildren }) {
  return (
    <>
      {error && <Banner kind="danger" title="That did not work" role="alert">{error}</Banner>}
      {!loaded && !error && <div class="status"><Spinner size="lg" /></div>}
      {loaded && (
        <div class="scroll">
          <table class="tbl">
            <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {empty && <tr><td colSpan={head.length} class="meta">Nothing here.</td></tr>}
              {children}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

/**
 * A short word that something was done. It comes up at the bottom of the window, goes by itself after
 * a few seconds, and is shown as a popover so it is above an open dialog too.
 */
function Toast({ text, onGone }: { text: string | null; onGone: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!text) return;
    try { ref.current?.showPopover?.(); } catch { /* shown in place where popovers are not known */ }
    const t = setTimeout(onGone, 6000);
    return () => clearTimeout(t);
  }, [text]);
  if (!text) return null;
  return (
    <div ref={ref} class="toasts" popover="manual">
      <div class="f-toast f-toast--ok" role="status"><Icon name="check-circle" /><span class="f-toast__text">{text}</span><IconButton icon="close" size="sm" label="Dismiss" onClick={onGone} /></div>
    </div>
  );
}

const Pill = ({ kind, children }: { kind: "ok" | "soon" | "later" | "accent"; children: ComponentChildren }) => <span class={`pill pill--${kind}`}>{children}</span>;
const mail = (address: string) => <a href={`mailto:${address}`}>{address}</a>;

// ---------- Alpha notifications ----------

interface Wait { id: string; email: string; created_at: string; confirmed_at: string | null }

function Notifications() {
  const t = useTable<Wait>("/admin/api/waitlist", (b) => b.waitlist as Wait[]);
  const [error, setError] = useState<string | null>(null);
  const remove = async (w: Wait) => {
    if (!confirm(`Remove ${w.email} from the list?`)) return;
    try { await api(`/admin/api/waitlist/${w.id}`, { method: "DELETE" }); await t.reload(); } catch (e) { setError((e as Error).message); }
  };
  const confirmed = (t.data?.confirmed as number | undefined) ?? 0, everyone = (t.data?.everyone as number | undefined) ?? 0;
  return (
    <section class="sec-box">
      <Toolbar t={t} label="by email" states={{ confirmed: "Confirmed", pending: "Pending" }}>
        <span class="num meta">{confirmed} confirmed · {everyone - confirmed} pending</span>
        <a class="f-btn f-btn--secondary f-btn--sm" href="/admin/api/waitlist.csv" download>CSV of confirmed</a>
      </Toolbar>
      <Table head={["Email", "Signed up", "Confirmed", ""]} empty={t.data?.rows.length === 0} error={t.error ?? error} loaded={!!t.data}>
        {t.data?.rows.map((w) => (
          <tr key={w.id}>
            <td>{w.email}</td>
            <td class="num meta">{when(w.created_at)}</td>
            <td>{w.confirmed_at ? <Pill kind="ok">{when(w.confirmed_at)}</Pill> : <Pill kind="later">pending</Pill>}</td>
            <td class="tbl__act"><IconButton icon="delete" size="sm" label={`Remove ${w.email}`} onClick={() => void remove(w)} /></td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// ---------- Accounts: requests and users in one list ----------

type AccountState = "unconfirmed" | "decide" | "rejected" | "invited" | "active" | "blocked";
interface Account { user_id: string | null; signup_id: string | null; username: string; email: string; background: "industry" | "fan" | null; motivation: string | null; origin: "request" | "internal"; trusted: boolean; at: string; state: AccountState; lists: number; articles: number }
const ACCOUNT_STATES: Record<AccountState, string> = { decide: "To decide", unconfirmed: "Email unconfirmed", invited: "Invited, no password yet", active: "Active", rejected: "Rejected", blocked: "Blocked" };
const ACCOUNT_PILL: Record<AccountState, "ok" | "soon" | "later"> = { decide: "soon", unconfirmed: "later", invited: "soon", active: "ok", rejected: "later", blocked: "later" };

/** A new user made by the owner: an email and the name shown as the author. The mail with the link to set a password goes out at once. */
function NewUser({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (note: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const create = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const res = await fetch("/admin/api/users", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ email, name }) });
      const body = (await res.json().catch(() => null)) as { error?: string; field?: string; mailed?: boolean } | null;
      if (!res.ok) { setErrors({ [body?.field ?? "form"]: body?.error ?? `HTTP ${res.status}` }); return; }
      onMade(body?.mailed ? `The account for ${email} is made, and the mail with the link to set a password is on its way.` : `The account for ${email} is made, but the mail could not be sent. Use "Send link" on its row.`);
      setEmail("");
      setName("");
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New user">
      <form class="l-stack" onSubmit={create}>
        <Field label="Email" required error={errors.email} help="The account mail goes here, with a link to set a password.">{(id, invalid) => <Input id={id} invalid={invalid} type="email" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}</Field>
        <Field label="Name" required error={errors.name} help="Shown as the author of lists and articles.">{(id, invalid) => <Input id={id} invalid={invalid} required maxLength={80} value={name} onInput={(e) => setName(e.currentTarget.value)} />}</Field>
        {errors.form && <Banner kind="danger" title="That did not work" role="alert">{errors.form}</Banner>}
        <div class="l-actions"><span class="l-grow" /><Button kind="ghost" onClick={onClose}>Cancel</Button><Button type="submit" loading={busy}>Make the account and send the mail</Button></div>
      </form>
    </Modal>
  );
}

const relation = (a: Account) => (a.background === "industry" ? "works in filmmaking" : a.background === "fan" ? "film lover" : null);
/** Where an account came from: a request through the sign-up page, or the owner made it. */
const origin = (a: Account) => (a.origin === "internal" ? "internal" : "sign-up");

interface Action { label: string; hint?: string; run: () => void; disabled?: boolean; danger?: boolean }

/**
 * Requests for an account and users, in one list. A row shows the short of it; a click on it opens
 * the whole (what the person wrote, in full), and the three dots hold what can be done: approve or
 * reject a request, send the link to set a password, trust, block.
 */
function Accounts({ onChange }: { onChange: () => void }) {
  const t = useTable<Account>("/admin/api/accounts");
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  /** The row whose dialog is open, by its key, so the dialog shows the row as the table has it now. */
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [menu, setMenu] = useState<{ key: string; x: number; y: number } | null>(null);
  const pop = useRef<HTMLDivElement>(null);
  const keyOf = (a: Account) => a.signup_id ?? a.user_id!;
  const run = async (fn: () => Promise<string | void>) => {
    try { const said = await fn(); setError(null); if (said) setNote(said); await t.reload(); onChange(); } catch (e) { setError((e as Error).message); }
  };
  // The menu closes on a press outside it, on Escape, and when the page moves under it.
  useEffect(() => {
    if (!menu) return;
    const away = (e: Event) => { if (!pop.current?.contains(e.target as Node)) setMenu(null); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setMenu(null); };
    const moved = () => setMenu(null);
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    addEventListener("scroll", moved, { passive: true, capture: true });
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); removeEventListener("scroll", moved, { capture: true }); };
  }, [menu]);

  /** What can be done with an account in its state; the menu and the dialog offer the same. */
  const actionsOf = (a: Account): Action[] => {
    const user = `/admin/api/users/${a.user_id}`, request = `/admin/api/signups/${a.signup_id}`;
    const out: Action[] = [];
    if (a.state === "decide" || a.state === "unconfirmed") {
      out.push({ label: "Approve", hint: a.state === "unconfirmed" ? "The email address is not confirmed yet" : "Makes the account and mails that it is approved, with the link to set a password", disabled: a.state === "unconfirmed", run: () => void run(async () => {
        if (!confirm(`Approve ${a.username} (${a.email})? They get a mail that the account is approved, with the link to set a password.`)) return;
        const r = await post<{ mailed: boolean }>(`${request}/approve`);
        return r.mailed ? `${a.username} is approved, and the mail is on its way.` : `${a.username} is approved, but the mail could not be sent. Send the link again from the row's menu.`;
      }) });
      out.push({ label: "Reject", hint: "The username is free again; it can be taken back", run: () => void run(() => patch(request, { status: "rejected" }).then(() => undefined)) });
    }
    if (a.state === "rejected") out.push({ label: "Take the rejection back", run: () => void run(() => patch(request, { status: "pending" }).then(() => undefined)) });
    if (a.state === "invited") out.push({ label: "Send the invitation again", hint: "Mails the link to set a first password", run: () => void run(async () => { await post(`${user}/password`); return `The link to set a password was mailed to ${a.email} again.`; }) });
    if (a.state === "active") out.push({ label: "Send a password reset link", hint: "Mails a link to set a new password; the current one works until then", run: () => void run(async () => { await post(`${user}/password`); return `A link to set a new password was mailed to ${a.email}.`; }) });
    if (a.user_id && a.state !== "blocked") out.push(a.trusted
      ? { label: "Take the trust back", hint: "Articles go through review again; what is public stays", run: () => void run(() => patch(user, { trusted: false }).then(() => undefined)) }
      : { label: "Mark as trusted", hint: "This author's articles are public without a review", run: () => void run(async () => { if (!confirm(`Trust ${a.username}? Their articles will be public as soon as they publish them, without your review.`)) return; await patch(user, { trusted: true }); return `${a.username} is trusted: their articles need no review any more.`; }) });
    if (a.user_id) out.push({ label: a.state === "blocked" ? "Unblock" : "Block", hint: a.state === "blocked" ? undefined : "Signs the user out and refuses the sign-in; lists and articles stay", danger: a.state !== "blocked", run: () => void run(() => patch(user, { status: a.state === "blocked" ? "active" : "blocked" }).then(() => undefined)) });
    if (a.signup_id && !a.user_id) out.push({ label: "Remove the request", hint: "The address can ask again", danger: true, run: () => void run(async () => { if (confirm(`Remove the request of ${a.email}?`)) { await api(request, { method: "DELETE" }); setOpenKey(null); } }) });
    return out;
  };
  const rows = t.data?.rows ?? [];
  const open = rows.find((a) => keyOf(a) === openKey) ?? null;
  const menuOf = menu ? rows.find((a) => keyOf(a) === menu.key) ?? null : null;
  const state = (a: Account) => <><Pill kind={ACCOUNT_PILL[a.state]}>{ACCOUNT_STATES[a.state].toLowerCase()}</Pill>{a.trusted && <>{" "}<Pill kind="accent">trusted</Pill></>}</>;
  return (
    <section class="sec-box">
      <Toolbar t={t} label="by name, email or text" states={ACCOUNT_STATES}><Button size="sm" onClick={() => setMaking(true)}>New user</Button></Toolbar>
      <Toast text={note} onGone={() => setNote(null)} />
      <Table head={["Username", "Email", "Relation", "Why", "From", "Date", "State", "Lists", "Articles", ""]} empty={rows.length === 0} error={t.error ?? error} loaded={!!t.data}>
        {rows.map((a) => (
          <tr key={keyOf(a)} class="tbl__row" onClick={() => setOpenKey(keyOf(a))}>
            <td><button type="button" class="tbl__open" onClick={() => setOpenKey(keyOf(a))}>{a.username}</button></td>
            <td>{a.email}</td>
            <td>{relation(a) ?? <span class="meta">not asked</span>}</td>
            <td><span class="tbl__clip">{a.motivation ?? <span class="meta">not asked</span>}</span></td>
            <td>{origin(a)}</td>
            <td class="num meta tbl__date">{when(a.at)}</td>
            <td class="tbl__state">{state(a)}</td>
            <td class="num">{a.user_id ? a.lists : ""}</td>
            <td class="num">{a.user_id ? a.articles : ""}</td>
            <td class="tbl__act" onClick={(e) => e.stopPropagation()}>
              <button type="button" class="f-btn f-btn--ghost f-btn--sm f-btn--icon tbl__more" aria-label={`Actions for ${a.username}`} aria-haspopup="menu" aria-expanded={menu?.key === keyOf(a)}
                onClick={(e) => { const box = e.currentTarget.getBoundingClientRect(); setMenu(menu?.key === keyOf(a) ? null : { key: keyOf(a), x: Math.max(8, box.right - 280), y: Math.min(box.bottom + 4, innerHeight - 260) }); }}>⋯</button>
            </td>
          </tr>
        ))}
      </Table>
      {menu && menuOf && (
        <div ref={pop} class="amenu" role="menu" aria-label={`Actions for ${menuOf.username}`} style={{ left: `${menu.x}px`, top: `${menu.y}px` }}>
          {actionsOf(menuOf).map((x) => <button type="button" role="menuitem" key={x.label} class={x.danger ? "amenu__item amenu__item--danger" : "amenu__item"} disabled={x.disabled} title={x.hint} onClick={() => { setMenu(null); x.run(); }}>{x.label}</button>)}
        </div>
      )}
      <Modal open={!!open} onClose={() => setOpenKey(null)} title={open?.username ?? ""}>
        {open && (
          <div class="acct">
            <dl class="acct__facts">
              <dt>Email</dt><dd>{mail(open.email)}</dd>
              <dt>State</dt><dd>{state(open)}</dd>
              <dt>From</dt><dd>{origin(open) === "internal" ? "internal: you made this account" : "the sign-up page"} · <span class="num">{when(open.at)}</span></dd>
              <dt>Relation to film</dt><dd>{relation(open) ?? <span class="meta">not asked</span>}</dd>
              {open.user_id && <><dt>On the site</dt><dd class="num">{open.lists} {open.lists === 1 ? "list" : "lists"} · {open.articles} {open.articles === 1 ? "article" : "articles"}</dd></>}
            </dl>
            <h3>Why they want to join</h3>
            <p class="acct__why">{open.motivation ?? <span class="meta">Not asked: you made this account.</span>}</p>
            <div class="acct__actions">{actionsOf(open).map((x) => <Button key={x.label} size="sm" kind={x.label === "Approve" ? "primary" : x.danger ? "ghost" : "secondary"} disabled={x.disabled} title={x.hint} onClick={x.run}>{x.label}</Button>)}</div>
          </div>
        )}
      </Modal>
      <NewUser open={making} onClose={() => setMaking(false)} onMade={(said) => { setNote(said); void t.reload(); }} />
    </section>
  );
}

// ---------- Articles ----------

type ArticleStanding = "review" | "returned" | "public" | "offline" | "draft";
interface ArticleRow { id: string; title: string; state: ArticleStanding; approved: boolean; unread: boolean; submitted_at: string | null; published_at: string | null; updated_at: string; author: string; author_email: string; films: string[] }
interface Reading { id: string; title: string; body: Doc; spoilers: boolean; author: string; author_email: string; review: boolean; returned: boolean; approved: boolean; published: boolean; films: Film[]; stills: Record<string, StillInfo> }
const ARTICLE_STATES: Record<ArticleStanding, string> = { review: "To review", returned: "Sent back, with the author", public: "Public", offline: "Offline", draft: "Draft" };
const ARTICLE_PILL: Record<ArticleStanding, "ok" | "soon" | "later"> = { review: "soon", returned: "later", public: "ok", offline: "later", draft: "later" };

/**
 * Every article. What waits for review is on top, and is decided here: nothing is public before it
 * was read, the one question being whether a person wrote it. Approving makes the submitted text the
 * public one; sending it back returns it to its author to change and submit again. Next to the text
 * is the conversation with the author, which stays open as long as it takes. A draft that was never
 * submitted shows by its title only.
 */
function Articles({ onChange }: { onChange: () => void }) {
  const t = useTable<ArticleRow>("/admin/api/articles");
  const [open, setOpen] = useState<Reading | null>(null);
  const [error, setError] = useState<string | null>(null);
  const read = async (r: ArticleRow) => { try { setOpen(await api<Reading>(`/admin/api/articles/${r.id}`)); setError(null); } catch (e) { setError((e as Error).message); } };
  const decide = async (what: "approve" | "return") => {
    if (!open) return;
    try { await post(`/admin/api/reviews/${open.id}/${what}`); setOpen(null); await t.reload(); onChange(); } catch (e) { setError((e as Error).message); }
  };
  return (
    <section class="sec-box">
      <Toolbar t={t} label="by title or author" states={ARTICLE_STATES} />
      <Table head={["Title", "Author", "Films", "State", "Changed", ""]} empty={t.data?.rows.length === 0} error={t.error ?? error} loaded={!!t.data}>
        {t.data?.rows.map((r) => (
          <tr key={r.id}>
            <td><b>{r.title || "Untitled"}</b></td>
            <td>{r.author} · {mail(r.author_email)}</td>
            <td>{r.films.join(", ") || <span class="meta">none</span>}</td>
            <td>{r.unread && <><Pill kind="soon">new message</Pill>{" "}</>}<Pill kind={ARTICLE_PILL[r.state]}>{r.state === "review" ? (r.approved ? "to review: a change" : "to review: new") : ARTICLE_STATES[r.state].toLowerCase()}</Pill></td>
            <td class="num meta">{r.state === "review" ? `submitted ${when(r.submitted_at)}` : when(r.updated_at)}</td>
            <td class="tbl__act">
              {(r.state === "review" || r.state === "returned" || r.approved) && <Button size="sm" kind={r.state === "review" || r.unread ? "primary" : "secondary"} onClick={() => void read(r)}>Read</Button>}
              {r.state === "public" && <a class="f-btn f-btn--ghost f-btn--sm" href={`/article/${r.id}`} target="_blank" rel="noopener">Page</a>}
            </td>
          </tr>
        ))}
      </Table>
      <Modal open={!!open} onClose={() => { setOpen(null); void t.reload(); onChange(); }} title={open ? `By ${open.author}` : ""}>
        {open && (
          <div class="rv-read">
            <h1>{open.title}</h1>
            <p class="meta">{[open.films.map((f) => `${f.title}${f.year ? ` (${f.year})` : ""}`).join(", "), open.spoilers ? "spoiler alert" : "", open.review ? (open.approved ? "waits for review: replaces the approved version" : "waits for review: first version") : open.returned ? "sent back: with its author, as they left it" : open.published ? "the approved version, public" : "the approved version, offline"].filter(Boolean).join(" · ")}</p>
            <DocView doc={open.body} stills={open.stills} src={(id, part) => `/admin/api/media/stills/${id}/${part}`} />
            <h2 class="rv-read__talk">Conversation with {open.author}</h2>
            <Thread key={open.id} path={`/admin/api/reviews/${open.id}/messages`} me="owner" names={{ owner: "The maintainer", author: open.author }} />
            <div class="l-actions">
              <a href={`mailto:${open.author_email}`}>Mail {open.author}</a><span class="l-grow" />
              {open.review && <span class="meta">It stays in review while you talk.</span>}
              {open.review && <Button kind="secondary" title="Back to the author, to change it and submit it again" onClick={() => void decide("return")}>Send back</Button>}
              {open.review && <Button kind="approve" onClick={() => void decide("approve")}>Approve and publish</Button>}
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}

// ---------- Lists ----------

interface ListRow { id: string; title: string; state: "public" | "draft"; updated_at: string; author: string; author_email: string; films: number; articles: number }

/** Every list. Lists are not reviewed; this is the overview of what is there. */
function Lists() {
  const t = useTable<ListRow>("/admin/api/lists");
  return (
    <section class="sec-box">
      <Toolbar t={t} label="by title or author" states={{ public: "Public", draft: "Draft" }} />
      <Table head={["Title", "Author", "Films", "Articles", "State", "Changed", ""]} empty={t.data?.rows.length === 0} error={t.error} loaded={!!t.data}>
        {t.data?.rows.map((r) => (
          <tr key={r.id}>
            <td><b>{r.title}</b></td>
            <td>{r.author} · {mail(r.author_email)}</td>
            <td class="num">{r.films}</td>
            <td class="num">{r.articles}</td>
            <td><Pill kind={r.state === "public" ? "ok" : "later"}>{r.state}</Pill></td>
            <td class="num meta">{when(r.updated_at)}</td>
            <td class="tbl__act">{r.state === "public" && <a class="f-btn f-btn--ghost f-btn--sm" href={`/list/${r.id}`} target="_blank" rel="noopener">Page</a>}</td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

// ---------- The view ----------

const TABS = ["notifications", "accounts", "articles", "lists"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { notifications: "Alpha notifications", accounts: "Accounts", articles: "Articles", lists: "Lists" };
const tabOf = (): Tab => { const h = location.hash.slice(1) as Tab; return TABS.includes(h) ? h : "notifications"; };

export function Admin() {
  const [theme, setTheme] = useTheme();
  const [me, setMe] = useState("");
  const [tab, setTab] = useState<Tab>(tabOf);
  /** What waits for the owner, shown on the tabs. */
  const [waits, setWaits] = useState({ decide: 0, review: 0, messages: 0 });
  const count = () => { void api<{ decide: number; review: number; messages: number }>("/admin/api/overview").then(setWaits).catch(() => null); };
  useEffect(() => {
    void api<{ email: string }>("/admin/api/whoami").then((r) => setMe(r.email)).catch(() => null);
    count();
    const moved = () => setTab(tabOf());
    addEventListener("hashchange", moved);
    return () => removeEventListener("hashchange", moved);
  }, []);
  // Articles: what waits to be read, and conversations with an answer not seen yet.
  const mark: Partial<Record<Tab, number>> = { accounts: waits.decide, articles: waits.review + waits.messages };
  return (
    <div class="admin">
      <header class="admin__head">
        <span class="top__brand"><img src="/icons/favicon.svg" alt="" width="24" height="24" />home admin</span>
        <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span class="meta">{me && `${me} (Cloudflare Access) · `}<span class="num">v{__HOME_VERSION__} ({__HOME_COMMIT__})</span></span>
          <IconButton icon={THEME_ICON[theme]} label={THEME_LABEL[theme]} onClick={() => setTheme(THEME_CYCLE[theme])} />
        </span>
      </header>
      <nav class="admin__tabs" aria-label="Tables">
        {TABS.map((t) => <a key={t} href={`#${t}`} class={t === tab ? "is-here" : undefined} aria-current={t === tab ? "page" : undefined}>{TAB_LABEL[t]}{!!mark[t] && <span class="admin__mark num" title="Waiting for you">{mark[t]}</span>}</a>)}
      </nav>
      {tab === "notifications" && <Notifications />}
      {tab === "accounts" && <Accounts onChange={count} />}
      {tab === "articles" && <Articles onChange={count} />}
      {tab === "lists" && <Lists />}
    </div>
  );
}
