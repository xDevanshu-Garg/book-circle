import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitMessages, classify, normalizeTitle, parseDue } from '../src/parser.js';

test('splits both WhatsApp export formats and joins multi-line messages', () => {
  const raw = `01/09/2026, 9:15 am - Ananya Rao: #lendpost
Book title: Sea of Poppies
Location: Jalahalli
[02/09/26, 7:40:01 PM] Rahul: hi`;
  const msgs = splitMessages(raw);
  assert.equal(msgs.length, 2);
  assert.equal(msgs[0].sender, 'Ananya Rao');
  assert.match(msgs[0].text, /Location: Jalahalli/);
  assert.equal(msgs[1].sentAt.getHours(), 19);
  assert.equal(msgs[0].sentAt.getMonth(), 8); // DD/MM, so September
});

test('formatted lend and seek posts', () => {
  assert.deepEqual(
    (({ type, title, location }) => ({ type, title, location }))(classify('#lendpost\nBook title: Sea of Poppies\nLocation: Jalahalli')),
    { type: 'lend', title: 'Sea of Poppies', location: 'Jalahalli' }
  );
  const s = classify('#Seekpost\nTitle- Train to Pakistan\nLoc- Rajajinagar');
  assert.equal(s.type, 'seek');
  assert.equal(s.title, 'Train to Pakistan');
  assert.equal(s.location, 'Rajajinagar');
});

test('free-form posts', () => {
  const a = classify('lend post - The Alchemist, Koramangala');
  assert.equal(a.type, 'lend');
  assert.equal(a.title, 'The Alchemist');
  assert.equal(a.location, 'Koramangala');
  const b = classify('Looking for Klara and the Sun, anyone in Hebbal?');
  assert.equal(b.type, 'seek');
  assert.equal(b.title, 'Klara and the Sun');
  assert.equal(classify('#lendpost *Train to Pakistan*  - Malleshwaram').title, 'Train to Pakistan');
});

test('lent posts, inline and field style', () => {
  const a = classify('#lent Shantaram to Ananya Rao due 15/11/2026');
  assert.equal(a.type, 'lent');
  assert.equal(a.title, 'Shantaram');
  assert.equal(a.borrower, 'Ananya Rao');
  assert.equal(a.dueText, '15/11/2026');
  const b = classify('#lent\nBook title: The God of Small Things\nTo: Kavya\nDue: 30/09/2026');
  assert.equal(b.borrower, 'Kavya');
  assert.equal(classify('#lent The Alchemist to Priya (due 2 weeks)').borrower, 'Priya');
});

test('returned and chatter', () => {
  assert.equal(classify('#returned the alchemist').type, 'returned');
  assert.equal(classify('#returned the alchemist').title, 'the alchemist');
  assert.equal(classify('Thanks Ananya! Will DM').type, 'other');
});

test('normalizeTitle and parseDue', () => {
  assert.equal(normalizeTitle('The God of Small Things'), normalizeTitle('god of small things'));
  const from = new Date(2026, 8, 22);
  assert.equal(parseDue('2 weeks', from).getDate(), 6);
  assert.equal(parseDue('30/09/2026', from).getMonth(), 8);
  assert.equal(parseDue('', from), null);
});
