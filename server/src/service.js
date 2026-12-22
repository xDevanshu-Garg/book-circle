import crypto from 'node:crypto';
import { Member, Book, Loan, Post } from './models.js';
import { splitMessages, classify, normalizeTitle, parseDue } from './parser.js';

const LOAN_DAYS = Number(process.env.LOAN_DAYS || 21);
const DAY = 864e5;

const looksLikePhone = (s) => /^\+?[\d\s-]{8,}$/.test(s);

// "98450 12345", "+91 98450-12345" and "919845012345" all become "919845012345".
export function normalizePhone(p = '') {
  const d = String(p).replace(/\D/g, '').replace(/^0+/, '');
  return d.length === 10 ? '91' + d : d;
}

export async function findOrCreateMember(name) {
  name = name.trim();
  const key = name.toLowerCase().replace(/\s+/g, ' ');
  let m = await Member.findOne({ key });
  if (!m) {
    // "Priya" in a #lent post should match the existing "Priya Nair"
    const first = await Member.find({ key: new RegExp('^' + escapeRe(key) + '(\\s|$)') }).limit(2);
    if (first.length === 1) return first[0];
    m = await Member.create({ name, key, phone: looksLikePhone(name) ? normalizePhone(name) : undefined });
  }
  return m;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export async function findOrCreateBook(owner, title, location) {
  const normTitle = normalizeTitle(title);
  let book = await Book.findOne({ owner: owner._id, normTitle });
  if (!book) book = await Book.create({ owner: owner._id, title, normTitle, location });
  else if (location && !book.location) {
    book.location = location;
    await book.save();
  }
  return book;
}

export async function createLoan({ book, lender, borrower, outAt = new Date(), dueAt, source = 'web' }) {
  if (book.currentLoan) throw new Error(`"${book.title}" is already out on loan`);
  if (String(lender._id) === String(borrower._id)) throw new Error('Lender and borrower are the same person');
  const loan = await Loan.create({
    book: book._id,
    lender: lender._id,
    borrower: borrower._id,
    outAt,
    dueAt: dueAt || new Date(outAt.getTime() + LOAN_DAYS * DAY),
    source,
  });
  book.currentLoan = loan._id;
  await book.save();
  return loan;
}

export async function returnLoan(loan, at = new Date()) {
  loan.returnedAt = at;
  await loan.save();
  await Book.updateOne({ _id: loan.book }, { $unset: { currentLoan: 1 } });
  return loan;
}

// Apply one classified message to the data. Returns {book, loan} or {skipped: reason}.
async function applyPost(msg, c) {
  const sender = await findOrCreateMember(msg.sender);
  if (c.type === 'other' || c.type === 'seek') return {};
  if (!c.title) return { skipped: 'no book title' };

  if (c.type === 'lend') {
    const book = await findOrCreateBook(sender, c.title, c.location);
    return { book: book._id };
  }

  const norm = normalizeTitle(c.title);

  if (c.type === 'lent') {
    if (!c.borrower) return { skipped: 'no borrower name' };
    const borrower = await findOrCreateMember(c.borrower);
    const book = await findOrCreateBook(sender, c.title, c.location);
    if (book.currentLoan) {
      // Already recorded by the member in the app: not an error, just skip it.
      const open = await Loan.findById(book.currentLoan);
      if (open && String(open.borrower) === String(borrower._id)) return { book: book._id, loan: open._id };
      return { skipped: 'book already on loan', book: book._id };
    }
    const loan = await createLoan({
      book, lender: sender, borrower, outAt: msg.sentAt,
      dueAt: parseDue(c.dueText, msg.sentAt), source: 'chat',
    });
    return { book: book._id, loan: loan._id };
  }

  if (c.type === 'returned') {
    // Either side can post #returned
    const active = await Loan.find({ returnedAt: null, $or: [{ lender: sender._id }, { borrower: sender._id }] }).populate('book');
    const loan = active.find((l) => l.book.normTitle === norm) || active.find((l) => l.book.normTitle.includes(norm) || norm.includes(l.book.normTitle));
    if (!loan) return { skipped: 'no open loan matches this return' };
    await returnLoan(loan, msg.sentAt);
    return { book: loan.book._id, loan: loan._id };
  }
  return {};
}

export async function importChat(raw) {
  const messages = splitMessages(raw).sort((a, b) => a.sentAt - b.sentAt);
  const summary = { messages: messages.length, new: 0, duplicates: 0, lend: 0, seek: 0, lent: 0, returned: 0, skipped: [] };
  for (const msg of messages) {
    const hash = crypto.createHash('sha1').update(`${msg.sentAt.toISOString()}|${msg.sender}|${msg.text}`).digest('hex');
    if (await Post.exists({ hash })) { summary.duplicates++; continue; }
    const c = classify(msg.text);
    let result;
    try { result = await applyPost(msg, c); }
    catch (e) { result = { skipped: e.message }; }
    const { skipped, ...refs } = result;
    await Post.create({ hash, ...msg, type: c.type, title: c.title, location: c.location, ...refs });
    summary.new++;
    if (c.type !== 'other') summary[c.type]++;
    if (skipped) summary.skipped.push({ sender: msg.sender, text: msg.text.slice(0, 80), reason: skipped });
  }
  return summary;
}

export function reminderText(loan, now = new Date()) {
  const days = Math.round((now - loan.dueAt) / DAY);
  const when = days > 0 ? `was due back ${days} day${days === 1 ? '' : 's'} ago` : `is due back on ${loan.dueAt.toDateString()}`;
  return `Hi ${loan.borrower.name}, a gentle reminder from the book group: "${loan.book.title}" that you borrowed from ${loan.lender.name} ${when}. Could you return it, or reply here if you need more time? Thanks!`;
}

export function waLink(member, text) {
  const digits = (member.phone || '').replace(/\D/g, '');
  return `https://wa.me/${digits}?text=${encodeURIComponent(text)}`;
}
