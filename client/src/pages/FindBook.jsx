import { useEffect, useState } from 'react';
import { api, fmtDate } from '../api.js';

export default function FindBook({ user }) {
  const isAdmin = user?.role === 'admin';
  const [q, setQ] = useState('');
  const [data, setData] = useState({ books: [], seekers: [] });
  const [lendTo, setLendTo] = useState({});
  const [err, setErr] = useState('');

  const search = () => api.get(`/books?q=${encodeURIComponent(q)}`).then(setData).catch((e) => setErr(e.message));
  useEffect(() => { search(); }, []);

  const lend = (b) =>
    api.post('/loans', { bookId: b._id, borrower: lendTo[b._id] })
      .then(() => { setLendTo({ ...lendTo, [b._id]: '' }); search(); })
      .catch((e) => setErr(e.message));

  return (
    <>
      <form onSubmit={(e) => { e.preventDefault(); search(); }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Book title, e.g. sea of poppies" size={40} />
        <button>Search</button>
      </form>
      {err && <p className="err">{err}</p>}
      <table>
        <thead><tr><th>Title</th><th>Offered by</th><th>Area</th><th>Available?</th><th></th></tr></thead>
        <tbody>
          {data.books.map((b) => (
            <tr key={b._id}>
              <td>{b.title}</td>
              <td>{b.owner}</td>
              <td>{b.location}</td>
              <td>{b.available ? <span className="ok">Yes</span> : <>{b.borrower ? `With ${b.borrower}` : 'Out'}, due back {fmtDate(b.dueAt)}</>}</td>
              <td>
                {isAdmin && b.available && (
                  <>
                    <input placeholder="Lend to…" value={lendTo[b._id] || ''} onChange={(e) => setLendTo({ ...lendTo, [b._id]: e.target.value })} />
                    <button disabled={!lendTo[b._id]} onClick={() => lend(b)}>Record loan</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!data.books.length && <p className="muted">Nobody has offered that yet.</p>}
      {data.seekers.length > 0 && (
        <>
          <h3>Also looking for this</h3>
          <ul>{data.seekers.map((s, i) => <li key={i}>{s.name} ({s.location || 'no area'}), asked {fmtDate(s.sentAt)}</li>)}</ul>
        </>
      )}
    </>
  );
}
