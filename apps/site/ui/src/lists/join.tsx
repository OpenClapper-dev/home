/**
 * Asking for an account (/join). The page says how it goes before it asks anything: every request
 * is read by a person, who writes back, and only then is there an account. The email is confirmed
 * through a link first (apps/site/src/signup.ts).
 */
import "@openclapper/home-ui";
import { Banner, Button, Chip, Field, TextArea, TextInput } from "@openclapper/home-ui";
import { BACKGROUND_LABEL, BACKGROUNDS, type Background, LIMITS, SIGNUP_LIMITS } from "@openclapper/home-vocab";
import { render } from "preact";
import { useEffect, useState } from "preact/hooks";
import { type ApiError, post } from "../api.ts";
import "../site.css";
import { useTurnstile } from "../turnstile.ts";
import "./lists.css";
import { Bar, EnglishNote, ReviewNote } from "./parts.tsx";

type Confirmed = "yes" | "already" | "no" | null;

function Join() {
  const [confirmed] = useState<Confirmed>(() => { const v = new URLSearchParams(location.search).get("confirmed"); return v === "yes" || v === "already" || v === "no" ? v : null; });
  useEffect(() => { if (confirmed) history.replaceState(null, "", location.pathname); }, []);
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [motivation, setMotivation] = useState("");
  const [background, setBackground] = useState<Background | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  const ts = useTurnstile("signup");
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!ts.token) { setErrors({ turnstile: "The bot check has not finished yet; give it a moment." }); return; }
    setBusy(true);
    setErrors({});
    try {
      await post("/api/signup", { email, username, motivation, background, turnstile: ts.token });
      setDone(email);
    } catch (err) {
      const a = err as ApiError;
      setErrors({ [a.field ?? "form"]: a.message });
    } finally {
      setBusy(false);
      ts.reset();
    }
  };
  const waiting = confirmed === "yes" || confirmed === "already";
  return (
    <div class="l-page">
      <Bar site="community" />
      <main class="l-col j-col">
        <h1>Join the community</h1>
        {confirmed === "yes" && <Banner tone="success" title="Your email is confirmed" role="status">Your request is with the maintainer now. You will get a mail from a person; that can take a few days.</Banner>}
        {confirmed === "already" && <Banner tone="success" title="Your email was confirmed before" role="status">Your request is with the maintainer. Nothing more to do.</Banner>}
        {confirmed === "no" && <Banner tone="warning" title="That link does not work any more" role="alert">It is older than 7 days or unknown. Fill in the form again and a fresh one comes right away.</Banner>}
        {done && <Banner tone="success" title="One more step: confirm your email" role="status">We sent a link to {done}. Open it within 7 days; only then does your request reach the maintainer. No mail? Check the spam folder, then try again in ten minutes.</Banner>}
        {!done && !waiting && (
          <>
            <div class="j-how">
              <p><b>Every account is approved by a person.</b> There is no automatic sign-up: with AI, that is the simplest way to keep bots out, and it is all this is for.</p>
              <ol>
                <li>You fill in this form and confirm your email through the link we send.</li>
                <li>The maintainer writes to you, maybe with a question or two. It is only to see that you exist.</li>
                <li>You get your account. Lists you publish yourself; articles go through a review first.</li>
              </ol>
            </div>
            <ReviewNote />
            <EnglishNote />
            <form class="l-stack" onSubmit={submit} noValidate>
              <Field label="Email" required error={errors.email} help="For the confirmation link, the maintainer's mail and signing in. It is not shown on the site.">
                {(id, invalid) => <TextInput id={id} invalid={invalid} type="email" autoComplete="email" required maxLength={LIMITS.email} value={email} onInput={(e) => setEmail(e.currentTarget.value)} />}
              </Field>
              <Field label="Username" required error={errors.username} help={`Shown as the author of what you publish. ${SIGNUP_LIMITS.usernameMin} to ${SIGNUP_LIMITS.usernameMax} letters, digits, dots, hyphens or underscores.`}>
                {(id, invalid) => <TextInput id={id} invalid={invalid} autoComplete="username" required maxLength={SIGNUP_LIMITS.usernameMax} value={username} onInput={(e) => setUsername(e.currentTarget.value)} />}
              </Field>
              <Field label="Your relation to film" required error={errors.background}>
                {(id) => <div class="chips" id={id} role="group" aria-label="Your relation to film">{BACKGROUNDS.map((b) => <Chip key={b} selected={background === b} onToggle={() => setBackground(b)}>{BACKGROUND_LABEL[b]}</Chip>)}</div>}
              </Field>
              <Field label="Why do you want to join?" required error={errors.motivation} help={<span class="oc-tnum">What you would like to share or to add, in your own words. {motivation.length} / {SIGNUP_LIMITS.motivation}</span>}>
                {(id, invalid) => <TextArea id={id} invalid={invalid} required maxLength={SIGNUP_LIMITS.motivation} value={motivation} onInput={(e) => setMotivation(e.currentTarget.value)} />}
              </Field>
              <div class="turnstile" ref={ts.ref} />
              {(errors.turnstile || errors.form || ts.failed) && <Banner tone="danger" title={errors.form ?? errors.turnstile ?? "The bot check could not load"} role="alert">{ts.failed && !errors.form ? "Reload the page and try again." : undefined}</Banner>}
              <div class="l-actions"><Button variant="primary" type="submit" loading={busy}>Ask for an account</Button><span class="oc-meta">Nothing reaches the maintainer until you confirm your email. <a href="/privacy">Privacy</a></span></div>
            </form>
          </>
        )}
        <p class="l-by">Already have an account? <a href="/me/lists">Sign in</a></p>
      </main>
    </div>
  );
}

render(<Join />, document.getElementById("app")!);
