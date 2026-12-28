import assert from "node:assert/strict";
import { test } from "node:test";
import { commentaryFromText, commentaryMarkers, commentaryStills, parseCommentary, withoutStill } from "./commentary.ts";
import { SubmissionError } from "./submissions.ts";

const field = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SubmissionError).field; } return null; };

test("commentary: markers with a time, text between with only what a commentary has", () => {
  const c = parseCommentary({
    title: " Waiting ", abstract: " Six places. ",
    parts: [
      { kind: "text", blocks: [{ type: "h2", spans: [{ text: "A heading", b: true }] }, { type: "quote", spans: [{ text: "said", i: true, href: "https://example.org" }] }, { type: "still", id: "abcdefgh12", caption: "" }, { type: "p", spans: [{ text: "  " }] }] },
      { kind: "marker", at: "4:12", title: " The fly ", text: "", still: "abcdefgh12" },
      { kind: "marker", at: 791 },
      { kind: "text", blocks: [] },
    ],
  })!;
  assert.deepEqual(c, {
    title: "Waiting", abstract: "Six places.",
    parts: [
      { kind: "text", blocks: [{ type: "p", spans: [{ text: "A heading", b: true }] }, { type: "quote", spans: [{ text: "said", i: true }] }] },
      { kind: "marker", at: 252, title: "The fly", text: null, still: "abcdefgh12" },
      { kind: "marker", at: 791, title: null, text: null, still: null },
    ],
  });
  assert.deepEqual(commentaryStills(c), ["abcdefgh12"]);
  assert.equal(commentaryMarkers(c), 2);
  assert.deepEqual(commentaryStills(withoutStill(c, "abcdefgh12")), []);
});

test("commentary: nothing in it is none; a plain text is one text section", () => {
  assert.equal(parseCommentary(null), null);
  assert.equal(parseCommentary({ title: " ", parts: [{ kind: "text", blocks: [] }] }), null);
  assert.equal(parseCommentary("  "), null);
  assert.deepEqual(parseCommentary("One.\n\nTwo."), commentaryFromText("One.\n\nTwo."));
  assert.deepEqual(commentaryFromText(" One.\n\n\n Two. ")!.parts, [{ kind: "text", blocks: [{ type: "p", spans: [{ text: "One." }] }, { type: "p", spans: [{ text: "Two." }] }] }]);
});

test("commentary: what is wrong is named with its place", () => {
  assert.equal(field(() => parseCommentary(7)), "commentary");
  assert.equal(field(() => parseCommentary({ parts: [{ kind: "marker" }] })), "commentary.parts.0.at");
  assert.equal(field(() => parseCommentary({ parts: [{ kind: "marker", at: 1, still: "NOT AN ID" }] })), "commentary.parts.0.still");
  assert.equal(field(() => parseCommentary({ parts: [{ kind: "film" }] })), "commentary.parts.0");
  assert.equal(field(() => parseCommentary({ abstract: "x".repeat(601) })), "commentary.abstract");
  assert.equal(field(() => parseCommentary({ parts: Array.from({ length: 301 }, () => ({ kind: "marker", at: 1 })) })), "commentary.parts");
});
