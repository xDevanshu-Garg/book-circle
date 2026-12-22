# AI usage log

## Tool

**Claude Code** (desktop app, model Claude Opus 5.5), used in one long session. It read the assignment PDF, wrote the code, ran the tests, ran the app in its built-in browser to check it, and drafted the docs. I directed the design, questioned how it worked, and changed direction twice.

## How the session went

### 1. First solution
**I asked:** I gave it the assignment PDF and asked for a MERN solution, built quickly.

**It gave me:**
- It pointed out that the "attached file of posts" was not in my folder, so it wrote a deliberately messy sample in WhatsApp export format (`data/posts.txt`).
- It proposed keeping members entirely on WhatsApp, adding two hashtags (`#lent`, `#returned`) to the existing `#lendpost` / `#seekpost`, and giving admins a web app that runs over a weekly chat export.
- It built:
  - a regex parser for WhatsApp exports
  - the Member / Book (one physical copy) / Loan / Post models
  - an import that can safely be run twice on the same export
  - an admin dashboard with overdue status, "Remind on WhatsApp" links and a weekly group update
  - book search, manual loan entry, and a "Needs review" queue for posts the parser had to guess at

**Fixed during the build, found by running it:**
- The test script `node --test test/` failed on Node 24 and was changed to `test/*.test.js`.
- `mongodb-memory-server` re-downloaded a 600 MB binary when the server was started from the wrong folder. The fix was to start it through `npm --prefix server start`.
- Titles guessed from free-form posts were being trusted silently. They were moved into the review queue.
- The browser check showed that a vague post ("lending my copy of something, DM me") still created a book called "something", so guessed lend posts were held back until an admin confirmed them.

### 2. I asked how it actually works
**I asked:** what "Needs review" was, and how it could possibly cope with messy chats, or someone writing in Hindi.

**It explained:**
- It is pattern matching, not language understanding.
- It splits messages on the WhatsApp line format, detects the type from hashtags or a few English phrases, then pulls out labelled fields, or guesses from free text.

**It admitted two gaps:**
- Titles in Devanagari script were reduced to an empty string, because the cleanup kept only a–z.
- Untagged messages, such as a Hindi "does anyone have…", were skipped without anyone knowing.

**What I took from it:** the parser can never be fully reliable, so it should not be the main source of truth.

### 3. I removed the review queue
**I asked:** to remove the Needs review section completely.

**It did:**
- It removed the review status, the reprocessing code, the `/api/posts` routes, the Review page and its dashboard count.
- Posts that cannot be applied (no title, no borrower, a return with no matching loan) are now listed in the import summary instead.

**Trade-off I accepted:** guessed titles are saved without a check. Admins have day jobs, and a weekly review chore would not get done.

### 4. I pushed back on the design
**My objection:** the chat parsing is not deterministic. If someone writes "give" instead of "lent", or misspells the tag, the system misses it. I liked that admins only upload a weekly export and that members never see the mess. I asked whether we could have one UI for members, covering their own useful things and letting them add their own loans, and another for admins showing everything. I asked for its opinion first, with no code.

**It agreed and reframed it:** members record loans themselves, which makes those records exact, and the chat import becomes a fallback that fills gaps. A missed post then means a gap in the data, never a wrong record. For identity it suggested a personal secret link per member, with no login. It also flagged:
- a loan recorded in the app and also posted as `#lent` must not be counted twice
- some members will never use the page, which is why the import stays
- borrower confirmation would be a useful extra later

### 5. I rejected the link idea
**My objection:** per-member links felt unprofessional, and a forwarded link gives anyone the power to change someone else's records. I asked for proper accounts with JWT and password hashing.

**It built:**
- Phone + password accounts. Passwords are hashed with bcrypt; logins return a JWT that lasts 30 days.
- Two roles, member and admin, checked by the server on every route.
- The admin account is created from `.env`, so nobody can sign up as an admin.
- Signing up "claims" the member record the import already created, matched by phone or WhatsApp name, so a member's history from the chat carries over.
- Member routes that only ever read or change the logged-in member's own data.
- Only the lender can close a loan.
- A `#lent` post for a loan already recorded in the app is not counted twice.
- New pages: Login, My books and Books I have. Admin-only routes are locked.

It pointed out that the brief says "skip login and accounts", so the README now explains why I added them anyway: once members record their own loans, the app has to know who is acting.

It tested the API from the command line (role checks, claiming, lending twice, a borrower trying to close their own loan, no double counting) and then in the browser, as a member and as the admin.

**In its final check** it found and fixed one bug: a member the import had created under a phone number kept that number as their name after signing up.

### 6. Docs
It drafted the README and this log. I asked for the log to be an honest record of the session.

## What I threw away or changed

| Idea | Who proposed it | What happened |
|---|---|---|
| Members only ever use WhatsApp hashtags | AI | Kept as a fallback, no longer the main way loans are recorded |
| Needs review queue | AI | Removed at my request; replaced with a list of skipped posts in the import summary |
| Per-member secret links instead of login | AI | Rejected by me; replaced with JWT + bcrypt accounts |
| Members and admins get separate views | Me | Built |

## My own checks

I ran the whole thing locally with my own `.env` (JWT secret, admin login, MongoDB) and checked both the member and the admin flows myself.

## How I would judge the AI's work

- **Fast and solid at:** scaffolding, regexes for known formats, CRUD routes, and catching its own bugs when it actually ran the app.
- **Needed me for:** the product decisions. Whether to trust a parser, whether admins will really do review work, and what counts as acceptable security for real people's data. Its first answers on each were reasonable but not what I would ship.
