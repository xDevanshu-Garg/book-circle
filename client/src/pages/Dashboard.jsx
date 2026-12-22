import { useEffect, useState } from 'react';
import { api, fmtDate } from '../api.js';

export default function Dashboard() {
  const [filter, setFilter] = useState('active');
  const [loans, setLoans] = useState([]);
  const [stats, setStats] = useState(null);
  const [digest, setDigest] = useState('');
  const [err, setErr] = useState('');

  const load = () =>
    Promise.all([api.get(`/loans?status=${filter}`), api.get('/stats')])
      .then(([l, s]) => { setLoans(l); setStats(s); setErr(''); })
      .catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [filter]);

  const act = (fn) => fn().then(load).catch((e) => setErr(e.message));

  const remind = (l) => {
    // Opens WhatsApp with the message filled in; the admin presses send.
    window.open(l.reminderLink, '_blank');
    act(() => api.post(`/loans/${l._id}/remind`));
  };

  return (
    <>
      {stats && (
        <div className="stats">
          <div><b>{stats.active}</b>out on loan</div>
          <div className="overdue"><b>{stats.overdue}</b>overdue</div>
          <div className="overdue"><b>{stats.longOverdue}</b>over 30 days late</div>
          <div><b>{stats.books}</b>books offered</div>
          <div><b>{stats.members}</b>members</div>
        </div>
      )}
      <select value={filter} onChange={(e) => setFilter(e.target.value)}>
        <option value="active">Currently out</option>
        <option value="overdue">Overdue only</option>
        <option value="returned">Returned</option>
        <option value="all">All loans</option>
      </select>
      <button onClick={() => api.get('/digest').then(setDigest)}>Weekly group update</button>
      {err && <p className="err">{err}</p>}
      {digest && (
        <>
          <p className="muted">Copy and paste into the group:</p>
          <pre>{digest}</pre>
          <button onClick={() => navigator.clipboard.writeText(digest)}>Copy</button>
          <button onClick={() => setDigest('')}>Close</button>
        </>
      )}
      <table>
        <thead>
          <tr><th>Book</th><th>Lender</th><th>Borrower</th><th>Went out</th><th>Due back</th><th>Status</th><th></th></tr>
        </thead>
        <tbody>
          {loans.map((l) => (
            <tr key={l._id}>
              <td>{l.title}</td>
              <td>{l.lender}</td>
              <td>{l.borrower}</td>
              <td>{fmtDate(l.outAt)}</td>
              <td>{fmtDate(l.dueAt)}</td>
              <td>
                {l.returnedAt ? <span className="ok">Returned {fmtDate(l.returnedAt)}</span>
                  : l.overdueDays > 0 ? <span className="overdue">{l.overdueDays} days late</span> : 'On time'}
                {l.reminderCount > 0 && <div className="muted">{l.reminderCount} reminder(s), last {fmtDate(l.lastReminderAt)}</div>}
              </td>
              <td>
                {!l.returnedAt && (
                  <>
                    <button onClick={() => remind(l)}>Remind on WhatsApp</button>
                    <button onClick={() => act(() => api.post(`/loans/${l._id}/extend`, { days: 14 }))}>+2 weeks</button>
                    <button onClick={() => act(() => api.post(`/loans/${l._id}/return`))}>Mark returned</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!loans.length && <p className="muted">Nothing here.</p>}
    </>
  );
}
