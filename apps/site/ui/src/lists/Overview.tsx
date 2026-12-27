/**
 * Where the author's pages open (#37): what is public now, with its address. Nothing on the site
 * links to a list, an article or a project, so whoever is to read one is given its link; this is
 * where the links are, each with a button to copy it. Read from the three lists the author's pages
 * have anyway (my lists, my articles, my projects).
 */
import { Banner, Button, Spinner } from "@openclapper/home-ui";
import { useEffect, useState } from "preact/hooks";
import { api, type ArticleSummary, day, type ListSummary, type ProjectSummary } from "./api.ts";
import { ME } from "./route.ts";

interface Shown { key: string; kind: "List" | "Article" | "Project"; title: string; path: string; edit: string; updated_at: string }
interface Mine { shown: Shown[]; drafts: { lists: number; articles: number; projects: number } }

async function load(): Promise<Mine> {
  const [l, a, p] = await Promise.all([
    api<{ lists: ListSummary[] }>("GET", "/api/me/lists"),
    api<{ articles: ArticleSummary[] }>("GET", "/api/me/articles"),
    api<{ projects: ProjectSummary[] }>("GET", "/api/me/projects"),
  ]);
  const shown: Shown[] = [
    ...p.projects.filter((x) => x.published).map((x): Shown => ({ key: `p${x.id}`, kind: "Project", title: x.name, path: `/project/${x.id}`, edit: `${ME}projects/${x.id}`, updated_at: x.updated_at })),
    ...l.lists.filter((x) => x.published).map((x): Shown => ({ key: `l${x.id}`, kind: "List", title: x.title, path: `/list/${x.id}`, edit: `${ME}lists/${x.id}`, updated_at: x.updated_at })),
    ...a.articles.filter((x) => x.published).map((x): Shown => ({ key: `a${x.id}`, kind: "Article", title: x.title || "Untitled", path: `/article/${x.id}`, edit: `${ME}articles/${x.id}`, updated_at: x.updated_at })),
  ];
  const drafts = (all: { published: boolean }[]) => all.filter((x) => !x.published).length;
  return { shown, drafts: { lists: drafts(l.lists), articles: drafts(a.articles), projects: drafts(p.projects) } };
}

const KINDS = ["Project", "List", "Article"] as const;
const PLURAL = { Project: "Projects", List: "Lists", Article: "Articles" } as const;

export function Overview() {
  const [mine, setMine] = useState<Mine | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  useEffect(() => { load().then(setMine).catch((e: Error) => setError(e.message)); }, []);
  // "Copied" goes back to "Copy link" by itself.
  useEffect(() => {
    if (!copied) return undefined;
    const t = setTimeout(() => setCopied(null), 2500);
    return () => clearTimeout(t);
  }, [copied]);
  const copy = async (s: Shown) => {
    try { await navigator.clipboard.writeText(location.origin + s.path); setCopied(s.key); setError(null); } catch { setError("This browser did not let the page copy; select the address and copy it yourself."); }
  };
  if (!mine) return error ? <Banner tone="danger" title="Could not load" role="alert">{error}</Banner> : <div class="status"><Spinner size={24} /></div>;
  const { shown, drafts } = mine;
  const draft = (n: number, one: string, many: string, to: string) => n > 0 && <a href={`${ME}${to}`}>{n} {n === 1 ? one : many}</a>;
  return (
    <main class="l-col">
      <h1 class="l-h">Public now</h1>
      <p class="oc-meta">Nothing on the site links to these pages: whoever has the address reads them. Copy a link to share it.</p>
      {error && <Banner tone="danger" title="That did not work" role="alert">{error}</Banner>}
      {shown.length === 0 && <p class="oc-meta l-results__none">Nothing is published yet.</p>}
      {KINDS.map((kind) => {
        const rows = shown.filter((s) => s.kind === kind);
        if (rows.length === 0) return null;
        return (
          <section class="l-stack l-stack--tight" key={kind} aria-label={PLURAL[kind]}>
            <h2 class="o-kind">{PLURAL[kind]} <span class="oc-meta oc-tnum">· {rows.length}</span></h2>
            <div class="l-rows">{rows.map((s) => (
              <div class="l-row" key={s.key}>
                <div class="l-row__grow">
                  <a class="l-row__t1" href={s.edit}>{s.title}</a>
                  <div class="l-row__t2"><a class="o-link" href={s.path} target="_blank" rel="noopener">{location.host}{s.path}</a> <span class="oc-tnum">· updated {day(s.updated_at)}</span></div>
                </div>
                <Button size="sm" icon={copied === s.key ? "check" : "copy"} onClick={() => void copy(s)}>{copied === s.key ? "Copied" : "Copy link"}</Button>
                <a class="oc-btn oc-btn--quiet oc-btn--sm" href={s.edit}>Edit</a>
              </div>
            ))}</div>
          </section>
        );
      })}
      <span role="status" class="o-said">{copied ? "The link is copied." : ""}</span>
      {(drafts.lists > 0 || drafts.articles > 0 || drafts.projects > 0) && (
        <p class="oc-meta o-drafts">Not public: {draft(drafts.projects, "draft project", "draft projects", "projects")} {draft(drafts.lists, "draft list", "draft lists", "lists")} {draft(drafts.articles, "draft article", "draft articles", "articles")}</p>
      )}
    </main>
  );
}
