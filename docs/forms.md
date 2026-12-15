# The forms

Both forms are anonymous, need no account, and are behind Turnstile. A submission is validated with
`packages/vocab` (`parseWaitlist`, `parseRequest`), on the page before sending and again in the Worker.
A 400 names the field (`{ error, field }`) and the page shows it under that field.

## About you (both forms)

Required on both forms, no name anywhere: the **film systems** worked in (many: German, US / International,
Other), **positions** (many, from `packages/vocab/src/positions.ts`, grouped by department, with a filter
that also hits the German titles; "Other" requires a free text), **years in the industry** as a band
(`lt1`, `1-3`, `3-6`, `6-9`, `9-12`, `12+`), and the **languages** to test or answer questions in (many:
German, English, Other; "Other" requires the language). Departments are derived from the positions, never asked.
The owner needs all of it to see which direction input comes from and to pick a varied group of testers.

## Sign-up: the tester waiting list and the Call Sheet

One form, one table (`waitlist`). Fields: **email**; **what for** (`tester`, the default, and/or `updates`,
the Call Sheet: a mail whenever the plan moves a step; at least one); for testers the **platforms** they
could test on (`web`, `android`, `ios`; at least one); about you. All required.

Double opt-in: the Worker stores the row unconfirmed with a 48-hex token and sends the confirmation
link (`/api/waitlist/confirm/<token>`) through Resend. The link confirms once and lands on
`/app?confirmed=yes#waitlist` (a banner on the page). The token stays on the row: the same link opened again
lands on `/app?confirmed=already#waitlist` ("you are already on the list"; whoever has the link got the mail).
An unknown or older than 7-day link lands on `/app?confirmed=no#waitlist`. Signing up again with a confirmed
address, or within 10 minutes of the last mail, stores and sends nothing; the page answers as for a new
address either way, so the form never tells whether an address is on the list.

The form never reveals whether an address is on the list: a confirmed address answers like a new one
(no mail); an unconfirmed one gets the mail again, with a fresh token, at most once per 10 minutes.
A failed mail keeps the row and answers 502, so the person can try again.

The admin view marks confirmed rows as invited and exports the confirmed ones as CSV (`/admin/api/waitlist.csv`).

## Feature requests

One submission carries one or many **entries**: optional title, required text, and per entry "ask me
questions while it takes shape". Then once per submission: about you (required), and an **email**,
optional, required once an entry asks for questions. No mail goes to it (it is unverified, and an
automatic mail would let anyone make the site write to any address). Without an email the submission
is anonymous.

Stored as one `requests` row and one `request_entries` row per entry, in order. The admin view shows
them per submission with a status (new / seen / done).

## Drafts

Each form keeps its unsent state in `localStorage` (`draft:waitlist`, `draft:requests`), written on
every change, restored on the next visit with a "Start over" link, cleared when the form was sent.
Sent submissions are not kept in the browser (the owner's choice). Storage being unavailable just
means no draft.

## The short page's form (until the alpha)

Until the alpha starts, the application's page (`openclapper.org/app`; the front page is the two doors, docs/lists.md) is a short page
(`apps/site/ui/src/Teaser.tsx`, strings in `teaser.ts`) with one form: an **email**
to get one mail when the alpha starts.
`POST /api/notify` validates it with `parseNotify`, stores it on the waiting list as an updates-only
row with an empty about-you block, and runs the same double opt-in as the sign-up, through Resend
(issue #14). The two full forms above stay in the tree, unused, for PR #7. The admin view shows only this list: email, signed up,
confirmed, remove, and the CSV of the confirmed addresses (issue #10); it grows with the forms.

## Unconfirmed sign-ups

The weekly cron deletes waiting-list rows and requests for an account whose email was not confirmed within
the 7 days their link works (`purgeUnconfirmed`, `src/deletion.ts`), so they are gone after at most two
weeks. A repeated sign-up sends a new link and starts the time anew.

## Removing an address

The privacy page ends with a form (`POST /api/remove`, behind Turnstile, issue #22) that takes an address
off the waiting list, and with it a request for an account that did not become one. A stored address gets
a mail with a link to `/privacy?remove=<token>`, where a button removes it; opening the link removes
nothing, because mail scanners open links on their own. The form answers the same for any address. An
account is deleted on its own page instead (docs/lists.md).

## Turnstile

`apps/site/ui/src/turnstile.ts` renders one widget per form (explicit mode, its `action` naming
the form, theme following the page). The token goes into the JSON body; the Worker verifies it with
siteverify, checks the action and that the hostname is the site's own (`SITE_URL`), and resets nothing
itself: the page resets the widget after every submission. Locally and in CI the page uses Cloudflare's
visible test site key and `.dev.vars` the matching test secret, which always pass.

## Language

The site is English only; there is no localisation (a German version existed until issue #21).
`apps/site/ui/src/teaser.ts` holds the strings of the front page, the application's page and the privacy
page, `copy.ts` those of the parked full page and its forms.
Position and department labels are English; the filter also hits the German titles.
