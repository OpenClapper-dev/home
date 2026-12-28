/**
 * The orders of a list (#60). A list has one or more, each with a name and every film of the list
 * once. One is the main order: the one readers get, and the one the entries are stored in. The
 * others are their author's alone.
 */
import { SubmissionError } from "./submissions.ts";

export const ORDER_LIMITS = { orders: 20, name: 60 } as const;
/** The name of the one order a list has until its author makes another. */
export const FIRST_ORDER = "My order";
/** The id of that order while the list has none stored. */
export const FIRST_ORDER_ID = "firstorder";

export interface ListOrder {
  /** Made by the page (short, random, lowercase), unique in its list. */
  id: string;
  name: string;
  main: boolean;
  /** The ids of the list's films, each once. */
  films: number[];
}

const ORDER_ID = /^[a-z0-9]{8,24}$/;

/**
 * An order made to fit the films a list has now: films that left the list go, each film is in it
 * once, and films it does not know follow at the end, in the order given. So an order stored
 * before a film was added or removed elsewhere is still a whole order.
 */
export function orderFilms(films: readonly number[], on: readonly number[]): number[] {
  const there = new Set(on), out = new Set<number>();
  for (const f of films) if (there.has(f)) out.add(f);
  for (const f of on) out.add(f);
  return [...out];
}

/** A name as it is kept: trimmed, single spaces. */
export const orderName = (text: string) => text.trim().replace(/\s+/g, " ");

/**
 * The orders sent with a list, or null when none were sent (the films are then in the main order
 * as they come). Each needs a name no other has, whatever the casing, and exactly one is the main
 * order. `films` are the list's films: every order is made to fit them.
 */
export function parseOrders(v: unknown, films: readonly number[]): ListOrder[] | null {
  if (v === undefined || v === null) return null;
  if (!Array.isArray(v) || v.length === 0) throw new SubmissionError("orders", "a list has one order at least");
  if (v.length > ORDER_LIMITS.orders) throw new SubmissionError("orders", `at most ${ORDER_LIMITS.orders} orders`);
  const ids = new Set<string>(), names = new Set<string>();
  const orders = v.map((o: unknown, i: number): ListOrder => {
    const f = `orders.${i}`;
    if (typeof o !== "object" || o === null) throw new SubmissionError(f, "expected an object");
    const r = o as Record<string, unknown>;
    if (typeof r.id !== "string" || !ORDER_ID.test(r.id) || ids.has(r.id)) throw new SubmissionError(`${f}.id`, "an order needs an id of its own");
    ids.add(r.id);
    const name = typeof r.name === "string" ? orderName(r.name) : "";
    if (!name) throw new SubmissionError(`${f}.name`, "an order needs a name");
    if (name.length > ORDER_LIMITS.name) throw new SubmissionError(`${f}.name`, `at most ${ORDER_LIMITS.name} characters`);
    if (names.has(name.toLowerCase())) throw new SubmissionError(`${f}.name`, "this list has an order of that name already");
    names.add(name.toLowerCase());
    if (!Array.isArray(r.films) || r.films.some((x) => typeof x !== "number" || !Number.isInteger(x) || x < 1)) throw new SubmissionError(`${f}.films`, "an order is a list of film ids");
    return { id: r.id, name, main: r.main === true, films: orderFilms(r.films as number[], films) };
  });
  if (orders.filter((o) => o.main).length !== 1) throw new SubmissionError("orders", "exactly one order is the main order");
  return orders;
}
