import { useEffect, useState } from 'react';
import { api, fmtDate } from '../api.js';

// What I have that belongs to someone else. Only the lender can close a loan,
// so there is no "returned" button here: hand it back and the lender taps "I got it back".
export default function Borrowed() {
  const [loans, setLoans] = useState([]);
  const [err, setErr] = useState('');
  useEffect(() => { api.get('/me/borrowed').then(setLoans).catch((e) => setErr(e.message)); }, []);

  return (
    <>
      {err && <p className="err">{err}</p>}
      {!loans.length && <p className="muted">You are not holding anyone's books.</p>}
      <table>
        <tbody>
          {loans.map((l) => (
            <tr key={l._id}>
              <td><b>{l.title}</b></td>
              <td>from {l.lender}</td>
              <td className={l.overdue ? 'overdue' : ''}>due {fmtDate(l.dueAt)}{l.overdue && ' (late)'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {loans.length > 0 && <p className="muted">Once you hand a book back, its owner marks it as returned.</p>}
    </>
  );
}
