/**
 * The stills library: every still under its film. An upload is resized in the browser (at most
 * 2560 px on the long side, and a 480 px thumbnail) so the Worker never has to touch pixels; the
 * two images go up as the bodies of two PUTs (apps/site/src/stills.ts).
 */
import { Banner, Button, Icon, Modal, Spinner } from "@openclapper/home-ui";
import { type Film, formatTimecode, LIST_LIMITS } from "@openclapper/home-vocab";
import { useEffect, useRef, useState } from "preact/hooks";
import { api, type Still, type StillUse, stillUrl } from "./api.ts";
import { MarkerTime } from "./Commentary.tsx";
import { FilmSearch } from "./FilmSearch.tsx";

const FULL_SIDE = 2560, THUMB_SIDE = 480;

/** The picture scaled down to `side` on its long edge (never up), as WebP, or JPEG where the browser has no WebP encoder. */
export async function scaled(bitmap: ImageBitmap, side: number, quality: number): Promise<{ blob: Blob; width: number; height: number }> {
  const k = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
  const width = Math.round(bitmap.width * k), height = Math.round(bitmap.height * k);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, width, height);
  const encode = (type: string) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  let blob = await encode("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await encode("image/jpeg");
  if (!blob) throw new Error("this browser could not encode the image");
  return { blob, width, height };
}

/** One picture into the library, under its film: the row, then the two images. `about`: what is known of it already (a marker's time and title, Notes.tsx). Answers the still's id. */
export async function uploadStill(file: File, filmId: number, about: { timecode?: number | null; caption?: string | null } = {}): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} is not an image this browser can read`); });
  const full = await scaled(bitmap, FULL_SIDE, 0.88), thumb = await scaled(bitmap, THUMB_SIDE, 0.8);
  bitmap.close();
  const { id } = await api<{ id: string }>("POST", "/api/me/stills", { film_id: filmId, width: full.width, height: full.height, timecode: about.timecode ?? undefined, caption: about.caption?.slice(0, LIST_LIMITS.caption) ?? undefined });
  await api("PUT", `/api/me/stills/${id}/full`, full.blob);
  await api("PUT", `/api/me/stills/${id}/thumb`, thumb.blob);
  return id;
}

function Drop({ film, onDone }: { film: { id: number; title: string }; onDone: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const take = async (files: FileList | null | undefined) => {
    const list = [...(files ?? [])].filter((f) => f.type.startsWith("image/"));
    if (list.length === 0) return;
    setError(null);
    try {
      for (const [i, f] of list.entries()) { setBusy(`Uploading ${i + 1} of ${list.length}`); await uploadStill(f, film.id); }
    } catch (e) { setError((e as Error).message); } finally { setBusy(null); onDone(); }
  };
  return (
    <div class={`l-drop${over ? " is-over" : ""}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void take(e.dataTransfer?.files); }}>
      {busy ? <><Spinner /><span>{busy}</span></> : <span>Drop stills of {film.title} here or <button type="button" class="oc-link" onClick={() => input.current?.click()}>choose files</button></span>}
      {error && <span class="l-drop__error" role="alert">{error}</span>}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { void take(e.currentTarget.files); e.currentTarget.value = ""; }} />
    </div>
  );
}

export function Stills() {
  const [stills, setStills] = useState<Still[] | null>(null);
  const [extra, setExtra] = useState<Film[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState<{ still: Still; uses: StillUse[] } | null>(null);
  const load = () => api<{ stills: Still[] }>("GET", "/api/me/stills").then((r) => { setStills(r.stills); setError(null); }).catch((e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  if (!stills) return error ? <Banner tone="danger" title="Could not load the stills" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;

  // One group per film: the films that have stills, then the ones just picked for a first upload.
  const groups = new Map<number, { title: string; year: number | null; stills: Still[] }>();
  for (const s of stills) { if (!groups.has(s.film_id)) groups.set(s.film_id, { title: s.film_title, year: s.film_year, stills: [] }); groups.get(s.film_id)!.stills.push(s); }
  for (const f of extra) if (!groups.has(f.id)) groups.set(f.id, { title: f.title, year: f.year, stills: [] });
  const caption = async (s: Still, text: string) => {
    if (text.trim() === (s.caption ?? "")) return;
    try { await api("PATCH", `/api/me/stills/${s.id}`, { caption: text }); await load(); } catch (e) { setError((e as Error).message); }
  };
  /** Where in the film the still is: typed as 1:23:45, checked by the Worker; an empty field clears it. */
  const timecode = async (s: Still, input: HTMLInputElement) => {
    const text = input.value.trim();
    if (text === (s.timecode === null ? "" : formatTimecode(s.timecode))) return;
    try {
      const r = await api<{ timecode: number | null }>("PATCH", `/api/me/stills/${s.id}`, { timecode: text || null });
      input.value = r.timecode === null ? "" : formatTimecode(r.timecode);
      await load();
    } catch (e) { setError(`${(e as Error).message} (${s.film_title})`); }
  };
  /**
   * A still nothing shows goes after a plain question. One that an article or a commentary shows (#51):
   * the Worker answers with every place, the dialog names them, and only then it is taken out of them and deleted.
   */
  const remove = async (s: Still, everywhere = false) => {
    if (!everywhere && !s.used && !confirm("Delete this still?")) return;
    try {
      const res = await fetch(`/api/me/stills/${s.id}${everywhere ? "?everywhere=1" : ""}`, { method: "DELETE", credentials: "same-origin", headers: { accept: "application/json" } });
      const body = (await res.json().catch(() => null)) as { error?: string; uses?: StillUse[] } | null;
      if (res.status === 409 && body?.uses) { setAsking({ still: s, uses: body.uses }); return; }
      if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
      setAsking(null);
      await load();
    } catch (e) { setError((e as Error).message); }
  };
  const bytes = stills.reduce((n, s) => n + s.bytes, 0);

  return (
    <main class="l-wide">
      <div class="l-actions"><h1 class="l-h">Stills</h1><span class="oc-meta oc-tnum">{stills.length} {stills.length === 1 ? "still" : "stills"} · {groups.size} {groups.size === 1 ? "film" : "films"} · {(bytes / 1048576).toFixed(1)} MB</span></div>
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      {[...groups].map(([id, g]) => (
        <section class="l-group" key={id}>
          <div class="l-group__head"><h2>{g.title}</h2><span class="oc-meta oc-tnum">{[g.year, `${g.stills.length} ${g.stills.length === 1 ? "still" : "stills"}`].filter(Boolean).join(" · ")}</span></div>
          <div class="l-grid">
            {g.stills.map((s) => (
              <figure class="l-tile" key={s.id}>
                <a href={stillUrl(s.id, "full")} target="_blank" rel="noopener"><img src={stillUrl(s.id, "thumb")} alt={s.caption ?? `Still from ${g.title}`} loading="lazy" style={{ aspectRatio: `${s.width} / ${s.height}` }} /></a>
                <figcaption>
                  <input class="ed__caption" defaultValue={s.caption ?? ""} placeholder="Caption (optional)" maxLength={LIST_LIMITS.caption} aria-label="Caption" onBlur={(e) => void caption(s, e.currentTarget.value)} />
                  <input class="ed__caption l-timecode oc-tnum" defaultValue={s.timecode === null ? "" : formatTimecode(s.timecode)} placeholder="1:23:45" maxLength={8} inputMode="numeric" aria-label="Time in the film" title="Time in the film (optional)" onBlur={(e) => void timecode(s, e.currentTarget)} />
                  <span class="oc-meta oc-tnum l-tile__use">{s.used ? `shown in ${s.used} ${s.used === 1 ? "place" : "places"}` : "unused"}</span>
                  <Button variant="quiet" size="sm" onClick={() => void remove(s)}>Delete</Button>
                </figcaption>
              </figure>
            ))}
            <Drop film={{ id, title: g.title }} onDone={() => void load()} />
          </div>
        </section>
      ))}
      <section class="l-group l-panel l-panel--narrow">
        <h3>Add stills for another film</h3>
        <FilmSearch label="Search a film" taken={[...groups.keys()]} onPick={(film) => setExtra([...extra, film])} />
      </section>
      <p class="oc-meta">Every still belongs to one film; an article can embed stills of any film. JPEG, PNG or WebP, resized in the browser to {FULL_SIDE} px before the upload. Deleting a still that an article or a commentary shows asks first, naming where.</p>
      <Modal open={!!asking} onClose={() => setAsking(null)} title="Delete this still?">
        {asking && (
          <div class="c-pick">
            <Banner tone="warning" title={`It is shown in ${asking.uses.length === 1 ? "one place" : `${asking.uses.length} places`}`}>It will be gone from {asking.uses.length === 1 ? "it" : "all of them"}. The texts around it stay.</Banner>
            <ul class="c-uses">
              {asking.uses.map((u) => u.kind === "commentary"
                ? <li key={`c${u.list_id}${u.film}`}><Icon name="flag" size={16} /><span>The commentary on <b>{u.film}</b> in the list "{u.list}"{u.at !== null && <>, at <MarkerTime at={u.at} /></>}{u.published && " (public)"}</span></li>
                : <li key={`a${u.id}`}><Icon name="file-text" size={16} /><span>The article <b>"{u.title}"</b>{u.published && " (public)"}</span></li>)}
            </ul>
            <div class="l-actions"><span class="l-grow" /><Button onClick={() => setAsking(null)}>Keep it</Button><Button variant="danger" icon="trash" onClick={() => void remove(asking.still, true)}>Delete the still</Button></div>
          </div>
        )}
      </Modal>
    </main>
  );
}
