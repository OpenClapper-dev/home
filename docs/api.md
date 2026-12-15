# API

All JSON. Errors: `{ "error": "…" }`, with `"field"` on a 400 from validation. Every route is covered
by the tests in `apps/site/test`; `site.test.ts` fails when a route is added without a test.

## Public

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/waitlist` | `{ email, tester?: boolean (default true), updates?: boolean, platforms?: ("web" \| "android" \| "ios")[] (required when tester), systems: string[], positions: string[], other_position? (required with "other"), years: "lt1" \| "1-3" \| "3-6" \| "6-9" \| "9-12" \| "12+", languages: string[], other_language? (required with "other"), turnstile }` | `200 { ok: true }` always (see forms.md); `400` field error; `403` bot check failed; `502` mail failed |
| `POST /api/notify` | `{ email, turnstile }` | `200 { ok: true }` always; `400`; `403`; `502` (the short page's form: an updates-only waiting-list row, same double opt-in) |
| `GET /api/waitlist/confirm/:token` | | `303` to `/app?confirmed=yes#waitlist`, `/app?confirmed=already#waitlist` (a used link) or `/app?confirmed=no#waitlist` |
| `POST /api/remove` | `{ email, turnstile }` | `200 { ok: true }` whatever the address: one on the notification list, or in a request for an account that did not become one, gets a mail with a link, at most one in ten minutes; `400`; `403` |
| `POST /api/remove/:token` | | `200`: the address is deleted from the list and the requests; `404` once used or after 24 hours |
| `POST /api/requests` | `{ entries: [{ title?, text, prototype? }], email? (required when an entry has prototype; no mail is sent to it), systems, positions, other_position?, years, languages, other_language?, turnstile }` | `201 { ok: true, id }`; `400`; `403` |

Bodies over 256 KB answer `413`; a content type other than `application/json` answers `415`.

## Asking for an account (docs/lists.md)

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/signup` | `{ email, username, motivation (at most 1000 characters), background: "industry" \| "fan", turnstile }` | `200 { ok: true }` also for an address that is known; `400` with `field` (a taken username is `username`); `403` bot check failed; `502` mail failed |
| `GET /api/signup/confirm/:token` | | `303` to `/join?confirmed=yes`, `already` or `no` |

## Film lists (docs/lists.md)

Public, no session. A draft answers `404` to everyone but its author.

| Route | Answer |
| --- | --- |
| `GET /api/lists/:id` | `{ list: { id, title, intro, cover (an id or null), author, published, published_at, updated_at }, items: [{ film, note, rating, tags, articles: [{ id, title, spoilers }] }], articles: [{ id, title, spoilers }] }`: only the entries on the public list, without what the author keeps for themselves; per film the published articles related to this list and that film; `articles` are those related to the list but to none of its films |
| `GET /api/articles/:id` | the approved copy of a published article (an article that is not public: its working copy, for its author only): `{ article: { id, title, body, author, published, spoilers, published_at, updated_at }, films, lists: [{ id, title }] (published ones), stills: { <id>: { id, film_id, film_title, film_year, width, height, caption, timecode } } }` |
| `GET /api/community/lists` | `{ lists: [{ id, title, intro, cover, updated_at, author, films, posters (the first five poster paths) }] }`: published lists of authors who are not blocked, newest first, at most 60 |
| `GET /api/community/articles` | `{ articles: [{ id, title, spoilers, published_at, author, films (titles) }] }`: the same for articles |
| `GET /media/covers/:id` | a list's cover picture: everyone while the list is published, else its author; cached like a still |
| `GET /media/stills/:id/:part` | the image (`full` or `thumb`): to everyone while a published article's approved copy embeds it (`public, max-age=86400`), else to its uploader (`private, no-store`), else `404`; `304` on `If-None-Match` |
| `GET /list/:id`, `GET /article/:id` | the page (HTML) with the title in `<title>` and `og:title`, a list's cover as `og:image`; `404` with the same page for an unknown id |

Sign-in. The session is the `openclapper_home_session` cookie (HttpOnly, Secure, SameSite=Lax). A change carrying `Sec-Fetch-Site: cross-site` answers `403`.

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/auth/login` | `{ email, password }` | `200 { user }` and the cookie; `401` for a wrong password and an unknown email alike; `403` blocked; `429` with `Retry-After` after 10 failures for the email or 30 from the address in 15 minutes |
| `POST /api/auth/logout` | | `200`, the cookie cleared |
| `POST /api/auth/password` | `{ current, next }` (10 to 200 characters) | `200`; the other sessions end; `400` with `field` |
| `GET /api/me` | | `{ user: { id, email, name } }` or `401` |
| `POST /api/auth/forgot` | `{ email, turnstile }` | `200 { ok: true }` whatever the address: an active account gets a mail with a link to set a new password, at most one in ten minutes; `403` bot check failed |
| `POST /api/me/delete` | `{ password }` | `200`: a mail with a link to delete the account went out, nothing is deleted yet; `400` with `field`; `401`; `502` mail failed |
| `GET /api/auth/delete-link/:token` | | `{ name, email }`: whose account the link deletes; `404` once used, replaced or after 24 hours |
| `POST /api/auth/delete-link/:token` | | `200`, the cookie cleared: the account and everything in it is deleted; `404` |
| `GET /api/auth/password-link/:token` | | `{ name, email }`: whom the link in an account mail is for; `404` once used or after 7 days |
| `POST /api/auth/password-link/:token` | `{ password }` (10 to 200 characters) | `200 { user }` and the cookie: the password is set, the link used up, other sessions ended; `400` with `field`; `403` blocked; `404` |

Signed in (`401` without a session; someone else's list, article or still answers `404`). A film is `{ id (TMDB's), title, original_title, year, directors, crew, cast, runtime, poster_path }`: `crew` is `{ role: [names] }` for the roles TMDB names someone for (`CREW_ROLES`), `cast` the first billed actors as `[{ name, character }]`; both best effort.

| Route | Body | Answer |
| --- | --- | --- |
| `GET /api/me/films/search?q=` | | `{ results: [{ id, title, original_title, year, poster_path }] }` from TMDB; under two characters: empty, no request; `503` without a token or on TMDB's 429 |
| `POST /api/me/films` | `{ id }` | `201 { film }`: the snapshot, fetched from TMDB once; `200` when it was stored already |
| `GET /api/me/lists` | | `{ lists: [{ id, title, cover, published, updated_at, films, shown (those on the public list), articles }] }` |
| `POST /api/me/lists` | `{ title }` | `201 { id }`, a draft |
| `GET /api/me/lists/:id` | | `{ list: { id, title, intro, cover, published, updated_at }, items: [{ film, note, rating, tags, active, watched, private_note }] }` |
| `PUT /api/me/lists/:id` | `{ title, intro?, published?, items: [{ film_id, note?, rating? (half stars, 1 to 10), tags?, active? (on the public list; default true), watched?, private_note? }] }`: the whole list, in order; the cover is not part of it | as `GET`; `400` with `field` |
| `DELETE /api/me/lists/:id` | | its items, relations and cover go, articles stay |
| `PUT /api/me/lists/:id/cover` | the image itself (up to 2 MB; JPEG, PNG or WebP by its bytes) | `201 { cover }`: the new id, the one before is deleted; `413`, `415` |
| `DELETE /api/me/lists/:id/cover` | | |
| `GET /api/me/articles` | | `{ articles: [{ id, title, updated_at, approved, published, review, submitted_at, changed, returned, thread, unread, films: [{ id, title, year }], lists, stills }] }` |
| `POST /api/me/articles` | | `201 { id }`, an empty draft |
| `GET /api/me/articles/:id` | | `{ article: { id, title, body, spoilers, updated_at, approved, approved_at, published, review, submitted_at, changed, returned, thread, unread, trusted }, films, lists: [id] }`: the working copy and where it stands |
| `PUT /api/me/articles/:id` | `{ title, body (a document, docs/lists.md), published?, spoilers?, films: [id], lists: [id] }`; at most 1 MB | as `GET`; saves the working copy and makes nothing public (`published` only takes an approved article offline or puts it back); `400` with `field` (an unknown film, a list or still that is not the author's); `409` when the text is changed while it waits for review |
| `POST /api/me/articles/:id/submit` | | as `GET`: the working copy waits for the owner, or for a trusted author is approved and public at once; `400` without a title, `409` when this version is approved already |
| `POST /api/me/articles/:id/withdraw` | | as `GET`: out of the queue, changeable again |
| `GET /api/me/articles/:id/messages` | | `{ messages: [{ id, from: "owner" \| "author" \| "system", text, created_at }] }`: the conversation about the review; reading marks it seen |
| `POST /api/me/articles/:id/messages` | `{ text }` (at most 2000 characters) | `201`, as `GET`; `409` before the article was ever submitted |
| `DELETE /api/me/articles/:id` | | |
| `GET /api/me/stills` | | `{ stills: [{ id, film_id, film_title, film_year, width, height, bytes, caption, timecode (seconds or null), created_at, used }] }`, only stills whose two images arrived |
| `POST /api/me/stills` | `{ film_id, width, height, caption?, timecode? }` | `201 { id }` |
| `PUT /api/me/stills/:id/:part` | the image itself (`full` up to 5 MB, `thumb` up to 400 KB; JPEG, PNG or WebP by its bytes) | `201`; `200 { already: true }` when stored; `413`, `415` |
| `PATCH /api/me/stills/:id` | `{ caption?, timecode? }`, each changed only when sent; `timecode` is seconds or `"1:23:45"`, `null` clears it | `{ ok, caption, timecode }`; `400` with `field` |
| `DELETE /api/me/stills/:id` | | `409` while an article embeds it |

## Admin (behind Access)

| Route | What |
| --- | --- |
| `GET /admin/api/whoami` | `{ email }` of the operator |
| `GET /admin/api/waitlist` | `?q=&state=confirmed\|pending&page=`: `{ waitlist, total, confirmed, everyone, page, per }`, newest first, 50 a page, the lists as lists, `tester` and `updates` as booleans |
| `GET /admin/api/overview` | `{ decide, review, messages }`: requests to decide, articles to review, conversations with an answer not seen yet |
| `GET /admin/api/accounts` | `?q=&state=&page=`: `{ rows, total, page, per }`; requests and users in one list: `{ user_id, signup_id, username, email, background, motivation, origin: "request" \| "internal", trusted, at, state: "unconfirmed" \| "decide" \| "rejected" \| "invited" \| "active" \| "blocked", lists, articles }` |
| `GET /admin/api/articles` | `?q=&state=review\|returned\|public\|offline\|draft&page=`: `{ rows, total, page, per }`, what waits first: `{ id, title, state, approved, unread, submitted_at, published_at, updated_at, author, author_email, films }` |
| `GET /admin/api/articles/:id` | one article to read: the working copy while it waits or is sent back, else the approved copy, with `films` and `stills`; `404` for a draft that was never submitted |
| `GET /admin/api/lists` | `?q=&state=public\|draft&page=`: `{ rows, total, page, per }`: `{ id, title, state, published_at, updated_at, author, author_email, films, articles }` |
| `GET /admin/api/waitlist.csv` | the confirmed rows as CSV (email, tester, updates, platforms, systems, positions, other_position, years, languages, other_language, confirmed_at, invited_at) |
| `PATCH /admin/api/waitlist/:id` | `{ invited: boolean }` |
| `DELETE /admin/api/waitlist/:id` | |
| `GET /admin/api/requests` | every submission with its entries |
| `PATCH /admin/api/requests/:id` | `{ status: "new" \| "seen" \| "done" }` |
| `DELETE /admin/api/requests/:id` | the entries go with it |
| `POST /admin/api/reviews/:id/approve` | the submitted working copy becomes the approved one and is public; the author is told by mail |
| `POST /admin/api/reviews/:id/return` | `{ note? }`: back to its author to change and submit again, the note as a message in the conversation; what is public stays; the author is told by mail |
| `GET /admin/api/media/stills/:id/:part` | any still's image, for reading an article in review (`private, no-store`) |
| `GET /admin/api/reviews/:id/messages` | the conversation, as the author's route gives it; reading marks it seen by the owner |
| `POST /admin/api/reviews/:id/messages` | `{ text }`: the owner writes; the author gets a mail for the first message they have not seen |
| `GET /admin/api/signups` | every request for an account, newest first: `{ id, email, username, motivation, background, status, created_at, confirmed_at, decided_at }` |
| `POST /admin/api/signups/:id/approve` | `201 { user, mailed }`: makes the user (name = username) and mails that the account is approved, with the link to set a password; `409` while the email is unconfirmed, when approved already, or when a user has the email |
| `PATCH /admin/api/signups/:id` | `{ status: "rejected" \| "pending" }`; `409` for an approved request, or when the username was taken meanwhile |
| `DELETE /admin/api/signups/:id` | the request goes, a user made from it stays |
| `GET /admin/api/users` | the site's users with their counts of lists and articles; never a password |
| `POST /admin/api/users` | `{ email, name }` → `201 { user, mailed }`: a user without a password, and the mail with the link to set one; `409` with `field` for a known email or a name that is taken |
| `POST /admin/api/users/:id/password` | mails the user a (new) link to set a password; `502` when the mail failed |
| `PATCH /admin/api/users/:id` | `{ status?: "active" \| "blocked", trusted?: boolean }`, one or both; blocking ends the sessions; a trusted user's articles are public without a review |

Anything under `/admin` without a valid Access JWT of the admin application answers `401`, the page included.
