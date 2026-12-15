/**
 * The crew and the cast of the films on a public list: a film's credits, its cast, and the picker that narrows the list
 * to a person in a role. TMDB fills the roles unevenly (docs/lists.md), so everything here goes by
 * what the list's films have: a role is offered while a film names someone for it, and says on how
 * many films that is.
 */
import { Badge, cx, TextInput } from "@openclapper/home-ui";
import { type CastMember, type Crew, CREW_LABEL, CREW_ROLES, type CrewRole, type Film } from "@openclapper/home-vocab";
import { useMemo, useRef, useState } from "preact/hooks";

/** What a person can be on a film: one of the crew's roles, or in the cast. */
export type PickRole = CrewRole | "cast";
export const ROLE_LABEL: Record<PickRole, string> = { ...CREW_LABEL, cast: "Cast" };
/** The order the picker offers them in: the director, the cast, then the crew. */
const PICK_ROLES: PickRole[] = ["director", "cast", ...CREW_ROLES.filter((r) => r !== "director")];

/** One way the list is narrowed: only films that name this person for this role. */
export interface PersonPick { role: PickRole; name: string }
export const isPicked = (picks: PersonPick[], role: PickRole, name: string) => picks.some((p) => p.role === role && p.name === name);

/** A film's crew. A snapshot from before the crew was kept still has its directors. */
export const crewOf = (f: Pick<Film, "crew" | "directors">): Crew => (f.crew.director || f.directors.length === 0 ? f.crew : { ...f.crew, director: f.directors });

/** Everyone a film names, by what they are on it: the crew's roles and the cast. */
export const namesOf = (f: Pick<Film, "crew" | "directors" | "cast">): Partial<Record<PickRole, string[]>> => (f.cast.length ? { ...crewOf(f), cast: f.cast.map((c) => c.name) } : crewOf(f));

/** A name as a button that narrows the list to that person in that role, and lets go of it again. */
function Who({ role, name, picks, onToggle }: { role: PickRole; name: string; picks: PersonPick[]; onToggle: (p: PersonPick) => void }) {
  return <button type="button" class="l-who" aria-pressed={isPicked(picks, role, name)} title={`Only films with ${name} ${role === "cast" ? "in the cast" : `as ${ROLE_LABEL[role].toLowerCase()}`}`} onClick={() => onToggle({ role, name })}>{name}</button>;
}

/** The cast: each actor over the character played. */
export function Cast({ cast, picks, onToggle }: { cast: CastMember[]; picks: PersonPick[]; onToggle: (p: PersonPick) => void }) {
  return <ul class="l-cast">{cast.map((c) => <li key={`${c.name} ${c.character}`}><Who role="cast" name={c.name} picks={picks} onToggle={onToggle} />{c.character && <span>{c.character}</span>}</li>)}</ul>;
}

/** Roles and the people named for them; every name narrows the list to that person in that role. */
export function Credits({ crew, roles, picks, onToggle, cols }: { crew: Crew; roles: readonly CrewRole[]; picks: PersonPick[]; onToggle: (p: PersonPick) => void; cols?: boolean }) {
  const have = roles.filter((r) => crew[r]);
  if (have.length === 0) return null;
  return (
    <dl class={cx("l-credits", cols && "l-credits--cols")}>
      {have.map((role) => (
        <div key={role}>
          <dt>{CREW_LABEL[role]}</dt>
          <dd>{crew[role]!.map((name, i) => <>{i > 0 && ", "}<Who key={name} role={role} name={name} picks={picks} onToggle={onToggle} /></>)}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The picker: a field, and under it the roles the list has on the left and the people of one role
 * on the right, each with the films they are on. Typing a role keeps that role; typing a name keeps
 * the roles that person has. It stays open while the focus is anywhere inside it.
 */
export function PeoplePicker({ films, picks, onToggle }: { films: Pick<Film, "title" | "crew" | "directors" | "cast">[]; picks: PersonPick[]; onToggle: (p: PersonPick) => void }) {
  const [term, setTerm] = useState("");
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState<PickRole | null>(null);
  const box = useRef<HTMLDivElement>(null);
  /** Per role: who is named, on which films, and on how many films anyone is. */
  const all = useMemo(() => PICK_ROLES.flatMap((role) => {
    const people = new Map<string, string[]>();
    let named = 0;
    for (const f of films) { const names = namesOf(f)[role]; if (!names) continue; named++; for (const n of names) people.set(n, [...(people.get(n) ?? []), f.title]); }
    return people.size ? [{ role, people: [...people], named }] : [];
  }), [films]);
  if (all.length === 0) return null;
  const t = term.trim().toLowerCase();
  const roles = all.map((r) => ({ ...r, hits: r.people.filter(([n]) => !t || ROLE_LABEL[r.role].toLowerCase().includes(t) || n.toLowerCase().includes(t)).sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])) })).filter((r) => r.hits.length);
  const here = roles.find((r) => r.role === at) ?? roles[0];
  return (
    <div class="l-pp" ref={box} onFocusOut={(e) => { if (!box.current?.contains(e.relatedTarget as Node | null)) setOpen(false); }} onKeyDown={(e) => { if (e.key === "Escape" && open) { e.stopPropagation(); setOpen(false); } }}>
      <TextInput icon="users" aria-label="Narrow by a person or a role" placeholder="Narrow by a person or a role: an actor, director, gaffer" autoComplete="off" role="combobox" aria-expanded={open} aria-controls="people-panel"
        value={term} onFocus={() => setOpen(true)} onClick={() => setOpen(true)} onInput={(e) => { setTerm(e.currentTarget.value); setAt(null); setOpen(true); }} />
      {open && (
        <div class="l-pp__panel" id="people-panel">
          {!here && <p class="l-pp__none">Nobody and no role on this list matches.</p>}
          {here && (
            <>
              <div class="l-pp__roles" role="tablist" aria-label="Roles">
                {roles.map((r) => (
                  <button type="button" key={r.role} role="tab" aria-selected={r === here} class="l-pp__role" onClick={() => setAt(r.role)}>
                    <span>{ROLE_LABEL[r.role]}</span>
                    <span class="l-pp__cover" title={t ? "People that match" : `Named on ${r.named} of ${films.length} films`}>{t ? r.hits.length : `${r.named}/${films.length}`}</span>
                  </button>
                ))}
              </div>
              <div class="l-pp__people" role="tabpanel" aria-label={ROLE_LABEL[here.role]}>
                <div class="l-pp__head"><b>{ROLE_LABEL[here.role]}</b><span class="oc-tnum">named on {here.named} of {films.length} films</span></div>
                {here.hits.map(([name, on]) => (
                  <button type="button" key={name} class="l-pp__person" aria-pressed={isPicked(picks, here.role, name)} onClick={() => { onToggle({ role: here.role, name }); setTerm(""); setOpen(false); }}>
                    <b>{name}</b><small>{on.join(" · ")}</small><Badge count title={`${on.length} ${on.length === 1 ? "film" : "films"}`}>{on.length}</Badge>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
