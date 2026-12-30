import type { AuthValue } from "./persistent-auth";
import {
  savePwaWorkflowToModule,
  type PwaActivityModuleId,
} from "./pwa-activity-catalog";
import { isWorkflowDefinition, normalizeWorkflowDefinition, type WorkflowDefinition } from "./pwa-workflows";

export type SavedPwaAgentWorkflow = {
  activity: WorkflowDefinition;
  shared: true;
  localCatalogUpdated: boolean;
};

/** Ask GM Agent for a workflow definition without saving or executing it. */
export async function draftPwaAgentWorkflow(
  auth: AuthValue,
  moduleId: PwaActivityModuleId,
  prompt: string,
): Promise<WorkflowDefinition> {
  if (!auth.accessToken) throw new Error("Inicia sesión para diseñar una actividad.");
  if (!prompt.trim()) throw new Error("Describe el proceso que quieres convertir en actividad.");

  const response = await fetch("/api/v1/agent/workflows/draft", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${auth.accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ moduleId, prompt: prompt.trim() }),
  });
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(readError(payload, "GM Agent no pudo diseñar la actividad."));
  }

  const envelope = isRecord(payload) ? payload : null;
  const draft = normalizeWorkflowDefinition(envelope?.activity);
  if (
    envelope?.moduleId !== moduleId ||
    !isWorkflowDefinition(draft) ||
    draft.output.kind === "quote" ||
    !draft.home
  ) {
    throw new Error(
      "GM Agent devolvió una actividad incompleta o no compatible. Revisa el proceso e inténtalo otra vez.",
    );
  }

  const suffix = globalThis.crypto?.randomUUID?.().slice(0, 8) || Date.now().toString(36);
  const prefix = `${moduleId}-`;
  const maximumBaseLength = 64 - prefix.length - suffix.length - 1;
  return {
    ...draft,
    id: `${prefix}${draft.id.slice(0, maximumBaseLength)}-${suffix}`,
  };
}

/** Persist a reviewed workflow to the organization, then mirror it to this device. */
export async function savePwaAgentWorkflow(
  auth: AuthValue,
  moduleId: PwaActivityModuleId,
  activity: WorkflowDefinition,
): Promise<SavedPwaAgentWorkflow> {
  if (!auth.accessToken) throw new Error("Inicia sesión para guardar la actividad.");
  if (!auth.identity?.organization_id) {
    throw new Error("No se pudo identificar la organización. La actividad no se guardó.");
  }
  const normalizedActivity = normalizeWorkflowDefinition(activity);
  if (!normalizedActivity || normalizedActivity.output.kind === "quote" || !normalizedActivity.home) {
    throw new Error("La actividad ya no cumple el contrato permitido y no se guardó.");
  }

  let response: Response;
  try {
    response = await fetch("/api/v1/agent/workflows", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ moduleId, activity: normalizedActivity }),
      signal: AbortSignal.timeout(8000),
    });
  } catch {
    throw new Error("No se recibió confirmación del catálogo. El resultado es incierto; revisa el módulo antes de volver a intentarlo.");
  }

  const payload: unknown = await response.json().catch(() => null);
  if (response.status === 409) {
    throw new Error("Ya existe una actividad con ese identificador en el módulo. Vuelve a generar la propuesta para obtener otro identificador.");
  }
  if (!response.ok) {
    throw new Error(readError(payload, `El catálogo rechazó el guardado (HTTP ${response.status}). La actividad no se guardó.`));
  }

  const envelope = isRecord(payload) ? payload : null;
  const saved = normalizeWorkflowDefinition(envelope?.activity);
  if (
    envelope?.moduleId !== moduleId ||
    !isWorkflowDefinition(saved) ||
    saved.id !== activity.id
  ) {
    throw new Error("El catálogo respondió con datos inesperados. No se pudo confirmar el guardado.");
  }

  let localCatalogUpdated = true;
  try {
    savePwaWorkflowToModule(
      moduleId,
      saved,
      auth.identity.organization_id,
    );
  } catch {
    // The organization save is already confirmed. Report this separately so the
    // caller can still open the returned workflow and explain the local mirror.
    localCatalogUpdated = false;
  }

  return { activity: saved, shared: true, localCatalogUpdated };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readError(value: unknown, fallback: string): string {
  return isRecord(value) && typeof value.detail === "string" ? value.detail : fallback;
}
