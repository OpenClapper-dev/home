/**
 * The owner's view (apps/site/src/admin.ts), behind Cloudflare Access. Shows only what the short page
 * collects (issue #10): the notification sign-ups, confirmed or pending, and the CSV of the confirmed
 * addresses for the alpha mail; the requests for a community account, which the owner approves or
 * turns down after getting in touch (issue #16); the articles waiting to be read before they are public; and the site's users: made by approving a request or
 * directly here, with a temporary password to pass on. It grows with the forms; the Worker already serves the full page's data.
 */
import { Banner, Button, Field, IconButton, Input, Modal, Spinner, Textarea, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import type { Doc, Film } from "@openclapper/home-vocab";
import { useEffect, useState } from "preact/hooks";
import type { StillInfo } from "../lists/api.ts";
import "../lists/lists.css";
import { DocView } from "../lists/parts.tsx";

interface Wait { id: string; email: string; created_at: string; confirmed_at: string | null }
interface Signup { id: string; email: string; username: string; motivation: string; background: "industry" | "fan"; status: "pending" | "approved" | "rejected"; created_at: string; confirmed_at: string | null; decided_at: string | null }
interface Review { id: string; title: string; body: Doc; spoilers: boolean; author: string; author_email: string; submitted_at: string; approved: boolean; published: boolean; films: Film[]; stills: Record<string, StillInfo> }
interface SiteUser { id: string; email: string; name: string; status: "active" | "blocked"; created_at: string; lists: number; articles: number }

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, credentials: "same-origin", headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } });
  // Access sends its login page when the session ran out: go through it again.
  if (res.redirected) { location.reload(); throw new Error("signed out"); }
  const body = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "");

/**
 * Requests for a community account, apart from the waiting list. A request counts once its email is
 * confirmed; approving it makes the user and shows the temporary password once, to send along with
 * the owner's own mail. Nothing is mailed from here.
 */
function Signups({ onUser }: { onUser: () => void }) {
  const [rows, setRows] = useState<Signup[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const load = () => api<{ signups: Signup[] }>("/admin/api/signups").then((r) => { setRows(r.signups); setError(null); }).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  const run = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (e) { setError((e as Error).message); } };
  const approve = (s: Signup) => run(async () => {
    if (!confirm(`Make an account for ${s.username} (${s.email})?`)) return;
    const r = await api<{ password: string }>(`/admin/api/signups/${s.id}/approve`, { method: "POST" });
    setSecret({ email: s.email, password: r.password });
    onUser();
  });
  const decide = (s: Signup, status: "rejected" | "pending") => run(() => api(`/admin/api/signups/${s.id}`, { method: "PATCH", body: JSON.stringify({ status }) }));
  const remove = (s: Signup) => run(async () => { if (confirm(`Remove the request of ${s.email}? The address can ask again.`)) await api(`/admin/api/signups/${s.id}`, { method: "DELETE" }); });
  const open = rows?.filter((s) => s.status === "pending" && s.confirmed_at).length ?? 0;
  const pill = (s: Signup) => s.status === "approved" ? <span class="pill pill--ok">approved</span> : s.status === "rejected" ? <span class="pill pill--later">rejected</span> : s.confirmed_at ? <span class="pill pill--soon">to decide</span> : <span class="pill pill--later">email unconfirmed</span>;
  return (
    <section class="sec-box">
      <div class="sec-box__head">Account requests<span class="grow" /><span class="num">{open} to decide</span></div>
      <div class="scroll">
        <table class="tbl">
          <thead><tr><th>Username</th><th>Email</th><th>Relation to film</th><th>Why</th><th>Asked</th><th>State</th><th /></tr></thead>
          <tbody>
            {rows?.length === 0 && <tr><td colSpan={7} class="meta">Nothing yet.</td></tr>}
            {rows?.map((s) => (
              <tr key={s.id}>
                <td><b>{s.username}</b></td>
                <td><a href={`mailto:${s.email}`}>{s.email}</a></td>
                <td>{s.background === "industry" ? "works in filmmaking" : "film lover"}</td>
                <td class="signup__why">{s.motivation}</td>
                <td class="num meta">{when(s.created_at)}</td>
                <td>{pill(s)}</td>
                <td class="tbl__act">
                  {s.status === "pending" && <Button size="sm" disabled={!s.confirmed_at} title={s.confirmed_at ? undefined : "The email address is not confirmed yet"} onClick={() => void approve(s)}>Approve</Button>}
                  {s.status === "pending" && <Button size="sm" kind="secondary" onClick={() => void decide(s, "rejected")}>Reject</Button>}
                  {s.status === "rejected" && <Button size="sm" kind="secondary" onClick={() => void decide(s, "pending")}>Take back</Button>}
                  <IconButton icon="delete" size="sm" label={`Remove the request of ${s.email}`} onClick={() => void remove(s)} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <Banner kind="danger" title="That did not work" role="alert">{error}</Banner>}
      {secret && <Banner kind="ok" title={`Account made for ${secret.email}`} role="status" action={<Button size="sm" kind="secondary" onClick={() => setSecret(null)}>Hide</Button>}>Temporary password, shown once: <b class="num users__secret">{secret.password}</b>. Send it with your own mail; they sign in at /me/lists and change it under their name.</Banner>}
    </section>
  );
}

/**
 * The articles their authors submitted, oldest first. Nothing is public before it was read here: the
 * one question is whether a person wrote it. Approving makes the submitted text the public one;
 * sending it back takes it out of the queue with a note for the author. The talking happens by mail.
 */
function Reviews() {
  const [rows, setRows] = useState<Review[] | null>(null);
  const [open, setOpen] = useState<Review | null>(null);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const load = () => api<{ reviews: Review[] }>("/admin/api/reviews").then((r) => { setRows(r.reviews); setError(null); }).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  const decide = async (r: Review, what: "approve" | "return") => {
    try {
      await api(`/admin/api/reviews/${r.id}/${what}`, { method: "POST", body: JSON.stringify(what === "return" ? { note } : {}) });
      setOpen(null);
      setNote("");
      await load();
    } catch (e) { setError((e as Error).message); }
  };
  return (
    <section class="sec-box">
      <div class="sec-box__head">Articles to review<span class="grow" /><span class="num">{rows?.length ?? 0} waiting</span></div>
      <div class="scroll">
        <table class="tbl">
          <thead><tr><th>Title</th><th>Author</th><th>Films</th><th>Submitted</th><th>Kind</th><th /></tr></thead>
          <tbody>
            {rows?.length === 0 && <tr><td colSpan={6} class="meta">Nothing waits.</td></tr>}
            {rows?.map((r) => (
              <tr key={r.id}>
                <td><b>{r.title}</b></td>
                <td>{r.author} · <a href={`mailto:${r.author_email}`}>{r.author_email}</a></td>
                <td>{r.films.map((f) => f.title).join(", ") || <span class="meta">none</span>}</td>
                <td class="num meta">{when(r.submitted_at)}</td>
                <td>{r.approved ? <span class="pill pill--later">change to {r.published ? "a published" : "an approved"} article</span> : <span class="pill pill--soon">new</span>}</td>
                <td class="tbl__act"><Button size="sm" onClick={() => { setOpen(r); setNote(""); }}>Read</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <Banner kind="danger" title="That did not work" role="alert">{error}</Banner>}
      <Modal open={!!open} onClose={() => setOpen(null)} title={open ? `By ${open.author}` : ""}>
        {open && (
          <div class="rv-read">
            <h1>{open.title}</h1>
            <p class="meta">{[open.films.map((f) => `${f.title}${f.year ? ` (${f.year})` : ""}`).join(", "), open.spoilers ? "spoiler alert" : "", open.approved ? "replaces the approved version" : "first version"].filter(Boolean).join(" · ")}</p>
            <DocView doc={open.body} stills={open.stills} />
            <Field label="A note for the author, when sending it back">{(id) => <Textarea id={id} class="l-short" maxLength={2000} value={note} onInput={(e) => setNote(e.currentTarget.value)} />}</Field>
            <div class="l-actions"><a href={`mailto:${open.author_email}`}>Write to {open.author}</a><span class="l-grow" /><Button kind="secondary" onClick={() => void decide(open, "return")}>Send back</Button><Button kind="approve" onClick={() => void decide(open, "approve")}>Approve and publish</Button></div>
          </div>
        )}
      </Modal>
    </section>
  );
}

/** The site's users. A temporary password is shown once, right after it was made. */
function Users({ version }: { version: number }) {
  const [users, setUsers] = useState<SiteUser[] | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const load = () => api<{ users: SiteUser[] }>("/admin/api/users").then((r) => setUsers(r.users)).catch((e: Error) => setErrors({ form: e.message }));
  // Approving a request makes a user: the list is read again then.
  useEffect(() => { void load(); }, [version]);
  const create = async (e: Event) => {
    e.preventDefault();
    setErrors({});
    const res = await fetch("/admin/api/users", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json", accept: "application/json" }, body: JSON.stringify({ email, name }) });
    const body = (await res.json().catch(() => null)) as { error?: string; field?: string; password?: string } | null;
    if (!res.ok || !body?.password) { setErrors({ [body?.field ?? "form"]: body?.error ?? `HTTP ${res.status}` }); return; }
    setSecret({ email, password: body.password });
    setEmail("");
    setName("");
    await load();
  };
  const reset = async (u: SiteUser) => {
    if (!confirm(`Give ${u.email} a new temporary password? Their sessions end.`)) return;
    try { setSecret({ email: u.email, password: (await api<{ password: string }>(`/admin/api/users/${u.id}/password`, { method: "POST" })).password }); } catch (e) { setErrors({ form: (e as Error).message }); }
  };
  const block = async (u: SiteUser) => {
    try { await api(`/admin/api/users/${u.id}`, { method: "PATCH", body: JSON.stringify({ status: u.status === "active" ? "blocked" : "active" }) }); await load(); } catch (e) { setErrors({ form: (e as Error).message }); }
  };
  return (
    <section class="sec-box">
      <div class="sec-box__head">Users<span class="grow" /><span class="num">{users?.filter((u) => u.status === "active").length ?? 0} active</span></div>
      <div class="scroll">
        <table class="tbl">
          <thead><tr><th>Email</th><th>Name</th><th>Created</th><th>Lists</th><th>Articles</th><th>Status</th><th /></tr></thead>
          <tbody>
            {users?.length === 0 && <tr><td colSpan={7} class="meta">No users yet.</td></tr>}
            {users?.map((u) => (
              <tr key={u.id}>
                <td>{u.email}</td><td>{u.name}</td><td class="num meta">{when(u.created_at)}</td><td class="num">{u.lists}</td><td class="num">{u.articles}</td>
                <td><span class={`pill ${u.status === "active" ? "pill--ok" : "pill--later"}`}>{u.status}</span></td>
                <td class="tbl__act"><Button size="sm" kind="secondary" onClick={() => void reset(u)}>Reset password</Button><Button size="sm" kind="ghost" onClick={() => void block(u)}>{u.status === "active" ? "Block" : "Unblock"}</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <form class="users__new" onSubmit={create}>
        <Field label="Email" required error={errors.email}>{(id, invalid) => <Input id={id} invalid={invalid} type="email" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}</Field>
        <Field label="Name" required error={errors.name} help="Shown as the author.">{(id, invalid) => <Input id={id} invalid={invalid} required maxLength={80} value={name} onInput={(e) => setName(e.currentTarget.value)} />}</Field>
        <Button type="submit">New user</Button>
      </form>
      {errors.form && <Banner kind="danger" title="That did not work" role="alert">{errors.form}</Banner>}
      {secret && <Banner kind="ok" title={`Temporary password for ${secret.email}`} role="status" action={<Button size="sm" kind="secondary" onClick={() => setSecret(null)}>Hide</Button>}>Shown once: <b class="num users__secret">{secret.password}</b>. Pass it on; it can be changed under Account after signing in at /me/lists.</Banner>}
    </section>
  );
}

export function Admin() {
  const [theme, setTheme] = useTheme();
  const [me, setMe] = useState("");
  const [wait, setWait] = useState<Wait[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [usersVersion, setUsersVersion] = useState(0);
  const load = () => Promise.all([
    api<{ email: string }>("/admin/api/whoami").then((r) => setMe(r.email)),
    api<{ waitlist: Wait[] }>("/admin/api/waitlist").then((r) => setWait(r.waitlist)),
  ]).then(() => setError(null)).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  const remove = async (w: Wait) => {
    if (!confirm(`Remove ${w.email} from the list?`)) return;
    try { await api(`/admin/api/waitlist/${w.id}`, { method: "DELETE" }); await load(); } catch (e) { setError((e as Error).message); }
  };

  const confirmed = wait?.filter((w) => w.confirmed_at).length ?? 0;
  return (
    <div class="admin">
      <header class="admin__head">
        <span class="top__brand"><img src="/icons/favicon.svg" alt="" width="24" height="24" />home admin</span>
        <span style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <span class="meta">{me && `${me} (Cloudflare Access) · `}<span class="num">v{__HOME_VERSION__} ({__HOME_COMMIT__})</span></span>
          <IconButton icon={THEME_ICON[theme]} label={THEME_LABEL[theme]} onClick={() => setTheme(THEME_CYCLE[theme])} />
        </span>
      </header>
      {error && <Banner kind="danger" title="Could not load" role="alert" action={<Button size="sm" kind="secondary" onClick={() => void load()}>Try again</Button>}>{error}</Banner>}
      {!error && !wait && <div class="status"><Spinner size="lg" /></div>}
      {wait && (
        <section class="sec-box">
          <div class="sec-box__head">Alpha notifications<span class="grow" /><span class="num">{confirmed} confirmed · {wait.length - confirmed} pending</span><a class="f-btn f-btn--secondary f-btn--sm" href="/admin/api/waitlist.csv" download>CSV of confirmed</a></div>
          <div class="scroll">
            <table class="tbl">
              <thead><tr><th>Email</th><th>Signed up</th><th>Confirmed</th><th /></tr></thead>
              <tbody>
                {wait.length === 0 && <tr><td colSpan={4} class="meta">Nothing yet.</td></tr>}
                {wait.map((w) => (
                  <tr key={w.id}>
                    <td>{w.email}</td>
                    <td class="num meta">{when(w.created_at)}</td>
                    <td>{w.confirmed_at ? <span class="pill pill--ok">{when(w.confirmed_at)}</span> : <span class="pill pill--later">pending</span>}</td>
                    <td class="tbl__act"><IconButton icon="delete" size="sm" label={`Remove ${w.email}`} onClick={() => void remove(w)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {wait && <Reviews />}
      {wait && <Signups onUser={() => setUsersVersion((v) => v + 1)} />}
      {wait && <Users version={usersVersion} />}
    </div>
  );
}
