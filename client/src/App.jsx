import { useState } from 'react';
import { session } from './api.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import FindBook from './pages/FindBook.jsx';
import RecordLoan from './pages/RecordLoan.jsx';
import Import from './pages/Import.jsx';
import MyBooks from './pages/MyBooks.jsx';
import Borrowed from './pages/Borrowed.jsx';

// Same app, two sets of tabs. The server enforces the roles; this only decides what to show.
const ADMIN_PAGES = {
  'On loan': Dashboard,
  'Find a book': FindBook,
  'Record a loan': RecordLoan,
  'Import chat': Import,
};
const MEMBER_PAGES = {
  'My books': MyBooks,
  'Books I have': Borrowed,
  'Find a book': FindBook,
};

export default function App() {
  const [user, setUser] = useState(session.user);
  const pages = user?.role === 'admin' ? ADMIN_PAGES : MEMBER_PAGES;
  const [page, setPage] = useState(Object.keys(pages)[0]);

  if (!user) return <Login onLogin={(u) => { setUser(u); setPage(Object.keys(u.role === 'admin' ? ADMIN_PAGES : MEMBER_PAGES)[0]); }} />;

  const Page = pages[page] || Object.values(pages)[0];
  return (
    <>
      <header>
        <h1>📚 Book Circle</h1>
        {Object.keys(pages).map((p) => (
          <button key={p} className={p === page ? 'active' : ''} onClick={() => setPage(p)}>{p}</button>
        ))}
        <span style={{ marginLeft: 'auto' }} className="muted">{user.name}{user.role === 'admin' ? ' (admin)' : ''}</span>
        <button onClick={() => { session.clear(); setUser(null); }}>Log out</button>
      </header>
      <main><Page go={setPage} user={user} /></main>
    </>
  );
}
