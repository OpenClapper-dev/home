// Prototype for #36: a project's public page. A project has a name, a thumbnail and a description, and episodes
// in order; an episode's film is on YouTube and loads only after a click. Fixture data, grey boxes for pictures.
import "./project.css";
import { useState } from "preact/hooks";
import { Icon } from "@openclapper/home-ui";
import { defineBoard } from "../board";

const PROJECT = {
  name: "Ruinenlust",
  text: "Short films from places people have left: a spa hotel, a brickworks, a railway depot. One place an episode, no commentary, the sound of the place.",
  episodes: [
    { id: "a", name: "The spa hotel", text: "Closed in 1994. The ballroom's ceiling is on its floor, the pool still holds rain." },
    { id: "b", name: "Brickworks", text: "A ring kiln, walked once round, in one take." },
    { id: "c", name: "Depot", text: "Two engines nobody came for." },
  ],
};

function Page() {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <div className="pj site">
      <div className="pj-in">
        <div className="pj-cover" role="img" aria-label="The project's thumbnail" />
        <h1>{PROJECT.name}</h1>
        <p className="pj-lead">{PROJECT.text}</p>
        <ol className="pj-eps">
          {PROJECT.episodes.map((e, i) => (
            <li key={e.id} className={`pj-ep${open === e.id ? " is-open" : ""}`}>
              {open === e.id
                ? <div className="pj-ep__video">The YouTube player loads here, from youtube-nocookie.com</div>
                : <button type="button" className="pj-ep__pic" onClick={() => setOpen(e.id)} aria-label={`Play "${e.name}" (loads from YouTube)`}><span className="pj-ep__play"><Icon name="play" size={24} /></span></button>}
              <div>
                <p className="pj-ep__n">Episode {i + 1}</p>
                <h2>{e.name}</h2>
                <p>{e.text}</p>
                {open !== e.id && <p className="pj-ep__note">Playing loads the film from YouTube.</p>}
              </div>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

export default defineBoard({
  name: "Project page",

  rows: [
    {
      heading: "A project and its episodes",
      note: <p>Prototype for <a className="oc-link" href="https://github.com/OpenClapper-dev/home/issues/36">#36</a>. The public page at <code>/project/&lt;id&gt;</code>. Nothing is asked of YouTube before a click on an episode's picture; the player then takes the picture's place.</p>,
      frames: [
        { id: "page", title: "The page", size: "desktop", Component: Page },
        { id: "phone", title: "On the phone", size: "phone", device: true, Component: Page },
      ],
    },
  ],
});
