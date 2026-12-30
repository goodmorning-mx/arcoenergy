import { useSyncExternalStore } from "react";

/**
 * Shared prototype contract for the PWA and CRM Workspace.
 *
 * Store JSON lives at `arcoenergy-spatial-demo-v1` in localStorage. Both apps
 * use the same-origin key and stable entity IDs below; a write broadcasts the
 * new snapshot on `arcoenergy-spatial-demo-v1` and also updates localStorage
 * so the other app can react through its `storage` event. This is browser-local
 * demo state only: this module never calls an API or represents a real sync.
 */
export const PWA_DEMO_STORAGE_KEY = "arcoenergy-spatial-demo-v1";
export const PWA_DEMO_CHANNEL_NAME = "arcoenergy-spatial-demo-v1";
export const PWA_DEMO_SCHEMA_VERSION = 1;

export type DemoSyncState =
  | "local"
  | "pending"
  | "synced"
  | "conflict"
  | "failed";
export const DEMO_ROLES = [
  "admin",
  "contador",
  "instalador",
  "ventas",
  "coordinacion",
] as const;
export type DemoRole = (typeof DEMO_ROLES)[number];
export type DemoOperationKind =
  | "checklist"
  | "consumption"
  | "return"
  | "expense"
  | "quote"
  | "document";

export type DemoCustomer = {
  id: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  label: "DEMO";
};

export type DemoProject = {
  id: string;
  customerId: string;
  name: string;
  address: string;
  status: "scheduled" | "in_progress" | "waiting" | "complete";
  label: "DEMO";
};

export type DemoChecklistItem = {
  id: string;
  label: string;
  done: boolean;
  updatedAt?: string;
  updatedBy?: string;
};

export type DemoInstallationMaterial = {
  materialId: string;
  requiredQuantity: number;
  consumedQuantity: number;
  returnedQuantity: number;
};

export type DemoInstallation = {
  id: string;
  projectId: string;
  customerId: string;
  folio: string;
  scheduledAt: string;
  assignedTo: string;
  status: "scheduled" | "in_progress" | "waiting" | "complete";
  systemSummary: string;
  checklist: DemoChecklistItem[];
  materials: DemoInstallationMaterial[];
  label: "DEMO";
};

export type DemoMaterial = {
  id: string;
  name: string;
  unit: string;
  availableQuantity: number;
  reservedQuantity: number;
  minimumQuantity: number;
  label: "DEMO";
};

export type DemoQuote = {
  id: string;
  customerId: string;
  projectId?: string;
  customerName: string;
  city: string;
  panelCount: number;
  panelWatts: number;
  inverter: string;
  paymentMethod: "Contado" | "Crédito";
  total: number;
  status: "draft" | "ready" | "cancelled";
  createdAt: string;
  label: "DEMO";
};

export type DemoExpense = {
  id: string;
  operationId: string;
  projectId: string;
  installationId: string;
  accountId?: string;
  accountName?: string;
  reversalOfId?: string;
  amount: number;
  category: string;
  description: string;
  receiptName?: string;
  createdAt: string;
  syncState: DemoSyncState;
  label: "DEMO";
};

export type DemoActivity = {
  id: string;
  operationId: string;
  kind: DemoOperationKind;
  title: string;
  summary: string;
  projectId: string;
  installationId?: string;
  customerId?: string;
  createdAt: string;
  actor: string;
  syncState: DemoSyncState;
  label: "DEMO";
};

export type DemoDocument = {
  id: string;
  operationId: string;
  workflowId: string;
  templateId?: string;
  outputKind?: "document" | "activity";
  title: string;
  values: Record<string, string | number | boolean>;
  fieldLabels?: Record<string, string>;
  projectId: string;
  customerId?: string;
  createdAt: string;
  actor: string;
  label: "DEMO";
};

export type DemoOperationRecord = {
  id: string;
  kind: DemoOperationKind;
  status: DemoSyncState;
  createdAt: string;
  updatedAt: string;
  activityId: string;
};

export type PwaDemoState = {
  schemaVersion: 1;
  revision: number;
  updatedAt: string;
  profile: DemoRole;
  customers: DemoCustomer[];
  projects: DemoProject[];
  installations: DemoInstallation[];
  materials: DemoMaterial[];
  quotes: DemoQuote[];
  expenses: DemoExpense[];
  activities: DemoActivity[];
  operations: DemoOperationRecord[];
  documents?: DemoDocument[];
};

export type PwaDemoOperationInput =
  | {
      operationId: string;
      kind: "checklist";
      installationId: string;
      checklistId: string;
      done: boolean;
      actor?: string;
    }
  | {
      operationId: string;
      kind: "consumption";
      installationId: string;
      materialId: string;
      quantity: number;
      actor?: string;
    }
  | {
      operationId: string;
      kind: "return";
      installationId: string;
      materialId: string;
      quantity: number;
      condition: "usable" | "damaged";
      actor?: string;
    }
  | {
      operationId: string;
      kind: "expense";
      installationId: string;
      amount: number;
      category: string;
      description: string;
      receiptName?: string;
      actor?: string;
    }
  | {
      operationId: string;
      kind: "quote";
      customerId: string;
      panelCount: number;
      inverter: string;
      paymentMethod: "Contado" | "Crédito";
      total: number;
      actor?: string;
    }
  | {
      operationId: string;
      kind: "document";
      workflowId: string;
      templateId?: string;
      outputKind?: "document" | "activity";
      title: string;
      values: Record<string, string | number | boolean>;
      fieldLabels?: Record<string, string>;
      customerId?: string;
      actor?: string;
    };

const now = () => new Date().toISOString();
const makeSeed = (): PwaDemoState => ({
  schemaVersion: 1,
  revision: 0,
  updatedAt: "2026-12-28T09:00:00.000Z",
  profile: "instalador",
  customers: [
    {
      id: "customer-demo-paola",
      name: "Paola Méndez",
      city: "Altamira",
      address: "Av. de la Industria 184, Altamira",
      phone: "833 555 0142",
      email: "paola.demo@example.test",
      label: "DEMO",
    },
    {
      id: "customer-demo-ernesto",
      name: "Ernesto Castillo",
      city: "Tampico",
      address: "Col. Petrolera, Tampico",
      phone: "833 555 0187",
      email: "ernesto.demo@example.test",
      label: "DEMO",
    },
    {
      id: "customer-demo-lucia",
      name: "Lucía Torres",
      city: "Ciudad Madero",
      address: "Zona Centro, Ciudad Madero",
      phone: "833 555 0129",
      email: "lucia.demo@example.test",
      label: "DEMO",
    },
  ],
  projects: [
    {
      id: "project-demo-paola",
      customerId: "customer-demo-paola",
      name: "Sistema solar · Paola Méndez",
      address: "Av. de la Industria 184, Altamira",
      status: "in_progress",
      label: "DEMO",
    },
    {
      id: "project-demo-ernesto",
      customerId: "customer-demo-ernesto",
      name: "Sistema solar · Ernesto Castillo",
      address: "Col. Petrolera, Tampico",
      status: "scheduled",
      label: "DEMO",
    },
  ],
  installations: [
    {
      id: "installation-demo-paola",
      projectId: "project-demo-paola",
      customerId: "customer-demo-paola",
      folio: "DEMO-ORD-024",
      scheduledAt: "2026-12-29T09:00:00-06:00",
      assignedTo: "Instalador DEMO",
      status: "in_progress",
      systemSummary: "16 paneles · sistema residencial",
      checklist: [
        {
          id: "access",
          label: "Confirmar acceso y área de trabajo",
          done: true,
          updatedAt: "2026-12-28T14:00:00.000Z",
          updatedBy: "Instalador DEMO",
        },
        {
          id: "materials",
          label: "Verificar materiales antes de iniciar",
          done: false,
        },
        { id: "mounting", label: "Instalar estructura y paneles", done: false },
        {
          id: "handoff",
          label: "Registrar revisión y cierre de visita",
          done: false,
        },
      ],
      materials: [
        {
          materialId: "material-demo-panel-550w",
          requiredQuantity: 16,
          consumedQuantity: 0,
          returnedQuantity: 0,
        },
        {
          materialId: "material-demo-inverter-8kw",
          requiredQuantity: 1,
          consumedQuantity: 0,
          returnedQuantity: 0,
        },
        {
          materialId: "material-demo-mount-kit",
          requiredQuantity: 16,
          consumedQuantity: 0,
          returnedQuantity: 0,
        },
      ],
      label: "DEMO",
    },
    {
      id: "installation-demo-ernesto",
      projectId: "project-demo-ernesto",
      customerId: "customer-demo-ernesto",
      folio: "DEMO-ORD-025",
      scheduledAt: "2026-12-30T10:30:00-06:00",
      assignedTo: "Equipo DEMO",
      status: "scheduled",
      systemSummary: "20 paneles · sistema residencial",
      checklist: [
        {
          id: "access",
          label: "Confirmar acceso y área de trabajo",
          done: false,
        },
        {
          id: "materials",
          label: "Verificar materiales antes de iniciar",
          done: false,
        },
        { id: "mounting", label: "Instalar estructura y paneles", done: false },
      ],
      materials: [
        {
          materialId: "material-demo-panel-550w",
          requiredQuantity: 20,
          consumedQuantity: 0,
          returnedQuantity: 0,
        },
        {
          materialId: "material-demo-inverter-8kw",
          requiredQuantity: 1,
          consumedQuantity: 0,
          returnedQuantity: 0,
        },
      ],
      label: "DEMO",
    },
  ],
  materials: [
    {
      id: "material-demo-panel-550w",
      name: "Panel solar 550 W",
      unit: "pzas",
      availableQuantity: 34,
      reservedQuantity: 30,
      minimumQuantity: 8,
      label: "DEMO",
    },
    {
      id: "material-demo-inverter-8kw",
      name: "Inversor residencial 8 kW",
      unit: "pzas",
      availableQuantity: 3,
      reservedQuantity: 2,
      minimumQuantity: 1,
      label: "DEMO",
    },
    {
      id: "material-demo-mount-kit",
      name: "Kit de montaje",
      unit: "pzas",
      availableQuantity: 12,
      reservedQuantity: 16,
      minimumQuantity: 6,
      label: "DEMO",
    },
  ],
  quotes: [
    {
      id: "quote-demo-ernesto",
      customerId: "customer-demo-ernesto",
      projectId: "project-demo-ernesto",
      customerName: "Ernesto Castillo",
      city: "Tampico",
      panelCount: 20,
      panelWatts: 550,
      inverter: "Inversor residencial 8 kW",
      paymentMethod: "Contado",
      total: 124900,
      status: "ready",
      createdAt: "2026-12-20T17:00:00.000Z",
      label: "DEMO",
    },
    {
      id: "quote-demo-lucia",
      customerId: "customer-demo-lucia",
      customerName: "Lucía Torres",
      city: "Ciudad Madero",
      panelCount: 8,
      panelWatts: 550,
      inverter: "Inversor residencial 5 kW",
      paymentMethod: "Crédito",
      total: 51520,
      status: "draft",
      createdAt: "2026-12-24T16:30:00.000Z",
      label: "DEMO",
    },
  ],
  expenses: [],
  activities: [
    {
      id: "activity-demo-install-paola",
      operationId: "seed-install-paola",
      kind: "checklist",
      title: "Preparar instalación",
      summary: "Revisar materiales y completar el checklist de campo.",
      projectId: "project-demo-paola",
      installationId: "installation-demo-paola",
      customerId: "customer-demo-paola",
      createdAt: "2026-12-28T14:00:00.000Z",
      actor: "Coordinación DEMO",
      syncState: "synced",
      label: "DEMO",
    },
    {
      id: "activity-demo-quote-ernesto",
      operationId: "seed-quote-ernesto",
      kind: "quote",
      title: "Retomar cotización",
      summary: "Propuesta DEMO lista para revisión.",
      projectId: "project-demo-ernesto",
      customerId: "customer-demo-ernesto",
      createdAt: "2026-12-20T17:00:00.000Z",
      actor: "Ventas DEMO",
      syncState: "synced",
      label: "DEMO",
    },
  ],
  operations: [],
  documents: [],
});
const serverSnapshot = makeSeed();

let snapshot: PwaDemoState | null = null;
let channel: BroadcastChannel | null = null;
const listeners = new Set<() => void>();
let browserEventsBound = false;

function isPwaDemoState(value: unknown): value is PwaDemoState {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<PwaDemoState>;
  return (
    candidate.schemaVersion === PWA_DEMO_SCHEMA_VERSION &&
    typeof candidate.revision === "number" &&
    DEMO_ROLES.includes(candidate.profile as DemoRole) &&
    Array.isArray(candidate.customers) &&
    Array.isArray(candidate.projects) &&
    Array.isArray(candidate.installations) &&
    Array.isArray(candidate.materials) &&
    Array.isArray(candidate.quotes) &&
    Array.isArray(candidate.expenses) &&
    Array.isArray(candidate.activities) &&
    Array.isArray(candidate.operations)
  );
}

function persistAndNotify(next: PwaDemoState, shouldBroadcast = true): void {
  snapshot = next;
  try {
    if (typeof window !== "undefined")
      window.localStorage.setItem(PWA_DEMO_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Continue in memory when browser storage is unavailable or full.
  }
  if (
    shouldBroadcast &&
    typeof window !== "undefined" &&
    typeof BroadcastChannel !== "undefined"
  ) {
    try {
      if (!channel) channel = new BroadcastChannel(PWA_DEMO_CHANNEL_NAME);
      channel.postMessage(next);
    } catch {
      // The storage event remains a cross-tab fallback.
    }
  }
  listeners.forEach((listener) => listener());
}

function bindBrowserEvents(): void {
  if (browserEventsBound || typeof window === "undefined") return;
  browserEventsBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== PWA_DEMO_STORAGE_KEY || !event.newValue) return;
    try {
      const incoming: unknown = JSON.parse(event.newValue);
      if (
        isPwaDemoState(incoming) &&
        incoming.revision >= (snapshot?.revision ?? -1)
      ) {
        snapshot = incoming;
        listeners.forEach((listener) => listener());
      }
    } catch {
      // Ignore malformed data and retain the last valid snapshot.
    }
  });
  if (typeof BroadcastChannel !== "undefined") {
    try {
      channel = new BroadcastChannel(PWA_DEMO_CHANNEL_NAME);
      channel.addEventListener("message", (event) => {
        if (
          isPwaDemoState(event.data) &&
          event.data.revision >= (snapshot?.revision ?? -1)
        ) {
          snapshot = event.data;
          listeners.forEach((listener) => listener());
        }
      });
    } catch {
      channel = null;
    }
  }
}

function loadSnapshot(): PwaDemoState {
  bindBrowserEvents();
  if (snapshot) return snapshot;
  if (typeof window !== "undefined") {
    try {
      const stored = window.localStorage.getItem(PWA_DEMO_STORAGE_KEY);
      if (stored) {
        const parsed: unknown = JSON.parse(stored);
        if (isPwaDemoState(parsed)) {
          snapshot = parsed;
          return parsed;
        }
      }
    } catch {
      // Corrupt/unavailable storage falls back to the stable demo seed.
    }
  }
  snapshot = makeSeed();
  try {
    if (typeof window !== "undefined")
      window.localStorage.setItem(
        PWA_DEMO_STORAGE_KEY,
        JSON.stringify(snapshot),
      );
  } catch {
    // The in-memory seed still keeps the prototype usable.
  }
  return snapshot;
}

export function getPwaDemoSnapshot(): PwaDemoState {
  return loadSnapshot();
}

export function subscribePwaDemo(listener: () => void): () => void {
  bindBrowserEvents();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function usePwaDemoStore(): PwaDemoState {
  return useSyncExternalStore(
    subscribePwaDemo,
    getPwaDemoSnapshot,
    () => serverSnapshot,
  );
}

export function resetPwaDemoStore(): PwaDemoState {
  const fresh = makeSeed();
  fresh.revision = (snapshot?.revision ?? 0) + 1;
  fresh.updatedAt = now();
  persistAndNotify(fresh);
  return fresh;
}

export function setPwaDemoProfile(profile: DemoRole): void {
  const current = loadSnapshot();
  if (current.profile === profile) return;
  persistAndNotify({
    ...current,
    profile,
    revision: current.revision + 1,
    updatedAt: now(),
  });
}

function operationTitle(
  input: PwaDemoOperationInput,
  state: PwaDemoState,
): {
  title: string;
  summary: string;
  kind: DemoOperationKind;
  projectId: string;
  installationId?: string;
  customerId?: string;
} {
  const installation =
    "installationId" in input
      ? state.installations.find((item) => item.id === input.installationId)
      : undefined;
  const projectId =
    installation?.projectId ||
    ("customerId" in input
      ? state.projects.find((item) => item.customerId === input.customerId)?.id
      : undefined) ||
    state.projects[0].id;
  const customerId =
    installation?.customerId ||
    ("customerId" in input ? input.customerId : undefined);
  const customer = state.customers.find((item) => item.id === customerId);
  const person = customer?.name || "actividad DEMO";
  if (input.kind === "checklist")
    return {
      title: input.done
        ? "Avance de instalación"
        : "Revisar paso de instalación",
      summary: `${person} · ${input.done ? "paso marcado como listo" : "paso devuelto a pendiente"}.`,
      kind: input.kind,
      projectId,
      installationId: input.installationId,
      customerId,
    };
  if (input.kind === "consumption")
    return {
      title: "Consumo de materiales",
      summary: `${input.quantity} unidades registradas para ${person}.`,
      kind: input.kind,
      projectId,
      installationId: input.installationId,
      customerId,
    };
  if (input.kind === "return")
    return {
      title:
        input.condition === "usable"
          ? "Devolución de material"
          : "Material dañado",
      summary: `${input.quantity} unidades · ${input.condition === "usable" ? "reutilizable" : "merma"} · ${person}.`,
      kind: input.kind,
      projectId,
      installationId: input.installationId,
      customerId,
    };
  if (input.kind === "expense")
    return {
      title: "Gasto de campo",
      summary: `${input.category} · $${input.amount.toFixed(2)} MXN · ${person}.`,
      kind: input.kind,
      projectId,
      installationId: input.installationId,
      customerId,
    };
  if (input.kind === "quote") return {
    title: "Propuesta de cotización",
    summary: `${person} · ${input.panelCount} paneles · propuesta DEMO preparada.`,
    kind: input.kind,
    projectId,
    customerId,
  };
  return {
    title: input.title,
    summary: `${person} · documento DEMO preparado con ${Object.keys(input.values).length} datos.`,
    kind: input.kind,
    projectId,
    customerId,
  };
}

export function applyPwaDemoOperation(
  input: PwaDemoOperationInput,
): DemoActivity {
  const current = loadSnapshot();
  const existingOperation = current.operations.find(
    (item) => item.id === input.operationId,
  );
  const existingActivity =
    existingOperation &&
    current.activities.find((item) => item.id === existingOperation.activityId);
  if (existingActivity) return existingActivity;

  const details = operationTitle(input, current);
  const timestamp = now();
  const activityId = `activity-${input.operationId}`;
  const newActivity: DemoActivity = {
    id: activityId,
    operationId: input.operationId,
    kind: input.kind,
    title: details.title,
    summary: details.summary,
    projectId: details.projectId,
    installationId: details.installationId,
    customerId: details.customerId,
    createdAt: timestamp,
    actor: input.actor || `${current.profile} DEMO`,
    syncState: "local",
    label: "DEMO",
  };
  const operations: DemoOperationRecord[] = [
    ...current.operations,
    {
      id: input.operationId,
      kind: input.kind,
      status: "local",
      createdAt: timestamp,
      updatedAt: timestamp,
      activityId,
    },
  ];
  let next: PwaDemoState = {
    ...current,
    revision: current.revision + 1,
    updatedAt: timestamp,
    operations,
    activities: [newActivity, ...current.activities],
  };

  if (input.kind === "checklist") {
    next = {
      ...next,
      installations: next.installations.map((installation) =>
        installation.id !== input.installationId
          ? installation
          : {
              ...installation,
              checklist: installation.checklist.map((item) =>
                item.id !== input.checklistId
                  ? item
                  : {
                      ...item,
                      done: input.done,
                      updatedAt: timestamp,
                      updatedBy: input.actor || `${current.profile} DEMO`,
                    },
              ),
              status: installation.checklist.every((item) =>
                item.id === input.checklistId ? input.done : item.done,
              )
                ? "complete"
                : "in_progress",
            },
      ),
    };
  } else if (input.kind === "consumption" || input.kind === "return") {
    const amount = Math.max(0, Number(input.quantity) || 0);
    const usableReturn =
      input.kind === "return" && input.condition === "usable";
    next = {
      ...next,
      materials: next.materials.map((material) =>
        material.id !== input.materialId
          ? material
          : {
              ...material,
              availableQuantity:
                Math.max(
                  0,
                  material.availableQuantity -
                    (input.kind === "consumption" ? amount : 0),
                ) + (usableReturn ? amount : 0),
              reservedQuantity: Math.max(
                0,
                material.reservedQuantity -
                  (input.kind === "consumption" ? amount : 0),
              ),
            },
      ),
      installations: next.installations.map((installation) =>
        installation.id !== input.installationId
          ? installation
          : {
              ...installation,
              materials: installation.materials.map((line) =>
                line.materialId !== input.materialId
                  ? line
                  : {
                      ...line,
                      consumedQuantity:
                        line.consumedQuantity +
                        (input.kind === "consumption" ? amount : 0),
                      returnedQuantity:
                        line.returnedQuantity +
                        (input.kind === "return" ? amount : 0),
                    },
              ),
            },
      ),
    };
  } else if (input.kind === "expense") {
    const expense: DemoExpense = {
      id: `expense-${input.operationId}`,
      operationId: input.operationId,
      projectId: details.projectId,
      installationId: input.installationId,
      amount: Math.max(0, Number(input.amount) || 0),
      category: input.category,
      description: input.description,
      receiptName: input.receiptName,
      createdAt: timestamp,
      syncState: "local",
      label: "DEMO",
    };
    next = { ...next, expenses: [expense, ...next.expenses] };
  } else if (input.kind === "quote") {
    const customer = next.customers.find(
      (item) => item.id === input.customerId,
    );
    const quote: DemoQuote = {
      id: `quote-${input.operationId}`,
      customerId: input.customerId,
      projectId: next.projects.find(
        (item) => item.customerId === input.customerId,
      )?.id,
      customerName: customer?.name || "Cliente DEMO",
      city: customer?.city || "Ubicación DEMO",
      panelCount: input.panelCount,
      panelWatts: 550,
      inverter: input.inverter,
      paymentMethod: input.paymentMethod,
      total: Math.max(0, Number(input.total) || 0),
      status: "ready",
      createdAt: timestamp,
      label: "DEMO",
    };
    next = { ...next, quotes: [quote, ...next.quotes] };
  } else if (input.kind === "document") {
    const document: DemoDocument = {
      id: `document-${input.operationId}`,
      operationId: input.operationId,
      workflowId: input.workflowId,
      templateId: input.templateId,
      outputKind: input.outputKind,
      title: input.title,
      values: input.values,
      fieldLabels: input.fieldLabels,
      projectId: details.projectId,
      customerId: input.customerId,
      createdAt: timestamp,
      actor: input.actor || `${current.profile} DEMO`,
      label: "DEMO",
    };
    next = { ...next, documents: [document, ...(next.documents || [])] };
  }

  persistAndNotify(next);
  return newActivity;
}

export function updatePwaDemoSyncState(
  operationId: string,
  status: DemoSyncState,
): boolean {
  const current = loadSnapshot();
  if (!current.operations.some((item) => item.id === operationId)) return false;
  const timestamp = now();
  const next: PwaDemoState = {
    ...current,
    revision: current.revision + 1,
    updatedAt: timestamp,
    operations: current.operations.map((item) =>
      item.id === operationId
        ? { ...item, status, updatedAt: timestamp }
        : item,
    ),
    activities: current.activities.map((item) =>
      item.operationId === operationId ? { ...item, syncState: status } : item,
    ),
    expenses: current.expenses.map((item) =>
      item.operationId === operationId ? { ...item, syncState: status } : item,
    ),
  };
  persistAndNotify(next);
  return true;
}

export function findPwaDemoOperation(
  operationId: string,
): DemoOperationRecord | undefined {
  return loadSnapshot().operations.find((item) => item.id === operationId);
}
