import type { ReactNode } from 'react';
import './spatial-cash-accounts.css';

/** Spatial shell for the existing Caja y bancos workflows. */
export function SpatialCashAccountsView({ children }: { children: ReactNode }) {
  return <section className="sp-cash-accounts">{children}</section>;
}
