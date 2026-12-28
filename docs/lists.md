# Film lists, articles and stills

The site's owner keeps public film lists, writes articles and collects stills (issue #16). For now the
site is its owner's workshop (#33): no registration, no review, no community page. What is published
is reached by whoever has its address; nothing on the site links to it. Rules shared by the pages and
the Worker are in `packages/vocab/src/lists.ts`; the routes are in `docs/api.md`.

## Users

The site's own users, separate from the Studio's: an email, a display name (shown as the author) and
a password. **There is no registration and no mail** (#33, #44): the owner makes an account in the
admin view ("Users", "New user": an email, a name and a password) and passes the password on himself;
the account works at once. The database holds one user per name whatever its case (`users_name`).

**A new password** is set by the owner too ("Set password" on the user's row): the one before stops
working, every session of the user ends, and failed sign-ins counted for the email are forgotten. A
user changes nothing about the account themselves; whoever forgot the password asks the owner.

An account is deleted by the owner, by hand; there is no route for it.

## The admin view

Two tabs: the alpha notifications (searched by `?q=`, filtered by `?state=`, paged by `?page=`, 50
rows, all by the Worker: `tableQuery` in `src/admin.ts`) and the users, each with how many lists and
articles they have.

A public page's bar shows the signed-in name as a pill into the author's pages, and nothing to a
visitor. It knows the name from `localStorage` (`account`, written by the author's pages on sign-in
and removed on sign-out), so a visitor's page view costs no request; the session itself stays an
HttpOnly cookie.

As in core: PBKDF2-SHA-256 at 100 000 iterations (`password.ts`, copied from core's service-kit); a
session is 32 random bytes in the `openclapper_home_session` cookie (HttpOnly, Secure, SameSite=Lax),
stored only as its SHA-256, valid 30 days and extended while in use (`auth.ts`). Sign-in answers the
same for a wrong password and an unknown email. A change sent from another site's page is refused
(`Sec-Fetch-Site`). A new password set by the owner ends the user's sessions at once.
Failed sign-ins are counted (`login_failures`, `0003_login_failures.sql`): after 10 for one email or 30
from one address within 15 minutes, sign-in answers `429` with `Retry-After` before any password is
looked at, for a known and an unknown email alike. The keys are SHA-256 hashes of the email tried and of
the address, and rows older than the window are deleted with the next failure and by the cron. A
sign-in clears the email's count, and so does a new password set by the owner, so someone locked out
by a stranger's failures gets in with that.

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

A list has a title, an optional introduction and films in order. Per film, all optional: a note, a
commentary (below), the author's rating (up to five stars in half stars, stored as a whole number from 1 to 10 and set with
a star input) and free tags (at most 12). Tags belong to their list and a list keeps one spelling
per tag (#48): the tag field is a combo box that offers the list's tags, whatever the casing typed,
and the Worker gives a tag that differs only in casing the spelling of the first entry that carries it
(`unifyTags`). A film is on a list once
and can be on any number of lists. A list is a draft, visible to its author only, until published;
its public address is `/list/<id>`.

**What belongs to the film, not to the entry** (#50): whether the author has watched a film, how often
(`seen`: 0 is "to watch"; the tick sets 1, minus and plus beside it count) and their rating are kept
per user and film (the table `user_films`) and are the same on every list the film is on. A save of
any list writes them for its films; every list reads them. A list is saved whole, so a list left open
in another tab writes what it shows when it is saved. Tags, the note, the commentary, the private
note and "on the public list" stay the entry's. When a film is added to a list the editor asks what
is known of it (`GET /api/me/facts`), so the entry starts with it. An import's "watched" without a
count is once at least and never lowers a count. Readers get the rating, never the count.

**The list "Watched"** (#50): every user has one list of the kind `watched`, made the first time
their lists are asked for, empty, and first among them. Its name is fixed (a save keeps it) and it
cannot be deleted (409); apart from that it is a list like the others and can be published. Every
film with a count above 0 that is not on it is put at its end by any save of any list. Set back to
"to watch" elsewhere, a film stays on it with its count at 0; taken off it while watched, a film is
set to not watched everywhere, or it would be put back at once.

**Many entries at once** (#49): every entry has a tick (Shift takes the range from the one ticked
before; "Tick all shown" goes by the Show filter). A bar that stays at the top then sets "on the public
list" or "watched" for all ticked entries that are shown. It is the editor's alone: the list is saved
whole as before.

**The commentary** (#34, #51) is the author going through a film on this list: a title, an abstract,
and parts in the order the reader gets them, which are **markers** (a time in the film, a title, a
description, and optionally a still from the author's library) and **text** between them
(paragraphs, quotes and the two kinds of list, with bold and italic; no headings, no links, no stills).
It is a document like an article's body (`packages/vocab`, `commentary.ts`), never HTML or Markdown;
the Worker makes what is sent into that shape (a heading becomes a paragraph, a link its text).

- **A note or a commentary, never both.** The entry has one switch; with a commentary the note is
  null (`parseList`), and the commentary's title and abstract stand on the public list where the note
  stood. Nothing in a commentary (no title, no abstract, no part) is no commentary.
- **From the notes.** "From my notes" lists the markers of the notes on that film (`/api/me/notes`)
  and copies the ticked ones in, in the order of their times: title, description and the still. It is
  a copy: later changes to the notes do not arrive, and changes to the commentary do not go back.
  Markers whose time the commentary has already, and markers with nothing written, start unticked.
- **Where it is edited.** In a dialog of the list's editor (`Commentary.tsx`); the text sections are
  the article editor with the reduced set (`Editor`, `plain`). It is part of the list and saved with
  it, whole; there is no API of its own.
- **Stored** per entry as JSON in `list_items.commentary_doc` (migration 0008); the stills it shows
  are written to `commentary_stills` on every save, so "is this still in use" and "is it public" are
  one lookup. `list_items.commentary`, the plain text of #34, is read as one text section while an
  entry has no document, and no save writes it any more. An import's `commentary` is plain text too.
- **For readers.** The entry carries a "Commentary" button beside "Cast" and "Crew" that opens it
  under the entry. A long one shows its first 520 px: "Show more" adds 700 px, "Show all" the rest.
  "Open on its own page" opens `/list/<id>/<film>` in a new tab: the same page, showing the one
  commentary, with the film and the list in its title. No page lists commentaries.
- **Its stills** are public while the list is published and the entry is on its public side, as an
  article's are while it is published. A still must be the author's own (400 otherwise).

**Deleting a still that is shown** (#51): `DELETE /api/me/stills/:id` answers 409 with `uses`, every
commentary and article that shows it; the library puts them to the author in a dialog. With
`?everywhere=1` the still's block is taken out of those articles and the picture off those markers
(the texts around stay), and the still is deleted.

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
or `{ tmdb }`, optionally with `note`, `commentary`, `rating`, `tags`, `watched`, `public` and `private_note`; at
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
entry stays in the editor and is left out of the list's page, also in the author's own "View"), whether they have **watched** it, and a
**private note** beside the note readers see. In the editor a row's ground says the first (a breath
of the accent when public, grey when hidden) and the bar on its left the second (green when
watched, amber when still to watch), each also in words (the switch, the badges). Above the entries
the author picks which to see: all, public, hidden, watched, to watch, each with its count; films
are moved only under "All". Beside it the entries can be sorted for looking at (release year
either way, title): that moves nothing, each entry keeps the number of its place, and moving is
off until "As the order is" is back. For a long list there is **Rearrange** (`Reorder.tsx`): a dialog with one
line a film (title, year, director), where a film is dragged, stepped up or down, sent to the top or
the bottom, or given its place by typing the number; a field finds a film and brings it into view.

**Orders** (#60; `packages/vocab/src/orders.ts`, `Orders.tsx`, migration 0010). A list has one or more
orders of its films, each with a name no other order of the list has (whatever the casing). One is
the **main order**: the one readers get. The others are their author's alone, and their names are
never public. The editor is in exactly one order at a time: a row of pills above the entries, which
stays at the top while the list scrolls, has the one it is in filled and the main one marked with a
star, and a sentence under it says both again. Moving a film (the arrows, dragging, Rearrange) moves
it in that order and in no other. **New order** makes one from all the films as they are looked at
now, so "sorted by release year" is kept as an order by sorting and pressing "New order from this";
what is in it is not compared with the other orders. An order is renamed, deleted (not the main
one) and made the main order there. A film added to the list goes to the end of every order; a film
removed leaves all of them. Stored: the entries are in the main order (`list_items.position`), so
everything that reads a list reads that; every order has a row in `list_orders` with its films as a
JSON array, which is made to fit the list's films when read (`orderFilms`: a film it does not know
goes to its end, as on "Watched", which fills itself). A list without a row has one order, "My
order": every list from before #60. At most 20 orders a list.

`GET /api/lists/:id` answers through `publicItems`
(`src/lists.ts`), which drops hidden entries and these fields; only `/api/me/lists` carries them.

On the public page a film's title leads to its page on TMDB (`filmUrl`: the id is TMDB's). Under it
are four credits (director, cinematography, writer, music) and, set off by a line, the buttons that
open its commentary, its cast and its whole crew (which also says which roles TMDB names nobody for). A reader can
search the list (title, original title, everyone in crew and cast, year, note, tags), narrow it to
people (`People.tsx`: a picker with the roles this list has, each saying on how many of its films
someone is named, and the people of a role with their films; any name in a film's credits or cast
does the same; choices add up),
keep only the films between two years ("60" to "69" is read as 1960 to 1969), keep only the films
with the chosen tags, and put it in another order: the author's (the default), release year either
way, rating, title. All of that happens in the page; the number in front of a film stays its place
in the author's order.

The editor saves the whole list in one request (`PUT /api/me/lists/:id`) with its orders: the entries
are stored in the main one. A save without `orders` (a script, an import) stores the entries in the
order sent and leaves the other orders.

## Articles

An article belongs to its author and **names** any number of films, or none (a director, say); the
films are set in the article. It has nothing to do with lists (#34): a list's page shows no articles,
and an article's page no lists. An article's public address is `/article/<id>`. Its page opens with
the title and the author; the films it names stand under the article, as a footnote.

### Draft and published

An article is a draft, visible to its author only, until the author publishes it ("Publish" in the
editor; it needs a title). There is no review (#33). Like a list, a published article is saved as it
is: its changes, autosaved ones included, are public with the next save. "Unpublish" makes it a draft
again.

**Spoiler alert**: a flag on the whole article. Its page then shows the title, the films and a
warning, and the text and stills only after the reader pressed "Show the article"; the answer is not
kept, so it is asked on every visit.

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
  names first), with a search over film and caption. The still goes in after the block the
  caret was in.

Both editors (list and article) save with the button and **by themselves once a minute** when
something changed (`AUTOSAVE_MS`); a save keeps what was typed while it ran, the bar says when it
last saved, and leaving the page with unsaved changes asks first. Autosave saves the state as it is:
changes to a published list or article go public with it.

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

- to everyone while a published article embeds the still, cached a day (`public, max-age=86400`), so
  an article made a draft again or a still removed from it leaves browsers within a day;
- otherwise only to its uploader (session), not cached (`private, no-store`); anyone else gets the
  `404` of an unknown id.

`article_stills` is rewritten on every save of an article from the stills its body embeds. A still
in it cannot be deleted.

## Notes

Notes on a film while it runs (#35; `src/notes.ts`, `ui/src/lists/Notes.tsx`, the rules in
`packages/vocab/src/notes.ts`). They are the author's alone: nothing of them is ever public.

There is one set of notes per author and film (`film_notes`), opened from `/me/notes` by searching
the film; it holds **markers** (`markers`: the time in the film in seconds, a short title, a
description, whether a still is to be taken, and the still).

- **The clock** is started with the film and shows where the film is. It is the browser's: the
  seconds counted so far and the moment it was started, kept in `localStorage` (`notes-clock:<id>`),
  so it survives a reload and runs on while the page is closed; another device has its own. It is
  paused and started again by one large button, and when it has drifted from the film it is moved by
  1, 15 or 30 seconds either way, or set outright: a click on the time makes it a field (`1:23:45`,
  `83:45` or seconds; Enter sets it, Escape leaves it; typing `0` is the reset). A clock that ran goes
  on running. The Worker never knows the clock, only the time a marker was set at.
- **"Marker"** (the button, or the key `M`; `Space` starts and pauses; neither while a field has the
  keys) stores a marker at once with the clock's time and nothing else: `POST …/markers`. The row is
  on the page before the Worker answered. Nothing has to be written while the film runs.
- **A row** is filled in whenever there is time: its title, its description, the tick "Take still",
  and its time (typed like a still's, `1:23:45`, taken over when the field is left; the rows stay in
  the film's order). Each change is sent by itself 600 ms after the last keystroke (`PATCH`), and
  before the page goes.
- **"Upload"** on a row that wants a still puts the picture into the stills library as any upload
  does (`uploadStill` in `Stills.tsx`), with the film, the marker's time and its title as the caption
  filled in, and links it to the marker (`markers.still_id`). "Unlink" lets go of it; the still stays
  in the library. Deleting the still leaves the marker without one; deleting a marker or the notes
  leaves the stills.

A film with notes is kept by the weekly clean-up of film snapshots, like one on a list.

## Projects

A project is a series of the author's own films, like "Ruinenlust" (#36; `src/projects.ts`,
`ui/src/lists/Projects.tsx`, the rules in `packages/vocab/src/projects.ts`; migration 0005). It has a
name, a description and a thumbnail, and **episodes** in order, each with a name, a description, a
thumbnail and its film on YouTube. A project is a draft, visible to its author only, until published;
its public address is `/project/<id>`.

- **The film** is a link to YouTube and nothing else. The author pastes the address as YouTube gives
  it (a watch address, `youtu.be`, an embed, shorts or live address, or the id); `youtubeId` reads
  the video's id from it and only the id is stored (`episodes.youtube`), so the page builds the
  player's address itself and nothing but a YouTube video can be framed. An episode without one
  shows as "not online yet".
- **The editor**: "Add an episode" makes the episode at once (`POST …/episodes`), so it has an id a
  thumbnail can be stored under; name, description, the links and the order are saved with the
  button (`PUT`, the whole project, the episodes by their ids, one left out is deleted with its
  thumbnail). It does not save by itself; leaving with unsaved changes asks.
- **Thumbnails** are a list's cover again: scaled in the browser, stored at once in R2 under a new
  random id (`covers/<id>`), served under `/media/covers/<id>` to everyone while the project is
  published, otherwise to its author. A shared link carries the project's as `og:image`.
- **An episode's two galleries** (#52): **Stills** (frames of the film) and **Behind the scenes**
  (photos from the shoot), up to 40 pictures each. A picture is uploaded for its episode, several
  files at a time (`POST …/episodes/:episode/pictures`, scaled in the browser to 1920 px like a
  thumbnail), and stored at once in R2 under `covers/<id>` with its size in `episode_pictures`
  (migration 0009); it is public while the project is. Its order, its gallery and its caption are
  saved with the project, and a picture left out of a gallery that was sent is deleted, as are the
  pictures of an episode or a project that goes. They are not the stills of the library, which
  belong to a film from TMDB.
- **An episode has a page of its own**, `/project/<id>/<episode>`: the film large, its text, and the
  two galleries, each a carousel (one picture in the middle, its neighbours dimmed beside it, arrows
  and the arrow keys, going round; only the three in view are asked for), and the episode before and
  after. A shared link to it carries the episode's name and its thumbnail. An episode without
  pictures has the page too, so every episode has a link.
- **The page** shows the project and its episodes only, each a picture with a play button and "See
  more", which leads to the episode's own page and says what waits there. **Nothing is
  asked of YouTube when the page opens**: the pictures are ours (YouTube's own preview picture is
  not used), and the player (`youtube-nocookie.com`, in an `iframe`) is loaded only when the reader
  presses play, in the picture's place. The CSP's `frame-src` allows that one origin; the privacy
  page says what happens then. The page carries no TMDB notice: it shows none of its data.

## The way in

There is none from the site itself: `openclapper.org` is the application's page (docs/forms.md), and
no page links to a list, an article or a project. Whoever has the address `/list/<id>`, `/article/<id>`
or `/project/<id>` reads it; the author signs in at `/me`.

**The links** (#37): the author's pages open on "Public now" (`/me/`, `Overview.tsx`): every published
project, list and article with its address and a button that copies it, and how many drafts there are
beside them. It reads the three lists the author's pages have anyway (`/api/me/lists`,
`/api/me/articles`, `/api/me/projects`); there is no route of its own. A shared link has a name and a
picture before any script ran: the Worker writes `og:title`, and a list's cover or a project's
thumbnail as `og:image`, into the page (`pages.ts`).

While a public page loads it shows its own shapes drawn as film (`Skeleton.tsx`): a frame of film with
sprocket holes for the small and many (posters), the projector's countdown leader for a page's
one large picture. Without motion for whoever asked for less.

## Pages

| Page | What |
| --- | --- |
| `/list/<id>`, `/list/<id>/<film>`, `/article/<id>`, `/project/<id>`, `/project/<id>/<episode>` | `ui/read.html` (`src/lists/read.tsx`): reads `/api/lists/:id`, `/api/articles/:id` or `/api/projects/:id`. The Worker serves the page under the three paths and writes the title into `<title>` and `og:title` (`pages.ts`); in development a Vite plugin does the path. |
| `/me/`, `/me/lists`, `/me/lists/<id>`, `/me/articles`, `/me/articles/<id>`, `/me/stills`, `/me/notes`, `/me/notes/<id>`, `/me/projects`, `/me/projects/<id>` | `ui/me/index.html` (`src/lists/me.tsx`): the author's pages, each with its own address: what is public with its links, my lists and the list editor, my articles and the article editor, the stills library, my notes and one film's notes, my projects and the project editor. One static page under every `/me/...` address (the Worker serves it there, in development Vite does); `route.ts` reads the path and keeps links between them inside the page. Signed out, every address shows the sign-in. Leaving an editor for another of these pages saves what is unsaved. |
| `/admin/` | the "Users" tab |
