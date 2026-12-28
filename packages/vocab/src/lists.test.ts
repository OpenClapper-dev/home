import assert from "node:assert/strict";
import { test } from "node:test";
import { formatTimecode, IMPORT_MAX, isSafeHref, matchImport, parseArticle, parseDoc, parseImport, parseList, parseTags, parseTimecode, stillIds } from "./lists.ts";
import type { SubmissionError } from "./submissions.ts";

const field = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SubmissionError).field; } return null; };

test("list: a title is required; note, commentary, rating, tags and what is the author's alone are optional per film; a film is on a list once", () => {
  assert.deepEqual(parseList({ title: " Westerns ", items: [{ film_id: 3114 }, { film_id: 335, note: " twice ", commentary: " One.\n\nTwo. ", rating: 9, tags: ["#Leone", "leone", " wide  screen "], active: false, watched: true, private_note: " lend it " }] }), {
    title: "Westerns", intro: null, published: false, orders: null,
    items: [{ film_id: 3114, note: null, commentary: null, rating: null, tags: [], active: true, watched: false, seen: null, private_note: null }, { film_id: 335, note: null, commentary: { title: null, abstract: null, parts: [{ kind: "text", blocks: [{ type: "p", spans: [{ text: "One." }] }, { type: "p", spans: [{ text: "Two." }] }] }] }, rating: 9, tags: ["Leone", "wide screen"], active: false, watched: true, seen: null, private_note: "lend it" }],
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

test("article: names any number of films, also none", () => {
  assert.deepEqual(parseArticle({}), { title: "", body: { blocks: [] }, published: false, spoilers: false, films: [] });
  assert.deepEqual(parseArticle({ title: "Ford", published: true, films: [3114, 3114, 11697] }).films, [3114, 11697]);
  assert.equal(parseArticle({ spoilers: true }).spoilers, true);
  assert.equal(field(() => parseArticle({ films: ["x"] })), "films");
});

test("import: a list of films or one under films; a film needs a title or a tmdb id; at most 200; mistakes are named with their place", () => {
  assert.deepEqual(parseImport({ films: [{ name: " Stagecoach ", year: 1939, in_library: true }, { tmdb: 3114, rating: 10, tags: ["Ford"], watched: true, public: false, private_note: " mine " }] }), [
    { title: "Stagecoach", year: 1939, tmdb: null, note: null, commentary: null, rating: null, tags: [], active: true, watched: false, private_note: null },
    { title: null, year: null, tmdb: 3114, note: null, commentary: null, rating: 10, tags: ["Ford"], active: false, watched: true, private_note: "mine" },
  ]);
  assert.equal(parseImport([{ title: "Rio Bravo" }]).length, 1);
  assert.equal(field(() => parseImport({ movies: [] })), "films");
  assert.equal(field(() => parseImport([])), "films");
  assert.equal(field(() => parseImport(Array.from({ length: IMPORT_MAX + 1 }, () => ({ title: "x" })))), "films");
  assert.equal(field(() => parseImport([{ title: "x" }, { year: 1950 }])), "films.1");
  assert.equal(field(() => parseImport([{ title: "x", year: "1950" }])), "films.0.year");
  assert.equal(field(() => parseImport([{ title: "x", rating: 11 }])), "films.0.rating");
});

test("import matching: one film by title and year is it; anything less sure is offered, the nearest years first; nothing found is nothing", () => {
  const hits = [{ id: 1, title: "True Grit", original_title: null, year: 2010 }, { id: 2, title: "True Grit", original_title: null, year: 1969 }, { id: 3, title: "Pat Garrett & Billy the Kid", original_title: null, year: 1973 }, { id: 4, title: "Il grande silenzio", original_title: "The Great Silence", year: 1968 }];
  assert.deepEqual(matchImport({ title: "True Grit", year: 1969 }, hits), { kind: "exact", hit: hits[1] });
  assert.deepEqual(matchImport({ title: "Pat Garrett and Billy the Kid", year: 1973 }, hits), { kind: "exact", hit: hits[2] });
  assert.deepEqual(matchImport({ title: "the great silence", year: 1968 }, hits), { kind: "exact", hit: hits[3] });
  assert.deepEqual(matchImport({ title: "True Grit", year: null }, hits), { kind: "choose", hits });
  assert.deepEqual(matchImport({ title: "True Grit", year: 1970 }, hits), { kind: "choose", hits: [hits[1], hits[0], hits[2], hits[3]] });
  assert.deepEqual(matchImport({ title: "True Grit", year: 1969 }, [hits[1], { ...hits[1], id: 9 }]).kind, "choose");
  assert.deepEqual(matchImport({ title: "Nothing", year: 1950 }, []), { kind: "none" });
});

test("a list keeps one spelling per tag: the first one", () => {
  const l = parseList({ title: "T", items: [{ film_id: 1, tags: ["Snow", "noir"] }, { film_id: 2, tags: ["SNOW", "Noir", "new"] }, { film_id: 3, tags: ["snow"] }] });
  assert.deepEqual(l.items.map((i) => i.tags), [["Snow", "noir"], ["Snow", "noir", "new"], ["Snow"]]);
});

test("how often a film was watched: a count where it is said, else the tick", () => {
  const l = parseList({ title: "T", items: [{ film_id: 1, seen: 3 }, { film_id: 2, seen: 0, watched: true }, { film_id: 3, watched: true }, { film_id: 4 }] });
  assert.deepEqual(l.items.map((i) => [i.seen, i.watched]), [[3, true], [0, false], [null, true], [null, false]]);
  assert.throws(() => parseList({ title: "T", items: [{ film_id: 1, seen: -1 }] }));
  assert.throws(() => parseList({ title: "T", items: [{ film_id: 1, seen: 1.5 }] }));
});

test("an entry has a note or a commentary: with a commentary the note is dropped", () => {
  const l = parseList({ title: "T", items: [{ film_id: 1, note: "short" }, { film_id: 2, note: "short", commentary: { abstract: "Longer." } }] });
  assert.deepEqual(l.items.map((i) => [i.note, i.commentary?.abstract ?? null]), [["short", null], [null, "Longer."]]);
});
