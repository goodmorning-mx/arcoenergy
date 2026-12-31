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

export type PwaDemoCustomerInput = {
  name: string;
  city?: string;
  address?: string;
  phone?: string;
  email?: string;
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
  progress?: number;
  reportedAt?: string;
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

export type DemoSupplier = {
  id: string;
  name: string;
  category: string;
  contactName: string;
  city: string;
  phone: string;
  email: string;
  paymentTerms?: string;
  status: "active" | "pending" | "inactive";
  label: "DEMO";
};

export type DemoReceivable = {
  id: string;
  customerId: string;
  projectId?: string;
  amount: number;
  paidAmount: number;
  dueDate: string;
  status: "pending" | "partial" | "paid" | "overdue";
  label: "DEMO";
};

export type DemoAgendaEvent = {
  id: string;
  type: "seguimiento" | "instalacion" | "cobranza" | "visita" | "reunion";
  title: string;
  date: string;
  time?: string;
  durationMinutes?: number;
  detail: string;
  assignedTo?: string;
  status: string;
  customerId?: string;
  projectId?: string;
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
  suppliers: DemoSupplier[];
  receivables: DemoReceivable[];
  agendaEvents: DemoAgendaEvent[];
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
const customerIds = [
  "customer-demo-paola",
  "customer-demo-ernesto",
  "customer-demo-lucia",
  ...Array.from({ length: 97 }, (_, index) => `customer-demo-usability-${String(index + 4).padStart(3, "0")}`),
];
const seededCustomerNames = ["Paola Méndez", "Ernesto Castillo", "Lucía Torres"];
const firstNames = ["Andrea", "Bruno", "Camila", "Diego", "Elena", "Fabio", "Gabriela", "Hugo", "Inés", "Javier", "Karla", "Leo", "Mariana", "Nicolás", "Olivia", "Pablo", "Renata", "Santiago", "Valeria", "Ximena"];
const surnames = ["Aguilar", "Benítez", "Cárdenas", "Delgado", "Escobar", "Flores", "García", "Herrera", "Ibarra", "Juárez", "Luna", "Mendoza", "Navarro", "Ortega", "Paredes", "Quintero", "Ramos", "Santos", "Treviño", "Vargas"];
const cities = ["Tampico", "Ciudad Madero", "Altamira", "Pueblo Viejo", "Ébano", "Pánuco", "Tuxpan", "Aldama", "González", "El Higo"];
const categories = ["Paneles", "Inversores", "Estructura", "Cableado", "Protección", "Herramientas", "Transporte", "Servicios"];
const eventTypes: DemoAgendaEvent["type"][] = ["seguimiento", "instalacion", "cobranza", "visita", "reunion"];
const syncStates: DemoSyncState[] = ["synced", "synced", "synced", "pending", "local", "conflict", "failed"];
const demoDateAtOffset = (offsetDays: number, hour = 10) => {
  const date = new Date();
  date.setUTCHours(hour, 0, 0, 0);
  date.setUTCDate(date.getUTCDate() + offsetDays);
  return date.toISOString();
};
const demoDateOnlyAtOffset = (offsetDays: number) => demoDateAtOffset(offsetDays).slice(0, 10);
const customerNameAt = (index: number) => seededCustomerNames[index] || `${firstNames[index % firstNames.length]} ${surnames[Math.floor(index / firstNames.length) % surnames.length]}`;

const usabilityCustomers: DemoCustomer[] = Array.from({ length: 97 }, (_, index) => {
  const number = index + 4;
  const city = cities[index % cities.length];
  return {
    id: customerIds[number - 1],
    name: customerNameAt(number - 1),
    city,
    address: `Calle Demo ${100 + number}, ${city}`,
    phone: `833 555 ${String(1000 + number).slice(-4)}`,
    email: `cliente.${String(number).padStart(3, "0")}@example.test`,
    label: "DEMO",
  };
});
const usabilityProjects: DemoProject[] = Array.from({ length: 98 }, (_, index) => {
  const number = index + 3;
  const customerIndex = number - 1;
  const customerName = customerNameAt(customerIndex);
  const city = cities[customerIndex % cities.length];
  const statuses: DemoProject["status"][] = ["scheduled", "in_progress", "waiting", "complete"];
  return {
    id: `project-demo-usability-${String(number).padStart(3, "0")}`,
    customerId: customerIds[customerIndex],
    name: `Sistema solar ${String(number).padStart(3, "0")} · ${customerName}`,
    address: `Calle Demo ${100 + number}, ${city}`,
    status: statuses[index % statuses.length],
    label: "DEMO",
  };
});
const projectIds = ["project-demo-paola", "project-demo-ernesto", ...usabilityProjects.map((project) => project.id)];
const usabilityInstallations: DemoInstallation[] = Array.from({ length: 98 }, (_, index) => {
  const number = index + 3;
  const customerIndex = number - 1;
  const panelCount = 8 + (index % 17);
  const status: DemoInstallation["status"][] = ["scheduled", "in_progress", "waiting", "complete"];
  const currentStatus = status[index % status.length];
  return {
    id: `installation-demo-usability-${String(number).padStart(3, "0")}`,
    projectId: projectIds[number - 1],
    customerId: customerIds[customerIndex],
    folio: `DEMO-ORD-${String(100 + number).padStart(3, "0")}`,
    scheduledAt: demoDateAtOffset((index % 45) - 14, 8 + (index % 9)),
    assignedTo: ["Equipo Norte DEMO", "Equipo Centro DEMO", "Equipo Sur DEMO"][index % 3],
    status: currentStatus,
    systemSummary: `${panelCount} paneles · sistema ${index % 4 === 0 ? "comercial" : "residencial"}`,
    checklist: [
      { id: "access", label: "Confirmar acceso y área de trabajo", done: currentStatus === "complete" || index % 2 === 0 },
      { id: "materials", label: "Verificar materiales", done: currentStatus === "complete" || index % 3 === 0 },
      { id: "mounting", label: "Instalar estructura y paneles", done: currentStatus === "complete" || index % 5 === 0 },
      { id: "handoff", label: "Registrar revisión y cierre", done: currentStatus === "complete" },
    ],
    materials: [
      { materialId: "material-demo-panel-550w", requiredQuantity: panelCount, consumedQuantity: 0, returnedQuantity: 0 },
      { materialId: "material-demo-inverter-8kw", requiredQuantity: 1, consumedQuantity: 0, returnedQuantity: 0 },
    ],
    label: "DEMO",
  };
});
const usabilityMaterials: DemoMaterial[] = Array.from({ length: 97 }, (_, index) => {
  const number = index + 4;
  const category = categories[index % categories.length];
  return {
    id: `material-demo-usability-${String(number).padStart(3, "0")}`,
    name: `${category} solar DEMO ${String(number).padStart(3, "0")}`,
    unit: index % 4 === 0 ? "rollos" : index % 5 === 0 ? "kits" : "pzas",
    availableQuantity: (index * 7) % 64,
    reservedQuantity: (index * 3) % 28,
    minimumQuantity: 4 + (index % 9),
    label: "DEMO",
  };
});
const usabilityQuotes: DemoQuote[] = Array.from({ length: 98 }, (_, index) => {
  const number = index + 3;
  const customerIndex = number - 1;
  const panelCount = 6 + (index % 19);
  const inverter = panelCount >= 16 ? "Inversor residencial 8 kW" : "Inversor residencial 5 kW";
  return {
    id: `quote-demo-usability-${String(number).padStart(3, "0")}`,
    customerId: customerIds[customerIndex],
    projectId: projectIds[number - 1],
    customerName: customerNameAt(customerIndex),
    city: cities[customerIndex % cities.length],
    panelCount,
    panelWatts: index % 3 === 0 ? 600 : 550,
    inverter,
    paymentMethod: index % 3 === 0 ? "Crédito" : "Contado",
    total: panelCount * (index % 3 === 0 ? 6100 : 5550) + (panelCount >= 16 ? 25500 : 21500),
    status: (["draft", "ready", "cancelled"] as const)[index % 3],
    createdAt: demoDateAtOffset(-index, 12),
    label: "DEMO",
  };
});
const usabilitySuppliers: DemoSupplier[] = Array.from({ length: 100 }, (_, index) => {
  const number = index + 1;
  const category = categories[index % categories.length];
  return {
    id: `supplier-demo-usability-${String(number).padStart(3, "0")}`,
    name: `${category} del Golfo ${String(number).padStart(3, "0")}`,
    category,
    contactName: `${firstNames[index % firstNames.length]} ${surnames[Math.floor(index / firstNames.length) % surnames.length]}`,
    city: cities[index % cities.length],
    phone: `833 556 ${String(1000 + number).slice(-4)}`,
    email: `proveedor.${String(number).padStart(3, "0")}@example.test`,
    status: (["active", "pending", "inactive"] as const)[index % 3],
    label: "DEMO",
  };
});
const usabilityReceivables: DemoReceivable[] = Array.from({ length: 100 }, (_, index) => {
  const number = index + 1;
  const customerIndex = (number + 2) % customerIds.length;
  const amount = 18000 + (index % 23) * 3250;
  const status: DemoReceivable["status"][] = ["pending", "partial", "paid", "overdue"];
  const currentStatus = status[index % status.length];
  return {
    id: `receivable-demo-usability-${String(number).padStart(3, "0")}`,
    customerId: customerIds[customerIndex],
    projectId: projectIds[customerIndex] || projectIds[0],
    amount,
    paidAmount: currentStatus === "paid" ? amount : currentStatus === "partial" ? Math.round(amount * 0.4) : 0,
    dueDate: demoDateOnlyAtOffset(currentStatus === "overdue" ? -(index % 30) - 1 : (index % 35) + 1),
    status: currentStatus,
    label: "DEMO",
  };
});
const usabilityAgendaEvents: DemoAgendaEvent[] = Array.from({ length: 100 }, (_, index) => {
  const number = index + 1;
  const customerIndex = (number + 1) % customerIds.length;
  const type = eventTypes[index % eventTypes.length];
  const titleByType: Record<DemoAgendaEvent["type"], string> = {
    seguimiento: "Seguimiento de propuesta",
    instalacion: "Visita de instalación",
    cobranza: "Revisar pago pendiente",
    visita: "Visita técnica",
    reunion: "Reunión de coordinación",
  };
  const statuses = ["Programada", "Confirmada", "Pendiente", "En curso", "Completada"];
  const status = type === "cobranza" && index % 3 === 0 ? "Vencida" : statuses[index % statuses.length];
  return {
    id: `agenda-event-demo-usability-${String(number).padStart(3, "0")}`,
    type,
    title: `${titleByType[type]} · ${customerNameAt(customerIndex)}`,
    date: demoDateOnlyAtOffset((index % 60) - 14),
    time: `${String(8 + (index % 9)).padStart(2, "0")}:${index % 2 ? "30" : "00"}`,
    detail: `${customerNameAt(customerIndex)} · ${cities[customerIndex % cities.length]} · actividad DEMO ${String(number).padStart(3, "0")}`,
    status,
    customerId: customerIds[customerIndex],
    projectId: projectIds[customerIndex] || projectIds[0],
    label: "DEMO",
  };
});
const usabilityExpenses: DemoExpense[] = Array.from({ length: 100 }, (_, index) => {
  const number = index + 1;
  const installationNumber = (index % 98) + 3;
  const projectIndex = installationNumber - 1;
  return {
    id: `expense-demo-usability-${String(number).padStart(3, "0")}`,
    operationId: `usability-expense-${String(number).padStart(3, "0")}`,
    projectId: projectIds[projectIndex],
    installationId: `installation-demo-usability-${String(installationNumber).padStart(3, "0")}`,
    amount: 250 + (index % 29) * 137,
    category: ["Combustible", "Materiales", "Alimentos", "Herramientas", "Traslado"][index % 5],
    description: `Gasto DEMO de ${categories[index % categories.length].toLocaleLowerCase()} · folio ${String(number).padStart(3, "0")}`,
    receiptName: `comprobante-demo-${String(number).padStart(3, "0")}.pdf`,
    createdAt: demoDateAtOffset(-index, 15),
    syncState: syncStates[index % syncStates.length],
    label: "DEMO",
  };
});
const usabilityActivities: DemoActivity[] = Array.from({ length: 100 }, (_, index) => {
  const number = index + 1;
  const installationNumber = (index % 98) + 3;
  const projectIndex = installationNumber - 1;
  const customerIndex = projectIndex;
  const kinds: DemoOperationKind[] = ["checklist", "consumption", "return", "expense", "quote", "document"];
  const kind = kinds[index % kinds.length];
  return {
    id: `activity-demo-usability-${String(number).padStart(3, "0")}`,
    operationId: `usability-activity-${String(number).padStart(3, "0")}`,
    kind,
    title: ["Revisar instalación", "Validar materiales", "Preparar propuesta", "Registrar gasto", "Confirmar visita"][index % 5],
    summary: `Actividad ${String(number).padStart(3, "0")} de prueba · ${customerNameAt(customerIndex)} · ${categories[index % categories.length]}.`,
    projectId: projectIds[projectIndex],
    installationId: `installation-demo-usability-${String((projectIndex % 98) + 3).padStart(3, "0")}`,
    customerId: customerIds[customerIndex],
    createdAt: demoDateAtOffset(-index, 14),
    actor: ["Ventas DEMO", "Coordinación DEMO", "Equipo Norte DEMO"][index % 3],
    syncState: syncStates[index % syncStates.length],
    label: "DEMO",
  };
});
const usabilityExpenseActivities: DemoActivity[] = usabilityExpenses.map((expense, index) => ({
  id: `activity-${expense.operationId}`,
  operationId: expense.operationId,
  kind: "expense",
  title: "Gasto de campo",
  summary: `${expense.category} · $${expense.amount.toFixed(0)} MXN · actividad DEMO ${String(index + 1).padStart(3, "0")}.`,
  projectId: expense.projectId,
  installationId: expense.installationId,
  customerId: customerIds[(index % 98) + 2],
  createdAt: expense.createdAt,
  actor: "Coordinación DEMO",
  syncState: expense.syncState,
  label: "DEMO",
}));
const usabilityDocuments: DemoDocument[] = Array.from({ length: 100 }, (_, index) => {
  const number = index + 1;
  const customerIndex = (number + 4) % customerIds.length;
  const projectIndex = customerIndex;
  return {
    id: `document-demo-usability-${String(number).padStart(3, "0")}`,
    operationId: `usability-document-${String(number).padStart(3, "0")}`,
    workflowId: ["register-sale", "register-expense", "register-visit", "quote"][index % 4],
    templateId: ["sale-summary", "expense-receipt", "visit-record"][index % 3],
    outputKind: index % 4 === 0 ? "activity" : "document",
    title: ["Resumen de venta", "Comprobante de gasto", "Registro de visita", "Ficha de seguimiento"][index % 4],
    values: {
      customerName: customerNameAt(customerIndex),
      amount: 12500 + (index % 25) * 1750,
      date: demoDateOnlyAtOffset(-index),
      folio: `DEMO-${String(number).padStart(4, "0")}`,
    },
    fieldLabels: { customerName: "Cliente", amount: "Importe", date: "Fecha", folio: "Folio" },
    projectId: projectIds[projectIndex],
    customerId: customerIds[customerIndex],
    createdAt: demoDateAtOffset(-index, 16),
    actor: "Administración DEMO",
    label: "DEMO",
  };
});
const usabilityOperationActivities = [...usabilityActivities, ...usabilityExpenseActivities];
const usabilityOperations: DemoOperationRecord[] = usabilityOperationActivities.map((activity) => ({
  id: activity.operationId,
  kind: activity.kind,
  status: activity.syncState,
  createdAt: activity.createdAt,
  updatedAt: activity.createdAt,
  activityId: activity.id,
}));

const makeSeed = (): PwaDemoState => ({
  schemaVersion: 1,
  revision: 0,
  updatedAt: "2026-12-28T09:00:00.000Z",
  profile: "admin",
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
    ...usabilityCustomers,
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
    ...usabilityProjects,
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
    ...usabilityInstallations,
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
    ...usabilityMaterials,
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
    ...usabilityQuotes,
  ],
  suppliers: usabilitySuppliers,
  receivables: usabilityReceivables,
  agendaEvents: usabilityAgendaEvents,
  expenses: usabilityExpenses,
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
    ...usabilityActivities,
    ...usabilityExpenseActivities,
  ],
  operations: usabilityOperations,
  documents: usabilityDocuments,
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

function mergeSeedRows<T extends { id: string }>(
  existing: T[] | undefined,
  fixtures: T[],
): { rows: T[]; added: number } {
  const rows = existing || [];
  const knownIds = new Set(rows.map((row) => row.id));
  const missing = fixtures.filter((row) => !knownIds.has(row.id));
  return { rows: missing.length ? [...rows, ...missing] : rows, added: missing.length };
}

function migrateUsabilitySeed(state: PwaDemoState): { state: PwaDemoState; added: number } {
  const seed = makeSeed();
  const collections = {
    customers: mergeSeedRows(state.customers, seed.customers),
    projects: mergeSeedRows(state.projects, seed.projects),
    installations: mergeSeedRows(state.installations, seed.installations),
    materials: mergeSeedRows(state.materials, seed.materials),
    quotes: mergeSeedRows(state.quotes, seed.quotes),
    suppliers: mergeSeedRows(state.suppliers, seed.suppliers),
    receivables: mergeSeedRows(state.receivables, seed.receivables),
    agendaEvents: mergeSeedRows(state.agendaEvents, seed.agendaEvents),
    expenses: mergeSeedRows(state.expenses, seed.expenses),
    activities: mergeSeedRows(state.activities, seed.activities),
    operations: mergeSeedRows(state.operations, seed.operations),
    documents: mergeSeedRows(state.documents, seed.documents || []),
  };
  const added = Object.values(collections).reduce((total, collection) => total + collection.added, 0);
  return {
    state: {
      ...state,
      ...Object.fromEntries(Object.entries(collections).map(([key, value]) => [key, value.rows])),
      ...(added > 0 ? { revision: state.revision + 1, updatedAt: now() } : {}),
    } as PwaDemoState,
    added,
  };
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
        const migrated = migrateUsabilitySeed(incoming);
        snapshot = migrated.state;
        if (migrated.added > 0) persistAndNotify(migrated.state);
        else listeners.forEach((listener) => listener());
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
          const migrated = migrateUsabilitySeed(event.data);
          snapshot = migrated.state;
          if (migrated.added > 0) persistAndNotify(migrated.state);
          else listeners.forEach((listener) => listener());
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
          const migrated = migrateUsabilitySeed(parsed);
          snapshot = migrated.state;
          if (migrated.added > 0) persistAndNotify(migrated.state);
          return migrated.state;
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

const normalizeCustomerText = (value: string | undefined) =>
  (value || "").trim().replace(/\s+/g, " ");

export function addPwaDemoCustomer(input: PwaDemoCustomerInput): DemoCustomer {
  const name = normalizeCustomerText(input.name);
  if (!name) throw new Error("Escribe el nombre del cliente para guardarlo en DEMO.");

  const current = loadSnapshot();
  const timestamp = Date.now().toString(36);
  let id = "";
  do {
    const randomPart = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
    id = `customer-demo-${timestamp}-${randomPart}`;
  } while (current.customers.some((customer) => customer.id === id));

  const customer: DemoCustomer = {
    id,
    name,
    city: normalizeCustomerText(input.city),
    address: normalizeCustomerText(input.address),
    phone: normalizeCustomerText(input.phone),
    email: normalizeCustomerText(input.email).toLocaleLowerCase(),
    label: "DEMO",
  };
  const next: PwaDemoState = {
    ...current,
    customers: [...current.customers, customer],
    revision: current.revision + 1,
    updatedAt: now(),
  };
  persistAndNotify(next);
  return customer;
}

/** Apply a completed JSON-defined CRUD workflow to its local demo entity. */
export function applyPwaDemoWorkflow(
  workflowId: string,
  values: Record<string, string | number | boolean | null>,
): void {
  const current = loadSnapshot();
  const timestamp = now();
  const id = `demo-${workflowId}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  const text = (key: string) => String(values[key] ?? "").trim();
  const number = (key: string) => Number(values[key] ?? 0);
  let next: PwaDemoState = current;

  if (workflowId === "register-supplier") {
    const name = text("supplierName");
    if (!name) throw new Error("Escribe el nombre del proveedor.");
    next = {
      ...current,
      suppliers: [{
        id,
        name,
        category: text("supplierType") || "otro",
        contactName: text("contactName"),
        city: text("city"),
        phone: text("phone"),
        email: text("email"),
        paymentTerms: text("paymentTerms"),
        status: "pending",
        label: "DEMO",
      }, ...current.suppliers],
    };
  } else if (workflowId === "register-expense") {
    const projectId = text("projectId");
    const project = current.projects.find((item) => item.id === projectId);
    if (!project) throw new Error("Selecciona un proyecto para relacionar el gasto.");
    const installationId = current.installations.find((item) => item.projectId === projectId)?.id || "";
    const receiptValue = text("receipt");
    let receiptName = receiptValue;
    try {
      const metadata = JSON.parse(receiptValue) as { name?: unknown };
      if (typeof metadata.name === "string") receiptName = metadata.name;
    } catch {
      // Keep an older plain-text reference if present.
    }
    next = {
      ...current,
      expenses: [{
        id,
        operationId: id,
        projectId,
        installationId,
        amount: Math.max(0, number("amount")),
        category: text("category") || "otro",
        description: text("description"),
        receiptName: receiptName || undefined,
        createdAt: text("expenseDate") || timestamp,
        syncState: "local",
        label: "DEMO",
      }, ...current.expenses],
    };
  } else if (workflowId === "register-payment") {
    const receivableId = text("receivableId");
    const receivable = current.receivables.find((item) => item.id === receivableId);
    if (!receivable) throw new Error("Selecciona una cuenta por cobrar.");
    const paidAmount = Math.min(receivable.amount, receivable.paidAmount + Math.max(0, number("amount")));
    next = {
      ...current,
      receivables: current.receivables.map((item) => item.id !== receivableId ? item : {
        ...item,
        paidAmount,
        status: paidAmount >= item.amount ? "paid" : paidAmount > 0 ? "partial" : item.status,
      }),
    };
  } else if (workflowId === "register-site-update") {
    const installationId = text("installationId");
    const status = text("status") as DemoInstallation["status"];
    if (!current.installations.some((item) => item.id === installationId)) throw new Error("Selecciona una instalación.");
    next = {
      ...current,
      installations: current.installations.map((item) => item.id !== installationId ? item : {
        ...item,
        status: ["scheduled", "in_progress", "waiting", "complete"].includes(status) ? status : item.status,
        systemSummary: text("summary") || item.systemSummary,
        progress: Math.min(100, Math.max(0, number("progress"))),
        reportedAt: text("reportedAt") || timestamp,
      }),
    };
  } else if (workflowId === "register-stock-movement") {
    const materialId = text("materialId");
    const movementType = text("movementType");
    const quantity = Math.max(0, number("quantity"));
    const material = current.materials.find((item) => item.id === materialId);
    if (!material) throw new Error("Selecciona un material.");
    next = {
      ...current,
      materials: current.materials.map((item) => item.id !== materialId ? item : {
        ...item,
        availableQuantity: movementType === "entrada"
          ? item.availableQuantity + quantity
          : movementType === "ajuste"
            ? quantity
            : Math.max(0, item.availableQuantity - quantity),
      }),
    };
  } else if (workflowId === "create-agenda-event") {
    const eventType = text("eventType") as DemoAgendaEvent["type"];
    const date = text("date");
    const title = text("title");
    if (!date || !title) throw new Error("Agrega el nombre y la fecha de la actividad.");
    next = {
      ...current,
      agendaEvents: [{
        id,
        type: ["seguimiento", "instalacion", "cobranza", "visita", "reunion"].includes(eventType) ? eventType : "seguimiento",
        title,
        date,
        time: text("time"),
        durationMinutes: number("durationMinutes") || undefined,
        detail: text("notes"),
        assignedTo: text("assignedTo"),
        status: "programada",
        customerId: text("customerId") || undefined,
        projectId: text("projectId") || undefined,
        label: "DEMO",
      }, ...current.agendaEvents],
    };
  } else {
    return;
  }

  persistAndNotify({ ...next, revision: current.revision + 1, updatedAt: timestamp });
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
