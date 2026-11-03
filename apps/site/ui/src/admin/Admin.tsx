/**
 * The owner's view (apps/site/src/admin.ts), behind Cloudflare Access. Shows only what the short page
 * collects (issue #10): the notification sign-ups, confirmed or pending, and the CSV of the confirmed
 * addresses for the alpha mail. It grows with the forms; the Worker already serves the full page's data.
 */
import { Banner, Button, IconButton, Spinner, THEME_CYCLE, THEME_ICON, THEME_LABEL, useTheme } from "@openclapper/home-ui";
import { useEffect, useState } from "preact/hooks";

interface Wait { id: string; email: string; created_at: string; confirmed_at: string | null }

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, { ...init, credentials: "same-origin", headers: { accept: "application/json", ...(init.body ? { "content-type": "application/json" } : {}) } });
  // Access sends its login page when the session ran out: go through it again.
  if (res.redirected) { location.reload(); throw new Error("signed out"); }
  const body = (await res.json().catch(() => null)) as ({ error?: string } & T) | null;
  if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
  return body as T;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" }) : "");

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
    </div>
  );
}
