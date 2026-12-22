import { Router } from 'express';
import { Member, Book, Loan, Post } from './models.js';
import { normalizeTitle } from './parser.js';
import { requireAuth, requireAdmin } from './auth.js';
import { importChat, createLoan, returnLoan, findOrCreateMember, reminderText, waLink } from './service.js';

const r = Router();
r.use(requireAuth); // every route below needs a valid JWT; admin routes also need role=admin
const DAY = 864e5;
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

const loanView = (l, now = new Date()) => {
  const overdueDays = l.returnedAt ? 0 : Math.floor((now - l.dueAt) / DAY);
  const text = reminderText(l, now);
  return {
    _id: l._id,
    title: l.book.title,
    lender: l.lender.name,
    borrower: l.borrower.name,
    outAt: l.outAt,
    dueAt: l.dueAt,
    returnedAt: l.returnedAt,
    overdueDays: Math.max(0, overdueDays),
    lastReminderAt: l.reminders.at(-1)?.at || null,
    reminderCount: l.reminders.length,
    reminderText: text,
    reminderLink: waLink(l.borrower, text),
  };
};

// ---- Import ----
r.post('/import', requireAdmin, wrap(async (req, res) => {
  const text = req.body?.text;
  if (!text || typeof text !== 'string') return res.status(400).json({ error: 'Send { text: "<chat export>" }' });
  res.json(await importChat(text));
}));

// ---- Loans (admin view) ----
// ?status=active (default) | overdue | returned | all
r.get('/loans', requireAdmin, wrap(async (req, res) => {
  const now = new Date();
  const status = req.query.status || 'active';
  const q = {};
  if (status === 'active') q.returnedAt = null;
  if (status === 'overdue') Object.assign(q, { returnedAt: null, dueAt: { $lt: now } });
  if (status === 'returned') q.returnedAt = { $ne: null };
  const loans = await Loan.find(q).sort({ dueAt: 1 }).populate('book lender borrower');
  res.json(loans.map((l) => loanView(l, now)));
}));

r.get('/stats', requireAdmin, wrap(async (req, res) => {
  const now = new Date();
  const [active, overdue, longOverdue, books, members] = await Promise.all([
    Loan.countDocuments({ returnedAt: null }),
    Loan.countDocuments({ returnedAt: null, dueAt: { $lt: now } }),
    Loan.countDocuments({ returnedAt: null, dueAt: { $lt: new Date(now - 30 * DAY) } }),
    Book.countDocuments({ withdrawn: false }),
    Member.countDocuments(),
  ]);
  res.json({ active, overdue, longOverdue, books, members });
}));

r.post('/loans', requireAdmin, wrap(async (req, res) => {
  const { bookId, title, lender, borrower, outAt, dueAt } = req.body || {};
  if (!borrower) return res.status(400).json({ error: 'borrower is required' });
  let book;
  if (bookId) book = await Book.findById(bookId).populate('owner');
  else if (title && lender) {
    const owner = await findOrCreateMember(lender);
    book = await Book.findOne({ owner: owner._id, normTitle: normalizeTitle(title) }) || await Book.create({ owner: owner._id, title, normTitle: normalizeTitle(title) });
    book.owner = owner;
  }
  if (!book) return res.status(400).json({ error: 'Give bookId, or title + lender' });
  const owner = book.owner._id ? book.owner : await Member.findById(book.owner);
  const loan = await createLoan({
    book, lender: owner, borrower: await findOrCreateMember(borrower),
    outAt: outAt ? new Date(outAt) : new Date(), dueAt: dueAt ? new Date(dueAt) : undefined,
  });
  res.status(201).json(loan);
}));

r.post('/loans/:id/return', requireAdmin, wrap(async (req, res) => {
  const loan = await Loan.findById(req.params.id);
  if (!loan) return res.status(404).json({ error: 'Loan not found' });
  if (loan.returnedAt) return res.status(409).json({ error: 'Already returned' });
  res.json(await returnLoan(loan));
}));

r.post('/loans/:id/extend', requireAdmin, wrap(async (req, res) => {
  const days = Number(req.body?.days || 14);
  const loan = await Loan.findById(req.params.id);
  if (!loan || loan.returnedAt) return res.status(404).json({ error: 'No open loan' });
  loan.dueAt = new Date(Math.max(loan.dueAt.getTime(), Date.now()) + days * DAY);
  await loan.save();
  res.json(loan);
}));

// Admin clicks the WhatsApp link; we just record that a reminder went out.
r.post('/loans/:id/remind', requireAdmin, wrap(async (req, res) => {
  const loan = await Loan.findById(req.params.id);
  if (!loan) return res.status(404).json({ error: 'Loan not found' });
  loan.reminders.push({ at: new Date(), kind: req.body?.kind || 'whatsapp' });
  await loan.save();
  res.json({ ok: true, reminderCount: loan.reminders.length });
}));

// A ready-to-paste message for the group: what is out and what is overdue.
r.get('/digest', requireAdmin, wrap(async (req, res) => {
  const now = new Date();
  const loans = await Loan.find({ returnedAt: null }).sort({ dueAt: 1 }).populate('book lender borrower');
  const overdue = loans.filter((l) => l.dueAt < now);
  const soon = loans.filter((l) => l.dueAt >= now && l.dueAt - now < 7 * DAY);
  const fmt = (d) => d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const lines = ['📚 *Book group weekly update*', ''];
  if (overdue.length) {
    lines.push('*Overdue* (please return or tell your lender):');
    overdue.forEach((l) => lines.push(`• ${l.book.title}: ${l.borrower.name} → ${l.lender.name}, due ${fmt(l.dueAt)}`));
    lines.push('');
  }
  if (soon.length) {
    lines.push('*Due this week:*');
    soon.forEach((l) => lines.push(`• ${l.book.title}: ${l.borrower.name}, due ${fmt(l.dueAt)}`));
    lines.push('');
  }
  lines.push(`${loans.length} books out right now. Lent or got one back? Post #lent <book> to <name> or #returned <book>.`);
  res.type('text/plain').send(lines.join('\n'));
}));

// ---- Books (member-facing search) ----
r.get('/books', wrap(async (req, res) => {
  const norm = normalizeTitle(req.query.q || '');
  const filter = { withdrawn: false };
  if (norm) filter.normTitle = new RegExp(norm.split(' ').map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '')).join('.*'));
  const books = await Book.find(filter).sort({ normTitle: 1 }).limit(200)
    .populate('owner').populate({ path: 'currentLoan', populate: { path: 'borrower' } });
  // Who in the group is looking for these titles?
  const seeks = norm ? await Post.find({ type: 'seek', title: { $exists: true } }).sort({ sentAt: -1 }) : [];
  res.json({
    books: books.map((b) => ({
      _id: b._id,
      title: b.title,
      owner: b.owner.name,
      location: b.location,
      available: !b.currentLoan,
      borrower: req.user.role === 'admin' || String(b.owner._id) === req.user.id ? b.currentLoan?.borrower?.name : undefined,
      dueAt: b.currentLoan?.dueAt,
    })),
    seekers: seeks.filter((p) => normalizeTitle(p.title).includes(norm)).map((p) => ({ name: p.sender, location: p.location, sentAt: p.sentAt, title: p.title })),
  });
}));

r.patch('/books/:id', requireAdmin, wrap(async (req, res) => {
  const book = await Book.findById(req.params.id);
  if (!book) return res.status(404).json({ error: 'Not found' });
  if ('withdrawn' in req.body) book.withdrawn = Boolean(req.body.withdrawn);
  if (req.body.location) book.location = req.body.location;
  await book.save();
  res.json(book);
}));

// ---- Members ----
r.get('/members/:name/history', requireAdmin, wrap(async (req, res) => {
  const m = await Member.findOne({ key: req.params.name.toLowerCase() });
  if (!m) return res.status(404).json({ error: 'No such member' });
  const loans = await Loan.find({ $or: [{ lender: m._id }, { borrower: m._id }] }).sort({ outAt: -1 }).populate('book lender borrower');
  const borrowed = loans.filter((l) => String(l.borrower._id) === String(m._id));
  const lateReturns = borrowed.filter((l) => (l.returnedAt || new Date()) > l.dueAt).length;
  res.json({ name: m.name, borrowedCount: borrowed.length, lateReturns, loans: loans.map((l) => loanView(l)) });
}));

export default r;
