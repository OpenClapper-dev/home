# API

All JSON. Errors: `{ "error": "…" }`, with `"field"` on a 400 from validation. Every route is covered
by the tests in `apps/site/test`; `site.test.ts` fails when a route is added without a test.

## Public

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/waitlist` | `{ email, tester?: boolean (default true), updates?: boolean, platforms?: ("web" \| "android" \| "ios")[] (required when tester), systems: string[], positions: string[], other_position? (required with "other"), years: "lt1" \| "1-3" \| "3-6" \| "6-9" \| "9-12" \| "12+", languages: string[], other_language? (required with "other"), turnstile }` | `200 { ok: true }` always (see forms.md); `400` field error; `403` bot check failed; `502` mail failed |
| `POST /api/notify` | `{ email, turnstile }` | `200 { ok: true }` always; `400`; `403`; `502` (the short page's form: an updates-only waiting-list row, same double opt-in) |
| `GET /api/waitlist/confirm/:token` | | `303` to `/?confirmed=yes#waitlist`, `/?confirmed=already#waitlist` (a used link) or `/?confirmed=no#waitlist` |
| `POST /api/remove` | `{ email, turnstile }` | `200 { ok: true }` whatever the address: one on the notification list gets a mail with a link, at most one in ten minutes; `400`; `403` |
| `POST /api/remove/:token` | | `200`: the address is deleted from the list; `404` once used or after 24 hours |
| `POST /api/requests` | `{ entries: [{ title?, text, prototype? }], email? (required when an entry has prototype; no mail is sent to it), systems, positions, other_position?, years, languages, other_language?, turnstile }` | `201 { ok: true, id }`; `400`; `403` |

Bodies over 256 KB answer `413`; a content type other than `application/json` answers `415`.

## Film lists (docs/lists.md)

Public, no session. A draft answers `404` to everyone but its author.

| Route | Answer |
| --- | --- |
| `GET /api/lists/:id` | `{ list: { id, title, intro, cover (an id or null), author, published, published_at, updated_at }, items: [{ film, note, commentary, rating, tags }], stills: { <id>: … } }` (`commentary`: `{ title, abstract, parts: [{ kind: "marker", at, title, text, still } | { kind: "text", blocks }] }` or null; `stills`: the ones the commentaries show, as for an article): only the entries on the public list, without what the author keeps for themselves |
| `GET /api/articles/:id` | a published article (a draft: for its author only): `{ article: { id, title, body, author, published, spoilers, published_at, updated_at }, films, stills: { <id>: { id, film_id, film_title, film_year, width, height, caption, timecode } } }` |
| `GET /api/projects/:id` | `{ project: { id, name, description, thumb (an id or null), author, published, published_at, updated_at }, episodes: [{ id, name, description, thumb, youtube (the video's id, or null), stills, bts (the two galleries, each `[{ id, caption, width, height }]`) }] }`, the episodes in order |
| `GET /media/covers/:id` | a list's cover picture, or the thumbnail of a project or an episode: everyone while the list or project is published, else its author; cached like a still |
| `GET /media/stills/:id/:part` | the image (`full` or `thumb`): to everyone while a published article embeds it or a commentary on the public side of a published list shows it (`public, max-age=86400`), else to its uploader (`private, no-store`), else `404`; `304` on `If-None-Match` |
| `GET /list/:id`, `GET /article/:id`, `GET /project/:id` | the page (HTML) with the title in `<title>` and `og:title`, a list's cover or a project's thumbnail as `og:image`; `404` with the same page for an unknown id |

Sign-in. The session is the `openclapper_home_session` cookie (HttpOnly, Secure, SameSite=Lax). A change carrying `Sec-Fetch-Site: cross-site` answers `403`.

| Route | Body | Answer |
| --- | --- | --- |
| `POST /api/auth/login` | `{ email, password }` | `200 { user }` and the cookie; `401` for a wrong password and an unknown email alike; `429` with `Retry-After` after 10 failures for the email or 30 from the address in 15 minutes |
| `POST /api/auth/logout` | | `200`, the cookie cleared |
| `GET /api/me` | | `{ user: { id, email, name } }` or `401` |

Signed in (`401` without a session; someone else's list, article, still or notes answer `404`). A film is `{ id (TMDB's), title, original_title, year, directors, crew, cast, runtime, poster_path }`: `crew` is `{ role: [names] }` for the roles TMDB names someone for (`CREW_ROLES`), `cast` the first billed actors as `[{ name, character }]`; both best effort.

| Route | Body | Answer |
| --- | --- | --- |
| `GET /api/me/films/search?q=` | | `{ results: [{ id, title, original_title, year, poster_path }] }` from TMDB; under two characters: empty, no request; `503` without a token or on TMDB's 429 |
| `POST /api/me/films` | `{ id }` | `201 { film }`: the snapshot, fetched from TMDB once; `200` when it was stored already |
| `GET /api/me/lists` | | `{ lists: [{ id, title, cover, published, updated_at, films, shown (those on the public list) }] }` |
| `POST /api/me/lists` | `{ title }` | `201 { id }`, a draft |
| `GET /api/me/lists/:id` | | `{ list: { id, title, intro, cover, published, updated_at }, items: [{ film, note, commentary, rating, tags, active, watched, seen, private_note }], orders: [{ id, name, main, films (film ids) }] }`: the items in the main order; `orders` has one at least and exactly one `main` (#60); `list.kind` is `"watched"` for the list that is always there, else null. `seen`, `watched` and `rating` are the film's for this user, the same on every list (#50) |
| `GET /api/me/facts?films=1,2` | | `{ facts: { "<film id>": { seen, rating } } }` for the films there is something on |
| `PUT /api/me/lists/:id` | `{ title, intro?, published?, items: [{ film_id, note?, commentary? (the document above; a string is read as plain text; with one the note is dropped; its stills must be the author's own), rating? (half stars, 1 to 10), tags?, active? (on the public list; default true), seen? (how often watched, 0 to 999), watched? (without `seen`: once at least, or not at all), private_note? }], orders?: [{ id (8 to 24 of a-z, 0-9, made by the page), name (1 to 60, no other order's), main (exactly one), films (film ids; made to fit the items) }] }`: the whole list; with `orders` (at most 20) the items are stored in the main one and the orders replace the ones there were, without them the items are stored in the order sent and the other orders stay; the cover is not part of it. `rating` and `seen` are written for the film, for every list. The list "Watched" keeps its title | as `GET`; `400` with `field` |
| `DELETE /api/me/lists/:id` | | its items and cover go |
| `PUT /api/me/lists/:id/cover` | the image itself (up to 2 MB; JPEG, PNG or WebP by its bytes) | `201 { cover }`: the new id, the one before is deleted; `413`, `415` |
| `DELETE /api/me/lists/:id/cover` | | |
| `GET /api/me/articles` | | `{ articles: [{ id, title, published, updated_at, films: [{ id, title, year }], stills }] }` |
| `POST /api/me/articles` | | `201 { id }`, an empty draft |
| `GET /api/me/articles/:id` | | `{ article: { id, title, body, spoilers, published, updated_at }, films }` |
| `PUT /api/me/articles/:id` | `{ title, body (a document, docs/lists.md), published?, spoilers?, films: [id] }`; at most 1 MB | as `GET`; `published` makes it public or a draft again; `400` with `field` (an unknown film, a still that is not the author's, publishing without a title) |
| `DELETE /api/me/articles/:id` | | |
| `GET /api/me/stills` | | `{ stills: [{ id, film_id, film_title, film_year, width, height, bytes, caption, timecode (seconds or null), created_at, used }] }`, only stills whose two images arrived |
| `POST /api/me/stills` | `{ film_id, width, height, caption?, timecode? }` | `201 { id }` |
| `PUT /api/me/stills/:id/:part` | the image itself (`full` up to 5 MB, `thumb` up to 400 KB; JPEG, PNG or WebP by its bytes) | `201`; `200 { already: true }` when stored; `413`, `415` |
| `PATCH /api/me/stills/:id` | `{ caption?, timecode? }`, each changed only when sent; `timecode` is seconds or `"1:23:45"`, `null` clears it | `{ ok, caption, timecode }`; `400` with `field` |
| `DELETE /api/me/stills/:id` | `?everywhere=1` to take it out of what shows it | `409 { error, uses: [{ kind: "commentary", list_id, list, film, published, at } \| { kind: "article", id, title, published }] }` while an article or a commentary shows it and `everywhere` is not set; a marker of the notes it was uploaded for is left without it |
| `GET /api/me/notes` | | `{ notes: [{ id, updated_at, film: { id, title, year, poster_path }, markers, stills_due (markers that want a still and have none) }] }`, last worked on first |
| `POST /api/me/notes` | `{ film_id }` | `201 { id }`: the notes on that film; `200 { id }` when there are some already; `400` with `field` for an unknown film |
| `GET /api/me/notes/:id` | | `{ notes: { id, film, updated_at }, markers: [{ id, at (seconds), title, text, still (one is wanted), still_id }] }`, in the film's order |
| `DELETE /api/me/notes/:id` | | the markers go, stills stay |
| `POST /api/me/notes/:id/markers` | `{ at }` (seconds, or `"1:23:45"`) | `201 { marker }`, empty but for its time; `400` with `field`; `409` past 2000 markers |
| `PATCH /api/me/notes/:id/markers/:marker` | `{ at?, title? (at most 160 characters), text? (at most 4000), still?, still_id? }`, each changed only when sent; `still_id` is a still of the author's library for this film, `null` lets go of it | `{ marker }`; `400` with `field` |
| `DELETE /api/me/notes/:id/markers/:marker` | | its still stays |
| `GET /api/me/projects` | | `{ projects: [{ id, name, thumb, published, updated_at, episodes }] }` |
| `POST /api/me/projects` | `{ name }` | `201 { id }`, a draft |
| `GET /api/me/projects/:id` | | `{ project: { id, name, description, thumb, published, updated_at }, episodes: [{ id, name, description, thumb, youtube, stills, bts }] }`; `stills` and `bts` are the galleries, each `[{ id, caption, width, height }]` in order, the image at `/media/covers/<id>` |
| `PUT /api/me/projects/:id` | `{ name, description?, published?, episodes: [{ id, name, description?, youtube? (an address of the video on YouTube, or its id), stills?, bts? (each `[{ id, caption? }]` in order: the episode's own pictures; one left out of a gallery that is sent is deleted, a gallery that is not sent stays) }] }`: the whole project, the episodes in order by their ids; one left out is deleted; thumbnails are not part of it | as `GET`; `400` with `field` (an episode the project does not have, a link that is not a YouTube video) |
| `DELETE /api/me/projects/:id` | | its episodes, thumbnails and pictures go |
| `POST /api/me/projects/:id/episodes/:episode/pictures?gallery=stills\|bts&w=<px>&h=<px>` | the image itself (up to 2 MB; JPEG, PNG or WebP by its bytes) | `201 { picture: { id, caption, width, height } }`, at the gallery's end; `409` past 40 in a gallery; `400` with `field` |
| `POST /api/me/projects/:id/episodes` | | `201 { episode }`: a new episode at the end, named "Episode n"; `409` past 200 |
| `PUT /api/me/projects/:id/thumb`, `PUT /api/me/projects/:id/episodes/:episode/thumb` | the image itself (up to 2 MB; JPEG, PNG or WebP by its bytes) | `201 { thumb }`: the new id, the one before is deleted; `413`, `415` |
| `DELETE /api/me/projects/:id/thumb`, `DELETE /api/me/projects/:id/episodes/:episode/thumb` | | |

## Admin (behind Access)

| Route | What |
| --- | --- |
| `GET /admin/api/whoami` | `{ email }` of the operator |
| `GET /admin/api/waitlist` | `?q=&state=confirmed\|pending&page=`: `{ waitlist, total, confirmed, everyone, page, per }`, newest first, 50 a page, the lists as lists, `tester` and `updates` as booleans |
| `GET /admin/api/waitlist.csv` | the confirmed rows as CSV (email, tester, updates, platforms, systems, positions, other_position, years, languages, other_language, confirmed_at, invited_at) |
| `PATCH /admin/api/waitlist/:id` | `{ invited: boolean }` |
| `DELETE /admin/api/waitlist/:id` | |
| `GET /admin/api/requests` | every submission with its entries |
| `PATCH /admin/api/requests/:id` | `{ status: "new" \| "seen" \| "done" }` |
| `DELETE /admin/api/requests/:id` | the entries go with it |
| `GET /admin/api/users` | `{ users: [{ id, email, name, created_at, lists, articles }] }`; never a password |
| `POST /admin/api/users` | `{ email, name, password (10 to 200 characters) }` → `201 { user }`: a user who can sign in at once, nothing is mailed; `400` with `field`; `409` with `field` for a known email or a name that is taken |
| `POST /admin/api/users/:id/password` | `{ password }`: a new password for the user; their sessions end and the failed sign-ins counted for the email are forgotten; `400` with `field`; `404` |

Anything under `/admin` without a valid Access JWT of the admin application answers `401`, the page included.
