import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';
import { requestPersistence } from './lib/storage.js';

createRoot(document.getElementById('root')).render(<App />);
// Ask the browser to treat our storage as persistent (not evictable under storage pressure).
requestPersistence();

/* ---------- service worker: register + handle updates ---------- */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    // Relative path so this works under a GitHub Pages subpath (/repo-name/).
    navigator.serviceWorker.register('./sw.js').then((reg) => {
      // A new SW took over after we told it to skipWaiting -> reload once to get fresh assets.
      let reloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (reloading) return;
        reloading = true;
        window.location.reload();
      });

      function promptUpdate(worker) {
        const bar = document.getElementById('update-bar');
        const btn = document.getElementById('update-btn');
        if (!bar || !btn) return;
        bar.hidden = false;
        btn.onclick = () => {
          bar.hidden = true;
          worker.postMessage({ type: 'SKIP_WAITING' });
        };
      }

      // An update was already downloaded and is waiting.
      if (reg.waiting && navigator.serviceWorker.controller) promptUpdate(reg.waiting);

      reg.addEventListener('updatefound', () => {
        const nw = reg.installing;
        if (!nw) return;
        nw.addEventListener('statechange', () => {
          // installed + an existing controller == this is an update, not a first install.
          if (nw.state === 'installed' && navigator.serviceWorker.controller) promptUpdate(nw);
        });
      });
    }).catch(() => {
      // SW registration fails on file:// or without HTTPS — app still works, just no offline cache.
    });
  });
}

/* ---------- Android/desktop install prompt ---------- */
let deferredPrompt = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredPrompt = e;
  const btn = document.getElementById('install-btn');
  if (!btn) return;
  btn.hidden = false;
  btn.onclick = async () => {
    btn.hidden = true;
    deferredPrompt.prompt();
    await deferredPrompt.userChoice;
    deferredPrompt = null;
  };
});
window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  const btn = document.getElementById('install-btn');
  if (btn) btn.hidden = true;
});
