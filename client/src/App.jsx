import { useState } from 'react';
import Dashboard from './pages/Dashboard.jsx';
import FindBook from './pages/FindBook.jsx';
import RecordLoan from './pages/RecordLoan.jsx';
import Import from './pages/Import.jsx';

// No router: a handful of screens, a tab bar is enough.
const PAGES = {
  'On loan': Dashboard,
  'Find a book': FindBook,
  'Record a loan': RecordLoan,
  'Import chat': Import,
};

export default function App() {
  const [page, setPage] = useState('On loan');
  const Page = PAGES[page];
  return (
    <>
      <header>
        <h1>📚 Book Circle</h1>
        {Object.keys(PAGES).map((p) => (
          <button key={p} className={p === page ? 'active' : ''} onClick={() => setPage(p)}>{p}</button>
        ))}
      </header>
      <main><Page go={setPage} /></main>
    </>
  );
}
