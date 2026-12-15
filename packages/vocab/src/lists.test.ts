import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTimecode, isSafeHref, parseArticle, parseDoc, parseList, parseTags, parseTimecode, stillIds } from "./lists.ts";
import type { SubmissionError } from "./submissions.ts";

const field = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SubmissionError).field; } return null; };

test("list: a title is required; note, rating, tags and what is the author's alone are optional per film; a film is on a list once", () => {
  assert.deepEqual(parseList({ title: " Westerns ", items: [{ film_id: 3114 }, { film_id: 335, note: " twice ", rating: 9, tags: ["#Leone", "leone", " wide  screen "], active: false, watched: true, private_note: " lend it " }] }), {
    title: "Westerns", intro: null, published: false,
    items: [{ film_id: 3114, note: null, rating: null, tags: [], active: true, watched: false, private_note: null }, { film_id: 335, note: "twice", rating: 9, tags: ["Leone", "wide screen"], active: false, watched: true, private_note: "lend it" }],
  });
  assert.equal(field(() => parseList({ title: " " })), "title");
  assert.equal(field(() => parseList({ title: "x", items: [{ film_id: 1 }, { film_id: 1 }] })), "items.1");
  assert.equal(field(() => parseList({ title: "x", items: [{ film_id: "1" }] })), "items.0");
  assert.equal(field(() => parseList({ title: "x", items: [{ film_id: 1, rating: 11 }] })), "items.0.rating");
  assert.equal(field(() => parseList({ title: "x", items: [{ film_id: 1, rating: 7.5 }] })), "items.0.rating");
  assert.equal(field(() => parseTags(Array.from({ length: 13 }, (_, i) => `t${i}`), "tags")), "tags");
});

test("document: known blocks only, marks kept, equal runs joined, empty runs dropped, links checked", () => {
  const doc = parseDoc({ blocks: [
    { type: "p", spans: [{ text: "a" }, { text: "b" }, { text: "" }, { text: "c", b: true, i: true, href: "https://example.org/x" }] },
    { type: "still", id: "abcdefgh2345", caption: " The doorway " },
    { type: "li", spans: [] },
    { type: "h2", spans: [{ text: "x" }] },
    { type: "ol", spans: [{ text: "one" }] },
    { type: "space", size: "m" },
  ] });
  assert.deepEqual(doc.blocks, [
    { type: "p", spans: [{ text: "ab" }, { text: "c", b: true, i: true, href: "https://example.org/x" }] },
    { type: "still", id: "abcdefgh2345", caption: "The doorway" },
    { type: "li", spans: [] },
    { type: "h2", spans: [{ text: "x" }] },
    { type: "ol", spans: [{ text: "one" }] },
    { type: "space", size: "m" },
  ]);
  assert.deepEqual(stillIds({ blocks: [...doc.blocks, doc.blocks[1]] }), ["abcdefgh2345"]);
  assert.equal(field(() => parseDoc({ blocks: [{ type: "script", spans: [] }] })), "body.0");
  assert.equal(field(() => parseDoc({ blocks: [{ type: "h4", spans: [] }] })), "body.0");
  assert.equal(field(() => parseDoc({ blocks: [{ type: "space", size: "xl" }] })), "body.0");
  assert.equal(field(() => parseDoc({ blocks: [{ type: "p", spans: [{ text: "x", href: "javascript:alert(1)" }] }] })), "body.0");
  assert.equal(field(() => parseDoc({ blocks: [{ type: "still", id: "../x" }] })), "body.0");
  assert.equal(field(() => parseDoc("<p>")), "body");
  assert.equal(isSafeHref("mailto:a@example.org"), true);
  assert.equal(isSafeHref("data:text/html,x"), false);
});

test("timecode: typed as h:mm:ss, m:ss or seconds, kept as seconds", () => {
  assert.deepEqual([parseTimecode("1:23:45"), parseTimecode("83:45"), parseTimecode(" 7 "), parseTimecode(5025), parseTimecode(""), parseTimecode(null)], [5025, 5025, 7, 5025, null, null]);
  assert.equal(formatTimecode(5025), "1:23:45");
  assert.equal(formatTimecode(7), "0:00:07");
  for (const bad of ["1:75:00", "abc", "1:2:3:4", -1, 1.5, 90000]) assert.equal(field(() => parseTimecode(bad)), "timecode");
});

test("article: related to any number of films and lists, also none", () => {
  assert.deepEqual(parseArticle({}), { title: "", body: { blocks: [] }, published: false, spoilers: false, films: [], lists: [] });
  assert.deepEqual(parseArticle({ title: "Ford", published: true, films: [3114, 3114, 11697], lists: ["abcdefgh2345"] }).films, [3114, 11697]);
  assert.equal(parseArticle({ spoilers: true }).spoilers, true);
  assert.equal(field(() => parseArticle({ films: ["x"] })), "films");
  assert.equal(field(() => parseArticle({ lists: ["UPPER"] })), "lists");
});
