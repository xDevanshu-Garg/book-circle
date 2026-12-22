import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { Member } from './models.js';
import { normalizePhone } from './service.js';

const SECRET = process.env.JWT_SECRET || (() => {
  console.warn('JWT_SECRET not set: using a random one, so everyone is logged out on restart.');
  return crypto.randomBytes(32).toString('hex');
})();
const ROUNDS = 10;

const sign = (m) => jwt.sign({ sub: String(m._id), role: m.role, name: m.name }, SECRET, { expiresIn: '30d' });
const publicMember = (m) => ({ _id: m._id, name: m.name, phone: m.phone, role: m.role });
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

// ---- middleware ----
export function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  try {
    const p = jwt.verify(token, SECRET);
    req.user = { id: p.sub, role: p.role, name: p.name };
    next();
  } catch {
    res.status(401).json({ error: 'Please log in' });
  }
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admins only' });
  next();
}

// ---- routes ----
const r = Router();

// Sign up with phone + password. If the chat import already created this person
// (same phone, or same WhatsApp name and not claimed yet), the account takes over that record.
r.post('/register', wrap(async (req, res) => {
  const name = (req.body?.name || '').trim().replace(/\s+/g, ' ');
  const phone = normalizePhone(req.body?.phone);
  const password = req.body?.password || '';
  if (!name || phone.length < 10) return res.status(400).json({ error: 'Name and a valid phone number are required' });
  if (password.length < 6) return res.status(400).json({ error: 'Password must be at least 6 characters' });

  const key = name.toLowerCase();
  let m = await Member.findOne({ phone }).select('+passwordHash');
  if (m?.passwordHash) return res.status(409).json({ error: 'This phone number already has an account. Log in instead.' });
  if (!m) {
    const byName = await Member.findOne({ key }).select('+passwordHash');
    if (byName?.passwordHash) return res.status(409).json({ error: 'That name is taken. Add your surname.' });
    if (byName?.phone && byName.phone !== phone) return res.status(409).json({ error: 'That name belongs to a different phone number. Add your surname.' });
    m = byName || new Member({ name, key });
  }
  // Imported from an unsaved contact, so WhatsApp showed a number instead of a name: use the real name now.
  if (/^\+?[\d\s-]{8,}$/.test(m.name) && !(await Member.exists({ key, _id: { $ne: m._id } }))) {
    m.name = name;
    m.key = key;
  }
  m.phone = phone;
  m.passwordHash = await bcrypt.hash(password, ROUNDS);
  await m.save();
  res.status(201).json({ token: sign(m), user: publicMember(m) });
}));

r.post('/login', wrap(async (req, res) => {
  const m = await Member.findOne({ phone: normalizePhone(req.body?.phone) }).select('+passwordHash');
  // Same message either way, so the form does not reveal which numbers have accounts.
  if (!m?.passwordHash || !(await bcrypt.compare(req.body?.password || '', m.passwordHash)))
    return res.status(401).json({ error: 'Wrong phone number or password' });
  res.json({ token: sign(m), user: publicMember(m) });
}));

r.get('/me', requireAuth, wrap(async (req, res) => {
  const m = await Member.findById(req.user.id);
  if (!m) return res.status(401).json({ error: 'Account no longer exists' });
  res.json(publicMember(m));
}));

export default r;

// Creates or updates the admin account from ADMIN_PHONE / ADMIN_PASSWORD / ADMIN_NAME on startup.
export async function ensureAdmin() {
  const { ADMIN_PHONE, ADMIN_PASSWORD, ADMIN_NAME = 'Admin' } = process.env;
  if (!ADMIN_PHONE || !ADMIN_PASSWORD) {
    console.warn('ADMIN_PHONE / ADMIN_PASSWORD not set: no admin account. Set them in server/.env.');
    return;
  }
  const phone = normalizePhone(ADMIN_PHONE);
  let m = await Member.findOne({ phone });
  if (!m) m = await Member.findOne({ key: ADMIN_NAME.toLowerCase() }) || new Member({ name: ADMIN_NAME, key: ADMIN_NAME.toLowerCase() });
  m.phone = phone;
  m.role = 'admin';
  m.passwordHash = await bcrypt.hash(ADMIN_PASSWORD, ROUNDS);
  await m.save();
  console.log(`Admin account ready for ${m.name} (${phone})`);
}
