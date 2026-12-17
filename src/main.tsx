import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles/fonts.css';
import './styles/global.css';
import { App } from './App';
import './net/perf';

// Supabase 서버에 미리 연결(DNS·TLS)해 두어 첫 요청 지연을 줄임
const sbUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
if (sbUrl) {
  for (const rel of ['preconnect', 'dns-prefetch']) {
    const l = document.createElement('link');
    l.rel = rel;
    l.href = new URL(sbUrl).origin;
    if (rel === 'preconnect') l.crossOrigin = 'anonymous';
    document.head.appendChild(l);
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
