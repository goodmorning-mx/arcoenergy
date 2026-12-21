import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type ThemePalette = {
  name: string;
  primary: string;
  primaryHover: string;
  primarySoft: string;
  canvas: string;
  surface: string;
  ink: string;
  muted: string;
  border: string;
};

export const themePalettes: ThemePalette[] = [
  { name: 'Arco verde', primary: '#176c4e', primaryHover: '#10583e', primarySoft: '#eaf4ee', canvas: '#f5f6f2', surface: '#ffffff', ink: '#18332c', muted: '#64756b', border: '#e1e8e1' },
  { name: 'Azul Material', primary: '#2459c7', primaryHover: '#1946a5', primarySoft: '#eaf0fc', canvas: '#f4f6fa', surface: '#ffffff', ink: '#1d2b43', muted: '#61718b', border: '#dce3ef' },
  { name: 'Solar', primary: '#a85b08', primaryHover: '#874704', primarySoft: '#fff2df', canvas: '#faf7f1', surface: '#ffffff', ink: '#33291d', muted: '#766a5b', border: '#e9dfd1' },
  { name: 'Grafito', primary: '#475569', primaryHover: '#334155', primarySoft: '#edf1f5', canvas: '#f4f5f7', surface: '#ffffff', ink: '#202833', muted: '#66717d', border: '#dce1e7' },
];

export type ThemeSettings = ThemePalette & { bodyFont: string; headingFont: string; scale: number };
const storageKey = 'arcoenergy-crm-theme-v1';
const defaults: ThemeSettings = { ...themePalettes[0], bodyFont: 'DM Sans', headingFont: 'Manrope', scale: 1 };
const ThemeContext = createContext<{ theme: ThemeSettings; update: (value: Partial<ThemeSettings>) => void; reset: () => void } | null>(null);

function readTheme(): ThemeSettings {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) || 'null') as Partial<ThemeSettings> | null;
    if (!saved) return defaults;
    return { ...defaults, ...saved, scale: Math.min(1.2, Math.max(.85, Number(saved.scale) || 1)) };
  } catch { return defaults; }
}

function applyTheme(theme: ThemeSettings) {
  const root = document.documentElement;
  root.style.setProperty('--color-primary', theme.primary);
  root.style.setProperty('--color-primary-hover', theme.primaryHover);
  root.style.setProperty('--color-primary-soft', theme.primarySoft);
  root.style.setProperty('--color-canvas', theme.canvas);
  root.style.setProperty('--color-surface', theme.surface);
  root.style.setProperty('--color-ink', theme.ink);
  root.style.setProperty('--color-muted', theme.muted);
  root.style.setProperty('--color-border', theme.border);
  root.style.setProperty('--font-body', `'${theme.bodyFont}', Arial, sans-serif`);
  root.style.setProperty('--font-heading', `'${theme.headingFont}', Arial, sans-serif`);
  root.style.setProperty('--type-scale', String(theme.scale));
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState<ThemeSettings>(readTheme);
  useEffect(() => { applyTheme(theme); localStorage.setItem(storageKey, JSON.stringify(theme)); }, [theme]);
  const context = useMemo(() => ({ theme, update: (value: Partial<ThemeSettings>) => setTheme(current => ({ ...current, ...value })), reset: () => setTheme(defaults) }), [theme]);
  return <ThemeContext.Provider value={context}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) throw new Error('useTheme debe usarse dentro de ThemeProvider');
  return context;
}
