/**
 * Search a film and pick it. The search goes through the Worker to TMDB while typing, held back
 * 300 ms and from two characters on, an older answer never overwriting a newer one. Picking stores
 * the film's snapshot (POST /api/me/films) and hands the film over.
 */
import { Banner, Button, Spinner, TextInput } from "@openclapper/home-ui";
import type { Film } from "@openclapper/home-vocab";
import { useEffect, useRef, useState } from "preact/hooks";
import { api, type SearchHit } from "./api.ts";
import { Poster } from "./parts.tsx";

export function FilmSearch({ onPick, taken = [], label = "Search films" }: { onPick: (film: Film) => void; taken?: number[]; label?: string }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [fixture, setFixture] = useState(false);
  const [busy, setBusy] = useState<number | "search" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const turn = useRef(0);
  useEffect(() => {
    const mine = ++turn.current;
    if (q.trim().length < 2) { setHits(null); return; }
    const t = setTimeout(() => {
      setBusy("search");
      api<{ results: SearchHit[]; fixture?: boolean }>("GET", `/api/me/films/search?q=${encodeURIComponent(q.trim())}`)
        .then((r) => { if (mine === turn.current) { setHits(r.results); setFixture(!!r.fixture); setError(null); } })
        .catch((e: Error) => { if (mine === turn.current) setError(e.message); })
        .finally(() => { if (mine === turn.current) setBusy(null); });
    }, 300);
    return () => clearTimeout(t);
  }, [q]);
  const pick = async (h: SearchHit) => {
    setBusy(h.id);
    try { onPick((await api<{ film: Film }>("POST", "/api/me/films", { id: h.id })).film); setQ(""); setHits(null); } catch (e) { setError((e as Error).message); } finally { setBusy(null); }
  };
  return (
    <div class="l-search">
      <TextInput type="search" aria-label={label} placeholder={label} value={q} onInput={(e) => setQ(e.currentTarget.value)} />
      {busy === "search" && !hits && <div class="status"><Spinner /></div>}
      {error && <Banner tone="danger" title="Search failed" role="alert">{error}</Banner>}
      {hits && (
        <div class="l-results">
          {hits.length === 0 && <p class="oc-meta l-results__none">No film found.</p>}
          {hits.map((h) => (
            <div class="l-row" key={h.id}>
              <Poster film={h} size="sm" />
              <div class="l-row__grow"><div class="l-row__t1">{h.title}</div><div class="l-row__t2 oc-tnum">{[h.year, h.original_title].filter(Boolean).join(" · ")}</div></div>
              {taken.includes(h.id) ? <span class="oc-meta">added</span> : <Button size="sm" loading={busy === h.id} onClick={() => void pick(h)}>Add</Button>}
            </div>
          ))}
        </div>
      )}
      {fixture && <p class="oc-meta">Sample films: no TMDB token is set in .dev.vars.</p>}
    </div>
  );
}
