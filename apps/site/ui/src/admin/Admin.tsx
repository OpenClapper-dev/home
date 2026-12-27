/**
 * The owner's view (apps/site/src/admin.ts), behind Cloudflare Access. Two tabs: the alpha
 * notifications, searched, filtered and paged by the Worker, 50 rows a page; and the site's users,
 * whom only the owner makes, with their password (no registration, no mail: #33, #44).
 */
import { Banner, Button, Field, Modal, Pagination, PasswordInput, SearchInput, Select, Spinner, StateBadge, TextInput, THEME_CYCLE, THEME_ICON, THEME_LABEL, Toast, useTheme } from "@openclapper/home-ui";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import "../lists/lists.css";

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, credentials: "same-origin", headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } });
  // Access sends its login page when the session ran out: go through it again.
  if (res.redirected) { location.reload(); throw new Error("signed out"); }
  const body = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "");

// ---------- One table ----------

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
      <SearchInput aria-label={`Search ${label}`} placeholder={`Search ${label}`} value={t.q} onChange={t.setQ} />
      <Select className="tbar__state" aria-label="State" options={[{ value: "", label: "Every state" }, ...Object.entries(states).map(([value, text]) => ({ value, label: text }))]} value={t.state} onChange={t.setState} />
      {children}
      <span class="grow" />
      <span class="oc-tnum oc-meta" role="status">{d ? (d.total ? `${from}–${to} of ${d.total}` : "nothing found") : ""}</span>
      <Pagination page={t.page} pageCount={d ? Math.max(1, Math.ceil(d.total / d.per)) : 1} onChange={t.setPage} />
    </div>
  );
}

function Table({ head, empty, error, loaded, children }: { head: string[]; empty: boolean; error: string | null; loaded: boolean; children: ComponentChildren }) {
  return (
    <>
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      {!loaded && !error && <div class="status"><Spinner size={24} /></div>}
      {loaded && (
        <div class="scroll">
          <table class="oc-table">
            <thead><tr>{head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {empty && <tr><td colSpan={head.length} class="oc-meta">Nothing here.</td></tr>}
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
function Done({ text, onGone }: { text: string | null; onGone: () => void }) {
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
      <Toast tone="success" onDismiss={onGone}>{text}</Toast>
    </div>
  );
}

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
        <span class="oc-tnum oc-meta">{confirmed} confirmed · {everyone - confirmed} pending</span>
        <a class="oc-btn oc-btn--sm" href="/admin/api/waitlist.csv" download>CSV of confirmed</a>
      </Toolbar>
      <Table head={["Email", "Signed up", "Confirmed", ""]} empty={t.data?.rows.length === 0} error={t.error ?? error} loaded={!!t.data}>
        {t.data?.rows.map((w) => (
          <tr key={w.id}>
            <td>{w.email}</td>
            <td class="oc-tnum oc-meta">{when(w.created_at)}</td>
            <td>{w.confirmed_at ? <StateBadge kind="ok">{when(w.confirmed_at)}</StateBadge> : <StateBadge kind="later">pending</StateBadge>}</td>
            <td class="tbl__act"><Button variant="quiet" icon="trash" size="sm" label={`Remove ${w.email}`} onClick={() => void remove(w)} /></td>
          </tr>
        ))}
      </Table>
    </section>
  );
}

/** What the Worker says about a form: the field it is about, or the form as a whole. */
async function send(path: string, body: unknown): Promise<Record<string, string> | null> {
  const res = await fetch(path, { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify(body) });
  if (res.ok) return null;
  const data = (await res.json().catch(() => null)) as { error?: string; field?: string } | null;
  return { [data?.field ?? "form"]: data?.error ?? `HTTP ${res.status}` };
}

/** A new user made by the owner: an email, the name shown as the author, and a password, which the owner passes on himself. The account works at once. */
function NewUser({ open, onClose, onMade }: { open: boolean; onClose: () => void; onMade: (note: string) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const create = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      const wrong = await send("/admin/api/users", { email, name, password });
      if (wrong) { setErrors(wrong); return; }
      onMade(`The account for ${email} is made. They sign in at /me with this email and the password you set.`);
      setEmail("");
      setName("");
      setPassword("");
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal open={open} onClose={onClose} title="New user">
      <form class="l-stack" onSubmit={create}>
        <Field label="Email" required error={errors.email} help="What they sign in with. Nothing is mailed to it.">{(id, invalid) => <TextInput id={id} invalid={invalid} type="email" autoComplete="off" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}</Field>
        <Field label="Name" required error={errors.name} help="Shown as the author of lists and articles.">{(id, invalid) => <TextInput id={id} invalid={invalid} autoComplete="off" required maxLength={80} value={name} onInput={(e) => setName(e.currentTarget.value)} />}</Field>
        <Field label="Password" required error={errors.password} help="At least 10 characters. You pass it on yourself.">{(id, invalid) => <PasswordInput id={id} invalid={invalid} autoComplete="new-password" required value={password} onInput={(e) => setPassword(e.currentTarget.value)} />}</Field>
        {errors.form && <Banner tone="danger" title="That did not work" role="alert">{errors.form}</Banner>}
        <div class="l-actions"><span class="l-grow" /><Button variant="quiet" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" loading={busy}>Make the account</Button></div>
      </form>
    </Modal>
  );
}

/** A new password for a user, set by the owner. The one before stops working and the user is signed out everywhere. */
function SetPassword({ user, onClose, onSet }: { user: User | null; onClose: () => void; onSet: (note: string) => void }) {
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setPassword(""); setErrors({}); }, [user?.id]);
  const set = async (e: Event) => {
    e.preventDefault();
    if (!user) return;
    setBusy(true);
    setErrors({});
    try {
      const wrong = await send(`/admin/api/users/${user.id}/password`, { password });
      if (wrong) { setErrors(wrong); return; }
      onSet(`${user.name} has a new password and is signed out everywhere.`);
      setPassword("");
      onClose();
    } finally { setBusy(false); }
  };
  return (
    <Modal open={!!user} onClose={onClose} title={user ? `A new password for ${user.name}` : ""}>
      <form class="l-stack" onSubmit={set}>
        <p class="oc-meta">{user?.email}: the password they have now stops working, and they are signed out everywhere.</p>
        <Field label="New password" required error={errors.password} help="At least 10 characters. You pass it on yourself.">{(id, invalid) => <PasswordInput id={id} invalid={invalid} autoComplete="new-password" required value={password} onInput={(e) => setPassword(e.currentTarget.value)} />}</Field>
        {errors.form && <Banner tone="danger" title="That did not work" role="alert">{errors.form}</Banner>}
        <div class="l-actions"><span class="l-grow" /><Button variant="quiet" onClick={onClose}>Cancel</Button><Button variant="primary" type="submit" loading={busy}>Set the password</Button></div>
      </form>
    </Modal>
  );
}

// ---------- Users ----------

interface User { id: string; email: string; name: string; created_at: string; lists: number; articles: number }

/** The site's users. The owner makes them and sets their passwords; nothing is mailed. */
function Users() {
  const [users, setUsers] = useState<User[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [making, setMaking] = useState(false);
  const [setting, setSetting] = useState<User | null>(null);
  const load = () => api<{ users: User[] }>("/admin/api/users").then((r) => { setUsers(r.users); setError(null); }).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  return (
    <section class="sec-box">
      <div class="tbar"><span class="grow" /><Button variant="primary" size="sm" onClick={() => setMaking(true)}>New user</Button></div>
      <Done text={note} onGone={() => setNote(null)} />
      <Table head={["Name", "Email", "Made", "Lists", "Articles", ""]} empty={users?.length === 0} error={error} loaded={!!users}>
        {users?.map((u) => (
          <tr key={u.id}>
            <td>{u.name}</td>
            <td>{mail(u.email)}</td>
            <td class="oc-tnum oc-meta tbl__date">{when(u.created_at)}</td>
            <td class="oc-tnum">{u.lists}</td>
            <td class="oc-tnum">{u.articles}</td>
            <td class="tbl__act"><Button size="sm" onClick={() => setSetting(u)}>Set password</Button></td>
          </tr>
        ))}
      </Table>
      <NewUser open={making} onClose={() => setMaking(false)} onMade={(said) => { setNote(said); void load(); }} />
      <SetPassword user={setting} onClose={() => setSetting(null)} onSet={setNote} />
    </section>
  );
}

// ---------- The view ----------

const TABS = ["notifications", "users"] as const;
type Tab = (typeof TABS)[number];
const TAB_LABEL: Record<Tab, string> = { notifications: "Alpha notifications", users: "Users" };
const tabOf = (): Tab => { const h = location.hash.slice(1) as Tab; return TABS.includes(h) ? h : "notifications"; };

export function Admin() {
  const [theme, setTheme] = useTheme();
  const [me, setMe] = useState("");
  const [tab, setTab] = useState<Tab>(tabOf);
  useEffect(() => {
    void api<{ email: string }>("/admin/api/whoami").then((r) => setMe(r.email)).catch(() => null);
    const moved = () => setTab(tabOf());
    addEventListener("hashchange", moved);
    return () => removeEventListener("hashchange", moved);
  }, []);
  return (
    <div class="admin">
      <header class="admin__head">
        <span class="brand"><img src="/icons/favicon.svg" alt="" width="24" height="24" />home admin</span>
        <span class="admin__who">
          <span class="oc-meta">{me && `${me} (Cloudflare Access) · `}<span class="oc-tnum">v{__HOME_VERSION__} ({__HOME_COMMIT__})</span></span>
          <Button variant="quiet" icon={THEME_ICON[theme]} label={THEME_LABEL[theme]} onClick={() => setTheme(THEME_CYCLE[theme])} />
        </span>
      </header>
      <nav class="tabs" aria-label="Tables">
        {TABS.map((t) => <a key={t} href={`#${t}`} aria-current={t === tab ? "page" : undefined}>{TAB_LABEL[t]}</a>)}
      </nav>
      {tab === "notifications" && <Notifications />}
      {tab === "users" && <Users />}
    </div>
  );
}
