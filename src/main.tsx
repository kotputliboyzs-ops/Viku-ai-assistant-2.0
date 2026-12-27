import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const isBundledAndroid =
  typeof window !== 'undefined' &&
  window.location.hostname === 'appassets.androidplatform.net';

if (!isBundledAndroid && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
  registerSW({ immediate: true });
}

createRoot(document.getElementById('root')!).render(<App />);
