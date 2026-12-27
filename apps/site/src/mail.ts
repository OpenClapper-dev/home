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
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#141415">
<p>Thanks for your interest in OpenClapper.</p>
<p>Please confirm your email address to join ${escapeHtml(what)}:</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0B45D9;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">Confirm my email</a></p>
<p style="color:#52524F;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p style="color:#52524F;font-size:14px">The link works for 7 days. If you did not sign up, ignore this mail: nothing is kept without a confirmation.</p>
<p style="color:#52524F;font-size:14px">openclapper.org</p>
</body></html>`;
  await mailer.send({ to, from: env.MAIL_FROM, subject: `Confirm your email for ${pick.updates && !pick.tester ? "the OpenClapper alpha notification" : "the OpenClapper waiting list"}`, text, html });
}

/**
 * The mail that comes with an account: the owner made the account, or sends the link for a new
 * password. It carries the one link through which the password is set; no password is
 * ever mailed or shown.
 */
export async function sendAccountMail(mailer: Mailer, env: { MAIL_FROM: string; SITE_URL: string }, to: string, name: string, link: string, kind: "created" | "reset"): Promise<void> {
  const say = {
    created: { subject: "An account at openclapper.org was made for you", lines: [`An account at openclapper.org was made for you, ${name}.`, "Set your password to sign in:", "After that you can keep film lists, write articles and collect stills."], button: "Set my password" },
    reset: { subject: "Set a new password for your OpenClapper account", lines: [`Here is the link to set a new password for your OpenClapper account, ${name}.`, "Set a new password:", "Your current password keeps working until you set a new one."], button: "Set a new password" },
  }[kind];
  const fine = "The link works once, for 7 days. If you did not expect this mail, ignore it.";
  const text = [say.lines[0], "", say.lines[1], link, "", say.lines[2], "", fine, "", "openclapper.org"].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#141415">
<p>${escapeHtml(say.lines[0])}</p>
<p>${escapeHtml(say.lines[1])}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0B45D9;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">${say.button}</a></p>
<p style="color:#52524F;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p>${escapeHtml(say.lines[2])}</p>
<p style="color:#52524F;font-size:14px">${escapeHtml(fine)}</p>
<p style="color:#52524F;font-size:14px">openclapper.org</p>
</body></html>`;
  await mailer.send({ to, from: env.MAIL_FROM, subject: say.subject, text, html });
}

/**
 * The link that confirms that an address goes from the notification list. It
 * leads to a page with a button: opening it deletes nothing (src/deletion.ts).
 */
export async function sendDeletionMail(mailer: Mailer, env: { MAIL_FROM: string }, to: string, link: string): Promise<void> {
  const say = { subject: "Confirm that you want your address removed from OpenClapper", lines: ["Someone, hopefully you, asked to remove this address from openclapper.org.", "Open this page and press the button there to confirm:", "Your address is then deleted from the alpha notification list."], button: "Go to the confirmation", fine: "If this was not you, ignore this mail: nothing changes." };
  const fine = `The link works for 24 hours. ${say.fine}`;
  const text = [say.lines[0], "", say.lines[1], link, "", say.lines[2], "", fine, "", "openclapper.org"].join("\n");
  const html = `<!doctype html><html><body style="font-family:system-ui,sans-serif;line-height:1.5;color:#141415">
<p>${escapeHtml(say.lines[0])}</p>
<p>${escapeHtml(say.lines[1])}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 16px;background:#0B45D9;color:#fff;border-radius:6px;text-decoration:none;font-weight:600">${say.button}</a></p>
<p style="color:#52524F;font-size:14px">Or open this link: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>
<p>${escapeHtml(say.lines[2])}</p>
<p style="color:#52524F;font-size:14px">${escapeHtml(fine)}</p>
<p style="color:#52524F;font-size:14px">openclapper.org</p>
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
