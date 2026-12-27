/**
 * Projects with episodes (#36, apps/site/src/projects.ts): the author's own series of films. A
 * project has a name, a thumbnail and a description; an episode the same and a link to its film on
 * YouTube. "Add an episode" makes the episode at once (so a thumbnail can be stored for it); the rest
 * is saved with the button, the episodes in the order shown. Thumbnails are stored when chosen.
 */
import { Banner, Button, Field, Spinner, StateBadge, TextArea, TextInput } from "@openclapper/home-ui";
import { PROJECT_LIMITS, youtubeId } from "@openclapper/home-vocab";
import { useEffect, useState } from "preact/hooks";
import type { ApiError } from "../api.ts";
import { api, coverUrl, day, type EditableProject, type Episode, type ProjectSummary } from "./api.ts";
import { Cover } from "./ListEditor.tsx";
import { ME, navigate } from "./route.ts";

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
      take(await api<EditableProject>("PUT", `/api/me/projects/${id}`, { name: project.name, description: project.description, published, episodes: episodes.map((e) => ({ id: e.id, name: e.name, description: e.description, youtube: e.link })) }));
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
    if (!confirm(`Remove the episode "${episodes[i].name}"? It is deleted with the next save.`)) return;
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
            </li>
          );
        })}
      </ol>
      <p class="oc-meta"><button type="button" class="oc-link" onClick={() => void remove()}>Delete this project</button></p>
    </main>
  );
}
