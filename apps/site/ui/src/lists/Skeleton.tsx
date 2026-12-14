/**
 * What the public pages show while their data loads: the page's own shapes, drawn as film. Two
 * kinds of picture (lists.css): a frame of film with sprocket holes and the gate's light passing
 * over it, for the small and many (cards, posters, rows), and the projector's countdown leader, for
 * the one large picture of a page. People who asked for less motion get the shapes without the movement.
 */
import type { ComponentChildren } from "preact";

const Line = ({ w, size }: { w: number; size?: "title" | "big" }) => <span class={`sk-line${size ? ` sk-line--${size}` : ""}`} style={{ width: `${w}%` }} />;
/** A frame of film: the small pictures. */
const Frame = ({ poster }: { poster?: boolean }) => <span class={`sk-frame${poster ? " sk-frame--poster" : ""}`} />;
/** The countdown leader: the one large picture. */
const Leader = () => <span class="sk-leader"><b /></span>;
/** Screen readers hear one "Loading" for the whole skeleton, not its parts. */
const Loading = ({ class: c, children }: { class: string; children: ComponentChildren }) => <div class={c} role="status" aria-label="Loading" aria-busy="true">{children}</div>;

const Card = () => <div class="c-card"><Frame /><Line w={78} size="title" /><Line w={40} /></div>;
const Row = () => <div class="c-art"><Line w={70} size="title" /><Line w={52} /></div>;
const times = (n: number, of: () => ComponentChildren) => Array.from({ length: n }, (_, i) => <span class="sk-each" key={i}>{of()}</span>);

/** The community page: the newest list large, then cards and rows; or one full set on its tab. */
export function CommunitySkeleton({ tab }: { tab: string }) {
  if (tab === "lists") return <Loading class="c-cards">{times(6, Card)}</Loading>;
  if (tab === "articles") return <Loading class="c-arts">{times(6, Row)}</Loading>;
  return (
    <Loading class="sk-stack">
      <div class="c-lead"><Leader /><div class="sk-text"><Line w={28} /><Line w={90} size="big" /><Line w={84} /><Line w={56} /></div></div>
      <div class="c-cards">{times(3, Card)}</div>
      <div class="c-arts">{times(4, Row)}</div>
    </Loading>
  );
}

/** A list: its title, then the films, each a poster and a few lines. */
export function ListSkeleton() {
  return (
    <Loading class="l-col">
      <Line w={72} size="big" /><Line w={38} /><Line w={88} />
      <div class="l-films">
        {times(4, () => <div class="l-film"><span class="l-film__n" /><Frame poster /><div class="sk-text"><Line w={58} size="title" /><Line w={34} /><Line w={24} /><Line w={80} /></div></div>)}
      </div>
    </Loading>
  );
}

/** An article: its title, the large picture, lines of text. */
export function ArticleSkeleton() {
  return (
    <Loading class="l-col">
      <Line w={66} size="big" /><Line w={30} />
      <div class="sk-text"><Line w={96} /><Line w={90} /><Line w={62} /></div>
      <Leader />
      <div class="sk-text"><Line w={94} /><Line w={98} /><Line w={88} /><Line w={45} /></div>
    </Loading>
  );
}
