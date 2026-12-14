/**
 * A request for an account in the community (issue #16). There is no open registration: a person
 * asks, confirms the email, and the owner decides after getting in touch. This is what the form asks.
 */
import { LIMITS, SubmissionError } from "./submissions.ts";

export const SIGNUP_LIMITS = { usernameMin: 3, usernameMax: 30, motivation: 1000 } as const;

/** Letters, digits, dot, hyphen and underscore; it starts and ends with a letter or a digit. */
export const USERNAME = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;

/** Works or has worked in filmmaking in any capacity, or comes to it as someone who loves films. */
export const BACKGROUNDS = ["industry", "fan"] as const;
export type Background = (typeof BACKGROUNDS)[number];
export const BACKGROUND_LABEL: Record<Background, string> = { industry: "I work, or have worked, in filmmaking", fan: "I love films, without working in the industry" };

export interface SignupRequest {
  email: string;
  username: string;
  /** In the person's words: why they want in, what they would share or improve. */
  motivation: string;
  background: Background;
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function parseSignup(v: unknown): SignupRequest {
  if (typeof v !== "object" || v === null || Array.isArray(v)) throw new SubmissionError("body", "expected an object");
  const b = v as Record<string, unknown>;
  const email = typeof b.email === "string" ? b.email.trim() : "";
  if (!email) throw new SubmissionError("email", "email is required");
  if (email.length > LIMITS.email || !EMAIL.test(email)) throw new SubmissionError("email", "this does not look like an email address");
  const username = typeof b.username === "string" ? b.username.trim() : "";
  if (username.length < SIGNUP_LIMITS.usernameMin || username.length > SIGNUP_LIMITS.usernameMax) throw new SubmissionError("username", `a username has ${SIGNUP_LIMITS.usernameMin} to ${SIGNUP_LIMITS.usernameMax} characters`);
  if (!USERNAME.test(username)) throw new SubmissionError("username", "a username is letters, digits, dots, hyphens and underscores, and starts and ends with a letter or digit");
  const motivation = typeof b.motivation === "string" ? b.motivation.trim() : "";
  if (!motivation) throw new SubmissionError("motivation", "a few words on why you want to join");
  if (motivation.length > SIGNUP_LIMITS.motivation) throw new SubmissionError("motivation", `longer than ${SIGNUP_LIMITS.motivation} characters`);
  if (!(BACKGROUNDS as readonly string[]).includes(b.background as string)) throw new SubmissionError("background", "pick the one that fits");
  return { email, username, motivation, background: b.background as Background };
}
