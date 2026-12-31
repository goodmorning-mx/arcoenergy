import type { DemoRole } from "./pwa-demo-store";

export type PwaModuleId =
  | "hoy"
  | "agenda"
  | "cobranza"
  | "clientes"
  | "proveedores"
  | "obras"
  | "gastos"
  | "ventas"
  // Retained internal routes for flows that open from Home or the agent.
  | "marketing"
  | "cotizador"
  | "stock"
  | "historial"
  | "mas";

export type PwaCapability =
  | "dashboard.view"
  | "agenda.view"
  | "collections.view"
  | "customers.view"
  | "suppliers.view"
  | "marketing.view"
  | "operations.view"
  | "quotes.view"
  | "quotes.create"
  | "inventory.view"
  | "expenses.view"
  | "expenses.create"
  | "expenses.review"
  | "activity.view"
  | "settings.view"
  | "finance.summary.view";

const ALL_CAPABILITIES: readonly PwaCapability[] = [
  "dashboard.view",
  "agenda.view",
  "collections.view",
  "customers.view",
  "suppliers.view",
  "marketing.view",
  "operations.view",
  "quotes.view",
  "quotes.create",
  "inventory.view",
  "expenses.view",
  "expenses.create",
  "expenses.review",
  "activity.view",
  "settings.view",
  "finance.summary.view",
];

const ROLE_CAPABILITIES: Record<DemoRole, ReadonlySet<PwaCapability>> = {
  admin: new Set(ALL_CAPABILITIES),
  contador: new Set([
    "dashboard.view",
    "agenda.view",
    "collections.view",
    "customers.view",
    "suppliers.view",
    "expenses.view",
    "expenses.review",
    "activity.view",
    "settings.view",
    "finance.summary.view",
  ]),
  instalador: new Set([
    "dashboard.view",
    "agenda.view",
    "operations.view",
    "inventory.view",
    "expenses.create",
    "activity.view",
    "settings.view",
  ]),
  ventas: new Set([
    "dashboard.view",
    "agenda.view",
    "customers.view",
    "marketing.view",
    "operations.view",
    "quotes.view",
    "quotes.create",
    "inventory.view",
    "activity.view",
    "settings.view",
  ]),
  coordinacion: new Set([
    "dashboard.view",
    "agenda.view",
    "customers.view",
    "suppliers.view",
    "marketing.view",
    "operations.view",
    "quotes.view",
    "quotes.create",
    "inventory.view",
    "expenses.view",
    "expenses.create",
    "activity.view",
    "settings.view",
  ]),
};

const MODULE_CAPABILITY: Record<PwaModuleId, PwaCapability> = {
  hoy: "dashboard.view",
  agenda: "agenda.view",
  cobranza: "collections.view",
  clientes: "customers.view",
  proveedores: "suppliers.view",
  obras: "operations.view",
  gastos: "expenses.view",
  ventas: "marketing.view",
  marketing: "marketing.view",
  cotizador: "quotes.view",
  stock: "inventory.view",
  historial: "activity.view",
  mas: "settings.view",
};

export function hasPwaCapability(
  role: DemoRole,
  capability: PwaCapability,
): boolean {
  return ROLE_CAPABILITIES[role].has(capability);
}

export function canOpenPwaModule(role: DemoRole, module: PwaModuleId): boolean {
  return hasPwaCapability(role, MODULE_CAPABILITY[module]);
}
