import { useMemo, useState } from "react";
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

type CollectionFilter = "all" | "pending" | "partial" | "overdue" | "paid";
type SupplierFilter = "all" | "active" | "pending" | "inactive";

const money = (value: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(value);

const dateLabel = (value: string) => {
  const parsed = new Date(`${value.slice(0, 10)}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
};

function BusinessSearch({
  value,
  onChange,
  label,
  count,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  count: number;
}) {
  return (
    <div className="pwa-admin-business-toolbar">
      <label className="pwa-admin-business-search">
        <span aria-hidden="true">⌕</span>
        <input
          type="search"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder={label}
          aria-label={label}
        />
        {value && (
          <button type="button" onClick={() => onChange("")} aria-label="Limpiar búsqueda">
            ×
          </button>
        )}
      </label>
      <span className="pwa-admin-business-count">{count} {count === 1 ? "registro" : "registros"}</span>
    </div>
  );
}

function EmptyState({
  icon,
  title,
  detail,
}: {
  icon: string;
  title: string;
  detail: string;
}) {
  return (
    <div className="pwa-admin-business-empty" role="status">
      <span aria-hidden="true">{icon}</span>
      <strong>{title}</strong>
      <p>{detail}</p>
    </div>
  );
}

function CustomersView({ state }: Pick<PwaAdminBusinessModulesProps, "state">) {
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const customers = useMemo(
    () => [...state.customers]
      .filter((customer) =>
        !normalizedQuery ||
        [customer.name, customer.city, customer.email, customer.phone]
          .some((value) => value.toLocaleLowerCase().includes(normalizedQuery)),
      )
      .sort((left, right) => left.name.localeCompare(right.name, "es")),
    [normalizedQuery, state.customers],
  );

  return (
    <section className="pwa-admin-business-module" aria-label="Clientes">
      <BusinessSearch value={query} onChange={setQuery} label="Buscar cliente" count={customers.length} />
      {customers.length ? (
        <div className="pwa-admin-business-customer-list">
          {customers.map((customer) => {
            const projects = state.projects.filter((project) => project.customerId === customer.id);
            const quotes = state.quotes.filter((quote) => quote.customerId === customer.id && quote.status !== "cancelled");
            const activeProjects = projects.filter((project) => project.status !== "complete");
            const quoteValue = quotes.reduce((sum, quote) => sum + quote.total, 0);
            const initials = customer.name
              .split(/\s+/)
              .slice(0, 2)
              .map((part) => part.charAt(0))
              .join("");

            return (
              <article className="pwa-admin-business-customer" key={customer.id}>
                <div className="pwa-admin-business-customer-avatar" aria-hidden="true">{initials}</div>
                <div className="pwa-admin-business-customer-copy">
                  <strong>{customer.name}</strong>
                  <span>{customer.city}</span>
                  <small>
                    {activeProjects.length} proyectos activos · {quotes.length} cotizaciones
                    {quotes.length > 0 ? ` · ${money(quoteValue)} cotizado` : ""}
                  </small>
                  {projects[0] && <span className="pwa-admin-business-customer-project">{projects[0].name}</span>}
                </div>
                <span className="pwa-admin-business-record-tag">DEMO</span>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          icon="◎"
          title={state.customers.length ? "Sin resultados" : "Aún no hay clientes"}
          detail={state.customers.length ? "Prueba con otro nombre, ciudad o dato de contacto." : "Los clientes aparecerán aquí cuando se registren en este espacio."}
        />
      )}
    </section>
  );
}

function SuppliersView({ state }: Pick<PwaAdminBusinessModulesProps, "state">) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<SupplierFilter>("all");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const suppliers = useMemo(
    () => state.suppliers
      .filter((supplier) => filter === "all" || supplier.status === filter)
      .filter((supplier) =>
        !normalizedQuery ||
        [supplier.name, supplier.category, supplier.contactName, supplier.city, supplier.phone, supplier.email]
          .some((value) => value.toLocaleLowerCase().includes(normalizedQuery)),
      )
      .sort((left, right) => left.name.localeCompare(right.name, "es")),
    [filter, normalizedQuery, state.suppliers],
  );

  return (
    <section className="pwa-admin-business-module" aria-label="Proveedores">
      <BusinessSearch value={query} onChange={setQuery} label="Buscar proveedor" count={suppliers.length} />
      <div className="pwa-admin-business-filter-row" role="group" aria-label="Filtrar proveedores por estado">
        {(["all", "active", "pending", "inactive"] as const).map((value) => (
          <button
            type="button"
            key={value}
            className={filter === value ? "is-selected" : ""}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {value === "all" ? "Todos" : value === "active" ? "Activos" : value === "pending" ? "Pendientes" : "Inactivos"}
          </button>
        ))}
      </div>
      {suppliers.length ? (
        <div className="pwa-admin-business-list">
          {suppliers.map((supplier) => (
            <article className="pwa-admin-business-supplier" key={supplier.id}>
              <span className="pwa-admin-business-supplier-icon" aria-hidden="true">▤</span>
              <div className="pwa-admin-business-record-copy">
                <div className="pwa-admin-business-record-heading">
                  <strong>{supplier.name}</strong>
                  <span className={`pwa-admin-business-status is-${supplier.status}`}>
                    {supplier.status === "active" ? "Activo" : supplier.status === "pending" ? "Pendiente" : "Inactivo"}
                  </span>
                </div>
                <span>{supplier.category} · {supplier.city}</span>
                <small>{supplier.contactName} · {supplier.phone} · {supplier.email}</small>
              </div>
              <span className="pwa-admin-business-record-tag">DEMO</span>
            </article>
          ))}
        </div>
      ) : (
        <EmptyState
          icon="▤"
          title={state.suppliers.length ? "Sin resultados" : "Aún no hay proveedores"}
          detail={state.suppliers.length ? "Prueba con otra búsqueda o estado." : "Los proveedores aparecerán aquí al registrar una relación de suministro."}
        />
      )}
    </section>
  );
}

function CollectionsView({
  state,
  onOpenExpenses,
}: Pick<PwaAdminBusinessModulesProps, "state" | "onOpenExpenses">) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<CollectionFilter>("all");
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const receivables = useMemo(() => {
    const customers = new Map(state.customers.map((customer) => [customer.id, customer]));
    const projects = new Map(state.projects.map((project) => [project.id, project]));
    return state.receivables
      .filter((receivable) => filter === "all" || receivable.status === filter)
      .map((receivable) => ({
        receivable,
        customer: customers.get(receivable.customerId),
        project: receivable.projectId ? projects.get(receivable.projectId) : undefined,
      }))
      .filter(({ receivable, customer, project }) =>
        !normalizedQuery ||
        [customer?.name || "", customer?.city || "", project?.name || "", receivable.dueDate, receivable.id]
          .some((value) => value.toLocaleLowerCase().includes(normalizedQuery)),
      )
      .sort((left, right) => left.receivable.dueDate.localeCompare(right.receivable.dueDate));
  }, [filter, normalizedQuery, state.customers, state.projects, state.receivables]);
  const balance = (item: (typeof receivables)[number]["receivable"]) => Math.max(0, item.amount - item.paidAmount);

  return (
    <section className="pwa-admin-business-module" aria-label="Cobranza">
      <BusinessSearch value={query} onChange={setQuery} label="Buscar cuenta o cliente" count={receivables.length} />
      <div className="pwa-admin-business-filter-row" role="group" aria-label="Filtrar cuentas por estado">
        {(["all", "pending", "partial", "overdue", "paid"] as const).map((value) => (
          <button
            type="button"
            key={value}
            className={filter === value ? "is-selected" : ""}
            aria-pressed={filter === value}
            onClick={() => setFilter(value)}
          >
            {value === "all" ? "Todas" : value === "pending" ? "Pendientes" : value === "partial" ? "Parciales" : value === "overdue" ? "Vencidas" : "Pagadas"}
          </button>
        ))}
      </div>
      {receivables.length ? (
        <div className="pwa-admin-business-list">
          {receivables.map(({ receivable, customer, project }) => (
            <article className="pwa-admin-business-receivable" key={receivable.id}>
              <span className="pwa-admin-business-receivable-icon" aria-hidden="true">$</span>
              <div className="pwa-admin-business-record-copy">
                <div className="pwa-admin-business-record-heading">
                  <strong>{customer?.name || "Cliente por revisar"}</strong>
                  <span className={`pwa-admin-business-status is-${receivable.status}`}>
                    {receivable.status === "overdue" ? "Vencida" : receivable.status === "partial" ? "Abono parcial" : receivable.status === "paid" ? "Pagada" : "Pendiente"}
                  </span>
                </div>
                <span>{project?.name || customer?.city || "Cuenta de cliente"} · vence {dateLabel(receivable.dueDate)}</span>
                <small>Original {money(receivable.amount)} · pagado {money(receivable.paidAmount)}</small>
              </div>
              <strong className="pwa-admin-business-balance">{money(balance(receivable))}</strong>
            </article>
          ))}
        </div>
      ) : (
        <div>
          <EmptyState
            icon="$"
            title={state.receivables.length ? "Sin resultados" : "Aún no hay cuentas por cobrar"}
            detail={state.receivables.length ? "Prueba con otro cliente, proyecto o estado." : "Las cuentas y pagos pendientes aparecerán aquí cuando se registren."}
          />
          {!state.receivables.length && (
            <button className="pwa-admin-business-secondary-action" type="button" onClick={onOpenExpenses}>
              Ver gastos registrados <span aria-hidden="true">→</span>
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export default function PwaAdminBusinessModules({ state, kind, onOpenExpenses }: PwaAdminBusinessModulesProps) {
  if (kind === "clientes") return <CustomersView state={state} />;
  if (kind === "proveedores") return <SuppliersView state={state} />;
  return <CollectionsView state={state} onOpenExpenses={onOpenExpenses} />;
}
