import { useEffect, useState } from 'react';
import { api, fmtDate } from '../api.js';

// A member's own shelf: offer books, record who has one, mark it back.
export default function MyBooks() {
  const [books, setBooks] = useState([]);
  const [members, setMembers] = useState([]);
  const [offer, setOffer] = useState({ title: '', location: '' });
  const [lend, setLend] = useState({}); // bookId -> { borrowerId, dueAt }
  const [err, setErr] = useState('');

  const load = () => api.get('/me/books').then(setBooks).catch((e) => setErr(e.message));
  useEffect(() => { load(); api.get('/me/members').then(setMembers); }, []);
  const act = (p) => p.then(() => { setErr(''); load(); }).catch((e) => setErr(e.message));

  const addBook = (e) => {
    e.preventDefault();
    act(api.post('/me/books', offer).then(() => setOffer({ title: '', location: '' })));
  };
  const setL = (id, k) => (e) => setLend({ ...lend, [id]: { ...lend[id], [k]: e.target.value } });

  return (
    <>
      <h3>Offer a book</h3>
      <form onSubmit={addBook}>
        <input required placeholder="Title" value={offer.title} onChange={(e) => setOffer({ ...offer, title: e.target.value })} />
        <input placeholder="Your area" value={offer.location} onChange={(e) => setOffer({ ...offer, location: e.target.value })} />
        <button>Add</button>
      </form>
      {err && <p className="err">{err}</p>}

      <h3>My books</h3>
      {!books.length && <p className="muted">You have not offered any books yet.</p>}
      <table>
        <tbody>
          {books.map((b) => (
            <tr key={b._id}>
              <td><b>{b.title}</b><div className="muted">{b.location}</div></td>
              <td>
                {b.loan ? (
                  <>
                    With <b>{b.loan.borrower}</b>, due {fmtDate(b.loan.dueAt)}
                    {b.loan.overdue && <span className="overdue"> (late)</span>}
                  </>
                ) : <span className="ok">With you</span>}
              </td>
              <td>
                {b.loan ? (
                  <button onClick={() => act(api.post(`/me/loans/${b.loan._id}/returned`))}>I got it back</button>
                ) : (
                  <>
                    <select value={lend[b._id]?.borrowerId || ''} onChange={setL(b._id, 'borrowerId')}>
                      <option value="">Lend to…</option>
                      {members.map((m) => <option key={m._id} value={m._id}>{m.name}</option>)}
                    </select>
                    <input type="date" title="Due back (default 3 weeks)" value={lend[b._id]?.dueAt || ''} onChange={setL(b._id, 'dueAt')} />
                    <button disabled={!lend[b._id]?.borrowerId} onClick={() => act(api.post(`/me/books/${b._id}/lend`, lend[b._id]).then(() => setLend({ ...lend, [b._id]: undefined })))}>I lent it</button>
                    <button onClick={() => act(api.del(`/me/books/${b._id}`))}>Remove</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
