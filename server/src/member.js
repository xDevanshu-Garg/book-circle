// Routes for a logged-in member. Every query is scoped to req.user.id, so a member
// can only see and change their own books and the loans they are part of.
import { Router } from 'express';
import { requireAuth } from './auth.js';
import { Member, Book, Loan } from './models.js';
import { findOrCreateBook, createLoan, returnLoan } from './service.js';

const r = Router();
r.use(requireAuth);
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

const loanOut = (l) => ({
  _id: l._id, title: l.book.title, lender: l.lender.name, borrower: l.borrower.name,
  outAt: l.outAt, dueAt: l.dueAt, overdue: l.dueAt < new Date(),
});

// Names only, for the "who did you lend it to?" picker. No phone numbers.
r.get('/members', wrap(async (req, res) => {
  const list = await Member.find({ _id: { $ne: req.user.id } }).sort({ key: 1 }).select('name');
  res.json(list);
}));

// Books I own, with who has each one right now.
r.get('/books', wrap(async (req, res) => {
  const books = await Book.find({ owner: req.user.id, withdrawn: false }).sort({ normTitle: 1 })
    .populate({ path: 'currentLoan', populate: { path: 'borrower', select: 'name' } });
  res.json(books.map((b) => ({
    _id: b._id, title: b.title, location: b.location,
    loan: b.currentLoan && { _id: b.currentLoan._id, borrower: b.currentLoan.borrower.name, dueAt: b.currentLoan.dueAt, overdue: b.currentLoan.dueAt < new Date() },
  })));
}));

// Offer a book.
r.post('/books', wrap(async (req, res) => {
  const title = (req.body?.title || '').trim();
  if (!title) return res.status(400).json({ error: 'Title is required' });
  const me = await Member.findById(req.user.id);
  const book = await findOrCreateBook(me, title, (req.body.location || '').trim());
  if (book.withdrawn) { book.withdrawn = false; await book.save(); }
  res.status(201).json(book);
}));

// Stop offering a book (kept for history, hidden from search).
r.delete('/books/:id', wrap(async (req, res) => {
  const book = await Book.findOne({ _id: req.params.id, owner: req.user.id });
  if (!book) return res.status(404).json({ error: 'Not your book' });
  if (book.currentLoan) return res.status(409).json({ error: 'Get it back before removing it' });
  book.withdrawn = true;
  await book.save();
  res.json({ ok: true });
}));

// "I lent this to ___"
r.post('/books/:id/lend', wrap(async (req, res) => {
  const book = await Book.findOne({ _id: req.params.id, owner: req.user.id });
  if (!book) return res.status(404).json({ error: 'Not your book' });
  const borrower = await Member.findById(req.body?.borrowerId);
  if (!borrower) return res.status(400).json({ error: 'Pick who you lent it to' });
  const lender = await Member.findById(req.user.id);
  const loan = await createLoan({ book, lender, borrower, dueAt: req.body.dueAt ? new Date(req.body.dueAt) : undefined });
  res.status(201).json(loan);
}));

// "I got it back". Only the lender can close a loan, so a borrower cannot clear their own debt.
r.post('/loans/:id/returned', wrap(async (req, res) => {
  const loan = await Loan.findOne({ _id: req.params.id, lender: req.user.id, returnedAt: null });
  if (!loan) return res.status(404).json({ error: 'No open loan of yours with that id' });
  res.json(await returnLoan(loan));
}));

// Books I have borrowed and not returned.
r.get('/borrowed', wrap(async (req, res) => {
  const loans = await Loan.find({ borrower: req.user.id, returnedAt: null }).sort({ dueAt: 1 })
    .populate('book').populate('lender borrower', 'name');
  res.json(loans.map(loanOut));
}));

export default r;
