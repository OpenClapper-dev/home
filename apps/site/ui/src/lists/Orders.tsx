/**
 * The orders of a list (#60), for the editor: the dialog that asks for an order's name (a new one,
 * or to rename one) and the id a new order gets. The rules are the Worker's too (`orders.ts`).
 */
import { Button, Checkbox, Field, Icon, Modal, TextInput } from "@openclapper/home-ui";
import { ORDER_LIMITS, orderName } from "@openclapper/home-vocab";
import { useState } from "preact/hooks";

/** An id for a new order: made here, so the editor can be in the order before it is saved. */
export const newOrderId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");

/**
 * A name for an order. It is needed, and no other order of the list has it, whatever the casing. For a new order,
 * `from` says what the order starts as, and it can be made the main order at once. Rendered only while it is open.
 */
export function OrderName({ title, start = "", taken, from, action, onClose, onDone }: { title: string; start?: string; taken: string[]; from?: string; action: string; onClose: () => void; onDone: (name: string, main: boolean) => void }) {
  const [name, setName] = useState(start);
  const [main, setMain] = useState(false);
  const [tried, setTried] = useState(false);
  const clean = orderName(name);
  const error = !clean ? "An order needs a name." : taken.some((t) => t.toLowerCase() === clean.toLowerCase()) ? "This list has an order of that name already." : null;
  return (
    <Modal open onClose={onClose} title={title}>
      <form class="l-stack" onSubmit={(e) => { e.preventDefault(); setTried(true); if (!error) onDone(clean, main); }}>
        <Field label="Name" required error={tried ? error : null}>{(id, invalid) => <TextInput id={id} invalid={invalid} maxLength={ORDER_LIMITS.name} placeholder="By release year" value={name} onInput={(e) => setName(e.currentTarget.value)} />}</Field>
        {from && <p class="l-from"><Icon name="copy" size={12} /><span>{from}</span></p>}
        {from && <Checkbox checked={main} onChange={setMain}>Make it the main order: readers of the public list see the films in it</Checkbox>}
        <div class="l-actions"><span class="l-grow" /><Button onClick={onClose}>Cancel</Button><Button variant="primary" type="submit">{action}</Button></div>
      </form>
    </Modal>
  );
}
