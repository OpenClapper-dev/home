// Prototype for #35: notes on a film while it runs. A clock started with the film, steps to sync it again, and a
// marker stored at once with the clock's time, to be filled in later. Nothing is saved: the board runs on a fixture.
import "./notes.css";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Checkbox, TextArea, TextInput } from "@openclapper/home-ui";
import { defineBoard } from "../board";

interface Marker { id: number; at: number; title: string; text: string; still: boolean; uploaded: boolean }
/** The clock: seconds counted up to the last start or pause, and when it was started (null: paused). */
interface Clock { base: number; since: number | null }

const FILM = { title: "Once Upon a Time in the West", year: 1968, runtime: 166 };
const START: Marker[] = [
  { id: 1, at: 252, title: "The fly", text: "Sound only for minutes: the windmill, the fly, the water on the hat.", still: true, uploaded: true },
  { id: 2, at: 1338, title: "", text: "", still: false, uploaded: false },
  { id: 3, at: 2910, title: "Crane over the station", text: "", still: true, uploaded: false },
];
const STEPS = [-10, -5, -1, 1, 5, 10];

const read = (c: Clock) => Math.max(0, c.base + (c.since === null ? 0 : (Date.now() - c.since) / 1000));
const two = (n: number) => String(n).padStart(2, "0");
const fmt = (s: number) => { const t = Math.floor(s); return `${Math.floor(t / 3600)}:${two(Math.floor(t / 60) % 60)}:${two(t % 60)}`; };
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

function Notes({ start = START, running = false }: { start?: Marker[]; running?: boolean }) {
  const [clock, setClock] = useState<Clock>({ base: start.length ? 2931 : 0, since: running ? Date.now() : null });
  const [, tick] = useState(0);
  const [rows, setRows] = useState(start);
  const [fresh, setFresh] = useState<number | null>(null);
  const next = useRef(100);
  const on = clock.since !== null;

  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [on]);

  const toggle = () => setClock((c) => (c.since === null ? { base: c.base, since: Date.now() } : { base: read(c), since: null }));
  const step = (d: number) => setClock((c) => ({ base: Math.max(0, read(c) + d), since: c.since === null ? null : Date.now() }));
  const mark = () => {
    const id = next.current++;
    setRows((r) => [...r, { id, at: Math.floor(read(clock)), title: "", text: "", still: false, uploaded: false }].sort((a, b) => a.at - b.at));
    setFresh(id);
  };
  const change = (id: number, p: Partial<Marker>) => setRows((r) => r.map((m) => (m.id === id ? { ...m, ...p } : m)));

  // M marks and Space starts or pauses, unless a field has the keys.
  const keys = useRef({ mark, toggle });
  keys.current = { mark, toggle };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "m" || e.key === "M") { e.preventDefault(); keys.current.mark(); }
      else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); keys.current.toggle(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="nt">
      <header className="nt-head">
        <div><h1>{FILM.title}</h1><p>{FILM.year} · {FILM.runtime} min · {rows.length} {rows.length === 1 ? "marker" : "markers"}</p></div>
        <Button variant="quiet" icon="film">Another film</Button>
      </header>
      <section className="nt-clock" aria-label="Clock">
        <output className={`nt-time${on ? "" : " is-paused"}`} aria-live="off">{fmt(read(clock))}</output>
        <Button icon={on ? "pause" : "play"} onClick={toggle}>{on ? "Pause" : read(clock) > 0 ? "Go on" : "Start"}</Button>
        <div className="nt-steps" role="group" aria-label="Move the clock, in seconds">
          {STEPS.map((d) => <Button key={d} size="sm" onClick={() => step(d)} aria-label={`${d > 0 ? "Forward" : "Back"} ${Math.abs(d)} seconds`}>{d > 0 ? `+${d}` : `−${-d}`}</Button>)}
        </div>
        <div className="nt-mark"><Button variant="primary" size="lg" icon="flag" onClick={mark}>Marker (M)</Button></div>
      </section>
      <div className="nt-rows">
        {rows.length === 0 && <p className="nt-empty">No markers yet. Start the clock with the film and press Marker whenever something is worth coming back to.</p>}
        {rows.map((m) => (
          <div key={m.id} className={`nt-row${m.id === fresh ? " is-new" : ""}`}>
            <span className="nt-row__time">{fmt(m.at)}</span>
            <TextInput aria-label="Title" placeholder="Title" value={m.title} onInput={(e) => change(m.id, { title: e.currentTarget.value })} />
            <TextArea className="nt-wide" aria-label="Description" placeholder="Description" rows={1} value={m.text} onInput={(e) => change(m.id, { text: e.currentTarget.value })} />
            <span className="nt-row__still">
              <Checkbox checked={m.still} onChange={(v: boolean) => change(m.id, { still: v })}>Take still</Checkbox>
              {m.uploaded ? <span className="nt-thumb" role="img" aria-label="The still" /> : m.still && <Button size="sm" icon="upload" onClick={() => change(m.id, { uploaded: true })}>Upload</Button>}
            </span>
            <Button variant="quiet" icon="trash" label="Delete the marker" onClick={() => setRows((r) => r.filter((x) => x.id !== m.id))} />
          </div>
        ))}
      </div>
    </div>
  );
}

export default defineBoard({
  name: "Notes",

  rows: [
    {
      heading: "Notes while the film runs",
      note: <><p>Prototype for <a className="oc-link" href="https://github.com/OpenClapper-dev/home/issues/35">#35</a>. Start the clock with the film. The steps move it by seconds when it has drifted; <code>M</code> stores a marker at once, <code>Space</code> starts and pauses.</p><p>A marker is empty until it is filled in, during a pause or afterwards. "Take still" says a still is wanted; "Upload" puts it in the library with the film and the time filled in.</p></>,
      frames: [
        { id: "watching", title: "Half way through", size: "desktop", Component: () => <Notes running /> },
        { id: "empty", title: "Before the film", size: { w: 900, h: 560 }, Component: () => <Notes start={[]} /> },
        { id: "phone", title: "On the phone", size: "phone", device: true, Component: () => <Notes /> },
      ],
    },
  ],
});
