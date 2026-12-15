/**
 * The site's design system: core's packages/design copied into ./design (README.md, docs/design.md),
 * and on top of it the site's own layer (site.css, components.tsx, theme.ts). Importing this package
 * brings the CSS and the fonts. The CSS comes in core's layer order; only the groups a page of this
 * site can show are loaded.
 */
import "./design/fonts.css";
import "./design/tokens.css";
import "./design/base.css";
import "./design/core/core.css";
import "./design/actions/actions.css";
import "./design/forms/forms.css";
import "./design/feedback/feedback.css";
import "./design/layout/layout.css";
import "./design/navigation/navigation.css";
import "./design/data/data.css";
import "./design/overlays/overlays.css";
import "./design/motion/motion.css";
import "./site.css";

export { cx } from "./design/util";
export { Icon, type IconProps } from "./design/core/Icon";
export type { IconName } from "./design/core/glyphs";
export { Badge, type BadgeProps } from "./design/core/Badge";
export { Button, type ButtonProps } from "./design/actions/Button";
export { TextInput } from "./design/forms/TextInput";
export { TextArea } from "./design/forms/TextArea";
export { PasswordInput } from "./design/forms/PasswordInput";
export { SearchInput } from "./design/forms/SearchInput";
export { Checkbox } from "./design/forms/Checkbox";
export { Radio } from "./design/forms/Radio";
export { Chip } from "./design/forms/Chip";
export { Switch } from "./design/forms/Switch";
export { Segmented } from "./design/forms/Segmented";
export { Select } from "./design/forms/Select";
export { Spinner } from "./design/feedback/Spinner";
export { Pagination } from "./design/navigation/Pagination";
export { Banner, type BannerProps } from "./design/overlays/Banner";
export { Toast } from "./design/overlays/Toast";

export * from "./components.tsx";
export * from "./theme.ts";
