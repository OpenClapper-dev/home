import { Button, Chip, TextInput } from "@openclapper/home-ui";
import { L } from "../../kit";

/** The same controls at the application's density and at the site scale (`.site` in packages/ui/src/site.css). */
function Row() {
  return (
    <>
      <div className="r"><Button variant="primary">Save</Button><Button>Cancel</Button><Chip selected>Western</Chip><Chip>Noir</Chip></div>
      <div className="r"><TextInput value="A field" readOnly aria-label="A field" /></div>
      <p>Body text at this scale: the quick brown fox jumps over the lazy dog, 1 l I and 0 O.</p>
    </>
  );
}

export default function Scale() {
  return (
    <div className="pair">
      <div className="half"><L>The application's density: the admin view and /me</L><Row /></div>
      <div className="half site"><L>body.site: the public pages</L><Row /></div>
    </div>
  );
}
