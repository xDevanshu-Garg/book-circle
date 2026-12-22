import { useState } from 'react';
import { api } from '../api.js';

// WhatsApp > group > More > Export chat > Without media, then upload the .txt here.
// Re-uploading a newer export is safe: messages already imported are skipped.
export default function Import() {
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');

  const upload = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setErr(''); setResult(null);
    try { setResult(await api.post('/import', { text: await file.text() })); }
    catch (ex) { setErr(ex.message); }
  };

  return (
    <>
      <p>Upload a WhatsApp chat export (.txt, without media).</p>
      <input type="file" accept=".txt" onChange={upload} />
      {err && <p className="err">{err}</p>}
      {result && <pre>{JSON.stringify(result, null, 2)}</pre>}
    </>
  );
}
