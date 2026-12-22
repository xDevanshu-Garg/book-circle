import { useState } from 'react';
import { api } from '../api.js';

const blank = { title: '', lender: '', borrower: '', outAt: '', dueAt: '' };

// For loans that were agreed in DMs and never posted in the group.
export default function RecordLoan({ go }) {
  const [f, setF] = useState(blank);
  const [msg, setMsg] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = (e) => {
    e.preventDefault();
    const body = Object.fromEntries(Object.entries(f).filter(([, v]) => v));
    api.post('/loans', body)
      .then(() => { setF(blank); setMsg('Saved.'); })
      .catch((e) => setMsg(e.message));
  };

  return (
    <form onSubmit={submit}>
      <p><input required placeholder="Book title" value={f.title} onChange={set('title')} /></p>
      <p><input required placeholder="Lender (WhatsApp name)" value={f.lender} onChange={set('lender')} /></p>
      <p><input required placeholder="Borrower (WhatsApp name)" value={f.borrower} onChange={set('borrower')} /></p>
      <p>Went out <input type="date" value={f.outAt} onChange={set('outAt')} /> <span className="muted">default today</span></p>
      <p>Due back <input type="date" value={f.dueAt} onChange={set('dueAt')} /> <span className="muted">default 3 weeks</span></p>
      <button>Save loan</button> <button type="button" onClick={() => go('On loan')}>Back</button>
      {msg && <p>{msg}</p>}
    </form>
  );
}
