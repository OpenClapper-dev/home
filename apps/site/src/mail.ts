/**
 * The one mail this site sends, through Resend.s REST API (issue #14; the domain of MAIL_FROM must be
 * verified at Resend): the sign-up.s confirmation link, which names what was
 * picked (the tester waiting list, the Call Sheet, or both). A request's email gets no mail: an
 * unverified address must not make the site send anything. Text and HTML both; no tracking, no images.
 */
export interface Mailer {
  send(message: { to: string; from: string; subject: string; text: string; html: string }): Promise<unknown>;
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** What the person picked, in words: "the tester waiting list", "the Call Sheet", or both. */
export function pickedWords(pick: { tester: boolean; updates: boolean }): string {
  if (pick.tester && pick.updates) return "the tester waiting list and the Call Sheet";
  return pick.updates ? "the OpenClapper alpha notification: one mail when the alpha starts" : "the tester waiting list";
}

export async function sendConfirmation(mailer: Mailer, env: { MAIL_FROM: string; SITE_URL: string }, to: string, token: string, pick: { tester: boolean; updates: boolean }): Promise<void> {
  const link = `${env.SITE_URL.replace(/\/$/, "")}/api/waitlist/confirm/${token}`;
  const what = pickedWords(pick);
  const text = [
    "Thanks for your interest in OpenClapper.",
    "",
    `Please confirm your email address to join ${what}:`,
    link,
    "",
    "The link works for 7 days. If you did not sign up, ignore this mail: nothing is kept without a confirmation.",
    "",
    "openclapper.org",
  ].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#0B0B0C">
<p>Thanks for your interest in OpenClapper.</p>
<p>Please confirm your email address to join ${escapeHtml(what)}:</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0040D8;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Confirm my email</a></p>
<p style="color:#46464C;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p style="color:#46464C;font-size:14px">The link works for 7 days. If you did not sign up, ignore this mail: nothing is kept without a confirmation.</p>
<p style="color:#46464C;font-size:14px">openclapper.org</p>
</body></html>`;
  await mailer.send({ to, from: env.MAIL_FROM, subject: `Confirm your email for ${pick.updates && !pick.tester ? "the OpenClapper alpha notification" : "the OpenClapper waiting list"}`, text, html });
}

/** The confirmation link of a request for a community account. It says that a person decides, so nobody waits for an automatic answer. */
export async function sendSignupConfirmation(mailer: Mailer, env: { MAIL_FROM: string; SITE_URL: string }, to: string, token: string, username: string): Promise<void> {
  const link = `${env.SITE_URL.replace(/\/$/, "")}/api/signup/confirm/${token}`;
  const lines = [
    `You asked for an account in the OpenClapper community, as ${username}.`,
    "Please confirm your email address:",
    "Once it is confirmed, your request goes to the maintainer, who reads every request and writes back in person. That can take a few days.",
    "The link works for 7 days. If you did not ask for an account, ignore this mail: nothing is kept without a confirmation.",
  ];
  const text = [lines[0], "", lines[1], link, "", lines[2], "", lines[3], "", "openclapper.org"].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#0B0B0C">
<p>${escapeHtml(lines[0])}</p>
<p>${escapeHtml(lines[1])}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0040D8;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Confirm my email</a></p>
<p style="color:#46464C;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p>${escapeHtml(lines[2])}</p>
<p style="color:#46464C;font-size:14px">${escapeHtml(lines[3])}</p>
<p style="color:#46464C;font-size:14px">openclapper.org</p>
</body></html>`;
  await mailer.send({ to, from: env.MAIL_FROM, subject: "Confirm your email to ask for an OpenClapper community account", text, html });
}

/**
 * The mail that comes with an account: a request was approved, the owner made the account, or a new
 * password was asked for. It carries the one link through which the password is set; no password is
 * ever mailed or shown.
 */
export async function sendAccountMail(mailer: Mailer, env: { MAIL_FROM: string; SITE_URL: string }, to: string, name: string, link: string, kind: "approved" | "created" | "reset"): Promise<void> {
  const say = {
    approved: { subject: "Your OpenClapper community account is approved", lines: [`Your request for an account in the OpenClapper community is approved, ${name}. Welcome.`, "Set your password to sign in:", "After that you can publish film lists right away, and write articles, which the maintainer reads before they are public."], button: "Set my password" },
    created: { subject: "An account in the OpenClapper community was made for you", lines: [`An account in the OpenClapper community was made for you, ${name}.`, "Set your password to sign in:", "After that you can publish film lists right away, and write articles, which the maintainer reads before they are public."], button: "Set my password" },
    reset: { subject: "Set a new password for your OpenClapper community account", lines: [`Here is the link to set a new password for your OpenClapper community account, ${name}.`, "Set a new password:", "Your current password keeps working until you set a new one."], button: "Set a new password" },
  }[kind];
  const fine = "The link works once, for 7 days. If you did not expect this mail, ignore it.";
  const text = [say.lines[0], "", say.lines[1], link, "", say.lines[2], "", fine, "", "openclapper.org"].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#0B0B0C">
<p>${escapeHtml(say.lines[0])}</p>
<p>${escapeHtml(say.lines[1])}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0040D8;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">${say.button}</a></p>
<p style="color:#46464C;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p>${escapeHtml(say.lines[2])}</p>
<p style="color:#46464C;font-size:14px">${escapeHtml(fine)}</p>
<p style="color:#46464C;font-size:14px">openclapper.org</p>
</body></html>`;
  await mailer.send({ to, from: env.MAIL_FROM, subject: say.subject, text, html });
}

/**
 * What an author is told by mail about an article in review: the owner wrote in its conversation,
 * it came back, or it is public. The mail says that and links there; the words themselves stay on the site.
 */
export async function sendReviewMail(mailer: Mailer, env: { MAIL_FROM: string }, to: string, name: string, title: string, link: string, kind: "message" | "approved" | "returned"): Promise<void> {
  const say = {
    message: { subject: `A message about your article "${title}"`, line: `The maintainer wrote to you about your article "${title}", ${name}.`, button: "Read and answer" },
    returned: { subject: `Your article "${title}" is back with you`, line: `Your article "${title}" came back from review, ${name}: see what the maintainer wrote, change what you want, and submit it again.`, button: "Open the article" },
    approved: { subject: `Your article "${title}" is public`, line: `Your article "${title}" is approved and public, ${name}.`, button: "See it" },
  }[kind];
  const text = [say.line, "", link, "", "openclapper.org"].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#0B0B0C">
<p>${escapeHtml(say.line)}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0040D8;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">${say.button}</a></p>
<p style="color:#46464C;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p style="color:#46464C;font-size:14px">openclapper.org</p>
</body></html>`;
  await mailer.send({ to, from: env.MAIL_FROM, subject: say.subject, text, html });
}

/**
 * The link that confirms a deletion, of an account or of an address on the notification list. It
 * leads to a page with a button: opening it deletes nothing (src/deletion.ts).
 */
export async function sendDeletionMail(mailer: Mailer, env: { MAIL_FROM: string }, to: string, link: string, kind: "account" | "address", name = ""): Promise<void> {
  const say = {
    account: { subject: "Confirm that you want to delete your OpenClapper account", lines: [`You asked to delete your account in the OpenClapper community, ${name}.`, "Open this page and press the button there to confirm:", "Your account, lists, articles and stills are then deleted for good. Nothing is deleted before that."], button: "Go to the confirmation", fine: "If this was not you, do not confirm, and change your password: whoever asked knew it." },
    address: { subject: "Confirm that you want your address removed from OpenClapper", lines: ["Someone, hopefully you, asked to remove this address from openclapper.org.", "Open this page and press the button there to confirm:", "Your address is then deleted from the alpha notification list, and with it a request for an account that is still open or was turned down."], button: "Go to the confirmation", fine: "If this was not you, ignore this mail: nothing changes." },
  }[kind];
  const fine = `The link works for 24 hours. ${say.fine}`;
  const text = [say.lines[0], "", say.lines[1], link, "", say.lines[2], "", fine, "", "openclapper.org"].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#0B0B0C">
<p>${escapeHtml(say.lines[0])}</p>
<p>${escapeHtml(say.lines[1])}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0040D8;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">${say.button}</a></p>
<p style="color:#46464C;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p>${escapeHtml(say.lines[2])}</p>
<p style="color:#46464C;font-size:14px">${escapeHtml(fine)}</p>
<p style="color:#46464C;font-size:14px">openclapper.org</p>
</body></html>`;
  await mailer.send({ to, from: env.MAIL_FROM, subject: say.subject, text, html });
}

const RESEND = "https://api.resend.com/emails";

/** Resend's send endpoint: one JSON POST with the API key as a bearer token; anything but 2xx is an error with Resend's message. */
export function resendMailer(apiKey: string, fetchImpl: typeof fetch = fetch): Mailer {
  return {
    async send(m) {
      const res = await fetchImpl(RESEND, { method: "POST", headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" }, body: JSON.stringify({ from: m.from, to: [m.to], subject: m.subject, text: m.text, html: m.html }) });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as { message?: string } | null;
        throw new Error(`resend ${res.status}: ${body?.message ?? "no message"}`);
      }
      return res.json();
    },
  };
}

/**
 * The mailer for a request: tests inject one; a deployment has RESEND_API_KEY; local development without
 * a key logs the mail (with the link) instead of sending; anything else fails the send, not the request.
 */
export function mailerFor(env: { MAILER?: Mailer; RESEND_API_KEY?: string }, local: boolean): Mailer {
  if (env.MAILER) return env.MAILER;
  if (env.RESEND_API_KEY) return resendMailer(env.RESEND_API_KEY);
  if (local) return { async send(m) { console.log(`mail (not sent, no RESEND_API_KEY): to ${m.to}, "${m.subject}"\n${m.text}`); return { id: "local" }; } };
  return { async send() { throw new Error("RESEND_API_KEY is not set"); } };
}
