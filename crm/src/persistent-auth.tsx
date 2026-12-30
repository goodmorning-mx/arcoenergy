import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';

type Identity = { user_id: string; organization_id: string; roles: string[]; permissions: string[]; email?: string | null; name?: string | null };
type Tokens = { access_token: string; expires_in: number; expires_at?: number; remember?: boolean; identity: Identity };
type LegacyTokens = { refresh_token?: string; remember?: boolean };
type AuthValue = { identity: Identity | null; accessToken: string | null; loading: boolean; error: string | null; login(email: string, password: string, remember?: boolean): Promise<void>; logout(): Promise<void> };
const KEY = 'arcoenergy-auth-tokens';
const REMEMBER_KEY = 'arcoenergy-remember-device';
const LOGOUT_KEY = 'arcoenergy-auth-logout';
const API_BASE = import.meta.env.VITE_API_URL || '/api';
const Context = createContext<AuthValue | null>(null);
class InvalidSessionError extends Error {}

async function sessionRequest(path: 'login' | 'refresh' | 'upgrade' | 'logout', payload?: Record<string, unknown>): Promise<Tokens | null> {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 10_000);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}/auth/session/${path}`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      ...(payload ? { body: JSON.stringify(payload) } : {}),
    });
  } catch (cause) {
    if (controller.signal.aborted) throw new Error('No se pudo comprobar la sesión. Revisa tu conexión e intenta de nuevo.');
    throw cause;
  } finally {
    window.clearTimeout(timeout);
  }
  if (response.status === 401) {
    if (path === 'refresh' || path === 'upgrade') throw new InvalidSessionError('Invalid refresh session.');
    const body = await response.json().catch(() => null) as { detail?: string } | null;
    throw new Error(body?.detail || 'No se pudo iniciar sesión.');
  }
  if (!response.ok && response.status !== 204) throw new Error('Session request temporarily unavailable.');
  return response.status === 204 ? null : response.json() as Promise<Tokens>;
}

function readLegacySession(): { tokens: LegacyTokens; remember: boolean } | null {
  const persistent = localStorage.getItem(KEY) || localStorage.getItem('gm-auth-tokens');
  const temporary = sessionStorage.getItem(KEY) || sessionStorage.getItem('gm-auth-tokens');
  const raw = persistent || temporary;
  if (!raw) return null;
  const tokens = JSON.parse(raw) as LegacyTokens;
  if (!tokens.refresh_token) return null;
  return { tokens, remember: tokens.remember ?? Boolean(persistent) };
}

export function PersistentAuthProvider({ children }: { children: React.ReactNode }) {
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tokensRef = useRef<Tokens | null>(null);
  const renewing = useRef<Promise<void> | null>(null);
  const rememberRef = useRef(true);

  const update = (next: Tokens | null, remember = rememberRef.current) => {
    const normalized = next ? { ...next, remember, expires_at: next.expires_at || Date.now() + next.expires_in * 1000 } : null;
    tokensRef.current = normalized;
    setTokens(normalized);
    rememberRef.current = remember;
    localStorage.removeItem(KEY);
    sessionStorage.removeItem(KEY);
    localStorage.removeItem('gm-auth-tokens');
    sessionStorage.removeItem('gm-auth-tokens');
    if (normalized) localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
    else localStorage.removeItem(REMEMBER_KEY);
  };

  const renew = async (force = false) => {
    const current = tokensRef.current;
    if (!current && !force) return;
    if (renewing.current) { await renewing.current; return; }
    if (!force && current?.expires_at && current.expires_at - Date.now() > 90_000) return;
    const rotate = async () => {
      const latest = tokensRef.current;
      if (!force && latest?.expires_at && latest.expires_at - Date.now() > 90_000) return;
      update(await sessionRequest('refresh', { remember: rememberRef.current }), rememberRef.current);
    };
    const renewal = (async () => {
      try {
        if (navigator.locks) await navigator.locks.request(`${KEY}-refresh`, rotate);
        else await rotate();
        setError(null);
      } catch (cause) {
        if (cause instanceof InvalidSessionError) {
          update(null, false);
          setError('La sesión ya no está activa. Inicia sesión nuevamente.');
        } else {
          setError(null);
          window.setTimeout(() => void renew(true), 30_000);
        }
      }
    })();
    renewing.current = renewal;
    try { await renewal; }
    finally { if (renewing.current === renewal) renewing.current = null; }
  };

  useEffect(() => {
    let mounted = true;
    const savedMode = localStorage.getItem(REMEMBER_KEY);
    rememberRef.current = savedMode === null ? true : savedMode === '1';
    let legacy: { tokens: LegacyTokens; remember: boolean } | null = null;
    try { legacy = readLegacySession(); }
    catch {
      localStorage.removeItem(KEY); localStorage.removeItem('gm-auth-tokens');
      sessionStorage.removeItem(KEY); sessionStorage.removeItem('gm-auth-tokens');
    }
    void (async () => {
      try {
        if (legacy?.tokens.refresh_token) {
          rememberRef.current = legacy.remember;
          update(await sessionRequest('upgrade', { refresh_token: legacy.tokens.refresh_token, remember: legacy.remember }), legacy.remember);
        } else {
          await renew(true);
        }
      } catch (cause) {
        if (cause instanceof InvalidSessionError) update(null, false);
        else window.setTimeout(() => void renew(true), 30_000);
      } finally { if (mounted) setLoading(false); }
    })();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    const signOutLocal = () => {
      tokensRef.current = null;
      rememberRef.current = false;
      setTokens(null);
      setError(null);
      localStorage.removeItem(REMEMBER_KEY);
      localStorage.removeItem(KEY);
      sessionStorage.removeItem(KEY);
      localStorage.removeItem('gm-auth-tokens');
      sessionStorage.removeItem('gm-auth-tokens');
    };
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('arcoenergy-auth-session');
    if (channel) channel.onmessage = event => { if (event.data === 'logout') signOutLocal(); };
    const onStorage = (event: StorageEvent) => { if (event.key === LOGOUT_KEY && event.newValue) signOutLocal(); };
    window.addEventListener('storage', onStorage);
    return () => { channel?.close(); window.removeEventListener('storage', onStorage); };
  }, []);

  useEffect(() => {
    if (!tokens) return;
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') void renew(); }, Math.max(60_000, (tokens.expires_in - 90) * 1000));
    const onFocus = () => { if (document.visibilityState === 'visible') void renew(); };
    const onOnline = () => { void renew(); };
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('online', onOnline);
    return () => { window.clearInterval(timer); document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('online', onOnline); };
  }, [tokens]);

  const value = useMemo<AuthValue>(() => ({
    identity: tokens?.identity ?? null, accessToken: tokens?.access_token ?? null, loading, error,
    async login(email, password, remember = true) {
      setLoading(true); setError(null);
      try { update(await sessionRequest('login', { email, password, remember }), remember); }
      catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo iniciar sesión.'); throw cause; }
      finally { setLoading(false); }
    },
    async logout() {
      update(null, false); setError(null);
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel('arcoenergy-auth-session'); channel.postMessage('logout'); channel.close();
      } else {
        localStorage.setItem(LOGOUT_KEY, String(Date.now()));
        localStorage.removeItem(LOGOUT_KEY);
      }
      try { await sessionRequest('logout'); } catch { /* Local sign-out must work even when the API is unavailable. */ }
    },
  }), [tokens, loading, error]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}

export function useAuth() { const value = useContext(Context); if (!value) throw new Error('PersistentAuthProvider is required.'); return value; }
