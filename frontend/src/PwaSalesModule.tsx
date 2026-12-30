import type { PwaDemoState } from "./pwa-demo-store";
import "./pwa-sales-module.css";

type PwaSalesModuleProps = {
  state: PwaDemoState;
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
}: PwaSalesModuleProps) {
  const quotes = [...state.quotes].sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );
  const activeQuotes = quotes.filter((quote) => quote.status !== "cancelled");
  const drafts = activeQuotes.filter((quote) => quote.status === "draft");
  const total = activeQuotes.reduce((sum, quote) => sum + quote.total, 0);

  return (
    <section className="pwa-sales-module" aria-label="Ventas">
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

      <div className="pwa-sales-list" aria-label="Propuestas recientes">
        {quotes.length ? (
          quotes.map((quote) => (
            <article className="pwa-sales-quote" key={quote.id}>
              <span className="pwa-sales-quote-icon" aria-hidden="true">
                ◇
              </span>
              <div className="pwa-sales-quote-main">
                <div className="pwa-sales-quote-heading">
                  <strong>{quote.customerName}</strong>
                  <span className={`pwa-sales-status is-${quote.status}`}>
                    {quote.status === "ready"
                      ? "Lista"
                      : quote.status === "draft"
                        ? "Borrador"
                        : "Cancelada"}
                  </span>
                </div>
                <span className="pwa-sales-quote-detail">
                  {quote.city} · {quote.panelCount} paneles de {quote.panelWatts} W
                </span>
                <span className="pwa-sales-quote-detail">
                  {quote.inverter} · {quote.paymentMethod}
                </span>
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
            <p>Las propuestas preparadas desde la actividad aparecerán aquí.</p>
          </article>
        )}
      </div>
    </section>
  );
}
