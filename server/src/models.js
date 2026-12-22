import mongoose from 'mongoose';
const { Schema, model } = mongoose;
const ref = (name) => ({ type: Schema.Types.ObjectId, ref: name });

// A person in the group. Created by the chat import (WhatsApp display name, no password)
// or by signing up. Signing up "claims" the imported record, so their history carries over.
const memberSchema = new Schema({
  name: { type: String, required: true },
  key: { type: String, required: true, unique: true }, // lowercased name, used for matching
  phone: { type: String, unique: true, sparse: true }, // digits only, with country code
  passwordHash: { type: String, select: false }, // bcrypt; absent => imported, not yet claimed
  role: { type: String, enum: ['member', 'admin'], default: 'member' },
});

// One physical copy owned by one member. Two members owning "Sea of Poppies" = two Books.
const bookSchema = new Schema(
  {
    title: { type: String, required: true },
    normTitle: { type: String, required: true, index: true },
    owner: { ...ref('Member'), required: true },
    location: String,
    currentLoan: ref('Loan'), // null => available. Denormalised so search does not need a join.
    withdrawn: { type: Boolean, default: false },
  },
  { timestamps: true }
);
bookSchema.index({ owner: 1, normTitle: 1 }, { unique: true });

// The record the group never had: which copy, from whom, to whom, when out, when due.
const loanSchema = new Schema(
  {
    book: { ...ref('Book'), required: true },
    lender: { ...ref('Member'), required: true },
    borrower: { ...ref('Member'), required: true },
    outAt: { type: Date, required: true },
    dueAt: { type: Date, required: true },
    returnedAt: Date,
    reminders: [{ at: Date, kind: String }],
    source: { type: String, enum: ['chat', 'web'], default: 'web' },
  },
  { timestamps: true }
);
loanSchema.index({ returnedAt: 1, dueAt: 1 });

// Every imported message is kept, with what was extracted from it.
const postSchema = new Schema({
  hash: { type: String, unique: true }, // makes re-importing the same export a no-op
  sentAt: Date,
  sender: String,
  text: String,
  type: { type: String, enum: ['lend', 'seek', 'lent', 'returned', 'other'] },
  title: String,
  location: String,
  book: ref('Book'),
  loan: ref('Loan'),
});

export const Member = model('Member', memberSchema);
export const Book = model('Book', bookSchema);
export const Loan = model('Loan', loanSchema);
export const Post = model('Post', postSchema);
