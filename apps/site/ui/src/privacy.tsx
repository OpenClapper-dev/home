import { LIMITS } from "@openclapper/home-vocab";
import { Banner, Button, Field, TextInput } from "@openclapper/home-ui";
import { render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { type ApiError, post } from "./api.ts";
import "./teaser.css";
import { Controls, CORE } from "./Teaser.tsx";
import { t } from "./teaser.ts";
import { useTurnstile } from "./turnstile.ts";

const CONTACT = "hello@openclapper.org";

/** Asks for the link that removes an address. The answer is the same whether the address is stored or not. */
function AskRemoval() {
  const p = t.pp;
  const [email, setEmail] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const ts = useTurnstile("remove");
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!ts.token) { setErrors({ form: t.botWait }); return; }
    setBusy(true);
    setErrors({});
    try { await post("/api/remove", { email, turnstile: ts.token }); setSent(true); } catch (err) { const a = err as ApiError; setErrors({ [a.field ?? "form"]: a.message }); } finally { setBusy(false); ts.reset(); }
  };
  if (sent) return <Banner tone="success" title={p.removeSentTitle} role="status">{p.removeSent}</Banner>;
  return (
    <>
      <p>{p.removeP}</p>
      <form class="notify" onSubmit={submit} noValidate>
        <div class="notify__row">
          <Field label={t.email} required error={errors.email}>
            {(id, invalid) => <TextInput id={id} invalid={invalid} type="email" autoComplete="email" required maxLength={LIMITS.email} value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}
          </Field>
          <Button variant="primary" type="submit" loading={busy}>{p.removeGo}</Button>
        </div>
        <div class="turnstile" ref={ts.ref} />
        {(errors.form || ts.failed) && <Banner tone="danger" title={errors.form ?? t.botFailed} role="alert">{ts.failed && !errors.form ? t.reload : undefined}</Banner>}
      </form>
    </>
  );
}

/** Where the mailed link leads: opening it removes nothing, the button does (a mail scanner opens links too). */
function ConfirmRemoval({ token }: { token: string }) {
  const p = t.pp;
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const remove = async () => {
    setBusy(true);
    try { await post(`/api/remove/${encodeURIComponent(token)}`, {}); setDone(true); setError(null); history.replaceState(null, "", location.pathname); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  if (done) return <Banner tone="success" title={p.removedTitle} role="status">{p.removed}</Banner>;
  return (
    <>
      <p>{p.removeAsk}</p>
      {error && <Banner tone="danger" title={error} role="alert" />}
      <div><Button variant="danger" loading={busy} onClick={() => void remove()}>{p.removeYes}</Button></div>
    </>
  );
}

/** The end of the page: the form, or with ?remove=<token> (the mailed link) the confirmation, scrolled to. */
function Remove() {
  const [token] = useState(() => new URLSearchParams(location.search).get("remove"));
  const at = useRef<HTMLElement>(null);
  useEffect(() => { if (token || location.hash === "#remove") at.current?.scrollIntoView(); }, []);
  return <section class="prose" id="remove" ref={at}><h2>{t.pp.removeH}</h2>{token ? <ConfirmRemoval token={token} /> : <AskRemoval />}</section>;
}

/** The site's privacy page. */
function Privacy() {
  const p = t.pp;
  document.title = `${p.title} · OpenClapper`;
  return (
    <>
      <main class="pp">
        <div class="pp__top">
          <a class="brand" href="/"><img src="/icons/favicon.svg" alt="" width="22" height="22" />OpenClapper</a>
          <Controls />
        </div>
        <article class="prose">
          <h1>{p.title}</h1>
          <p class="lede">{p.lede}</p>
          {p.sections.map((s) => <section class="prose" key={s.h}><h2>{s.h}</h2>{s.p.map((x) => <p key={x}>{x}</p>)}</section>)}
          <h2>{p.rightsH}</h2>
          <p>{p.rights1} <a href={`mailto:${CONTACT}`}>{CONTACT}</a>. {p.rights2}</p>
          <Remove />
          <p class="oc-meta">{p.responsible}</p>
        </article>
      </main>
      <footer class="foot"><span>{t.license}</span><a href={CORE} rel="noopener">GitHub</a><a href="/">{p.home}</a></footer>
    </>
  );
}

render(<Privacy />, document.getElementById("app")!);
