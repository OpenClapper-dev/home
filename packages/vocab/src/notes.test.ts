import assert from "node:assert/strict";
import { test } from "node:test";
import { clockAt, clockSet, clockStep, clockToggle, parseMarkerAt, parseMarkerPatch } from "./notes.ts";
import { SubmissionError } from "./submissions.ts";

const field = (fn: () => unknown) => { try { fn(); } catch (e) { if (e instanceof SubmissionError) return e.field; throw e; } return null; };

test("marker: a place in seconds or as typed; only what is sent is changed", () => {
  assert.equal(parseMarkerAt(252), 252);
  assert.equal(parseMarkerAt("1:23:45"), 5025);
  assert.equal(field(() => parseMarkerAt(null)), "at");
  assert.equal(field(() => parseMarkerAt(-1)), "at");
  assert.equal(field(() => parseMarkerAt(12.5)), "at");
  assert.deepEqual(parseMarkerPatch({}), {});
  assert.deepEqual(parseMarkerPatch({ title: " The fly ", text: "", still: true, at: "4:12", still_id: null }), { title: "The fly", text: null, still: true, at: 252, still_id: null });
  assert.deepEqual(parseMarkerPatch({ still_id: "abcdefgh23456789" }), { still_id: "abcdefgh23456789" });
  assert.equal(field(() => parseMarkerPatch({ title: 3 })), "title");
  assert.equal(field(() => parseMarkerPatch({ title: "x".repeat(161) })), "title");
  assert.equal(field(() => parseMarkerPatch({ text: "x".repeat(4001) })), "text");
  assert.equal(field(() => parseMarkerPatch({ still: "yes" })), "still");
  assert.equal(field(() => parseMarkerPatch({ still_id: "NOPE" })), "still_id");
  assert.equal(field(() => parseMarkerPatch([])), "body");
});

test("clock: runs from its start, keeps its place when paused, steps either way and never below zero", () => {
  const t0 = 1_000_000;
  let c = { base: 0, since: null as number | null };
  assert.equal(clockAt(c, t0), 0);
  c = clockToggle(c, t0);
  assert.equal(clockAt(c, t0 + 90_500), 90.5);
  c = clockStep(c, -10, t0 + 90_500);
  assert.equal(clockAt(c, t0 + 90_500), 80.5);
  assert.equal(clockAt(c, t0 + 91_500), 81.5); // it runs on after a step
  c = clockToggle(c, t0 + 91_500);
  assert.deepEqual(c, { base: 81.5, since: null });
  assert.equal(clockAt(c, t0 + 999_999), 81.5);
  c = clockStep(c, 5, t0 + 999_999);
  assert.deepEqual(c, { base: 86.5, since: null }); // and stays paused after one
  assert.equal(clockAt(clockStep(c, -1000, t0), t0), 0);
});

test("a typed time sets the clock and leaves it running or paused", () => {
  const t0 = 1_000_000;
  const running = clockSet({ base: 10, since: t0 }, 5400, t0 + 3000);
  assert.equal(clockAt(running, t0 + 5000), 5402);
  const paused = clockSet({ base: 10, since: null }, 90, t0);
  assert.deepEqual(paused, { base: 90, since: null });
});
