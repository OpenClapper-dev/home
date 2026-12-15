# Film lists, articles and stills

The first community feature (issue #16): a signed-in user curates public film lists, writes articles
and keeps a library of stills. Rules shared by the pages and the Worker are in
`packages/vocab/src/lists.ts`; the routes are in `docs/api.md`.

## Users

The site's own users, separate from the Studio's: an email, a display name (shown as the author) and
a password. There is no open registration, to keep bots out: **every account is approved by the owner.**

A person asks for an account at `/join` (`src/signup.ts`, table `signups`, apart from the waiting list):
email, a username (3 to 30 letters, digits, dots, hyphens, underscores), whether they work or have
worked in filmmaking or come to it as someone who loves films, and up to 1000 characters on why they
want to join. The page walks through three notes first, one step at a time (how an account is
approved, that a new account's articles are reviewed until it is marked trusted, that the platform
is in English), and shows the form as the fourth step. The form is behind Turnstile and double opt-in like the waiting list: a mail through
Resend carries a link (7 days), and only a confirmed request counts. Like the waiting list it never
tells whether an address is known. A username is taken by a user's name and by every request that
was not rejected, whatever its case; that is said, a username being public anyway.

In the admin view's "Accounts" tab the owner sees requests and users in one list (a request and the
user made from it are one row; a user the owner made says "internal"), writes to the person himself,
and approves or rejects. Approving makes the user (the username becomes the display name). A rejected
request frees its username and can be taken back; a removed one lets the address ask again. The owner
can also make a user directly ("New user"); the name must be free in the same way as a username at
sign-up, and the database holds one user per name whatever its case (`users_name`).

**Nobody is given a password.** An account starts without one (`password_hash` `!`), and a mail through
Resend carries a link to `/me/password/<token>` where the person sets it and is signed in: "your
account is approved" on approval, "an account was made for you" for a user the owner made, and a
link for a new password when the owner sends one ("Send link"; the current password keeps working
until a new one is set). A link works once, for 7 days, one per user at a time, stored only as its
SHA-256 (`password_links`). When a mail fails the account stands and the link can be sent again.
A user changes the password under their name at `/me/account`, and one who forgot it asks for a link
on the sign-in page ("Forgot your password?", `POST /api/auth/forgot`): behind Turnstile, at most one
mail in ten minutes, and the same answer whether the address has an account or not.

**Deleting an account** (`src/deletion.ts`, issue #22): under `/me/account` a user asks with the
password, and a mail carries a link to `/me/delete/<token>` (24 hours, one at a time, stored only as its
SHA-256 in `deletion_links`). The link opens a page that names the account; the button there deletes.
Opening it deletes nothing, because mail scanners open links on their own. Everything goes: lists with
their covers, articles with their review conversation, stills, sessions, and the request the account came
from; the images in R2 first, so a failure leaves a link that can be tried again. The username is free
afterwards. The alpha notification is a sign-up of its own and stays (docs/forms.md).

**Trusted accounts**: the owner can mark a user as trusted (`users.trusted`, in the row's menu). That
author's articles need no review: "Publish" approves their working copy at once. Everything else is
as for anyone: saving publishes nothing, and a change to a published article is public only when
published. Taking the trust back leaves what is public and sends the next change to review. The
note on the review says that this is where it leads.

## The admin view

One tab per table: alpha notifications, accounts, articles, lists. Every table is searched
(`?q=`), filtered by state (`?state=`) and paged (`?page=`, 50 rows) by the Worker
(`src/overview.ts`, `tableQuery`), so the view holds whatever the site grows to. Nothing leaves a
table when it is decided: an approved article or request stays, in its new state. The tabs carry a
count of what waits for the owner (requests to decide, articles to review). In the accounts table a
click on a row opens the account in full (what the person wrote is cut to a line in the table), and
the three dots at its end hold what can be done with it. The articles tab puts
what waits on top and is where it is read and decided; a draft that was never submitted shows by its
title only and cannot be read there.

The public pages' bar shows "Sign in" and "Sign up", or the signed-in name as a pill. It knows the
name from `localStorage` (`account`, written by the author's pages on sign-in and removed on
sign-out), so a visitor's page view costs no request; the session itself stays an HttpOnly cookie.

As in core: PBKDF2-SHA-256 at 100 000 iterations (`password.ts`, copied from core's service-kit); a
session is 32 random bytes in the `openclapper_home_session` cookie (HttpOnly, Secure, SameSite=Lax),
stored only as its SHA-256, valid 30 days and extended while in use (`auth.ts`). Sign-in answers the
same for a wrong password and an unknown email. A change sent from another site's page is refused
(`Sec-Fetch-Site`). Blocking a user or resetting the password ends the sessions at once.
Failed sign-ins are counted (`login_failures`, `0003_login_failures.sql`): after 10 for one email or 30
from one address within 15 minutes, sign-in answers `429` with `Retry-After` before any password is
looked at, for a known and an unknown email alike. The keys are SHA-256 hashes of the email tried and of
the address, and rows older than the window are deleted with the next failure and by the cron. A
sign-in clears the email's count, and so does setting a password through a mailed link, so someone
locked out by a stranger's failures gets in through "Forgot password".

## Film data: TMDB

Film data comes from TMDB (themoviedb.org), free for non-commercial use with attribution.

- **Only the Worker calls TMDB**, with the `TMDB_TOKEN` secret (TMDB's "API Read Access Token", or its short "API Key": either works), and only for a signed-in author:
  `GET /api/me/films/search` while typing (the page waits 300 ms and starts at two characters), and
  one details request when a film is first added (`POST /api/me/films`).
- A film is stored once as a **snapshot** in `films` (title, original title, year, directors,
  crew, cast, runtime, poster path, IMDb id), shared by every list, article and still. A film that is stored
  costs no request. **Public pages read only our database.**
- **Crew and cast are best effort.** The crew is kept by role: 19 roles (`CREW_ROLES` in
  `packages/vocab`: the heads of department and a few more, from director to stunts), each a list of
  names. TMDB's jobs are fixed names and one role often has several ("Gaffer" or "Chief Lighting
  Technician"); `TMDB_JOBS` in `src/films.ts` maps them. TMDB fills them unevenly: director,
  cinematography, writer, editing, music and producer are nearly always there, a gaffer or a key grip
  on few films, older ones least. A role nobody is named for is absent, never guessed. The cast is the
  first 12 actors TMDB bills, each with the character.
- TMDB's terms forbid keeping data longer than 6 months. The cron (Mondays 04:00 UTC,
  `refreshFilms`) fetches snapshots older than 150 days again, 20 per run, and deletes films nothing
  refers to.
- TMDB's limit is about 40 requests a second; a `429` is answered as `503` ("try again"), never
  retried in a loop.
- **Posters** are not copied: only TMDB's path is stored and the page loads the picture from
  `image.tmdb.org` (the CSP's `img-src` allows that one origin; the privacy page says so).
- **Attribution**: every list and article page carries TMDB's notice in the footer. TMDB also asks
  for its logo; that is still to be added.
- Locally without a token the search answers from eight sample films (ids from 9 000 001, no posters).

## Lists

A list has a title, an optional introduction and films in order. Per film, all optional: a note, the
author's rating (up to five stars in half stars, stored as a whole number from 1 to 10 and set with
a star input) and free tags (at most 12). A film is on a list once
and can be on any number of lists. A list is a draft, visible to its author only, until published;
its public address is `/list/<id>`.

A list can have a **cover picture** (the editor calls it the thumbnail), optional and wide: scaled in
the browser to at most 1920 px, stored at once in R2 under a new random id (`covers/<id>`, so the
address changes with the picture) and served under `/media/covers/<id>`: to everyone while the list is
published (cached a day), otherwise only to its author (not cached). The page shows it above
the title in a 2.39:1 frame, cut to fit, and a shared link carries it as `og:image`.

In the editor a film is moved by dragging its handle (the browser's own drag and drop: a mouse has
it, a touch screen has not) or with the two arrows next to it.

**Long lists.** A list comes whole in one answer (108 films with crew and cast: about 36 kB
compressed), because search, filters, the people picker, the sort and the order all work on the whole
list in the browser; posters load lazily. What a long list costs is rendering, and two things keep
that down. An entry of the editor (`Entry` in `ListEditor.tsx`) is rendered again only when its own
data, place or marks change, so a keystroke in one note does not render a hundred entries; what it
can do reaches it through `act`, one object for the life of the editor. And on both pages a film
far from the viewport is not laid out or painted (`content-visibility: auto` on `.l-film` and the
editor's rows, with a size the browser keeps for it), so nothing waits and no spinner is needed.

**Importing films** (`Import.tsx`; the format and the matching are `parseImport` and `matchImport` in
`packages/vocab`). In the list editor an author brings films in from JSON, for a list they have
elsewhere: a list of films, or one under `films`, each `{ title, year }` (`name` is read as the title)
or `{ tmdb }`, optionally with `note`, `rating`, `tags`, `watched`, `public` and `private_note`; at
most `IMPORT_MAX` (200) at a time. It needs no route of its own: the page searches each title through
`GET /api/me/films/search` and stores the chosen films through `POST /api/me/films`, one request at
a time with a pause of 350 ms between, so an import never floods TMDB. It is best effort and never
guesses: a film is matched by itself only when exactly one hit has its title and its year, and is
then ticked for the author to confirm; anything less sure (no year, several hits) is theirs to
choose among up to five; nothing found is shown as that. Films on the list already are left out.
What is added is an unsaved change like any other.

**What is the author's alone.** A list is also its author's own record, with films still to watch
beside the ones to show. Three things on an entry are theirs and never public (`list_items`:
`active`, `watched`, `private_note`; migration 0007): whether it is **on the public list** (a hidden
entry stays in the editor and is left out of the list's page, also in the author's own "View", and
of the count and the posters on the community page), whether they have **watched** it, and a
**private note** beside the note readers see. In the editor a row's ground says the first (a breath
of the accent when public, grey when hidden) and the bar on its left the second (green when
watched, amber when still to watch), each also in words (the switch, the badges). Above the entries
the author picks which to see: all, public, hidden, watched, to watch, each with its count; the
order is changed only under "All". Beside it the entries can be sorted for looking at (release year
either way, title): that moves nothing, each entry keeps the number of its place, and moving is
off until "My order" is back. For a long list there is **Order** (`Reorder.tsx`): a dialog with one
line a film (title, year, director), where a film is dragged, stepped up or down, sent to the top or
the bottom, or given its place by typing the number; a field finds a film and brings it into view. `GET /api/lists/:id` answers through `publicItems`
(`src/lists.ts`), which drops hidden entries and these fields; only `/api/me/lists` carries them.

On the public page a film's title leads to its page on TMDB (`filmUrl`: the id is TMDB's). Under it
are four credits (director, cinematography, writer, music) and, set off by a line, two buttons that
open its cast and its whole crew (which also says which roles TMDB names nobody for). A reader can
search the list (title, original title, everyone in crew and cast, year, note, tags), narrow it to
people (`People.tsx`: a picker with the roles this list has, each saying on how many of its films
someone is named, and the people of a role with their films; any name in a film's credits or cast
does the same; choices add up),
keep only the films between two years ("60" to "69" is read as 1960 to 1969), keep only the films
with the chosen tags, and put it in another order: the author's (the default), release year either
way, rating, title. All of that happens in the page; the number in front of a film stays its place
in the author's order.

The editor saves the whole list in one request (`PUT /api/me/lists/:id`), so the stored order is the
order sent.

## Articles

An article belongs to its author and is **related** to any number of films and any number of the
author's lists, or to none: one film can have several articles, one article can be about several
films or about none (a director, say). Relations are set in the article.

On a list's page, a film shows the published articles related to **both** that list and that film.
An article related to the list but to none of its films is linked once, under the films.
An article's public address is `/article/<id>`. Its page opens with the title and the author; the films
it is related to and the published lists it is on stand under the article, as a footnote.

### Review

Nothing an author writes in an article is public before the owner has read it. The one purpose is to
keep machine-written filler ("AI slop") off the site; it is no judgement of what an article says, and
the owner changes nothing in it. The rule is the same for every account, the owner's own included.
Lists are not reviewed.

An article is therefore two things (`src/articles.ts`): the **working copy** (title, body, spoiler
flag), which the author edits and saves (autosave included), and the **approved copy** (`live_*`),
which is what everyone else reads. The steps:

1. The author presses "Submit for review"; a dialog says what the review is and is not. The working
   copy then waits (`submitted_at`) and cannot be changed, only withdrawn.
2. The owner reads it in the admin view (the "Articles" tab, what waits on top, longest wait first) and approves it, which
   makes it the approved copy and public, or sends it back, which returns it to its author to change
   and submit again.
3. A change to a published article is saved the same way and submitted again; until it is approved,
   readers keep the approved copy.

**The conversation** (`src/thread.ts`, `review_messages`, `Thread.tsx`): from its first submission an
article has a conversation between its author and the owner, shown in the author's editor and next
to the text in the owner's view. Either can write at any time, the article staying in review
meanwhile; the steps of the review (submitted, withdrawn, sent back, approved) are lines in it, and
it stays with the article through every round. Messages are rows in D1, and an open conversation
asks for new ones every 8 seconds: no socket and no Durable Object, since a review is slow talk,
often days apart. What matters is that the other one learns of it: the author gets a mail for the
first message they have not seen (not for each one after it), and when the article is sent back or
approved; the owner sees a mark on the Articles tab and on the row.

The author can take an approved article offline and put it back without a new review; that changes
no text. Films and lists an article is related to are not part of the review and take effect on save.

**English**: the site is English-language. The editors, the submit dialog and the sign-up page say so
in the owner's words (`EnglishNote`, `ReviewNote` in `parts.tsx`).

**Spoiler alert**: a flag on the whole article. Its page then shows the title, the films and a
warning, and the text and stills only after the reader pressed "Show the article"; the answer is not
kept, so it is asked on every visit. A list marks the link to such an article with "spoilers".

### The document

An article's body is a document of blocks (`Doc`), stored as JSON. It is never HTML or Markdown:

| Block | Holds |
| --- | --- |
| `p`, `h1`, `h2`, `h3`, `quote`, `li`, `ol` | `spans`: runs of text, each with optional `b`, `i` and `href` (http, https or mailto only). The three headings are levels under the article's title (the page's `h2` to `h4`). `li` is an item of a bullet list, `ol` of a numbered one; consecutive items of one kind render as one list. |
| `still` | the `id` of a still in the author's library and the `caption` it carries in this article |
| `space` | empty room between two blocks, `size` `s`, `m` or `l`. Empty paragraphs are not shown on the page, so room has to be asked for. In the editor it is a dashed box with its three sizes. |

`parseDoc` checks every block; the Worker refuses what it does not know. A new kind of block (the
"special components" to come) is added in `lists.ts` first, then to `DocView` (`parts.tsx`) and the editor.

### The editor

`apps/site/ui/src/lists/Editor.tsx`, our own, no library. Every text block is its own editable
element. The browser edits the text inside a block (typing, bold, italic, links through
`document.execCommand`); the editor owns the blocks: Enter splits one (a list goes on with the next
item), Backspace at its start joins it with the one above, Enter on an empty heading, quote or item
makes it a paragraph again. What leaves the editor is read from the DOM into spans (`read`), so
pasted markup never reaches a document; paste inserts plain text. The preview next to it renders the
same document with the component the public page uses.

The same actions are in two places: the toolbar on top (icons drawn for it in `Editor.tsx`, no icon
library; it shows the kind of the block the caret is in) and a **menu on a right click** in the text, where the pointer is, so nobody has to scroll up in a
long article. Shift with a right click gives the browser's own menu (spelling, copy and paste) where
the browser supports that; on a still it always does.

- **Kinds**: paragraph, heading 1 to 3, quote, bullet list, numbered list.
- **Links**: "Link" (or Ctrl+K) opens a small field at the selection for the address; inside a link
  it shows that link's address, to change or remove. With nothing selected, the address itself is
  written and linked. An address pasted onto selected text links that text.
- **Space**: puts a space block after the block the caret is in.
- **Stills**: "Still" opens the library in a dialog, grouped by film (the films the article is
  related to first), with a search over film and caption. The still goes in after the block the
  caret was in.

Both editors (list and article) save with the button and **by themselves once a minute** when
something changed (`AUTOSAVE_MS`); a save keeps what was typed while it ran, the bar says when it
last saved, and leaving the page with unsaved changes asks first. Autosave saves the state as it is:
changes to a published list go public with it; an article's go no further than its working copy.

The preview can be hidden ("Hide preview", kept in the browser); the editor is then one centred
column. Shown, it stays in view and follows the caret: every element of the rendered document
carries the place of its block (`data-b`), and the preview scrolls to the block being written, or to
the nearest one above it when that block is empty.

Known limits: a selection cannot span two blocks; no undo across a split or a join; arrow keys move
between blocks only from a block's first or last position.

## Stills

A still can carry the **time in its film** (optional): typed in the library as `1:23:45` (or `83:45`,
or seconds), stored as seconds, shown in front of the caption wherever the still is embedded.

The library holds the author's stills, each belonging to **one film**; an article embeds stills of
any film (the caption under it names the film). Uploading: the browser scales the picture to at most
2560 px on its long side and makes a 480 px thumbnail (canvas, WebP or JPEG), creates the row
(`POST /api/me/stills`) and sends the two images as the bodies of two `PUT`s. The Worker checks the
size (5 MB, 400 KB) and takes the type from the bytes, as core's photo upload does; it never touches pixels.

The images are in R2 (`MEDIA`, `stills/<id>/full` and `/thumb`), private; the Worker serves them
under `/media/stills/<id>/<part>` (issue #19):

- to everyone while the approved copy of a published article embeds the still, cached a day (`public, max-age=86400`), so
  an article taken offline or a still removed from it leaves browsers within a day;
- otherwise only to its uploader (session), not cached (`private, no-store`); anyone else gets the
  `404` of an unknown id. A still added to the working copy stays private until that copy is approved.

The owner's review reads stills under `/admin/api/media/stills/<id>/<part>`, behind Access.

`article_stills` is rewritten on every save of an article from the stills its body embeds. A still
in it cannot be deleted.

## The way in

`openclapper.org` is two doors (`ui/index.html`, `src/doors.tsx`): "The application"
leads to `/app`, the page that was the front page before (unchanged; the sign-up's confirmation link
lands there now), "The community" to `/community`. The doors' pictures are core's application marks and the
community's tile (the people glyph in the board), copied and made by `scripts/sync-design.mjs`
(`docs/design.md`).

`/community` (`ui/community.html`, `src/lists/community.tsx`) shows what is published, newest first:
the newest list large, three more lists as cards (the cover, or without one the first posters), six
articles as rows. `/community/lists` and `/community/articles` are the full sets (at most 60 each, no
paging yet). Lists and articles of a blocked author are left out. The public pages' bar names both
parts of the site.

While a public page loads it shows its own shapes drawn as film (`Skeleton.tsx`): a frame of film with
sprocket holes for the small and many (cards, posters), the projector's countdown leader for a page's
one large picture. Without motion for whoever asked for less.

## Pages

| Page | What |
| --- | --- |
| `/list/<id>`, `/article/<id>` | `ui/read.html` (`src/lists/read.tsx`): reads `/api/lists/:id` or `/api/articles/:id`. The Worker serves the page under both paths and writes the title into `<title>` and `og:title` (`pages.ts`); in development a Vite plugin does the path. |
| `/me/lists`, `/me/lists/<id>`, `/me/articles`, `/me/articles/<id>`, `/me/stills`, `/me/account` | `ui/me/index.html` (`src/lists/me.tsx`): the author's pages, each with its own address: my lists and the list editor, my articles and the article editor, the stills library, the password. One static page under every `/me/...` address (the Worker serves it there, in development Vite does); `route.ts` reads the path and keeps links between them inside the page. Signed out, every address shows the sign-in. Leaving an editor for another of these pages saves what is unsaved. |
| `/admin/` | the "Users" section |
