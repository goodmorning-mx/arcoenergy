import type { PwaDemoState } from "./pwa-demo-store";
import "./pwa-admin-business-modules.css";

export type PwaAdminBusinessModuleKind =
  | "cobranza"
  | "clientes"
  | "proveedores";

type PwaAdminBusinessModulesProps = {
  state: PwaDemoState;
  kind: PwaAdminBusinessModuleKind;
  onOpenExpenses: () => void;
};

const money = (value: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(value);

function CustomersView({ state }: Pick<PwaAdminBusinessModulesProps, "state">) {
  const customers = [...state.customers].sort((left, right) =>
    left.name.localeCompare(right.name, "es"),
  );

  return (
    <section
      className="pwa-admin-business-module"
      aria-label="Clientes"
    >
      {customers.length ? (
        <div className="pwa-admin-business-customer-list">
          {customers.map((customer) => {
            const projects = state.projects.filter(
              (project) => project.customerId === customer.id,
            );
            const quotes = state.quotes.filter(
              (quote) =>
                quote.customerId === customer.id &&
                quote.status !== "cancelled",
            );
            const activeProjects = projects.filter(
              (project) => project.status !== "complete",
            );
            const quoteValue = quotes.reduce(
              (sum, quote) => sum + quote.total,
              0,
            );

            return (
              <article
                className="pwa-admin-business-customer"
                key={customer.id}
              >
                <div
                  className="pwa-admin-business-customer-avatar"
                  aria-hidden="true"
                >
                  {customer.name
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((part) => part.charAt(0))
                    .join("")}
                </div>
                <div className="pwa-admin-business-customer-copy">
                  <strong>{customer.name}</strong>
                  <span>{customer.city}</span>
                  <small>
                    {activeProjects.length} proyectos activos · {quotes.length}{" "}
                    cotizaciones
                    {quotes.length > 0
                      ? ` · ${money(quoteValue)} cotizado`
                      : ""}
                  </small>
                  {projects.length > 0 && (
                    <span className="pwa-admin-business-customer-project">
                      {projects[0].name}
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="pwa-admin-business-empty">
          <span aria-hidden="true">◎</span>
          <strong>Aún no hay clientes</strong>
          <p>
            Los clientes aparecerán aquí cuando se registren en este espacio.
          </p>
        </div>
      )}
    </section>
  );
}

function EmptyBusinessView({
  kind,
  onOpenExpenses,
}: Pick<PwaAdminBusinessModulesProps, "kind" | "onOpenExpenses">) {
  const isCollections = kind === "cobranza";
  const detail = isCollections
    ? "Todavía no hay cuentas por cobrar ni pagos registrados."
    : "Todavía no hay proveedores registrados.";

  return (
    <section
      className="pwa-admin-business-module"
      aria-label={isCollections ? "Cobranza" : "Proveedores"}
    >
      <div className="pwa-admin-business-empty">
        <span aria-hidden="true">{isCollections ? "$" : "▤"}</span>
        <strong>{detail}</strong>
        <p>
          No se mostrarán saldos ni entidades hasta que esos registros formen
          parte del espacio de trabajo.
        </p>
        {isCollections && (
          <button type="button" onClick={onOpenExpenses}>
            Ver gastos registrados <span aria-hidden="true">→</span>
          </button>
        )}
      </div>
    </section>
  );
}

export default function PwaAdminBusinessModules({
  state,
  kind,
  onOpenExpenses,
}: PwaAdminBusinessModulesProps) {
  if (kind === "clientes") return <CustomersView state={state} />;
  return <EmptyBusinessView kind={kind} onOpenExpenses={onOpenExpenses} />;
}
