import type { PwaDemoState } from "./pwa-demo-store";
import "./pwa-sales-module.css";

type PwaSalesModuleProps = {
  state: PwaDemoState;
  onRegisterSale: () => void;
};

const money = (amount: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(amount);

const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("es-MX", {
    day: "2-digit",
    month: "short",
  }).format(new Date(value));

export default function PwaSalesModule({
  state,
  onRegisterSale,
}: PwaSalesModuleProps) {
  const quotes = [...state.quotes].sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );
  const activeQuotes = quotes.filter((quote) => quote.status !== "cancelled");
  const drafts = activeQuotes.filter((quote) => quote.status === "draft");
  const total = activeQuotes.reduce((sum, quote) => sum + quote.total, 0);
  const sales = (state.documents || []).filter(
    (document) => document.workflowId === "register-sale",
  );

  return (
    <section className="pwa-sales-module" aria-label="Ventas">
      <button className="pwa-sales-primary-action" type="button" onClick={onRegisterSale}>
        <span className="pwa-sales-primary-icon" aria-hidden="true">+</span>
        <span className="pwa-sales-primary-copy">
          <strong>Registrar Venta</strong>
        </span>
      </button>

      <div className="pwa-sales-summary" aria-label="Resumen de ventas">
        <article>
          <span>Propuestas activas</span>
          <strong>{activeQuotes.length}</strong>
        </article>
        <article>
          <span>Por preparar</span>
          <strong>{drafts.length}</strong>
        </article>
        <article>
          <span>Valor cotizado</span>
          <strong>{money(total)}</strong>
        </article>
      </div>

      {sales.length > 0 && (
        <section className="pwa-sales-records" aria-label="Ventas registradas">
          <h2>Ventas registradas</h2>
          <div className="pwa-sales-list">
            {sales.map((sale) => {
              const customer = state.customers.find((item) => item.id === sale.customerId);
              const amount = Number(sale.values.amount || 0);
              const saleDate = String(sale.values.saleDate || sale.createdAt);
              return (
                <article className="pwa-sales-quote pwa-sales-record" key={sale.id}>
                  <span className="pwa-sales-quote-icon" aria-hidden="true">✓</span>
                  <div className="pwa-sales-quote-main">
                    <div className="pwa-sales-quote-heading">
                      <strong>{customer?.name || String(sale.values.customerName || "Cliente")}</strong>
                      <span className="pwa-sales-status is-ready">Registrada</span>
                    </div>
                    <span className="pwa-sales-quote-detail">{String(sale.values.paymentMethod || "")}</span>
                  </div>
                  <div className="pwa-sales-quote-value">
                    <strong>{money(amount)}</strong>
                    <small>{dateLabel(saleDate)}</small>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      <section className="pwa-sales-records" aria-label="Propuestas recientes">
        <h2>Propuestas recientes</h2>
        <div className="pwa-sales-list">
          {quotes.length ? (
            quotes.map((quote) => (
              <article className="pwa-sales-quote" key={quote.id}>
                <span className="pwa-sales-quote-icon" aria-hidden="true">◇</span>
                <div className="pwa-sales-quote-main">
                  <div className="pwa-sales-quote-heading">
                    <strong>{quote.customerName}</strong>
                    <span className={`pwa-sales-status is-${quote.status}`}>
                      {quote.status === "ready" ? "Lista" : quote.status === "draft" ? "Borrador" : "Cancelada"}
                    </span>
                  </div>
                  <span className="pwa-sales-quote-detail">
                    {quote.city} · {quote.panelCount} paneles de {quote.panelWatts} W
                  </span>
                  <span className="pwa-sales-quote-detail">{quote.inverter} · {quote.paymentMethod}</span>
                </div>
                <div className="pwa-sales-quote-value">
                  <strong>{money(quote.total)}</strong>
                  <small>{dateLabel(quote.createdAt)}</small>
                </div>
              </article>
            ))
          ) : (
            <article className="pwa-sales-empty">
              <span aria-hidden="true">◇</span>
              <strong>Aún no hay propuestas</strong>
              <p>Usa el agente para preparar una propuesta y revisarla.</p>
            </article>
          )}
        </div>
      </section>
    </section>
  );
}
