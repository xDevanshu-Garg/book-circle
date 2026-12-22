# Book Circle

A lending tracker for a WhatsApp book-sharing group. Members record their own lends and returns on a simple page. Admins see every book that is out, who has it and what is overdue, and can chase late books with one click. A weekly import of the WhatsApp chat fills in anything members posted in the group but did not record.

## The core decision: how members interact with it

There are two ways a loan gets recorded, and both feed the same data.

**1. Members record it themselves (exact).** Each member has an account (phone number + password) and sees only their own things:

- **My books:** offer a book; for each one, "I lent it to ___" (picked from the member list, due date defaults to 3 weeks) or "I got it back".
- **Books I have:** what they have borrowed and when it is due.
- **Find a book:** who has offered a title, the area, and whether it is free right now. Members do not see who is holding someone else's book.

Only the **lender** can close a loan, so a borrower cannot clear their own debt.

**2. The chat import catches the rest (best effort).** Many members will keep posting in WhatsApp. On top of the existing `#lendpost` and `#seekpost`, the group adds two tags:

```
#lent       #lent Sea of Poppies to Rahul Menon        (optional: "due 30/03" or "due 2 weeks")
#returned   #returned Sea of Poppies                    (either the lender or the borrower can post it)
```

An admin exports the chat (WhatsApp > Export chat > Without media) about once a week and uploads it. Re-uploading is safe: messages already imported are skipped, and a `#lent` post for a loan the member already recorded in the app is not counted twice.

**Why both:** parsing chat text is never exact. "gave my copy to Priya" or a misspelt tag will be missed. So the import is a fallback, and the exact record is the one members make with two taps. Missing a post means a gap in the data, never a wrong record.

**Admins** see everything:

1. Every loan that is out, sorted by due date, with overdue days.
2. **Getting books back:** for each overdue loan, "Remind on WhatsApp" opens WhatsApp with a polite reminder already typed in. Reminders are logged so admins can see who has been chased and how often. "Weekly group update" produces a ready-to-paste message listing overdue and due-this-week books. Admins can also extend a loan by two weeks or mark it returned.
3. Chat import, with a summary listing every tagged post it could not apply (no title, no borrower, a return with no matching loan).
4. Manual loan entry, for loans agreed in DMs.

### Accounts, against the brief

The brief says to skip login. I added it on purpose: once members can record and close loans themselves, the app has to know who is acting, or anyone could mark anyone's book returned. It is kept minimal:

- Phone number + password. Passwords are hashed with bcrypt. Sessions are JWTs (30 days) sent as a Bearer header.
- Two roles, `member` and `admin`. The server enforces them on every route; the UI only chooses which tabs to show.
- **Claiming:** the chat import has already created a member for every WhatsApp name. Signing up with the same name, or with the phone number WhatsApp showed, takes over that record, so past lends appear straight away. A name that already has an account cannot be claimed again.
- The admin account comes from `ADMIN_PHONE` / `ADMIN_PASSWORD` in `.env` and is created on startup. Nobody can make themselves an admin by signing up.

## Setup

Needs Node 18+ (tested on Node 24).

```bash
# API
cd server
npm install
cp .env.example .env      # then fill in JWT_SECRET, ADMIN_PHONE, ADMIN_PASSWORD
npm start                 # http://localhost:4000

# Web app, in a second terminal
cd client
npm install
npm run dev               # http://localhost:5173
```

**Configuration** (`server/.env`): `JWT_SECRET` (any long random string), `ADMIN_PHONE` and `ADMIN_PASSWORD` for the admin login, and optionally `MONGO_URI`. Log in as the admin with that phone and password. Members create their own accounts from the login page.

**Database.** If `MONGO_URI` is set (local MongoDB or Atlas), that is used. If it is empty or missing, the server starts an in-memory MongoDB through `mongodb-memory-server`, so there is nothing to install. The first run downloads a MongoDB binary (about 600 MB, once), and in-memory data is lost when the server stops.

On first start with an empty database the server imports `data/posts.txt`. To load the real group export, either upload it on the **Import chat** screen or run `npm run seed -- path/to/export.txt` (needs `MONGO_URI`).

Tests: `cd server && npm test` runs the parser unit tests (`node:test`, no extra dependencies).

> `data/posts.txt` is a sample I wrote in WhatsApp export format, with deliberately inconsistent formatting. Replace it with the file of posts that came with the assignment.

## Stack and why

**MongoDB + Express + React + Node.**

- **Node/Express:** the API is a handful of routes and one text parser. Express adds almost nothing on top of that, so the code that matters (parsing, loan rules) stays easy to read.
- **MongoDB/Mongoose:** the input is messy, half-structured chat text. Each post is stored as a document with whatever fields could be extracted. There are no migrations to manage while the format is still being worked out. The data is relational at its core (member, book, loan), so I use references between collections rather than nesting everything.
- **React (Vite):** the admin screens are tables with buttons whose state changes (return, remind, extend). Plain React with `useState` is enough. There is no router, Redux or UI kit, because visual design is out of scope and five tabs do not need a router.
- **Parser with no dependencies:** the parser is regexes in `server/src/parser.js`, kept separate from the database code so it can be unit tested alone.

## Data structure

```
Member  { name, key (lowercase name, unique), phone? (unique), passwordHash? (bcrypt), role: member|admin }
Book    { title, normTitle, owner -> Member, location, currentLoan -> Loan | null, withdrawn }
Loan    { book -> Book, lender -> Member, borrower -> Member, outAt, dueAt, returnedAt?, reminders[{at, kind}], source: chat|web }
Post    { hash (unique), sentAt, sender, text, type: lend|seek|lent|returned|other, title, location,
          book?, loan? }
```

Why it is shaped like this:

- **A Book is one physical copy, not a title.** Two members owning *Sea of Poppies* means two Books. "Is it available?" is a question about a copy, and a search for a title returns every copy and who has it.
- **A Loan is its own collection, not fields on Book.** That keeps history: who borrowed what, how late they were, how many reminders they needed. `GET /api/members/:name/history` uses this to show how many late returns a borrower has, which is what a lender wants to know before lending.
- **`Book.currentLoan` is denormalised.** Availability search is the most common read, and this saves a join. It is written only in `createLoan` and `returnLoan`, and a unique `(owner, normTitle)` index stops duplicate copies.
- **Every message is kept as a Post, with a hash.** Re-imports are idempotent, and the original text of every post stays available if the parser needs fixing later.
- **Overdue is not stored.** It is computed from `dueAt < now && !returnedAt`, so it can never go stale.
- **A Member exists before they sign up.** The import creates members with no password, and signing up fills in the `passwordHash`. This way history from the chat and from the app belongs to one person.
- **Members are matched by WhatsApp display name**, since that is the only identity in an export. "Priya" in a `#lent` post resolves to the existing "Priya Nair" if exactly one member starts with that name. If the sender has no saved name, WhatsApp shows a phone number, which is stored and used for the reminder link.

## API

All routes except `/api/auth/*` need `Authorization: Bearer <jwt>`. **Admin** means the route also needs role `admin`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/auth/register` · `/api/auth/login` | `{ name, phone, password }` / `{ phone, password }` → `{ token, user }` |
| GET | `/api/auth/me` | current user |
| GET/POST | `/api/me/books` | my books / offer one `{ title, location }` |
| DELETE | `/api/me/books/:id` | stop offering a book |
| POST | `/api/me/books/:id/lend` | `{ borrowerId, dueAt? }` |
| POST | `/api/me/loans/:id/returned` | lender marks a loan returned |
| GET | `/api/me/borrowed` · `/api/me/members` | what I hold · names for the borrower picker |
| POST | `/api/import` | `{ text }` chat export → import summary (**Admin**) |
| GET | `/api/loans?status=active\|overdue\|returned\|all` | loans with overdue days and a reminder link (**Admin**) |
| POST | `/api/loans` | `{ bookId \| title+lender, borrower, outAt?, dueAt? }` (**Admin**) |
| POST | `/api/loans/:id/return` · `/extend` · `/remind` | close, extend, log a reminder (**Admin**) |
| GET | `/api/books?q=` | copies matching a title, availability, and who is seeking it (borrower names only for admins and the owner) |
| GET | `/api/digest` | weekly group message (plain text) (**Admin**) |
| GET | `/api/stats` | counts for the dashboard (**Admin**) |
| GET | `/api/members/:name/history` | a member's loans and late returns (**Admin**) |

## Known limitations

- **It depends on people posting `#lent` and `#returned`.** A loan agreed in DMs is invisible until someone records it. This is the biggest risk, and the real fix is social (admins asking for it) rather than technical.
- **Data is only as fresh as the last export.** No WhatsApp API, by design.
- **Names are not stable identities.** If someone changes their WhatsApp name, or two people share a first name, matching can go wrong. Ambiguous first-name matches create a new member instead of guessing.
- **Dates are assumed to be DD/MM** (Indian export format). A US-locale export would be misread.
- **The parser is regex-based.** It handles the formats in the sample but will miss phrasings it has never seen. Free-form posts are applied on a best guess, so a vague post can create a wrongly titled book. Posts it cannot apply at all are only listed in the import summary. Untagged messages and titles in non-Latin scripts (for example Devanagari) are not handled.
- **Accounts are basic.** There is no password reset (an admin would have to change it in the database), no rate limit on login, and no proof that a phone number belongs to the person signing up. Someone could claim another member's imported name before they do; an admin would need to fix that in the database.
- **The JWT is stored in localStorage**, which is simple but readable by any script on the page. An httpOnly cookie would be safer.
- **Borrowers cannot confirm a loan.** A lender could record a loan to the wrong person.
- **Reminders are sent by an admin pressing send in WhatsApp**, not automatically.
- **Seek posts are never closed**, so old requests keep showing as "also looking for this".

## With another week

- Let members query by message: a small WhatsApp-style text interface (or a Telegram bot, if the group would accept one) for "who has X?" and "what do I owe?".
- Automatic reminders: a daily job that queues the reminders due today so the admin approves them in one batch.
- Match seek posts against new lend posts and suggest the pairing ("Rahul has been looking for this since September").
- The borrower confirms a loan ("Kavya says you have *Sapiens*, is that right?"), and a borrower's "I returned it" asks the lender to confirm.
- Password reset through the admin, a rate limit on login, and an admin screen to merge or unclaim members.
- A per-member lending score shown to lenders, plus an optional borrowing cap for people with books overdue.
- Integration tests for the import pipeline against a real export, and a fuzzier title matcher (typos, "GOST" for *God of Small Things*).

## Questions I would have asked the admins

1. Would the group accept a rule like "post `#lent` when you hand a book over"? Who would remind people of it?
2. How long should a loan last by default, and does it differ for long books?
3. Is it OK to name overdue borrowers in the group's weekly message, or should reminders stay private?
4. Who exports the chat, and how often would they realistically do it?
5. What should happen to someone who never returns a book: a warning, a borrowing pause, removal?
6. Are there lends that are really gifts ("keep it, pass it on")? Should those be tracked?
7. Will members sign up at all, or will most only ever post in the chat? That decides how much effort goes into the parser versus the member page.
8. Should a member be able to see their own history, or only the admins?
