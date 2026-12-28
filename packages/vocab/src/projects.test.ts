import assert from "node:assert/strict";
import { test } from "node:test";
import { parseProject, youtubeEmbedUrl, youtubeId } from "./projects.ts";
import { SubmissionError } from "./submissions.ts";

const field = (fn: () => unknown) => { try { fn(); } catch (e) { if (e instanceof SubmissionError) return e.field; throw e; } return null; };
const ID = "dQw4w9WgXcQ";

test("youtube: the video's id from every address YouTube gives for it, and from nothing else", () => {
  for (const v of [ID, ` ${ID} `, `https://www.youtube.com/watch?v=${ID}`, `https://youtube.com/watch?v=${ID}&t=42s`, `http://m.youtube.com/watch?feature=share&v=${ID}`, `https://youtu.be/${ID}?si=abc`, `youtu.be/${ID}`, `https://www.youtube.com/embed/${ID}`, `https://www.youtube-nocookie.com/embed/${ID}?rel=0`, `https://www.youtube.com/shorts/${ID}`, `https://www.youtube.com/live/${ID}`]) assert.equal(youtubeId(v), ID, v);
  for (const v of ["", "hello", "https://vimeo.com/123456789", `https://evil.example/watch?v=${ID}`, `https://www.youtube.com.evil.example/watch?v=${ID}`, "https://www.youtube.com/watch?v=short", "https://www.youtube.com/@channel", `https://www.youtube.com/watch?v=${ID}x`, `javascript:alert("${ID}")`]) assert.equal(youtubeId(v), null, v);
  assert.equal(youtubeEmbedUrl(ID), `https://www.youtube-nocookie.com/embed/${ID}?autoplay=1&rel=0`);
});

test("project: a name is required; episodes are named, in order, by their ids, and their film is a YouTube id", () => {
  assert.deepEqual(parseProject({ name: " Ruinenlust " }), { name: "Ruinenlust", description: null, published: false, episodes: [] });
  assert.deepEqual(parseProject({ name: "Ruinenlust", description: " Lost places. ", published: true, episodes: [{ id: "abcdefgh2345", name: " The spa hotel ", description: "", youtube: `https://youtu.be/${ID}` }, { id: "abcdefgh2346", name: "Depot" }] }), {
    name: "Ruinenlust", description: "Lost places.", published: true,
    episodes: [{ id: "abcdefgh2345", name: "The spa hotel", description: null, youtube: ID, stills: null, bts: null }, { id: "abcdefgh2346", name: "Depot", description: null, youtube: null, stills: null, bts: null }],
  });
  assert.equal(field(() => parseProject({ name: " " })), "name");
  assert.equal(field(() => parseProject({ name: "x".repeat(161) })), "name");
  assert.equal(field(() => parseProject({ name: "x", episodes: {} })), "episodes");
  assert.equal(field(() => parseProject({ name: "x", episodes: [{ name: "no id" }] })), "episodes.0");
  assert.equal(field(() => parseProject({ name: "x", episodes: [{ id: "abcdefgh2345", name: "a" }, { id: "abcdefgh2345", name: "twice" }] })), "episodes.1");
  assert.equal(field(() => parseProject({ name: "x", episodes: [{ id: "abcdefgh2345", name: "" }] })), "episodes.0.name");
  assert.equal(field(() => parseProject({ name: "x", episodes: [{ id: "abcdefgh2345", name: "a", youtube: "https://vimeo.com/1" }] })), "episodes.0.youtube");
  assert.equal(field(() => parseProject({ name: "x", episodes: [{ id: "abcdefgh2345", name: "a", youtube: 7 }] })), "episodes.0.youtube");
  assert.equal(field(() => parseProject({ name: "x", episodes: Array.from({ length: 201 }, () => ({})) })), "episodes");
});

test("an episode's galleries: pictures by id with a caption, each once; a gallery that is not sent is left alone", () => {
  const p = parseProject({ name: "P", episodes: [{ id: "abcdefgh1234", name: "One", stills: [{ id: "pic00000001", caption: " The pool " }, { id: "pic00000002" }], bts: [] }, { id: "abcdefgh5678", name: "Two" }] });
  assert.deepEqual([p.episodes[0].stills, p.episodes[0].bts, p.episodes[1].stills, p.episodes[1].bts], [[{ id: "pic00000001", caption: "The pool" }, { id: "pic00000002", caption: null }], [], null, null]);
  const field = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as { field: string }).field; } return null; };
  assert.equal(field(() => parseProject({ name: "P", episodes: [{ id: "abcdefgh1234", name: "One", stills: [{ id: "pic00000001" }], bts: [{ id: "pic00000001" }] }] })), "episodes.0.bts.0");
  assert.equal(field(() => parseProject({ name: "P", episodes: [{ id: "abcdefgh1234", name: "One", stills: Array.from({ length: 41 }, (_, i) => ({ id: `pic000000${String(i).padStart(2, "0")}` })) }] })), "episodes.0.stills");
  assert.equal(field(() => parseProject({ name: "P", episodes: [{ id: "abcdefgh1234", name: "One", bts: "x" }] })), "episodes.0.bts");
});
