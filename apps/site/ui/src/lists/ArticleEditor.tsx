/**
 * One article as its author writes it: the title, what it is related to (any films, any of the
 * author's lists, or nothing), the editor, and next to it the article as readers will see it. The
 * preview can be hidden (kept in localStorage); shown, it follows the caret: it scrolls to the block
 * that is being written, as far as that block shows in it. Saved by the button and by itself once a minute.
 * Saving makes nothing public: an article is submitted for the owner's review, and while it waits it
 * cannot be changed, only withdrawn. Once submitted, the article has a conversation with the owner
 * (Thread.tsx), which stays with it. An author the owner trusts publishes without that review: the
 * same button says "Publish".
 */
import { Banner, Button, Checkbox, Chip, Field, Modal, Spinner, StateBadge, TextInput } from "@openclapper/home-ui";
import { type Doc, type Film, LIST_LIMITS } from "@openclapper/home-vocab";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import { api, AUTOSAVE_MS, day, type EditableArticle, type ListSummary, type Still, type StillInfo } from "./api.ts";
import { Editor } from "./Editor.tsx";
import { FilmSearch } from "./FilmSearch.tsx";
import { Thread } from "./Thread.tsx";
import { ArticleState, DocView, EnglishNote, Poster, ReviewNote } from "./parts.tsx";
import { ME, navigate } from "./route.ts";

export function ArticleEditor({ id }: { id: string }) {
  const [data, setData] = useState<EditableArticle | null>(null);
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [library, setLibrary] = useState<Still[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Changes are counted, so a save knows whether more came in while it ran. */
  const version = useRef(0);
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  /** Autosave: once a minute, when something changed. The latest save is reached through a ref. */
  const auto = useRef<() => void>(() => {});
  useEffect(() => { const t = setInterval(() => auto.current(), AUTOSAVE_MS); return () => clearInterval(t); }, []);
  // Leaving the editor inside the page (another tab of it) does not unload anything: what is unsaved is saved then.
  useEffect(() => () => auto.current(), []);
  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  const [asking, setAsking] = useState(false);
  const [preview, setPreview] = useState(() => { try { return localStorage.getItem("article-preview") !== "off"; } catch { return true; } });
  const pane = useRef<HTMLElement>(null);
  const togglePreview = () => { try { localStorage.setItem("article-preview", preview ? "off" : "on"); } catch { /* no storage */ } setPreview(!preview); };
  /** The block the caret is in, by its place in the document. */
  const caretAt = useRef(0);
  /**
   * The preview to the block the caret is in; an empty block shows nothing there, so the nearest one
   * above it. `gently`: only when that block is not fully in view, so writing does not move the preview
   * with every letter.
   */
  const follow = (index: number, gently = false) => {
    caretAt.current = index;
    const box = pane.current;
    if (!box) return;
    let el: HTMLElement | null = null;
    for (let i = index; i >= 0 && !el; i--) el = box.querySelector<HTMLElement>(`[data-b="${i}"]`);
    const frame = box.getBoundingClientRect(), at = el?.getBoundingClientRect();
    if (gently && at && at.top >= frame.top && at.bottom <= frame.bottom) return;
    const top = at ? at.top - frame.top + box.scrollTop : 0;
    box.scrollTo({ top: Math.max(0, top - box.clientHeight / 3), behavior: "smooth" });
  };
  // After the text changed, the block being written may have grown out of view, or only now shows at all.
  useEffect(() => { if (data) follow(caretAt.current, true); }, [data?.article.body]);
  useEffect(() => {
    Promise.all([
      api<EditableArticle>("GET", `/api/me/articles/${id}`).then(setData),
      api<{ lists: ListSummary[] }>("GET", "/api/me/lists").then((r) => setLists(r.lists)),
      api<{ stills: Still[] }>("GET", "/api/me/stills").then((r) => setLibrary(r.stills)),
    ]).catch((e: Error) => setError(e.message));
  }, [id]);
  if (!data) return error ? <Banner tone="danger" title="Could not load the article" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;

  const { article, films } = data;
  const change = (next: Partial<EditableArticle>) => { version.current++; setData({ ...data, ...next }); setDirty(true); };
  /** What the Worker says about where the article stands, taken over without touching the text in the editor. */
  const stand = (saved: EditableArticle) => setData((d) => d && { ...d, article: { ...d.article, approved: saved.article.approved, published: saved.article.published, review: saved.article.review, submitted_at: saved.article.submitted_at, approved_at: saved.article.approved_at, trusted: saved.article.trusted, changed: saved.article.changed, returned: saved.article.returned, thread: saved.article.thread, unread: saved.article.unread, updated_at: saved.article.updated_at } });
  const save = async (published = article.published): Promise<boolean> => {
    setBusy(true);
    const sent = version.current;
    try {
      const saved = await api<EditableArticle>("PUT", `/api/me/articles/${id}`, { title: article.title, body: article.body, published, spoilers: article.spoilers, films: films.map((f) => f.id), lists: data.lists });
      // The editor keeps its own text, and what was typed while the save ran stays; only what the save decided comes back.
      stand(saved);
      setDirty(version.current !== sent);
      setSavedAt(new Date());
      setError(null);
      return true;
    } catch (e) { const a = e as ApiError; setError(a.message); return false; } finally { setBusy(false); }
  };
  auto.current = () => { if (dirty && !busy) void save(); };
  /** What is written is saved first, then handed to the owner. */
  const submit = async () => {
    setAsking(false);
    if (dirty && !(await save())) return;
    try { stand(await api<EditableArticle>("POST", `/api/me/articles/${id}/submit`)); setError(null); } catch (e) { setError((e as Error).message); }
  };
  const withdraw = async () => { try { stand(await api<EditableArticle>("POST", `/api/me/articles/${id}/withdraw`)); setError(null); } catch (e) { setError((e as Error).message); } };
  const locked = article.review;
  const remove = async () => {
    if (!confirm("Delete this article? Its stills stay in the library.")) return;
    try { await api("DELETE", `/api/me/articles/${id}`); navigate(`${ME}articles`); } catch (e) { setError((e as Error).message); }
  };
  // The stills of the related films come first in the picker.
  const related = new Set(films.map((f) => f.id));
  const ordered = [...library.filter((s) => related.has(s.film_id)), ...library.filter((s) => !related.has(s.film_id))];
  const stills: Record<string, StillInfo> = Object.fromEntries(library.map((s) => [s.id, s]));

  return (
    <main class={`l-wide ${preview ? "l-wide--xl" : "l-wide--one"}`}>
      <div class="l-actions">
        <a href={`${ME}articles`}>My articles</a><span class="l-grow" />
        <span class="oc-meta oc-tnum" role="status">{dirty ? "Unsaved changes" : savedAt ? `Saved ${savedAt.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}` : "Saved"}</span>
        <Button variant="quiet" aria-pressed={preview} onClick={togglePreview}>{preview ? "Hide preview" : "Show preview"}</Button>
        <ArticleState a={article} dirty={dirty} />
        <a class="oc-btn oc-btn--quiet" href={`/article/${id}`} target="_blank" rel="noopener">View</a>
        {article.approved && !locked && <Button variant="quiet" disabled={busy} onClick={() => void save(!article.published)}>{article.published ? "Take offline" : "Put back online"}</Button>}
        {locked
          ? <Button onClick={() => void withdraw()}>Withdraw from review</Button>
          : <Button disabled={busy || !(dirty || article.changed)} title={dirty || article.changed ? undefined : article.trusted ? "This version is public already" : "This version is approved already"} onClick={() => (article.trusted ? void submit() : setAsking(true))}>{article.trusted ? (article.approved ? "Publish the changes" : "Publish") : "Submit for review"}</Button>}
        <Button variant="primary" loading={busy} disabled={!dirty} onClick={() => void save()}>Save</Button>
      </div>
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      {locked && <Banner tone="info" title="Waiting for review" role="status">{article.published ? "The version that is public stays public until this one is approved. " : "The article is not public yet. "}It cannot be changed while it waits; withdraw it to keep writing. You can talk with the maintainer below in the meantime.</Banner>}
      {!locked && article.returned && <Banner tone="warning" title="Back from review" role="status">The maintainer sent the article back to you: see the conversation below, change what you want, and submit it again.</Banner>}
      {article.trusted && !article.approved && <Banner tone="info" title="Your account is trusted" role="status">Your articles are public as soon as you publish them: the maintainer does not read them first.</Banner>}
      {article.approved_at && !locked && <p class="oc-meta l-approved">{article.thread ? "Approved" : "Published"} on <span class="oc-tnum">{day(article.approved_at)}</span>{article.published ? "" : " · offline now"}{article.changed || dirty ? ` · the changes since then are not ${article.trusted ? "published" : "reviewed"} yet` : ""}</p>}
      {article.thread && (
        <details class="th-box" open={locked || article.returned || article.unread}>
          <summary>Conversation with the maintainer{article.unread && <StateBadge kind="soon">New message</StateBadge>}<span class="l-grow" />{article.approved_at && !locked && !article.returned && <span class="oc-meta">approved on <span class="oc-tnum">{day(article.approved_at)}</span></span>}</summary>
          <Thread key={id} path={`/api/me/articles/${id}/messages`} me="author" names={{ owner: "The maintainer", author: "You" }} />
        </details>
      )}
      {!locked && article.published && (dirty || article.changed) && <Banner tone="info" title={article.trusted ? "Readers still see the published version" : "Readers still see the approved version"} role="status">{article.trusted ? "Your changes are saved here and go public when you publish them." : "Your changes are saved here and go public once you submit them and they are approved."}</Banner>}
      <Modal open={asking} onClose={() => setAsking(false)} title="Submit for review">
        <ReviewNote />
        <EnglishNote />
        <p class="oc-meta">While the article waits you cannot change it, but you can withdraw it at any time.{article.published && " What is public now stays public until the new version is approved."}</p>
        <div class="l-actions"><span class="l-grow" /><Button variant="quiet" onClick={() => setAsking(false)}>Not yet</Button><Button variant="primary" onClick={() => void submit()}>Submit for review</Button></div>
      </Modal>
      <Field label="Title" required>{(fid) => <TextInput id={fid} size="lg" maxLength={LIST_LIMITS.title} disabled={locked} value={article.title} onInput={(e) => change({ article: { ...article, title: e.currentTarget.value } })} />}</Field>
      <Checkbox checked={article.spoilers} disabled={locked} onChange={(spoilers) => change({ article: { ...article, spoilers } })}>Spoiler alert: readers see a warning first and the article only after they confirm</Checkbox>
      <div class="l-relate">
        <section class="l-panel">
          <h3>Related films <span class="oc-meta">· optional, any number</span></h3>
          {films.map((f: Film) => <div class="l-row" key={f.id}><Poster film={f} size="sm" /><div class="l-row__grow"><div class="l-row__t1">{f.title}</div><div class="l-row__t2 oc-tnum">{[f.year, f.directors.join(", ")].filter(Boolean).join(" · ")}</div></div><Button variant="quiet" size="sm" onClick={() => change({ films: films.filter((x) => x.id !== f.id) })}>Remove</Button></div>)}
          <FilmSearch label="Relate a film" taken={films.map((f) => f.id)} onPick={(film) => change({ films: [...films, film] })} />
        </section>
        <section class="l-panel">
          <h3>Related lists <span class="oc-meta">· optional, any number</span></h3>
          {lists.length === 0 && <p class="oc-meta">You have no lists yet.</p>}
          <div class="chips">{lists.map((l) => <Chip key={l.id} selected={data.lists.includes(l.id)} onToggle={() => change({ lists: data.lists.includes(l.id) ? data.lists.filter((x) => x !== l.id) : [...data.lists, l.id] })}>{l.title}</Chip>)}</div>
          <p class="oc-meta">A list shows this article under each of its films that the article is related to. Related to a list but to none of its films, it is linked once for the whole list.</p>
        </section>
      </div>
      <div class={preview ? "l-edit" : "l-edit l-edit--one"}>
        {/* While the article waits for review its text is fixed: the editor takes no input. */}
        <div class={locked ? "l-locked" : undefined} inert={locked}><Editor key={id} initial={article.body} library={ordered} onChange={(body: Doc) => change({ article: { ...article, body } })} onActive={follow} /></div>
        {preview && (
          <section class="l-preview" aria-label="Preview" ref={pane}>
            <h1>{article.title || "Untitled"}</h1>
            <DocView doc={article.body} stills={stills} />
          </section>
        )}
      </div>
      <EnglishNote />
      <p class="oc-meta"><button type="button" class="oc-link" onClick={() => void remove()}>Delete this article</button></p>
    </main>
  );
}
