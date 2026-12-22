import { useState } from 'react';
import { api, session } from '../api.js';

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('login');
  const [f, setF] = useState({ name: '', phone: '', password: '' });
  const [err, setErr] = useState('');
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    setErr('');
    try {
      const res = await api.post(`/auth/${mode}`, f);
      session.save(res);
      onLogin(res.user);
    } catch (ex) { setErr(ex.message); }
  };

  return (
    <main style={{ maxWidth: 360 }}>
      <h1>📚 Book Circle</h1>
      <form onSubmit={submit}>
        {mode === 'register' && (
          <p>
            <input required placeholder="Your name, as it shows in WhatsApp" value={f.name} onChange={set('name')} size={32} />
            <br /><span className="muted">Use the same name so your past lends are linked to you.</span>
          </p>
        )}
        <p><input required type="tel" placeholder="Phone number" value={f.phone} onChange={set('phone')} size={32} /></p>
        <p><input required type="password" placeholder="Password" minLength={mode === 'register' ? 6 : undefined} value={f.password} onChange={set('password')} size={32} /></p>
        <button>{mode === 'login' ? 'Log in' : 'Create account'}</button>
        {err && <p className="err">{err}</p>}
      </form>
      <p>
        {mode === 'login'
          ? <>New here? <a href="#" onClick={(e) => { e.preventDefault(); setMode('register'); }}>Create an account</a></>
          : <>Have an account? <a href="#" onClick={(e) => { e.preventDefault(); setMode('login'); }}>Log in</a></>}
      </p>
    </main>
  );
}
