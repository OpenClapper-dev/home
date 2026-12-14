/**
 * The owner's view (apps/site/src/admin.ts), behind Cloudflare Access. Shows only what the short page
 * collects (issue #10): the notification sign-ups, confirmed or pending, and the CSV of the confirmed
 * addresses for the alpha mail, and the site's users (issue #16): the owner creates them here and
 * passes the temporary password on. It grows with the forms; the Worker already serves the full page's data.
 */
import { Banner, Button, Field, IconButton, Input, Spinner, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import { useEffect, useState } from "preact/hooks";

interface Wait { id: string; email: string; created_at: string; confirmed_at: string | null }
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

/** The site's users. A temporary password is shown once, right after it was made. */
function Users() {
  const [users, setUsers] = useState<SiteUser[] | null>(null);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [secret, setSecret] = useState<{ email: string; password: string } | null>(null);
  const load = () => api<{ users: SiteUser[] }>("/admin/api/users").then((r) => setUsers(r.users)).catch((e: Error) => setErrors({ form: e.message }));
  useEffect(() => { void load(); }, []);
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
      {wait && <Users />}
    </div>
  );
}
