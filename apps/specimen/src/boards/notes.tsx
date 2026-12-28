// Prototype: the clock of the notes, tighter. Two large squares side by side, one that starts and pauses and one
// that sets a marker; under the time the steps (1, 15 and 30 seconds either way); and the time itself can be typed.
// Fixture data; nothing is saved.
import "@site/lists/lists.css";
import "./notes.css";
import { useEffect, useRef, useState } from "preact/hooks";
import { Button, Checkbox, cx, Icon, TextArea, TextInput } from "@openclapper/home-ui";
import { clockAt, clockStep, clockToggle, type Clock, formatTimecode, parseTimecode } from "@openclapper/home-vocab";
import { defineBoard } from "../board";

interface Marker { id: number; at: number; title: string; text: string; still: boolean }
const START: Marker[] = [
  { id: 1, at: 252, title: "The fly", text: "Sound only for minutes: the windmill, the fly, the water on the hat.", still: true },
  { id: 2, at: 1338, title: "", text: "", still: false },
  { id: 3, at: 2910, title: "Crane over the station", text: "", still: true },
];
const STEPS = [-30, -15, -1, 1, 15, 30];
const typing = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/**
 * The time, large. A click (or Enter on it) turns it into a field: type where the film is (1:23:45, 83:45 or
 * seconds), Enter takes it, Escape leaves it. The clock goes on running or stays paused, as it was.
 */
function Time({ now, on, onSet }: { now: number; on: boolean; onSet: (seconds: number) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [bad, setBad] = useState(false);
  const take = () => {
    let at: number | null = null;
    try { at = parseTimecode(text ?? ""); } catch { /* not a time */ }
    if (at === null) { setBad(true); return; }
    onSet(at); setText(null); setBad(false);
  };
  if (text === null) {
    return <button type="button" class={cx("nt-time", !on && "is-paused")} title="Click to type the time" aria-label={`The clock: ${formatTimecode(now)}. Type another time`} onClick={() => setText(formatTimecode(now))}><span>{formatTimecode(now)}</span><Icon name="edit" size={16} /></button>;
  }
  return (
    <span class="nt-time nt-time--edit">
      <input class={cx("nt-time__in", bad && "is-bad")} aria-label="Where the film is" aria-invalid={bad} inputMode="numeric" value={text} ref={(el) => { if (el && document.activeElement !== el) { el.focus(); el.select(); } }}
        onInput={(e) => { setText(e.currentTarget.value); setBad(false); }} onBlur={() => { setText(null); setBad(false); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); take(); } else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setText(null); setBad(false); } }} />
      <small class={cx(bad && "is-bad")}>{bad ? "A time looks like 1:23:45" : "Enter sets the clock, Esc leaves it"}</small>
    </span>
  );
}

function Notes() {
  const [clock, setClock] = useState<Clock>({ base: 2931, since: null });
  const [, tick] = useState(0);
  const [rows, setRows] = useState(START);
  const [fresh, setFresh] = useState<number | null>(null);
  const next = useRef(100);
  const on = clock.since !== null;
  useEffect(() => {
    if (!on) return undefined;
    const t = setInterval(() => tick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [on]);
  const now = Math.floor(clockAt(clock, Date.now()));
  const toggle = () => setClock((c) => clockToggle(c, Date.now()));
  const mark = () => {
    const id = next.current++;
    setRows((l) => [...l, { id, at: Math.floor(clockAt(clock, Date.now())), title: "", text: "", still: false }].sort((a, b) => a.at - b.at));
    setFresh(id);
  };
  const act = useRef({ toggle, mark });
  act.current = { toggle, mark };
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "m" || e.key === "M") { e.preventDefault(); act.current.mark(); }
      else if (e.key === " " && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); act.current.toggle(); }
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);
  const patch = (id: number, p: Partial<Marker>) => setRows((l) => l.map((m) => (m.id === id ? { ...m, ...p } : m)));
  return (
    <div class="site nt">
      <main class="l-wide l-wide--one n-notes">
        <div class="l-actions"><a href="#" onClick={(e) => e.preventDefault()}>My notes</a><span class="l-grow" /><span class="oc-meta" role="status">Saved</span></div>
        <header class="n-head"><span class="l-poster l-poster--sm" aria-hidden="true">OU</span><div><h1 class="l-h">Once Upon a Time in the West</h1><p class="l-by oc-tnum">1968 · 166 min · {rows.length} markers</p></div></header>
        <section class="nt-clock" aria-label="Clock">
          <div class="nt-clock__time">
            <Time now={now} on={on} onSet={(s) => setClock((c) => ({ base: s, since: c.since === null ? null : Date.now() }))} />
            <div class="nt-steps" role="group" aria-label="Move the clock, in seconds">
              {STEPS.map((d) => <Button key={d} onClick={() => setClock((c) => clockStep(c, d, Date.now()))} aria-label={`${d > 0 ? "Forward" : "Back"} ${Math.abs(d)} ${Math.abs(d) === 1 ? "second" : "seconds"}`}>{d > 0 ? `+${d}` : `−${-d}`}</Button>)}
            </div>
          </div>
          <button type="button" class={cx("nt-cube", on && "is-on")} onClick={toggle} aria-pressed={on}><Icon name={on ? "pause" : "play"} size={32} /><b>{on ? "Pause" : now > 0 ? "Go on" : "Start"}</b><kbd class="oc-kbd">Space</kbd></button>
          <button type="button" class="nt-cube nt-cube--mark" onClick={mark}><Icon name="flag" size={32} /><b>Marker</b><kbd class="oc-kbd">M</kbd></button>
        </section>
        <div class="n-rows">
          {rows.map((m) => (
            <div key={m.id} class={cx("n-row", m.id === fresh && "is-new")}>
              <TextInput key={m.at} className="n-row__time" aria-label="Time in the film" defaultValue={formatTimecode(m.at)} />
              <TextInput aria-label="Title" placeholder="Title" value={m.title} onInput={(e) => patch(m.id, { title: e.currentTarget.value })} />
              <TextArea className="n-row__text" aria-label="Description" placeholder="Description" rows={1} value={m.text} onInput={(e) => patch(m.id, { text: e.currentTarget.value })} />
              <span class="n-row__still"><Checkbox checked={m.still} onChange={(still) => patch(m.id, { still })}>Take still</Checkbox>{m.still && <Button size="sm" icon="upload">Upload</Button>}</span>
              <Button variant="quiet" icon="trash" label={`Delete the marker at ${formatTimecode(m.at)}`} onClick={() => setRows((l) => l.filter((x) => x.id !== m.id))} />
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}

export default defineBoard({
  name: "Notes: the clock",
  rows: [
    {
      heading: "Two large squares, the steps under the time, and a time that can be typed",
      note: <p><b>Start / Pause</b> is one square that changes with the clock (Space); <b>Marker</b> is the other (M). On the left the time with the steps under it: 1, 15 and 30 seconds back and forward. Click the time to <b>type</b> where the film is (1:23:45, 83:45 or seconds): Enter sets it, Escape leaves it, and the clock goes on running if it was. The panel stays at the top while the markers scroll. On the phone the two squares fill the width, for the thumb.</p>,
      frames: [
        { id: "desktop", title: "At a desk", size: { w: 1100, h: 760 }, Component: Notes },
        { id: "phone", title: "On the phone", size: "phone", device: true, Component: Notes },
      ],
    },
  ],
});
