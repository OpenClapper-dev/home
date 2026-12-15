/**
 * The short page until the alpha (issue #8), now the application's page at /app: every string of it,
 * of the front page's two doors and of the privacy page. English only. The full page's strings stay
 * in copy.ts for later (PR #7).
 */
export const t = {
  brand: "OpenClapper",
  tagline: "An open-source, self-hostable tool for organising film productions.",
  doorsLine: "An open-source tool for organising film productions, and the people around it.",
  doorApp: "The application", doorAppText: "Self-hosted, open-source ecosystem for filmmaking.", doorAppGo: "About the application",
  doorCommunity: "The community", doorCommunityText: "Film lists and articles by the people who make and watch films.", doorCommunityGo: "Into the community",
  goalH: "The goal",
  goal: [
    { h: "Bends to the production", p: "A toolset for organising film productions that adapts to the needs of each production, not the other way around." },
    { h: "One ecosystem", p: "On mobile and on the web, used by every department, from prep to shooting day." },
    { h: "For every set", p: "From an indie crew to a professional set: OpenClapper accommodates any production size without overwhelming you." },
  ],
  stateH: "Where it stands",
  state1: "Experimentation phase. The current build on", state2: " explores different approaches for the UX. It is not going to be the actual application. The next phase is the alpha. Come back later, or sign up for a notification.",
  notifyH: "Want to be notified when the alpha starts?",
  notifyP: "Leave your email and you get a single mail when the alpha starts.",
  email: "Email", submit: "Notify me",
  fine: "Double opt-in: an address that is not confirmed is deleted again.",
  botWait: "The bot check has not finished yet; give it a moment.", botFailed: "The bot check could not load", reload: "Reload the page and try again.",
  doneTitle: "One more step: confirm your email", done: (email: string) => `We sent a link to ${email}. Open it within 7 days and you are on the list. No mail? Check the spam folder, then try again in ten minutes.`,
  confirmedTitle: "You are on the list", confirmed: "Thanks for confirming. One mail when the alpha starts, nothing before.",
  alreadyTitle: "You are already on the list", already: "This link was used before and your email is confirmed. Nothing more to do.",
  expiredTitle: "That link does not work any more", expired: "It is older than 7 days or unknown. Leave your email again and a fresh one comes right away.",
  privacy: "Privacy", license: "© 2026 OpenClapper · Apache 2.0",
  pp: {
    title: "Privacy", home: "Home",
    lede: "No analytics, no advertising, no tracking. This page says what openclapper.org stores about you, who else is involved, how long it stays, and how you delete it.",
    /** What the site does, as the code does it: a change to what is stored, sent or deleted changes this too. */
    sections: [
      { h: "When you only visit", p: [
        "Nothing about you goes into this site's database. openclapper.org runs on Cloudflare (Cloudflare, Inc.), which needs your IP address and the details of each request to deliver the pages. For requests that reach this site's own program, such as opening a list or sending a form, Cloudflare keeps a log with the address opened, your IP address and your browser's headers for at most seven days. It is used to find errors.",
        "Pages with film lists and articles load film posters from the image server of TMDB (image.tmdb.org). Your browser asks for them there, so TMDB and its content network see your IP address and which poster was asked for. The film data itself is stored here, and so are stills and cover pictures.",
      ] },
      { h: "The bot check", p: [
        "The pages with a form anyone can use load Cloudflare Turnstile, which tells humans and bots apart without a puzzle: the application's page, the sign-up, the sign-in pages and this page. It processes signals such as your IP address and details of your browser and connection. When you send a form, this site has Cloudflare confirm the result and passes on your IP address for that, but nothing you typed. Cloudflare also uses these signals to improve Turnstile.",
      ] },
      { h: "The alpha notification", p: [
        "Stored: your email address, when you signed up and confirmed, and the code of the confirmation link. You get one mail to confirm the address and, if you did, one mail when the alpha starts. The address is used for nothing else.",
        "The link in the mail works for seven days. An address that is not confirmed by then is deleted by the next weekly clean-up. A confirmed one stays until you remove it with the form at the end of this page or I delete it.",
      ] },
      { h: "Asking for an account", p: [
        "Stored: your email address, the username you chose, what you wrote about why you want to join, whether you work in filmmaking, when you asked and confirmed, the code of the confirmation link, and what I decided. I read each confirmed request myself and may write to you by mail.",
        "A request whose address is not confirmed within seven days is deleted by the next weekly clean-up. One that is open or was turned down stays until you remove it with the form at the end of this page or I delete it. If it is approved it stays with your account and is deleted with it.",
      ] },
      { h: "With an account", p: [
        "Stored: your email address, your display name, your password as a hash that cannot be turned back into the password, and everything you make here: film lists with your notes, ratings and tags, articles, stills and cover pictures. Pictures are scaled and saved anew in your browser before they are sent, so details a camera wrote into the file, such as a place, do not come along.",
        "What you publish is public under your display name; your email address is never shown. Drafts are not public. I can see the titles of all lists and articles, and I read an article once you submit it for review. The messages we write about it are stored with the article, for the two of us.",
        "When you search for a film, this site asks TMDB for it. TMDB gets the search words, not who is searching.",
        "Signing in stores a session: a code, of which only a hash is kept, and when it was last used. It ends when you sign out or after 30 days without a visit. A failed sign-in is counted for 15 minutes to slow down password guessing, under a hash of the email address tried and a hash of your IP address. Expired sessions and old counts are cleared out at the latest by a weekly clean-up.",
      ] },
      { h: "Mails", p: [
        "Mails from this site go through Resend (Resend, Inc.), which gets your email address and the text of the mail to deliver it. There are mails to confirm an address, about your account and your password, about an article in review, and to confirm a deletion. If you write to me, your mail is in my mailbox.",
      ] },
      { h: "Cookies and your browser's storage", p: [
        "This site sets one cookie, and only when you sign in: it holds your session and nothing else. Your browser's local storage keeps the theme if you picked one and, when you are signed in, your display name and whether the article preview is open. The storage is not sent anywhere.",
      ] },
      { h: "Deleting", p: [
        "You delete your account on its Account page: your password, a link by mail, and a button. The account, your lists, articles, stills and cover pictures, the messages about your articles and the request the account came from are then deleted at once. The alpha notification is separate; you remove that address below. You can also delete single lists, articles and stills, and an article or list you take offline is no longer public.",
        "Two things take longer. A browser that already loaded a public picture may keep it for up to a day. And Cloudflare keeps the history of the database for up to 30 days so that it can be restored after a failure; what was deleted is in that history until then.",
      ] },
    ],
    rightsH: "Your rights, and how to reach me",
    rights1: "You can ask what is stored about you, get a copy, or have it corrected or deleted: mail", rights2: "Nothing is sold or passed on to anyone but the services named here: Cloudflare, Resend and TMDB.",
    removeH: "Remove your address",
    removeP: "Enter the address you want removed from the alpha notification list. If you asked for an account and do not have one yet, that request goes too. We mail a confirmation link to the address, so nobody can remove somebody else.",
    removeGo: "Mail me the link",
    removeSentTitle: "Check your mail", removeSent: "If the address is stored here, a confirmation link is on its way to it. It works for 24 hours. No mail? Check the spam folder, then try again in ten minutes.",
    removeAsk: "Your address is deleted from the alpha notification list, and with it a request for an account that did not become one.", removeYes: "Remove my address",
    removedTitle: "Your address is removed", removed: "Nothing about it is kept on the list.",
    responsible: "Responsible for this site: the maintainer of OpenClapper. Last updated 2026-12-15.",
  },
};
