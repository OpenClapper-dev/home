import { useState } from "preact/hooks";
import { Button, Field, LinkButton, Modal, StateBadge, TextInput } from "@openclapper/home-ui";
import { L, Pair } from "../../kit";

/** The site's own components (packages/ui/src/components.tsx) and the classes of site.css they stand on. */
function Demo() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  return (
    <>
      <L>LinkButton: a link that is the page's call to action</L>
      <div className="r"><LinkButton href="#/card/site-components" variant="primary" icon="plus">Primary</LinkButton><LinkButton href="#/card/site-components">Secondary</LinkButton><LinkButton href="#/card/site-components" variant="quiet">Quiet</LinkButton></div>
      <L>Field: says whether it is required or optional</L>
      <div className="r" style={{ alignItems: "flex-start" }}>
        <Field label="Title" required help="Shown above the list.">{(id, invalid) => <TextInput id={id} invalid={invalid} value={name} onInput={(e) => setName(e.currentTarget.value)} />}</Field>
        <Field label="Year" error="A year has four digits.">{(id, invalid) => <TextInput id={id} invalid={invalid} value="19" readOnly />}</Field>
      </div>
      <L>StateBadge: a tone with its icon</L>
      <div className="r"><StateBadge kind="ok">Published</StateBadge><StateBadge kind="soon">Waiting</StateBadge><StateBadge kind="later">Draft</StateBadge><StateBadge kind="accent">Marked</StateBadge></div>
      <L>.tabs: tabs that are links</L>
      <div className="r"><nav className="tabs"><a href="#/card/site-components" aria-current="page">Lists</a><a href="#/card/site-components">Articles</a><a href="#/card/site-components">Stills</a></nav></div>
      <L>Modal: the native dialog, in the top layer (it takes the page's theme, not this half's)</L>
      <div className="r"><Button onClick={() => setOpen(true)}>Open</Button></div>
      <Modal open={open} onClose={() => setOpen(false)} title="A dialog of the site"><p>Escape, the close button or a click on the backdrop closes it.</p></Modal>
    </>
  );
}

export default () => <Pair Demo={Demo} />;
