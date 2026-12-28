// Prototype: two galleries on an episode of a project, stills from the film and photos from behind the scenes.
// The public page, and the episode in its author's editor. Fixture data; toned boxes stand for the pictures.
import "@site/lists/lists.css";
import "./project-galleries.css";
import { useState } from "preact/hooks";
import { Button, cx, Icon, TextArea, TextInput } from "@openclapper/home-ui";
import { defineBoard } from "../board";
import { Pic, type Shot } from "./parts/pic";

type Kind = "stills" | "bts";
const KIND = { stills: { label: "Stills", icon: "frame" }, bts: { label: "Behind the scenes", icon: "camera" } } as const;
interface Episode { id: string; name: string; text: string; stills: Shot[]; bts: Shot[] }

const still = (id: string, tone: number, caption: string): Shot => ({ id, ratio: 2.39, tone, caption });
const photo = (id: string, ratio: number, tone: number, caption: string): Shot => ({ id, ratio, tone, caption });
const EPISODES: Episode[] = [
  {
    id: "a", name: "The spa hotel", text: "Closed in 1994. The ballroom's ceiling is on its floor, the pool still holds rain.",
    stills: [still("s1", 1, "The drive, first light"), still("s2", 3, "Ballroom, the ceiling on the floor"), still("s3", 5, "The pool, rain"), still("s4", 2, "Corridor, third floor"), still("s5", 7, "Reception, keys still on the board"), still("s6", 4, "The kitchen"), still("s7", 6, "Last frame: the gate")],
    bts: [photo("b1", 1.5, 6, "Setting the slider in the ballroom"), photo("b2", 0.75, 2, "The only safe staircase"), photo("b3", 1.5, 8, "Waiting for the fog to lift"), photo("b4", 1, 4, "Sound: two hours of the pool"), photo("b5", 0.75, 1, "Lunch on the terrace")],
  },
  {
    id: "b", name: "Brickworks", text: "A ring kiln, walked once round, in one take.",
    stills: [still("s8", 4, "Into the kiln"), still("s9", 8, "Halfway"), still("s10", 2, "Out again")],
    bts: [],
  },
];

/**
 * One gallery of an episode as a carousel: one picture in the middle, the one before and the one after beside it,
 * dimmed. The arrows, a click on a neighbour and the arrow keys (with the carousel focused) turn it; it goes round.
 */
function Carousel({ kind, shots }: { kind: Kind; shots: Shot[] }) {
  const [i, setI] = useState(0);
  const n = shots.length;
  if (!n) return null;
  const turn = (d: number) => setI((x) => (x + d + n) % n);
  const shot = shots[i], before = shots[(i - 1 + n) % n], after = shots[(i + 1) % n];
  const key = (ev: KeyboardEvent) => { if (ev.key === "ArrowRight") { ev.preventDefault(); turn(1); } else if (ev.key === "ArrowLeft") { ev.preventDefault(); turn(-1); } };
  return (
    <section class={`pg-car pg-car--${kind}`} aria-roledescription="carousel" aria-label={KIND[kind].label} tabIndex={0} onKeyDown={key}>
      <h3><Icon name={KIND[kind].icon} size={16} />{KIND[kind].label} <span class="oc-tnum">{n}</span></h3>
      <div class="pg-car__stage">
        {n > 2 && <button type="button" class="pg-car__side pg-car__side--before" onClick={() => turn(-1)} aria-label="The picture before" tabIndex={-1}><Pic shot={before} fill /></button>}
        <div class="pg-car__pic" style={{ aspectRatio: String(shot.ratio) }} aria-live="polite"><Pic key={shot.id} shot={shot} fill /></div>
        {n > 2 && <button type="button" class="pg-car__side pg-car__side--after" onClick={() => turn(1)} aria-label="The next picture" tabIndex={-1}><Pic shot={after} fill /></button>}
        {n > 1 && <><Button className="pg-car__arrow pg-car__arrow--before" icon="chevron-left" label="The picture before" onClick={() => turn(-1)} /><Button className="pg-car__arrow pg-car__arrow--after" icon="chevron-right" label="The next picture" onClick={() => turn(1)} /></>}
      </div>
      <p class="pg-car__cap"><span>{shot.caption}</span><span class="oc-tnum oc-meta">{i + 1} of {n}</span></p>
      {n > 1 && <div class="pg-car__dots" role="group" aria-label="Pictures">{shots.map((x, k) => <button type="button" key={x.id} class={cx("pg-car__dot", k === i && "is-current")} onClick={() => setI(k)} aria-label={`Picture ${k + 1}: ${x.caption}`} aria-current={k === i ? "true" : undefined} />)}</div>}
    </section>
  );
}

/** What an episode has beyond its film, as the card on the project's page says it. */
const more = (e: Episode) => [e.stills.length ? `${e.stills.length} ${e.stills.length === 1 ? "still" : "stills"}` : "", e.bts.length ? `${e.bts.length} behind the scenes` : ""].filter(Boolean).join(" · ");

/** The project's page: the episodes only, each with its film. The galleries are on the episode's own page. */
function Project({ onOpen }: { onOpen: (id: string) => void }) {
  return (
    <main class="l-col l-col--project">
      <div class="pg-cover"><Pic shot={{ id: "c", ratio: 3, tone: 3, caption: "The project's thumbnail" }} fill /></div>
      <h1>Ruinenlust</h1>
      <p class="l-by">By <b>Mara Lind</b> · <span class="oc-tnum">2 episodes</span></p>
      <div class="l-intro p-text"><p>Short films from places people have left: a spa hotel, a brickworks, a railway depot. One place an episode, no commentary, the sound of the place.</p></div>
      <ol class="p-eps">
        {EPISODES.map((e, i) => (
          <li key={e.id} class="p-ep">
            <div class="p-ep__pic"><Pic shot={{ id: `t${e.id}`, ratio: 16 / 9, tone: i + 5, caption: "" }} fill /><span class="p-ep__play"><Icon name="play" size={24} /></span></div>
            <div class="p-ep__body">
              <p class="p-ep__n oc-tnum">Episode {i + 1}</p>
              <h2><a href="#" onClick={(ev) => { ev.preventDefault(); onOpen(e.id); }}>{e.name}</a></h2>
              <div class="p-text"><p>{e.text}</p></div>
              <p class="p-ep__note">Playing loads the film from YouTube.</p>
              <div class="pg-more"><Button iconAfter="arrow-right" onClick={() => onOpen(e.id)}>See more</Button>{more(e) && <span class="oc-meta oc-tnum">{more(e)}</span>}</div>
            </div>
          </li>
        ))}
      </ol>
    </main>
  );
}

/** An episode's own page: its film large, its text, and the two galleries in full. */
function EpisodePage({ e, onBack, onOpen }: { e: Episode; onBack: () => void; onOpen: (id: string) => void }) {
  const n = EPISODES.indexOf(e), before = EPISODES[n - 1], after = EPISODES[n + 1];
  return (
    <main class="l-col l-col--project pg-episode">
      <p><a href="#" class="pg-back" onClick={(ev) => { ev.preventDefault(); onBack(); }}><Icon name="arrow-left" size={16} />Ruinenlust</a></p>
      <p class="p-ep__n oc-tnum">Episode {n + 1} of {EPISODES.length}</p>
      <h1>{e.name}</h1>
      <div class="p-ep__pic pg-episode__film"><Pic shot={{ id: `t${e.id}`, ratio: 16 / 9, tone: n + 5, caption: "" }} fill /><span class="p-ep__play"><Icon name="play" size={24} /></span></div>
      <p class="p-ep__note">Playing loads the film from YouTube.</p>
      <div class="l-intro p-text"><p>{e.text}</p></div>
      <Carousel kind="stills" shots={e.stills} />
      <Carousel kind="bts" shots={e.bts} />
      <nav class="pg-next" aria-label="Episodes">
        {before ? <a href="#" onClick={(ev) => { ev.preventDefault(); onOpen(before.id); }}><Icon name="arrow-left" size={16} /><span><small>Episode {n}</small>{before.name}</span></a> : <span />}
        {after && <a href="#" class="pg-next__after" onClick={(ev) => { ev.preventDefault(); onOpen(after.id); }}><span><small>Episode {n + 2}</small>{after.name}</span><Icon name="arrow-right" size={16} /></a>}
      </nav>
    </main>
  );
}

function Walk({ start = null }: { start?: string | null }) {
  const [open, setOpen] = useState<string | null>(start);
  const ep = EPISODES.find((e) => e.id === open);
  const go = (id: string | null) => { setOpen(id); scrollTo(0, 0); };
  return <div class="l-page site pg">{ep ? <EpisodePage key={ep.id} e={ep} onBack={() => go(null)} onOpen={go} /> : <Project onOpen={go} />}</div>;
}
const Page = () => <Walk />;
const EpisodeFirst = () => <Walk start="a" />;

/** One gallery in the editor: the pictures in their order, a caption under each, and a tile that adds more. */
function EditGallery({ kind, hint, start }: { kind: Kind; hint: string; start: Shot[] }) {
  const [shots, setShots] = useState(start);
  const move = (i: number, d: -1 | 1) => setShots((l) => { const n = [...l]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
  const add = () => setShots((l) => [...l, { id: `n${l.length}${Date.now()}`, ratio: kind === "stills" ? 2.39 : 1.5, tone: (l.length % 8) + 1, caption: "" }]);
  return (
    <section class="pg-edit__gallery">
      <h3><Icon name={KIND[kind].icon} size={16} />{KIND[kind].label} <span class="oc-tnum oc-meta">{shots.length} of 40</span></h3>
      <p class="oc-meta">{hint}</p>
      <div class="pg-edit__grid">
        {shots.map((s, i) => (
          <div class="pg-edit__item" key={s.id}>
            <div class="pg-edit__pic"><Pic shot={s} fill /></div>
            <TextInput size="sm" aria-label="Caption" placeholder="Caption (optional)" defaultValue={s.caption} />
            <div class="pg-edit__ctl">
              <Button variant="quiet" size="sm" icon="arrow-left" label="Move earlier" disabled={i === 0} onClick={() => move(i, -1)} />
              <Button variant="quiet" size="sm" icon="arrow-right" label="Move later" disabled={i === shots.length - 1} onClick={() => move(i, 1)} />
              <span class="l-grow" />
              <Button variant="quiet" size="sm" icon="trash" label="Remove the picture" onClick={() => setShots((l) => l.filter((x) => x.id !== s.id))} />
            </div>
          </div>
        ))}
        <button type="button" class="pg-edit__add" onClick={add}><Icon name="upload" size={20} />Add pictures<small>several at once</small></button>
      </div>
    </section>
  );
}

function Editor() {
  const e = EPISODES[0];
  return (
    <div class="pg pg-edit">
      <div class="pg-edit__head"><span class="oc-meta oc-tnum">Episode 1</span><span class="l-grow" /><span class="oc-meta" role="status">Saved</span></div>
      <div class="pg-edit__fields">
        <label class="oc-field"><span class="oc-field__label">Name</span><TextInput defaultValue={e.name} /></label>
        <label class="oc-field"><span class="oc-field__label">The film on YouTube</span><TextInput defaultValue="https://youtu.be/dQw4w9WgXcQ" /></label>
        <label class="oc-field pg-edit__wide"><span class="oc-field__label">Description</span><TextArea rows={2} defaultValue={e.text} /></label>
      </div>
      <EditGallery kind="stills" hint="Frames from the finished film. Shown in one row, all at the film's shape." start={e.stills} />
      <EditGallery kind="bts" hint="Photos from the shoot, any shape. The caption says who or what." start={e.bts} />
    </div>
  );
}

export default defineBoard({
  name: "Project: galleries",
  rows: [
    {
      heading: "The project's page lists its episodes; an episode has a page of its own",
      note: <p>The project's page shows the episodes only: thumbnail, film, text, and <b>See more</b> with what waits behind it; every episode has it, so every episode has a link of its own. The episode's page has the film large and the two galleries, each a <b>carousel</b>: one picture in the middle, its neighbours dimmed beside it, arrows on both sides (and the arrow keys), going round. <b>Stills</b> at the film's shape, <b>Behind the scenes</b> at any shape. A gallery without pictures is not shown (episode 2 has stills only). Our own pictures, so nothing is asked of another origin.</p>,
      frames: [
        { id: "page", title: "The project", size: { w: 1280, h: 1250 }, Component: Page },
        { id: "episode", title: "An episode", size: { w: 1280, h: 1700 }, Component: EpisodeFirst },
        { id: "phone", title: "On the phone", size: "phone", device: true, Component: Page },
      ],
    },
    {
      heading: "The episode in the editor",
      note: <p>Each gallery is uploaded for the episode (these are not the stills of the library, which belong to a film from TMDB). Several files at once, the order by the arrows, a caption per picture.</p>,
      frames: [{ id: "editor", title: "Editing an episode", size: { w: 1100, h: 900 }, Component: Editor }],
    },
  ],
});
