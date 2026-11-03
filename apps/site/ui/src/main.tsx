import { render } from "preact";
// The design system (tokens, component classes, components), copied from core's packages/ui.
import "@openclapper/home-ui";
import "./teaser.css";
import { Teaser } from "./Teaser.tsx";

// The short page until the alpha (issue #8). The full page (Page.tsx, site.css, the two forms) stays
// in the tree for later: PR #7.
render(<Teaser />, document.getElementById("app")!);
