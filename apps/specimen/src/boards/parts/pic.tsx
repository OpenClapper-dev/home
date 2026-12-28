// A picture that is not there: prototypes show no real photographs, so a board draws a toned box of the picture's
// shape with a word on it. Shared by the boards; not a board itself (only files directly in src/boards are).
import "./pic.css";

export interface Shot { id: string; ratio: number; tone: number; caption: string }

/** `fill` lets the box take its parent's size instead of its own ratio. */
export function Pic({ shot, label, fill }: { shot: Shot; label?: string; fill?: boolean }) {
  return <span class={`bp-pic bp-pic--${shot.tone}${fill ? " bp-pic--fill" : ""}`} style={fill ? undefined : { aspectRatio: String(shot.ratio) }} role="img" aria-label={shot.caption}>{label && <span class="bp-pic__label">{label}</span>}</span>;
}
