/**
 * The conversation about an article in review, as its author and the owner both see it
 * (apps/site/src/thread.ts). While it is open it asks for new messages every few seconds; when the
 * tab is in the background it waits.
 */
import { Button, TextArea } from "@openclapper/home-ui";
import { useEffect, useRef, useState } from "preact/hooks";

interface Message { id: string; from: "owner" | "author" | "system"; text: string; created_at: string }
const POLL_MS = 8000;
const at = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

/** `path`: the messages' address for this reader; `me`: which side of the conversation the reader is; `names`: what the two are called. */
export function Thread({ path, me, names }: { path: string; me: "owner" | "author"; names: { owner: string; author: string } }) {
  const [messages, setMessages] = useState<Message[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const count = useRef(0);
  const call = async (init?: RequestInit) => {
    const res = await fetch(path, { credentials: "same-origin", ...init, headers: { accept: "application/json", ...(init?.body ? { "content-type": "application/json" } : {}) } });
    const body = (await res.json().catch(() => null)) as { messages?: Message[]; error?: string } | null;
    if (!res.ok || !body?.messages) throw new Error(body?.error ?? `HTTP ${res.status}`);
    setMessages(body.messages);
    setError(null);
  };
  useEffect(() => {
    void call().catch((e: Error) => setError(e.message));
    const t = setInterval(() => { if (!document.hidden) void call().catch(() => null); }, POLL_MS);
    return () => clearInterval(t);
  }, [path]);
  // A new message is brought into view; reading older ones is not interrupted otherwise.
  useEffect(() => { if (messages && messages.length !== count.current) { count.current = messages.length; end.current?.scrollIntoView({ block: "nearest" }); } }, [messages]);
  const send = async (e: Event) => {
    e.preventDefault();
    if (!text.trim()) return;
    setBusy(true);
    try { await call({ method: "POST", body: JSON.stringify({ text }) }); setText(""); } catch (err) { setError((err as Error).message); } finally { setBusy(false); }
  };
  return (
    <section class="th" aria-label="Conversation about the review">
      <div class="th__list" role="log">
        {messages === null && !error && <p class="oc-meta">Loading…</p>}
        {messages?.map((m) => m.from === "system"
          ? <p class="th__step" key={m.id}>{m.text} <span class="oc-tnum">{at(m.created_at)}</span></p>
          : <div class={`th__msg ${m.from === me ? "th__msg--mine" : ""}`} key={m.id}><div class="th__who"><b>{m.from === me ? "You" : names[m.from]}</b> <span class="oc-tnum">{at(m.created_at)}</span></div><p>{m.text}</p></div>)}
        <div ref={end} />
      </div>
      {error && <p class="th__error" role="alert">{error}</p>}
      <form class="th__form" onSubmit={send}>
        <TextArea aria-label="Your message" placeholder={`Write to ${(me === "owner" ? names.author : names.owner).replace(/^The /, "the ")}`} maxLength={2000} value={text} onInput={(e) => setText(e.currentTarget.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send(e); }} />
        <Button variant="primary" type="submit" loading={busy} disabled={!text.trim()}>Send</Button>
      </form>
    </section>
  );
}
