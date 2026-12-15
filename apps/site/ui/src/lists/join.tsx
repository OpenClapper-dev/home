/**
 * Asking for an account (/join). The page says how it goes before it asks anything, one thing at a
 * time instead of one long page: every request is read by a person, new accounts start untrusted,
 * the platform is in English, and only then the form. The email is confirmed through a link first
 * (apps/site/src/signup.ts).
 */
import "@openclapper/home-ui";
import { Banner, Button, Chip, cx, Field, Icon, type IconName, TextArea, TextInput } from "@openclapper/home-ui";
import { BACKGROUND_LABEL, BACKGROUNDS, type Background, LIMITS, SIGNUP_LIMITS } from "@openclapper/home-vocab";
import { type ComponentChildren, render } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { type ApiError, post } from "../api.ts";
import "../site.css";
import { useTurnstile } from "../turnstile.ts";
import "./lists.css";
import { Bar, EnglishText, ReviewText } from "./parts.tsx";

type Confirmed = "yes" | "already" | "no" | null;
interface Draft { email: string; username: string; motivation: string; background: Background | null }

/** What is said before the form, in the order it is said. */
const NOTES: { key: string; icon: IconName; short: string; title: string; agree: string; body: () => ComponentChildren }[] = [
  {
    key: "person", icon: "users", short: "How it works", title: "Every account is approved by a person", agree: "Understood",
    body: () => (
      <>
        <p>There is no automatic sign-up: with AI, that is the simplest way to keep bots out, and it is all this is for.</p>
        <ol>
          <li>You fill in the form and confirm your email through the link we send.</li>
          <li>The maintainer writes to you, maybe with a question or two. It is only to see that you exist.</li>
          <li>You get your account.</li>
        </ol>
      </>
    ),
  },
  { key: "review", icon: "eye", short: "Review", title: "Your first articles are reviewed", agree: "Fine with me", body: () => <ReviewText /> },
  { key: "english", icon: "world", short: "English", title: "An English-language platform", agree: "I will write in English", body: () => <EnglishText /> },
];
const FORM = { icon: "send" as IconName, short: "Your request", title: "Ask for an account" };

/** The form itself. What is typed lives with the page, so going back a step loses nothing. */
function Form({ draft, set, onDone }: { draft: Draft; set: (d: Draft) => void; onDone: (email: string) => void }) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const ts = useTurnstile("signup");
  const submit = async (e: Event) => {
    e.preventDefault();
    if (!ts.token) { setErrors({ turnstile: "The bot check has not finished yet; give it a moment." }); return; }
    setBusy(true);
    setErrors({});
    try {
      await post("/api/signup", { ...draft, turnstile: ts.token });
      onDone(draft.email);
    } catch (err) {
      const a = err as ApiError;
      setErrors({ [a.field ?? "form"]: a.message });
    } finally {
      setBusy(false);
      ts.reset();
    }
  };
  return (
    <form class="l-stack" onSubmit={submit} noValidate>
      <Field label="Email" required error={errors.email} help="For the confirmation link, the maintainer's mail and signing in. It is not shown on the site.">
        {(id, invalid) => <TextInput id={id} invalid={invalid} type="email" autoComplete="email" required maxLength={LIMITS.email} value={draft.email} onInput={(e) => set({ ...draft, email: e.currentTarget.value })} />}
      </Field>
      <Field label="Username" required error={errors.username} help={`Shown as the author of what you publish. ${SIGNUP_LIMITS.usernameMin} to ${SIGNUP_LIMITS.usernameMax} letters, digits, dots, hyphens or underscores.`}>
        {(id, invalid) => <TextInput id={id} invalid={invalid} autoComplete="username" required maxLength={SIGNUP_LIMITS.usernameMax} value={draft.username} onInput={(e) => set({ ...draft, username: e.currentTarget.value })} />}
      </Field>
      <Field label="Your relation to film" required error={errors.background}>
        {(id) => <div class="chips" id={id} role="group" aria-label="Your relation to film">{BACKGROUNDS.map((b) => <Chip key={b} selected={draft.background === b} onToggle={() => set({ ...draft, background: b })}>{BACKGROUND_LABEL[b]}</Chip>)}</div>}
      </Field>
      <Field label="Why do you want to join?" required error={errors.motivation} help={<span class="oc-tnum">What you would like to share or to add, in your own words. {draft.motivation.length} / {SIGNUP_LIMITS.motivation}</span>}>
        {(id, invalid) => <TextArea id={id} invalid={invalid} required maxLength={SIGNUP_LIMITS.motivation} value={draft.motivation} onInput={(e) => set({ ...draft, motivation: e.currentTarget.value })} />}
      </Field>
      <div class="turnstile" ref={ts.ref} />
      {(errors.turnstile || errors.form || ts.failed) && <Banner tone="danger" title={errors.form ?? errors.turnstile ?? "The bot check could not load"} role="alert">{ts.failed && !errors.form ? "Reload the page and try again." : undefined}</Banner>}
      <div class="l-actions"><Button variant="primary" type="submit" loading={busy}>Ask for an account</Button><span class="oc-meta">Nothing reaches the maintainer until you confirm your email. <a href="/privacy">Privacy</a></span></div>
    </form>
  );
}

/** The heading of the part one has just come to takes the focus, so a keyboard and a screen reader are where the eye is. */
function useArrival(at: unknown) {
  const ref = useRef<HTMLHeadingElement>(null);
  const first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; return; } ref.current?.focus(); }, [at]);
  return ref;
}

/** One step on the screen at a time. A row of steps says where one is; a step passed can be gone back to. */
function Steps({ draft, set, onDone }: { draft: Draft; set: (d: Draft) => void; onDone: (email: string) => void }) {
  /** -1 is the start, before the first step. */
  const [at, setAt] = useState(-1);
  const [reached, setReached] = useState(-1);
  const head = useArrival(at);
  const go = (to: number) => { setAt(to); setReached(Math.max(reached, to)); };
  const all = [...NOTES.map((n) => ({ icon: n.icon, short: n.short })), FORM];
  if (at < 0) {
    return (
      <div class="j-start">
        <h1>Join the community</h1>
        <p class="l-intro">Write film lists and articles here. Three things to know first, then a short form: about two minutes.</p>
        <ul class="j-preview">{all.map((s) => <li key={s.short}><Icon name={s.icon} size={20} />{s.short}</li>)}</ul>
        <div><Button variant="primary" size="lg" iconAfter="arrow-right" onClick={() => go(0)}>Get started</Button></div>
      </div>
    );
  }
  const note = NOTES[at];
  return (
    <>
      <ol class="j-steps" aria-label="Steps">
        {all.map((s, i) => (
          <li key={s.short} class={cx(i === at && "is-here", i < at && "is-done")} aria-current={i === at ? "step" : undefined}>
            <button type="button" disabled={i > reached} onClick={() => go(i)}><span class="j-steps__n">{i < at ? <Icon name="check" size={12} /> : i + 1}</span><span class="j-steps__t">{s.short}</span></button>
          </li>
        ))}
      </ol>
      <section class="j-panel" key={at}>
        <h1 class="j-panel__h" tabIndex={-1} ref={head}>{note ? note.title : FORM.title}</h1>
        {note ? <div class="j-text">{note.body()}</div> : <Form draft={draft} set={set} onDone={onDone} />}
        <div class="l-actions j-panel__foot">
          <Button variant="quiet" icon="arrow-left" onClick={() => go(at - 1)}>Back</Button>
          <span class="l-grow" />
          {note && <Button variant="primary" iconAfter="arrow-right" onClick={() => go(at + 1)}>{note.agree}</Button>}
        </div>
      </section>
    </>
  );
}

function Join() {
  const [confirmed] = useState<Confirmed>(() => { const v = new URLSearchParams(location.search).get("confirmed"); return v === "yes" || v === "already" || v === "no" ? v : null; });
  useEffect(() => { if (confirmed) history.replaceState(null, "", location.pathname); }, []);
  const [draft, setDraft] = useState<Draft>({ email: "", username: "", motivation: "", background: null });
  const [done, setDone] = useState<string | null>(null);
  const waiting = confirmed === "yes" || confirmed === "already";
  return (
    <div class="l-page">
      <Bar site="community" />
      <main class="l-col j-col">
        {(done || waiting || confirmed === "no") && <h1>Join the community</h1>}
        {confirmed === "yes" && <Banner tone="success" title="Your email is confirmed" role="status">Your request is with the maintainer now. You will get a mail from a person; that can take a few days.</Banner>}
        {confirmed === "already" && <Banner tone="success" title="Your email was confirmed before" role="status">Your request is with the maintainer. Nothing more to do.</Banner>}
        {confirmed === "no" && <Banner tone="warning" title="That link does not work any more" role="alert">It is older than 7 days or unknown. Fill in the form again and a fresh one comes right away.</Banner>}
        {done && <Banner tone="success" title="One more step: confirm your email" role="status">We sent a link to {done}. Open it within 7 days; only then does your request reach the maintainer. No mail? Check the spam folder, then try again in ten minutes.</Banner>}
        {!done && !waiting && <Steps draft={draft} set={setDraft} onDone={setDone} />}
        <p class="l-by">Already have an account? <a href="/me/lists">Sign in</a></p>
      </main>
    </div>
  );
}

render(<Join />, document.getElementById("app")!);
