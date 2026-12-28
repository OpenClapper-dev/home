import assert from "node:assert/strict";
import { test } from "node:test";
import { orderFilms, parseOrders } from "./orders.ts";
import { parseList } from "./lists.ts";
import { SubmissionError } from "./submissions.ts";

const field = (fn: () => unknown) => { try { fn(); } catch (e) { if (e instanceof SubmissionError) return e.field; throw e; } return null; };
const order = (over: Record<string, unknown> = {}) => ({ id: "aaaaaaaa", name: "My order", main: true, films: [1, 2, 3], ...over });

test("an order is made to fit the list's films: gone ones leave, each once, new ones at the end", () => {
  assert.deepEqual(orderFilms([3, 9, 1, 3], [1, 2, 3, 4]), [3, 1, 2, 4]);
  assert.deepEqual(orderFilms([], [2, 1]), [2, 1]);
});

test("orders: none sent is null; names are trimmed; films are made to fit", () => {
  assert.equal(parseOrders(undefined, [1]), null);
  assert.deepEqual(parseOrders([order({ name: "  By   release  ", films: [2, 7] })], [1, 2, 3]), [{ id: "aaaaaaaa", name: "By release", main: true, films: [2, 1, 3] }]);
});

test("orders: a name is needed and is no other's, an id is its own, exactly one is the main order", () => {
  assert.equal(field(() => parseOrders([], [1])), "orders");
  assert.equal(field(() => parseOrders([order({ name: " " })], [1])), "orders.0.name");
  assert.equal(field(() => parseOrders([order({ name: "x".repeat(61) })], [1])), "orders.0.name");
  assert.equal(field(() => parseOrders([order(), order({ id: "bbbbbbbb", name: "my ORDER", main: false })], [1])), "orders.1.name");
  assert.equal(field(() => parseOrders([order(), order({ name: "Other", main: false })], [1])), "orders.1.id");
  assert.equal(field(() => parseOrders([order({ id: "no" })], [1])), "orders.0.id");
  assert.equal(field(() => parseOrders([order(), order({ id: "bbbbbbbb", name: "Other" })], [1])), "orders");
  assert.equal(field(() => parseOrders([order({ main: false })], [1])), "orders");
  assert.equal(field(() => parseOrders([order({ films: ["1"] })], [1])), "orders.0.films");
  assert.equal(field(() => parseOrders(Array.from({ length: 21 }, (_, i) => order({ id: `aaaaaaa${String(i).padStart(2, "0")}`, name: `n${i}`, main: i === 0 })), [1])), "orders");
});

test("a list carries its orders, fitted to its films", () => {
  const l = parseList({ title: "T", items: [{ film_id: 1 }, { film_id: 2 }], orders: [order({ films: [2] })] });
  assert.deepEqual(l.orders, [{ id: "aaaaaaaa", name: "My order", main: true, films: [2, 1] }]);
  assert.equal(parseList({ title: "T" }).orders, null);
});
