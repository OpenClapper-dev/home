/**
 * Projects with episodes (#36, apps/site/src/projects.ts): the author's own series of films. A
 * project has a name, a thumbnail and a description; an episode the same and a link to its film on
 * YouTube. "Add an episode" makes the episode at once (so a thumbnail can be stored for it); the rest
 * is saved with the button, the episodes in the order shown. Thumbnails are stored when chosen.
 *
 * An episode has two galleries (#52): stills from the film and photos from behind the scenes. A
 * picture is uploaded at once, several files at a time; its order and its caption are saved with
 * the project, and a picture taken out is deleted by that save.
 */
import { Banner, Button, Field, Icon, Spinner, StateBadge, TextArea, TextInput } from "@openclapper/home-ui";
import { type Gallery, GALLERY_LABEL, PROJECT_LIMITS, youtubeId } from "@openclapper/home-vocab";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import { api, coverUrl, day, type EditableProject, type Episode, type Picture, type ProjectSummary } from "./api.ts";
import { Cover } from "./ListEditor.tsx";
import { ME, navigate } from "./route.ts";
import { scaled } from "./Stills.tsx";

const state = (published: boolean) => <StateBadge kind={published ? "ok" : "soon"}>{published ? "Public" : "Draft"}</StateBadge>;

export function Projects() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<{ projects: ProjectSummary[] }>("GET", "/api/me/projects").then((r) => setProjects(r.projects)).catch((e: Error) => setError(e.message)); }, []);
  /** A new project starts as a draft with a placeholder name, in its editor. */
  const create = async () => {
    try { navigate(`${ME}projects/${(await api<{ id: string }>("POST", "/api/me/projects", { name: "Untitled project" })).id}`); } catch (e) { setError((e as Error).message); }
  };
  if (!projects) return error ? <Banner tone="danger" title="Could not load" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;
  return (
    <main class="l-col">
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      <div class="l-actions"><h1 class="l-h">My projects</h1><span class="l-grow" /><Button variant="primary" onClick={() => void create()}>New project</Button></div>
      <p class="oc-meta">A project is a series of your own films: episodes, each with its film on YouTube.</p>
      <div class="l-rows">
        {projects.length === 0 && <p class="oc-meta l-results__none">No projects yet.</p>}
        {projects.map((p) => (
          <div class="l-row" key={p.id}>
            {p.thumb && <img class="l-cover l-cover--row" src={coverUrl(p.thumb)} alt="" loading="lazy" />}
            <div class="l-row__grow"><a class="l-row__t1" href={`${ME}projects/${p.id}`}>{p.name}</a><div class="l-row__t2 oc-tnum">{p.episodes} {p.episodes === 1 ? "episode" : "episodes"} · updated {day(p.updated_at)}</div></div>
            {state(p.published)}<a class="oc-btn oc-btn--sm" href={`${ME}projects/${p.id}`}>Edit</a><a class="oc-btn oc-btn--quiet oc-btn--sm" href={`/project/${p.id}`}>View</a>
          </div>
        ))}
      </div>
    </main>
  );
}

const GALLERY_HINT: Record<Gallery, string> = {
  stills: "Frames from the finished film. Readers turn through them one at a time.",
  bts: "Photos from the shoot, any shape. The caption says who or what.",
};

/**
 * One gallery of an episode in the editor: the pictures in their order, a caption under each, and a
 * tile that adds more. A picture is scaled in the browser (1920 px on its long edge) and stored at once.
 */
function GalleryEdit({ path, kind, pictures, onChange, onAdded }: { path: string; kind: Gallery; pictures: Picture[]; onChange: (next: Picture[]) => void; onAdded: (picture: Picture) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const room = PROJECT_LIMITS.pictures - pictures.length;
  const take = async (files: File[]) => {
    setError(null);
    const some = files.slice(0, room);
    if (some.length < files.length) setError(`A gallery holds ${PROJECT_LIMITS.pictures} pictures: ${files.length - some.length} of these were left out.`);
    setBusy(some.length);
    for (const file of some) {
      try {
        const bitmap = await createImageBitmap(file).catch(() => { throw new Error(`${file.name} is not an image this browser can read`); });
        const { blob, width, height } = await scaled(bitmap, 1920, 0.86);
        bitmap.close();
        onAdded((await api<{ picture: Picture }>("POST", `${path}?gallery=${kind}&w=${width}&h=${height}`, blob)).picture);
      } catch (e) { setError((e as Error).message); }
      setBusy((n) => n - 1);
    }
  };
  const move = (i: number, d: -1 | 1) => { const n = [...pictures]; [n[i], n[i + d]] = [n[i + d], n[i]]; onChange(n); };
  return (
    <section class="p-gal">
      <h4><Icon name={kind === "stills" ? "frame" : "camera"} size={16} />{GALLERY_LABEL[kind]} <span class="oc-meta oc-tnum">{pictures.length} of {PROJECT_LIMITS.pictures}</span></h4>
      <p class="oc-meta">{GALLERY_HINT[kind]}</p>
      {error && <div class="oc-field__error" role="alert"><Icon name="warning" size={12} />{error}</div>}
      <div class="p-gal__grid">
        {pictures.map((x, i) => (
          <div class="p-gal__item" key={x.id}>
            <img class="p-gal__pic" src={coverUrl(x.id)} alt={x.caption ?? ""} loading="lazy" />
            <TextInput size="sm" aria-label="Caption" placeholder="Caption (optional)" maxLength={PROJECT_LIMITS.caption} value={x.caption ?? ""} onInput={(e) => onChange(pictures.map((y) => (y.id === x.id ? { ...y, caption: e.currentTarget.value } : y)))} />
            <div class="p-gal__ctl">
              <Button variant="quiet" size="sm" icon="arrow-left" label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)} />
              <Button variant="quiet" size="sm" icon="arrow-right" label="Move later" disabled={i === pictures.length - 1} onClick={() => move(i, 1)} />
              <span class="l-grow" />
              <Button variant="quiet" size="sm" icon="trash" label="Remove the picture (deleted with the next save)" onClick={() => onChange(pictures.filter((y) => y.id !== x.id))} />
            </div>
          </div>
        ))}
        {room > 0 && <button type="button" class="p-gal__add" disabled={busy > 0} onClick={() => input.current?.click()}>{busy > 0 ? <><Spinner size={20} />{busy} to go</> : <><Icon name="upload" size={20} />Add pictures<small>several at once</small></>}</button>}
      </div>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple hidden onChange={(e) => { const files = [...(e.currentTarget.files ?? [])]; e.currentTarget.value = ""; if (files.length) void take(files); }} />
    </section>
  );
}

/** What an episode's link field holds: the address as it was pasted, until it is saved as the video's id. */
interface Draft extends Episode { link: string }
const draftOf = (e: Episode): Draft => ({ ...e, link: e.youtube ? `https://youtu.be/${e.youtube}` : "" });

export function ProjectEditor({ id }: { id: string }) {
  const [project, setProject] = useState<EditableProject["project"] | null>(null);
  const [episodes, setEpisodes] = useState<Draft[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [field, setField] = useState<string | null>(null);

  const take = (d: EditableProject) => { setProject(d.project); setEpisodes(d.episodes.map(draftOf)); };
  useEffect(() => { api<EditableProject>("GET", `/api/me/projects/${id}`).then(take).catch((e: Error) => setError(e.message)); }, [id]);
  // Leaving with unsaved changes asks first.
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [dirty]);
  if (!project) return error ? <Banner tone="danger" title="Could not load the project" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;

  const change = (p: Partial<EditableProject["project"]>) => { setProject({ ...project, ...p }); setDirty(true); };
  const changeEpisode = (i: number, p: Partial<Draft>) => { setEpisodes(episodes.map((e, k) => (k === i ? { ...e, ...p } : e))); setDirty(true); };
  const move = (i: number, by: -1 | 1) => {
    const next = [...episodes];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    setEpisodes(next);
    setDirty(true);
  };
  const save = async (published = project.published): Promise<boolean> => {
    setBusy(true);
    try {
      take(await api<EditableProject>("PUT", `/api/me/projects/${id}`, { name: project.name, description: project.description, published, episodes: episodes.map((e) => ({ id: e.id, name: e.name, description: e.description, youtube: e.link, stills: e.stills.map(({ id: x, caption }) => ({ id: x, caption })), bts: e.bts.map(({ id: x, caption }) => ({ id: x, caption })) })) }));
      setDirty(false);
      setError(null);
      setField(null);
      return true;
    } catch (e) { const a = e as ApiError; setError(a.message); setField(a.field); return false; } finally { setBusy(false); }
  };
  /** A new episode exists at once; what is typed elsewhere stays as it is, unsaved. */
  const add = async () => {
    try { const { episode } = await api<{ episode: Episode }>("POST", `/api/me/projects/${id}/episodes`); setEpisodes([...episodes, draftOf(episode)]); setDirty(true); setError(null); } catch (e) { setError((e as Error).message); }
  };
  const drop = (i: number) => {
    if (!confirm(`Remove the episode "${episodes[i].name}"? It is deleted with the next save, with its pictures.`)) return;
    setEpisodes(episodes.filter((_, k) => k !== i));
    setDirty(true);
  };
  const remove = async () => {
    if (!confirm(`Delete the project "${project.name}" with its ${episodes.length} ${episodes.length === 1 ? "episode" : "episodes"}?`)) return;
    try { await api("DELETE", `/api/me/projects/${id}`); setDirty(false); navigate(`${ME}projects`); } catch (e) { setError((e as Error).message); }
  };
  const wrong = (name: string) => (field === name ? error ?? undefined : undefined);

  return (
    <main class="l-wide l-wide--one">
      <div class="l-actions">
        <a href={`${ME}projects`}>My projects</a><span class="l-grow" />
        <span class="oc-meta" role="status">{dirty ? "Unsaved changes" : "Saved"}</span>
        {state(project.published)}
        <a class="oc-btn oc-btn--quiet" href={`/project/${id}`} target="_blank" rel="noopener">View</a>
        <Button disabled={busy} onClick={() => void save(!project.published)}>{project.published ? "Unpublish" : "Publish"}</Button>
        <Button variant="primary" loading={busy} disabled={!dirty} onClick={() => void save()}>Save</Button>
      </div>
      {error && !field?.startsWith("episodes.") && field !== "name" && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      <Field label="Name" required error={wrong("name")}>{(fid, invalid) => <TextInput id={fid} size="lg" invalid={invalid} maxLength={PROJECT_LIMITS.name} value={project.name} onInput={(e) => change({ name: e.currentTarget.value })} />}</Field>
      <Field label="Description" help="An empty line starts a paragraph.">{(fid) => <TextArea id={fid} rows={4} maxLength={PROJECT_LIMITS.description} value={project.description ?? ""} onInput={(e) => change({ description: e.currentTarget.value })} />}</Field>
      <Cover path={`/api/me/projects/${id}/thumb`} name="thumb" cover={project.thumb} hint="A wide picture works best: it is shown in a wide frame above the name, and when the project is shared." onChange={(thumb) => setProject((p) => p && { ...p, thumb })} />
      <div class="l-actions"><h2 class="l-h">Episodes <span class="oc-meta oc-tnum">· {episodes.length}</span></h2><span class="l-grow" /><Button icon="plus" onClick={() => void add()}>Add an episode</Button></div>
      {episodes.length === 0 && <p class="oc-meta l-results__none">No episodes yet.</p>}
      <ol class="p-edit">
        {episodes.map((e, i) => {
          const f = `episodes.${i}`, known = e.link.trim() ? youtubeId(e.link) : null;
          return (
            <li class="l-panel" key={e.id}>
              <div class="l-actions">
                <h3 class="oc-tnum">Episode {i + 1}</h3><span class="l-grow" />
                <Button variant="quiet" size="sm" icon="arrow-up" label={`Move "${e.name}" up`} disabled={i === 0} onClick={() => move(i, -1)} />
                <Button variant="quiet" size="sm" icon="arrow-down" label={`Move "${e.name}" down`} disabled={i === episodes.length - 1} onClick={() => move(i, 1)} />
                <Button variant="quiet" size="sm" onClick={() => drop(i)}>Remove</Button>
              </div>
              <Field label="Name" required error={wrong(`${f}.name`) ?? wrong(f)}>{(fid, invalid) => <TextInput id={fid} invalid={invalid} maxLength={PROJECT_LIMITS.name} value={e.name} onInput={(ev) => changeEpisode(i, { name: ev.currentTarget.value })} />}</Field>
              <Field label="Description">{(fid) => <TextArea id={fid} rows={3} maxLength={PROJECT_LIMITS.description} value={e.description ?? ""} onInput={(ev) => changeEpisode(i, { description: ev.currentTarget.value })} />}</Field>
              <Field label="Film on YouTube" error={wrong(`${f}.youtube`) ?? (e.link.trim() && !known ? "This is not the address of a video on YouTube." : undefined)} help="The address of the video, as YouTube gives it under Share. Without one the episode shows as not online yet.">{(fid, invalid) => <TextInput id={fid} invalid={invalid} type="url" inputMode="url" placeholder="https://youtu.be/…" value={e.link} onInput={(ev) => changeEpisode(i, { link: ev.currentTarget.value })} />}</Field>
              <Cover path={`/api/me/projects/${id}/episodes/${e.id}/thumb`} name="thumb" cover={e.thumb} hint="The picture readers press to play: 16:9 works best. The film's own picture on YouTube is not used, so nothing is asked of YouTube before a reader plays." onChange={(thumb) => setEpisodes((list) => list.map((x) => (x.id === e.id ? { ...x, thumb } : x)))} />
              {(Object.keys(GALLERY_LABEL) as Gallery[]).map((g) => (
                <GalleryEdit key={g} kind={g} path={`/api/me/projects/${id}/episodes/${e.id}/pictures`} pictures={e[g]}
                  onChange={(next) => changeEpisode(i, { [g]: next })}
                  // Stored already: added to what is shown without marking the project unsaved; several arrive one after another.
                  onAdded={(picture) => setEpisodes((list) => list.map((x) => (x.id === e.id ? { ...x, [g]: [...x[g], picture] } : x)))} />
              ))}
              <p class="oc-meta">Readers find the galleries on the episode's own page: <a href={`/project/${id}/${e.id}`} target="_blank" rel="noopener">/project/{id}/{e.id}</a></p>
            </li>
          );
        })}
      </ol>
      <p class="oc-meta"><button type="button" class="oc-link" onClick={() => void remove()}>Delete this project</button></p>
    </main>
  );
}
