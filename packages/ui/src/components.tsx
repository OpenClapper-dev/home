/**
 * The site's own components, on the classes of the copied design system. Only what core's set does
 * not have for a public page: a link that looks like a button, a field that makes its own id, a
 * dialog in the browser's top layer, the toasts' place on a page, and the one brand glyph.
 */
import type { ComponentChildren, JSX } from "preact";
import { useEffect, useId, useRef } from "preact/hooks";
import { Button } from "./design/actions/Button";
import { Badge } from "./design/core/Badge";
import { Icon } from "./design/core/Icon";
import type { IconName } from "./design/core/glyphs";
import { FormField } from "./design/layout/FormField";
import { cx } from "./design/util";

type Variant = "secondary" | "primary" | "quiet" | "danger";

/** A link that looks like a button: navigation that is the page's call to action. */
export function LinkButton({ variant = "secondary", size, icon, className, children, ...rest }: Omit<JSX.AnchorHTMLAttributes<HTMLAnchorElement>, "size" | "icon"> & { variant?: Variant; size?: "sm" | "lg"; icon?: IconName; className?: string }) {
  return <a {...rest} className={cx("oc-btn", variant !== "secondary" && `oc-btn--${variant}`, size && `oc-btn--${size}`, className)}>{icon && <Icon name={icon} />}{children}</a>;
}

/** Label, control, hint and error in one column. The child gets the id the label points at. A field says whether it is required or optional. */
export function Field({ label, required, help, error, optional = "optional", children }: { label: string; required?: boolean; help?: ComponentChildren; error?: string | null; optional?: string; children: (id: string, invalid: boolean) => ComponentChildren }) {
  const id = useId();
  return (
    <FormField htmlFor={id} required={required} hint={help} error={error || undefined} label={required ? label : <>{label}<span className="oc-field__req">{optional}</span></>}>
      {children(id, !!error)}
    </FormField>
  );
}

/**
 * A dialog on the native <dialog>, wearing the design system's: the browser keeps it in the top
 * layer, holds the focus inside and closes it on Escape, which core's Dialog (a div over a window of
 * the Studio) leaves to its shell. The scrim is the backdrop; a click on it closes.
 */
export function Modal({ open, onClose, title, wide, children }: { open: boolean; onClose: () => void; title: string; wide?: boolean; children: ComponentChildren }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    else if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className={cx("oc-dialog", wide && "oc-dialog--wide")} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} aria-labelledby={id}>
      <div className="oc-dialog__head"><h2 className="oc-dialog__title" id={id}>{title}</h2><Button variant="quiet" size="sm" icon="close" label="Close" onClick={onClose} /></div>
      <div className="oc-dialog__body">{children}</div>
    </dialog>
  );
}

/** GitHub's mark (Tabler's brand-github outline): a brand, so not in the design system's set of glyphs. */
export function GitHubMark({ size = 16 }: { size?: number }) {
  return (
    <svg className="oc-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M9 19c-4.3 1.4 -4.3 -2.5 -6 -3m12 5v-3.5c0 -1 .1 -1.4 -.5 -2c2.8 -.3 5.5 -1.4 5.5 -6a4.6 4.6 0 0 0 -1.3 -3.2a4.2 4.2 0 0 0 -.1 -3.2s-1.1 -.3 -3.5 1.3a12.3 12.3 0 0 0 -6.2 0c-2.4 -1.6 -3.5 -1.3 -3.5 -1.3a4.2 4.2 0 0 0 -.1 3.2a4.6 4.6 0 0 0 -1.3 3.2c0 4.6 2.7 5.7 5.5 6c-.6 .6 -.6 1.2 -.5 2v3.5" />
    </svg>
  );
}

const STATE = { ok: ["success", "check"], soon: ["warning", "clock"], later: ["neutral", undefined], accent: ["accent", "star"] } as const;
/** Where something stands, as a badge: done, waiting, not yet, or a mark of the owner's giving. Each tone has its icon, so the colour is never alone. */
export function StateBadge({ kind, children }: { kind: keyof typeof STATE; children: ComponentChildren }) {
  const [tone, icon] = STATE[kind];
  return <Badge tone={tone} icon={icon}>{children}</Badge>;
}
