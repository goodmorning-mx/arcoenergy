import obrasManifest from "./pwa-activities/obras.json";
import gastosManifest from "./pwa-activities/gastos.json";
import stockManifest from "./pwa-activities/stock.json";
import ventasManifest from "./pwa-activities/ventas.json";
import cobranzaManifest from "./pwa-activities/cobranza.json";
import clientesManifest from "./pwa-activities/clientes.json";
import proveedoresManifest from "./pwa-activities/proveedores.json";
import agendaManifest from "./pwa-activities/agenda.json";
import {
  isWorkflowDefinition,
  normalizeWorkflowDefinition,
  type WorkflowDefinition,
} from "./pwa-workflows";

export type PwaActivityModuleId =
  | "obras"
  | "ventas"
  | "gastos"
  | "stock"
  | "cobranza"
  | "clientes"
  | "proveedores"
  | "agenda";
export const PWA_ACTIVITY_MODULE_IDS: readonly PwaActivityModuleId[] = [
  "ventas", "obras", "gastos", "stock", "cobranza", "clientes", "proveedores", "agenda",
];

export type PwaActivityManifest = {
  moduleId: PwaActivityModuleId;
  activities: WorkflowDefinition[];
  suggestions: PwaActivitySuggestion[];
};

export type PwaActivitySuggestion = {
  id: string;
  label: string;
  detail: string;
  prompt: string;
  icon: string;
};

export type PwaHomeActivity = WorkflowDefinition & {
  home: NonNullable<WorkflowDefinition["home"]>;
};

export const PWA_GENERATED_ACTIVITIES_KEY = "arcoenergy-pwa-module-activities-v1";
const PWA_ACTIVITIES_UPDATED_EVENT = "arcoenergy-pwa-activities-updated";
const storageKeyFor = (scope: string) =>
  `${PWA_GENERATED_ACTIVITIES_KEY}:${encodeURIComponent(scope)}`;

export function subscribeToPwaActivities(
  onUpdate: () => void,
  scope = "demo",
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const key = storageKeyFor(scope);
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) onUpdate();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(PWA_ACTIVITIES_UPDATED_EVENT, onUpdate);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(PWA_ACTIVITIES_UPDATED_EVENT, onUpdate);
  };
}

const manifests: unknown[] = [
  obrasManifest,
  ventasManifest,
  gastosManifest,
  stockManifest,
  cobranzaManifest,
  clientesManifest,
  proveedoresManifest,
  agendaManifest,
];
const modules = new Map<PwaActivityModuleId, PwaActivityManifest>();
const workflows = new Map<string, WorkflowDefinition>();

for (const candidate of manifests) {
  if (!isRecord(candidate) || !isModuleId(candidate.moduleId)) {
    throw new Error("Invalid PWA activity manifest: unknown moduleId.");
  }
  if (!Array.isArray(candidate.activities)) {
    throw new Error(`PWA activity module '${candidate.moduleId}' has no activity list.`);
  }
  if (candidate.suggestions !== undefined &&
    (!Array.isArray(candidate.suggestions) || !candidate.suggestions.every(isActivitySuggestion))) {
    throw new Error(`PWA activity module '${candidate.moduleId}' has invalid suggestions.`);
  }
  if (candidate.activities.length === 0 && (!Array.isArray(candidate.suggestions) || candidate.suggestions.length === 0)) {
    throw new Error(`PWA activity module '${candidate.moduleId}' is empty.`);
  }
  if (modules.has(candidate.moduleId)) {
    throw new Error(`Duplicate PWA activity module '${candidate.moduleId}'.`);
  }

  const activities: WorkflowDefinition[] = [];
  for (const activity of candidate.activities) {
    if (!isWorkflowDefinition(activity)) {
      throw new Error(`Invalid activity definition in module '${candidate.moduleId}'.`);
    }
    if (workflows.has(activity.id)) {
      throw new Error(`Duplicate PWA activity id '${activity.id}'.`);
    }
    activities.push(activity);
    workflows.set(activity.id, activity);
  }

  modules.set(candidate.moduleId, {
    moduleId: candidate.moduleId,
    activities,
    suggestions: Array.isArray(candidate.suggestions) ? candidate.suggestions : [],
  });
}

for (const moduleId of PWA_ACTIVITY_MODULE_IDS) {
  if (!modules.has(moduleId)) {
    throw new Error(`PWA activity module '${moduleId}' has no JSON manifest.`);
  }
}

export function getPwaActivityModule(
  moduleId: PwaActivityModuleId,
  scope = "demo",
): PwaActivityManifest {
  const manifest = modules.get(moduleId);
  const persisted = getPersistedPwaActivities(moduleId, scope);
  return {
    moduleId,
    activities: [...(manifest?.activities || []), ...persisted],
    suggestions: manifest?.suggestions || [],
  };
}

export function getPwaHomeSuggestions(): PwaActivitySuggestion[] {
  return [...modules.values()].flatMap((manifest) => manifest.suggestions);
}

export function getPwaWorkflow(workflowId: string, scope = "demo"): WorkflowDefinition {
  const workflow = workflows.get(workflowId) ||
    getAllPersistedPwaActivities(scope).find((activity) => activity.id === workflowId);
  if (!workflow) throw new Error(`PWA workflow '${workflowId}' is not registered.`);
  return workflow;
}

export function getPwaHomeActivities(scope = "demo"): PwaHomeActivity[] {
  return [...workflows.values(), ...getAllPersistedPwaActivities(scope)].flatMap((workflow) =>
    workflow.home ? [{ ...workflow, home: workflow.home }] : [],
  );
}

export function getPersistedPwaActivities(
  moduleId: PwaActivityModuleId,
  scope = "demo",
): WorkflowDefinition[] {
  return readPersistedActivities(scope)[moduleId] || [];
}

export function syncPwaModuleActivities(
  moduleId: PwaActivityModuleId,
  remoteActivities: unknown,
  scope = "demo",
): void {
  const normalizedRemote = Array.isArray(remoteActivities)
    ? remoteActivities.map(normalizeWorkflowDefinition)
    : [];
  if (!Array.isArray(remoteActivities) || normalizedRemote.some((activity) => activity === null)) {
    throw new Error("El catálogo remoto contiene una definición inválida.");
  }
  const stored = readPersistedActivities(scope);
  const remote = normalizedRemote as WorkflowDefinition[];
  const remoteIds = new Set(remote.map((activity) => activity.id));
  const merged = [
    ...remote,
    ...(stored[moduleId] || []).filter((activity) => !remoteIds.has(activity.id)),
  ];
  const usedIds = new Set([...workflows.keys()]);
  for (const activity of merged) {
    if (usedIds.has(activity.id)) {
      throw new Error(`El catálogo contiene un identificador duplicado: '${activity.id}'.`);
    }
    usedIds.add(activity.id);
  }
  stored[moduleId] = merged;
  try {
    window.localStorage.setItem(storageKeyFor(scope), JSON.stringify(stored));
    window.dispatchEvent(new Event(PWA_ACTIVITIES_UPDATED_EVENT));
  } catch {
    throw new Error("No se pudo actualizar el catálogo local de actividades.");
  }
}

export function savePwaWorkflowToModule(
  moduleId: PwaActivityModuleId,
  workflow: WorkflowDefinition,
  scope = "demo",
): void {
  const normalizedWorkflow = normalizeWorkflowDefinition(workflow);
  if (!normalizedWorkflow?.home) {
    throw new Error("GM Agent returned an activity without valid Home metadata.");
  }
  if (workflows.has(normalizedWorkflow.id) || getAllPersistedPwaActivities(scope).some((item) => item.id === normalizedWorkflow.id)) {
    throw new Error(`Ya existe una actividad con el identificador '${normalizedWorkflow.id}'.`);
  }

  const stored = readPersistedActivities(scope);
  stored[moduleId] = [...(stored[moduleId] || []), normalizedWorkflow];
  try {
    window.localStorage.setItem(storageKeyFor(scope), JSON.stringify(stored));
    window.dispatchEvent(new Event(PWA_ACTIVITIES_UPDATED_EVENT));
  } catch {
    throw new Error("No se pudo guardar la actividad en este dispositivo.");
  }
}

function getAllPersistedPwaActivities(scope: string): WorkflowDefinition[] {
  return Object.values(readPersistedActivities(scope)).flat();
}

function readPersistedActivities(scope = "demo"): Partial<Record<PwaActivityModuleId, WorkflowDefinition[]>> {
  if (typeof window === "undefined") return {};
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(storageKeyFor(scope)) || "{}");
    if (!isRecord(value)) return {};
    const result: Partial<Record<PwaActivityModuleId, WorkflowDefinition[]>> = {};
    for (const [moduleId, activities] of Object.entries(value)) {
      if (!isModuleId(moduleId) || !Array.isArray(activities)) continue;
      const valid = activities
        .map(normalizeWorkflowDefinition)
        .filter((activity): activity is WorkflowDefinition => Boolean(activity?.home));
      result[moduleId] = valid;
    }
    return result;
  } catch {
    return {};
  }
}

function isModuleId(value: unknown): value is PwaActivityModuleId {
  return (
    value === "obras" ||
    value === "ventas" ||
    value === "gastos" ||
    value === "stock" ||
    value === "cobranza" ||
    value === "clientes" ||
    value === "proveedores" ||
    value === "agenda"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isActivitySuggestion(value: unknown): value is PwaActivitySuggestion {
  return isRecord(value) &&
    typeof value.id === "string" && value.id.trim().length > 0 &&
    typeof value.label === "string" && value.label.trim().length > 0 &&
    typeof value.detail === "string" && value.detail.trim().length > 0 &&
    typeof value.prompt === "string" && value.prompt.trim().length > 0 &&
    typeof value.icon === "string" && value.icon.trim().length > 0;
}
