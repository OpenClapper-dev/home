import assert from "node:assert/strict";
import { test } from "node:test";
import { parseSignup } from "./signup.ts";
import type { SubmissionError } from "./submissions.ts";

const field = (fn: () => unknown) => { try { fn(); } catch (e) { return (e as SubmissionError).field; } return null; };
const ok = { email: " me@example.org ", username: " john.ford-56 ", motivation: " Lists of Westerns. ", background: "industry" };

test("sign-up request: email, a username, the motivation and the background are all required", () => {
  assert.deepEqual(parseSignup(ok), { email: "me@example.org", username: "john.ford-56", motivation: "Lists of Westerns.", background: "industry" });
  assert.equal(field(() => parseSignup({ ...ok, email: "nope" })), "email");
  for (const username of ["ab", "x".repeat(31), "with space", "-lead", "trail.", "ümlaut"]) assert.equal(field(() => parseSignup({ ...ok, username })), "username");
  assert.equal(field(() => parseSignup({ ...ok, motivation: " " })), "motivation");
  assert.equal(field(() => parseSignup({ ...ok, motivation: "x".repeat(1001) })), "motivation");
  assert.equal(parseSignup({ ...ok, motivation: "x".repeat(1000), background: "fan" }).background, "fan");
  assert.equal(field(() => parseSignup({ ...ok, background: "both" })), "background");
  assert.equal(field(() => parseSignup("x")), "body");
});
