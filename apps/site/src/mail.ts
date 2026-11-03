/**
 * The one mail this site sends, through Cloudflare Email Service (the `send_email` binding; the domain
 * of MAIL_FROM must be onboarded on the account): the sign-up's confirmation link, which names what was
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
  return pick.updates ? "the OpenClapper updates: one mail when the project moves a step" : "the tester waiting list";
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
  await mailer.send({ to, from: env.MAIL_FROM, subject: `Confirm your email for ${pick.updates && !pick.tester ? "OpenClapper updates" : "the OpenClapper waiting list"}`, text, html });
}

