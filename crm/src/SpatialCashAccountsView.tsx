import type { ReactNode } from 'react';
import './spatial-cash-accounts.css';

export type SpatialDemoCard = {
  id: string;
  name: string;
  available: number;
  inUse: number;
  msi: number;
  nextPaymentDate: string | null;
};
type Props = { children: ReactNode; demoCards?: SpatialDemoCard[] };
const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(Number(value) || 0);
const dateLabel = (value: string | null) => value ? new Date(`${value.slice(0, 10)}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' }) : 'Sin fecha programada';

/** Spatial shell for the existing Caja y bancos workflows. */
export function SpatialCashAccountsView({ children, demoCards }: Props) {
  return <section className="sp-cash-accounts" aria-label="Cuentas y movimientos de caja">
    {demoCards !== undefined && <section className="sp-cash-demo-cards" aria-labelledby="sp-cash-demo-cards-title">
      <header><div><h2 id="sp-cash-demo-cards-title">Tarjetas de crédito</h2><p>Disponible, saldo usado y pagos MSI de la simulación.</p></div><span className="sp-cash-demo-badge">DEMO</span></header>
      {demoCards.length ? <div className="sp-cash-demo-grid">{demoCards.map(card => <article className="sp-cash-demo-card" key={card.id}>
        <h3>{card.name}</h3>
        <dl>
          <div><dt>Disponible</dt><dd>{money(card.available)}</dd></div>
          <div><dt>En uso</dt><dd>{money(card.inUse)}</dd></div>
          <div><dt>A MSI</dt><dd>{money(card.msi)}</dd></div>
          <div><dt>Próximo pago</dt><dd><time dateTime={card.nextPaymentDate || undefined}>{dateLabel(card.nextPaymentDate)}</time></dd></div>
        </dl>
      </article>)}</div> : <p className="sp-cash-demo-empty">No hay tarjetas en esta fixture DEMO.</p>}
    </section>}
    {children}
  </section>;
}
