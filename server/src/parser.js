// Turns a WhatsApp chat export into messages, then classifies each message.
// Kept free of any DB code so it can be unit tested on its own.

// Handles both export styles:
//   12/03/2026, 10:15 am - Name: text
//   [12/03/26, 10:15:22 AM] Name: text
const LINE_RE =
  /^\[?(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4}),?\s+(\d{1,2}):(\d{2})(?::\d{2})?\s*([AaPp]\.?[Mm]\.?)?\]?\s*(?:-\s*)?([^:]+?):\s?(.*)$/;

// System lines ("Messages are end-to-end encrypted", "X joined") have no "Name:" part
// and are skipped by the regex above.

function toDate(d, m, y, hh, mm, ampm) {
  let year = Number(y);
  if (year < 100) year += 2000;
  let hour = Number(hh);
  if (ampm) {
    const pm = /p/i.test(ampm);
    if (pm && hour < 12) hour += 12;
    if (!pm && hour === 12) hour = 0;
  }
  // Indian exports are DD/MM/YYYY
  return new Date(year, Number(m) - 1, Number(d), hour, Number(mm));
}

export function splitMessages(raw) {
  const lines = raw.replace(/\r\n/g, '\n').replace(/‎| /g, ' ').split('\n');
  const out = [];
  let cur = null;
  for (const line of lines) {
    const m = line.match(LINE_RE);
    if (m) {
      if (cur) out.push(cur);
      const [, d, mo, y, hh, mm, ampm, sender, text] = m;
      cur = { sentAt: toDate(d, mo, y, hh, mm, ampm), sender: sender.trim(), text };
    } else if (cur) {
      cur.text += '\n' + line; // continuation of a multi-line message
    }
  }
  if (cur) out.push(cur);
  return out.map((m) => ({ ...m, text: m.text.trim() })).filter((m) => m.text && m.text !== '<Media omitted>');
}

export function normalizeTitle(t = '') {
  return t
    .toLowerCase()
    .replace(/["'“”‘’`*_]/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/^\s*(the|a|an)\s+/, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const clean = (s) => (s || '').replace(/[*_]/g, '').replace(/\s+/g, ' ').trim().replace(/[.,;]+$/, '');

// Order matters: lent/returned are checked before lend.
const TYPES = [
  ['returned', /#\s*return(?:ed)?\b|\bgot\s+(?:it|my\s+copy|.+)\s+back\b/i],
  ['lent', /#\s*(?:lent|borrowed)\b/i],
  ['lend', /#\s*lend(?:ing)?(?:\s*post)?\b|\blend\s*post\b|\bavailable\s+(?:to|for)\s+lend|\blending\s+(?:my|a|out)\b/i],
  ['seek', /#\s*seek(?:ing)?(?:\s*post)?\b|\bseek\s*post\b|\blooking\s+for\b|\bdoes\s+anyone\s+have\b/i],
];

const TAG_STRIP = /#\s*\w+/g;

function field(text, names) {
  const re = new RegExp(`(?:^|\\n)\\s*(?:${names})\\s*[:\\-–=]\\s*(.+)`, 'i');
  const m = text.match(re);
  return m ? clean(m[1]) : '';
}

// Returns { type, title, location, borrower, dueText }
export function classify(text) {
  const found = TYPES.find(([, re]) => re.test(text));
  const type = found ? found[0] : 'other';
  if (type === 'other') return { type };

  let title = field(text, 'book\\s*title|book\\s*name|title|book');
  let location = field(text, 'location|loc|area|place');
  let borrower = field(text, 'to|borrower|lent\\s*to');
  let due = field(text, 'due|due\\s*date|return\\s*by');

  if (type === 'lent' && !title) {
    // "#lent Sea of Poppies to Priya Nair (due 30/03)"
    const m = text.replace(/\n/g, ' ').match(/#\s*(?:lent|borrowed)\s+(.+?)\s+to\s+@?(.+?)(?:\s*[(,]?\s*(?:due|till|until|by)\s+([^)]+)\)?)?$/i);
    if (m) {
      title = clean(m[1]);
      borrower = borrower || clean(m[2]);
      due = due || clean(m[3]);
    }
  }

  if (!title) {
    // Free-form: "#lendpost Sea of Poppies - Jalahalli" or "looking for Sea of Poppies, anyone in Hebbal?"
    let rest = text.split('\n')[0].replace(TAG_STRIP, ' ');
    rest = rest.replace(/^\s*(?:lending\s+(?:my\s+copy\s+of|my|a|out)|looking\s+for|does\s+anyone\s+have|available\s+(?:to|for)\s+lend|lend\s*post|seek\s*post)\s*[:\-]?\s*/i, '');
    rest = rest.replace(/\b(?:i\s+have|got\s+my|got|back)\b/gi, ' ');
    const parts = rest.split(/\s+-\s+|,|\|/).map(clean).filter(Boolean);
    if (parts.length) {
      title = parts[0].replace(/\?$/, '').replace(/^(?:anyone\s+(?:has|have)\s+)/i, '');
      if (!location && parts.length > 1) location = parts[parts.length - 1].replace(/^(?:in|at|near)\s+/i, '').replace(/\?$/, '');
    }
  }

  title = clean(title).replace(/^["“]|["”]$/g, '');
  return { type, title, location, borrower: clean(borrower).replace(/^@/, ''), dueText: due };
}

// "30/03", "30/03/2026", "30 Mar". Returns null if unparseable.
export function parseDue(text, from = new Date()) {
  if (!text) return null;
  const m = text.match(/(\d{1,2})[\/.-](\d{1,2})(?:[\/.-](\d{2,4}))?/);
  if (m) {
    let y = m[3] ? Number(m[3]) : from.getFullYear();
    if (y < 100) y += 2000;
    const d = new Date(y, Number(m[2]) - 1, Number(m[1]));
    if (!m[3] && d < from) d.setFullYear(d.getFullYear() + 1);
    return d;
  }
  const w = text.match(/(\d+)\s*(day|week)s?/i);
  if (w) return new Date(from.getTime() + Number(w[1]) * (/week/i.test(w[2]) ? 7 : 1) * 864e5);
  return null;
}
