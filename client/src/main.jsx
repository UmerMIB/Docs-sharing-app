import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

function App() {
  const [status, setStatus] = useState('checking...');

  useEffect(() => {
    let active = true;
    fetch('/api/health')
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data) => {
        if (active) setStatus(data.ok ? 'ok' : 'unexpected response');
      })
      .catch((err) => {
        if (active) setStatus(`error: ${err.message}`);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="scaffold-shell">
      <h1>Ajaia Docs</h1>
      <p>API health: {status}</p>
    </main>
  );
}

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>
);
