import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createAuthClient } from '@goodmorning/gm-auth';

type Identity = { user_id: string; organization_id: string; roles: string[]; permissions: string[]; email?: string | null; name?: string | null };
type Tokens = { access_token: string; refresh_token: string; expires_in: number; expires_at?: number; remember?: boolean; identity: Identity };
type AuthValue = { identity: Identity | null; accessToken: string | null; loading: boolean; error: string | null; login(email: string, password: string, remember?: boolean): Promise<void>; refreshSession(): Promise<string | null>; logout(): Promise<void> };
const KEY = 'arcoenergy-auth-tokens';
const client = createAuthClient(import.meta.env.VITE_API_URL || '/api');
const Context = createContext<AuthValue | null>(null);
class InvalidSessionError extends Error {}
async function refreshTokens(token: string): Promise<Tokens> {
  const response = await fetch(`${import.meta.env.VITE_API_URL || '/api'}/auth/refresh`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ refresh_token: token }) });
  if (response.status === 401) throw new InvalidSessionError('Invalid refresh token.');
  if (!response.ok) throw new Error('Session refresh temporarily unavailable.');
  return response.json() as Promise<Tokens>;
}

export function PersistentAuthProvider({ children }: { children: React.ReactNode }) {
  const [tokens, setTokens] = useState<Tokens | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const tokensRef = useRef<Tokens | null>(null);
  const renewing = useRef(false);
  const rememberRef = useRef(false);
  const update = (next: Tokens | null, remember = next?.remember ?? rememberRef.current) => {
    const normalized = next ? { ...next, remember, expires_at: next.expires_at || Date.now() + next.expires_in * 1000 } : null;
    tokensRef.current = normalized; setTokens(normalized);
    rememberRef.current = normalized?.remember ?? false;
    if (normalized) {
      const target = normalized.remember ? localStorage : sessionStorage;
      const other = normalized.remember ? sessionStorage : localStorage;
      target.setItem(KEY, JSON.stringify(normalized)); other.removeItem(KEY);
    } else { localStorage.removeItem(KEY); sessionStorage.removeItem(KEY); }
    localStorage.removeItem('gm-auth-tokens'); sessionStorage.removeItem('gm-auth-tokens');
  };
  const renew = async (force = false): Promise<Tokens | null> => {
    const current = tokensRef.current;
    if (!current) return null;
    if (renewing.current) return tokensRef.current;
    if (!force && current.expires_at && current.expires_at - Date.now() > 90_000) return current;
    renewing.current = true;
    const rotate = async () => {
      const latest = (current.remember ? localStorage : sessionStorage).getItem(KEY);
      if (latest) {
        try {
          const parsed = JSON.parse(latest) as Tokens;
          if (parsed.refresh_token !== current.refresh_token) { update(parsed, current.remember); return; }
        } catch { /* A malformed value is replaced by a fresh token or cleared below. */ }
      }
      update(await refreshTokens(current.refresh_token), current.remember);
    };
    try {
      if (navigator.locks) await navigator.locks.request(`${KEY}-refresh`, rotate);
      else await rotate();
      setError(null);
      return tokensRef.current;
    }
    catch (cause) {
      if (cause instanceof InvalidSessionError) { update(null); setError('La sesión ya no está activa. Inicia sesión nuevamente.'); }
      else { setError(null); window.setTimeout(() => void renew(), 30_000); }
      return tokensRef.current;
    }
    finally { renewing.current = false; }
  };
  useEffect(() => {
    let mounted = true;
    try {
      const persistent = localStorage.getItem(KEY) || localStorage.getItem('gm-auth-tokens');
      const temporary = sessionStorage.getItem(KEY) || sessionStorage.getItem('gm-auth-tokens');
      const saved = persistent || temporary;
      if (saved) {
        const parsed = JSON.parse(saved) as Tokens;
        rememberRef.current = parsed.remember ?? Boolean(persistent);
        tokensRef.current = { ...parsed, remember: rememberRef.current };
      }
    }
    catch { localStorage.removeItem(KEY); localStorage.removeItem('gm-auth-tokens'); sessionStorage.removeItem('gm-auth-tokens'); }
    void (async () => { if (tokensRef.current) await renew(true); if (mounted) setLoading(false); })();
    return () => { mounted = false; };
  }, []);
  useEffect(() => {
    const sync = (event: StorageEvent) => {
      if (event.key !== KEY) return;
      if (!event.newValue) { tokensRef.current = null; setTokens(null); return; }
      try { const next = JSON.parse(event.newValue) as Tokens; rememberRef.current = next.remember ?? true; tokensRef.current = next.expires_at ? { ...next, remember: rememberRef.current } : { ...next, remember: rememberRef.current, expires_at: Date.now() + next.expires_in * 1000 }; setTokens(tokensRef.current); }
      catch { tokensRef.current = null; setTokens(null); }
    };
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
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
    async login(email, password, remember = false) { setLoading(true); setError(null); try { update(await client.login(email, password), remember); } catch (e) { setError(e instanceof Error ? e.message : 'No se pudo iniciar sesión.'); throw e; } finally { setLoading(false); } },
    async refreshSession() { const refreshed = await renew(true); return refreshed?.access_token ?? null; },
    async logout() { const current = tokensRef.current; update(null); setError(null); if (current) await client.logout(current.refresh_token).catch(() => undefined); },
  }), [tokens, loading, error]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
export function useAuth() { const value = useContext(Context); if (!value) throw new Error('PersistentAuthProvider is required.'); return value; }
