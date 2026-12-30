import React from 'react';
import ReactDOM from 'react-dom/client';
import { PwaRuntime } from '@goodmorning/gm-pwa';
import { PersistentAuthProvider } from './persistent-auth';
import App from './App';
import PwaDemoApp from './PwaDemoApp';

// The local usability-testing server always opens the latest PWA demo at the
// stable /app/ origin, so an already-installed PWA does not need reinstallation.
// Production builds keep the authenticated app as the default unless explicitly
// requested with ?demo=1 or ?auth=1. The latter is the authenticated Agentical
// demo workspace used to exercise GM Agent workflows against DEV.
const params = new URLSearchParams(window.location.search);
const authenticatedAgenticalMode = params.get('auth') === '1';
const authenticatedAppMode = import.meta.env.DEV && params.get('auth') === 'app';
const demoMode = !authenticatedAgenticalMode && !authenticatedAppMode && (import.meta.env.DEV || params.get('demo') === '1');

if (demoMode) {
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) manifest.href = `${import.meta.env.BASE_URL}manifest.demo.webmanifest`;
}
if (authenticatedAgenticalMode) {
  const manifest = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
  if (manifest) manifest.href = `${import.meta.env.BASE_URL}manifest.auth.webmanifest`;
}

ReactDOM.createRoot(document.getElementById('root') as HTMLElement).render(
  <React.StrictMode>
    <PwaRuntime config={{ appName: 'ArcoEnergy Campo', version: '0.1.0', serviceWorkerUrl: `${import.meta.env.BASE_URL}sw.js` }}>
      {authenticatedAgenticalMode
        ? <PersistentAuthProvider><PwaDemoApp /></PersistentAuthProvider>
        : authenticatedAppMode
          ? <PersistentAuthProvider><App /></PersistentAuthProvider>
          : demoMode
          ? <PwaDemoApp />
          : <PersistentAuthProvider><App /></PersistentAuthProvider>}
    </PwaRuntime>
  </React.StrictMode>,
);
