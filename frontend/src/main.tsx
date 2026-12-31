import React from 'react';
import ReactDOM from 'react-dom/client';
import { PwaRuntime } from '@goodmorning/gm-pwa';
import { PersistentAuthProvider } from './persistent-auth';
import App from './App';
import PwaDemoApp from './PwaDemoApp';

// The local usability server and the ArcoEnergy DEV host open the Admin DEMO PWA
// at the stable /app/ origin. Other production hosts keep the authenticated app
// as their default. ?auth=app exposes the authenticated app on DEV when needed;
// ?auth=1 opens the authenticated Agentical workspace against DEV.
const params = new URLSearchParams(window.location.search);
const authenticatedAgenticalMode = params.get('auth') === '1';
const authenticatedAppMode = params.get('auth') === 'app';
const devHostDemoMode = window.location.hostname === 'dev.arcoenergy.goodmorning.mx';
const demoMode = !authenticatedAgenticalMode && !authenticatedAppMode && (import.meta.env.DEV || params.get('demo') === '1' || devHostDemoMode);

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
