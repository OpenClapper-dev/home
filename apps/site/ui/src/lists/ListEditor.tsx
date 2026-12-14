/** One list as its author edits it: title, introduction, the films in order with an optional note, a rating and free tags. Saved whole. */
import { Banner, Button, Field, Input, Spinner, Textarea } from "@openclapper/home-ui";
import { type Film, LIST_LIMITS, RATING_MAX } from "@openclapper/home-vocab";
import { useEffect, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import { api, type EditableList, type Item } from "./api.ts";
import { FilmSearch } from "./FilmSearch.tsx";
import { Poster } from "./parts.tsx";

/** Tags are typed into one field; Enter or a comma adds what was typed. */
function Tags({ tags, onChange, label }: { tags: string[]; onChange: (t: string[]) => void; label: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const t = text.trim().replace(/^#+/, "");
    if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase()) && tags.length < LIST_LIMITS.tags) onChange([...tags, t]);
    setText("");
  };
  return (
    <div class="l-tags l-tags--edit">
      {tags.map((t) => <span class="l-tag" key={t}>{t}<button type="button" aria-label={`Remove the tag ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}>×</button></span>)}
      <input class="l-tags__in" aria-label={label} placeholder="Add a tag" maxLength={LIST_LIMITS.tag} value={text} onInput={(e) => setText(e.currentTarget.value)} onBlur={add}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !text && tags.length) onChange(tags.slice(0, -1)); }} />
    </div>
  );
}

export function ListEditor({ id }: { id: string }) {
  const [data, setData] = useState<EditableList | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<EditableList>("GET", `/api/me/lists/${id}`).then(setData).catch((e: Error) => setError(e.message)); }, [id]);
  if (!data) return error ? <Banner kind="danger" title="Could not load the list" role="alert">{error}</Banner> : <div class="status"><Spinner size="lg" /></div>;

  const { list, items } = data;
  const change = (next: Partial<EditableList["list"]>, nextItems: Item[] = items) => { setData({ list: { ...list, ...next }, items: nextItems }); setDirty(true); };
  const item = (i: number, next: Partial<Item>) => change({}, items.map((it, k) => (k === i ? { ...it, ...next } : it)));
  const move = (i: number, step: -1 | 1) => { const next = [...items]; [next[i], next[i + step]] = [next[i + step], next[i]]; change({}, next); };
  const save = async (published = list.published) => {
    setBusy(true);
    try {
      setData(await api<EditableList>("PUT", `/api/me/lists/${id}`, { title: list.title, intro: list.intro, published, items: items.map((it) => ({ film_id: it.film.id, note: it.note, rating: it.rating, tags: it.tags })) }));
      setDirty(false);
      setError(null);
    } catch (e) { const a = e as ApiError; setError(a.field ? `${a.message} (${a.field})` : a.message); } finally { setBusy(false); }
  };
  const remove = async () => {
    if (!confirm(`Delete the list "${list.title}"? Its articles stay.`)) return;
    try { await api("DELETE", `/api/me/lists/${id}`); location.hash = "#/"; } catch (e) { setError((e as Error).message); }
  };

  return (
    <main class="l-wide">
      <div class="l-actions">
        <a href="#/">My lists</a><span class="l-grow" />
        <span class="meta">{dirty ? "Unsaved changes" : "Saved"}</span>
        <span class={`pill ${list.published ? "pill--ok" : "pill--soon"}`}>{list.published ? "Public" : "Draft"}</span>
        <a class="f-btn f-btn--ghost" href={`/list/${id}`} target="_blank" rel="noopener">View</a>
        <Button kind="secondary" disabled={busy} onClick={() => void save(!list.published)}>{list.published ? "Unpublish" : "Publish"}</Button>
        <Button loading={busy} disabled={!dirty} onClick={() => void save()}>Save</Button>
      </div>
      {error && <Banner kind="danger" title="Not saved" role="alert">{error}</Banner>}
      <div class="l-two">
        <div class="l-stack">
          <Field label="Title" required>{(fid) => <Input id={fid} size="lg" maxLength={LIST_LIMITS.title} value={list.title} onInput={(e) => change({ title: e.currentTarget.value })} />}</Field>
          <Field label="Introduction">{(fid) => <Textarea id={fid} class="l-short" maxLength={LIST_LIMITS.intro} value={list.intro ?? ""} onInput={(e) => change({ intro: e.currentTarget.value })} />}</Field>
          <div class="l-rows">
            {items.length === 0 && <p class="meta l-results__none">No films yet. Search on the right and add the first one.</p>}
            {items.map((it, i) => (
              <div class="l-row l-row--top" key={it.film.id}>
                <div class="l-order"><Button kind="ghost" size="sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label={`Move ${it.film.title} up`}>↑</Button><span class="num meta">{i + 1}</span><Button kind="ghost" size="sm" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label={`Move ${it.film.title} down`}>↓</Button></div>
                <Poster film={it.film} size="sm" />
                <div class="l-row__grow l-stack l-stack--tight">
                  <div class="l-row__t1">{it.film.title} <span class="meta num">{[it.film.year, it.film.directors.join(", ")].filter(Boolean).join(" · ")}</span></div>
                  <div class="l-rate">
                    <label class="meta" for={`r${it.film.id}`}>My rating</label>
                    <select id={`r${it.film.id}`} class="l-select num" value={it.rating ?? ""} onChange={(e) => item(i, { rating: e.currentTarget.value ? Number(e.currentTarget.value) : null })}>
                      <option value="">none</option>
                      {Array.from({ length: RATING_MAX }, (_, k) => RATING_MAX - k).map((n) => <option key={n} value={n}>{n} / {RATING_MAX}</option>)}
                    </select>
                    <Tags tags={it.tags} onChange={(tags) => item(i, { tags })} label={`Tags for ${it.film.title}`} />
                  </div>
                  <Textarea class="l-note" aria-label={`Note for ${it.film.title}`} placeholder="A note for this list (optional)" maxLength={LIST_LIMITS.note} value={it.note ?? ""} onInput={(e) => item(i, { note: e.currentTarget.value })} />
                </div>
                <Button kind="ghost" size="sm" onClick={() => change({}, items.filter((_, k) => k !== i))}>Remove</Button>
              </div>
            ))}
          </div>
          <p class="meta">An article shows under a film here once it is related to both this list and that film; that is set in the article. <button type="button" class="f-linkbtn" onClick={() => void remove()}>Delete this list</button></p>
        </div>
        <aside class="l-panel">
          <h3>Add a film</h3>
          <FilmSearch taken={items.map((it) => it.film.id)} onPick={(film: Film) => change({}, [...items, { film, note: null, rating: null, tags: [] }])} />
        </aside>
      </div>
    </main>
  );
}
