import type { PwaWorkflowValues } from "./PwaWorkflowRunner";

export type PwaWorkflowProgress = {
  workflowId: string;
  workflowTitle: string;
  slideIndex: number;
  slideCount: number;
  values: PwaWorkflowValues;
  updatedAt: string;
  needsFileReselection: boolean;
};

const keyFor = (scope: string) =>
  `arcoenergy-pwa-workflow-progress-v1:${encodeURIComponent(scope)}`;
const eventName = "arcoenergy-pwa-workflow-progress-updated";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isProgress(value: unknown): value is PwaWorkflowProgress {
  return isRecord(value) &&
    typeof value.workflowId === "string" && value.workflowId.length > 0 &&
    typeof value.workflowTitle === "string" && value.workflowTitle.length > 0 &&
    Number.isInteger(value.slideIndex) && Number(value.slideIndex) >= 0 &&
    Number.isInteger(value.slideCount) && Number(value.slideCount) > 0 &&
    Number(value.slideIndex) < Number(value.slideCount) &&
    isRecord(value.values) &&
    Object.values(value.values).every((item) =>
      item === null || typeof item === "string" || typeof item === "boolean" ||
      (typeof item === "number" && Number.isFinite(item)),
    ) &&
    typeof value.updatedAt === "string" &&
    typeof value.needsFileReselection === "boolean";
}

function sanitizeValues(values: PwaWorkflowValues): {
  values: PwaWorkflowValues;
} {
  const serializable: PwaWorkflowValues = {};
  for (const [fieldId, value] of Object.entries(values)) {
    if (
      value === null || typeof value === "string" ||
      typeof value === "number" || typeof value === "boolean"
    ) serializable[fieldId] = value;
  }
  return { values: serializable };
}

export function getPwaWorkflowProgress(scope = "demo"): PwaWorkflowProgress[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(keyFor(scope)) || "[]");
    return Array.isArray(parsed) ? parsed.filter(isProgress) : [];
  } catch {
    return [];
  }
}

export function savePwaWorkflowProgress(
  workflow: { id: string; title: string; slides: unknown[] },
  slideIndex: number,
  values: PwaWorkflowValues,
  scope = "demo",
  _fileNeedsReselection = false,
): PwaWorkflowProgress[] {
  if (typeof window === "undefined") return [];
  const serialized = sanitizeValues(values);
  const current = getPwaWorkflowProgress(scope).filter((item) => item.workflowId !== workflow.id);
  const next = [
    {
      workflowId: workflow.id,
      workflowTitle: workflow.title,
      slideIndex: Math.max(0, Math.min(slideIndex, Math.max(0, workflow.slides.length - 1))),
      slideCount: workflow.slides.length,
      values: serialized.values,
      updatedAt: new Date().toISOString(),
      needsFileReselection: false,
    },
    ...current,
  ];
  try {
    window.localStorage.setItem(keyFor(scope), JSON.stringify(next));
    window.dispatchEvent(new Event(eventName));
    return next;
  } catch {
    return current;
  }
}

export function removePwaWorkflowProgress(
  workflowId: string,
  scope = "demo",
): PwaWorkflowProgress[] {
  if (typeof window === "undefined") return [];
  const next = getPwaWorkflowProgress(scope).filter((item) => item.workflowId !== workflowId);
  try {
    window.localStorage.setItem(keyFor(scope), JSON.stringify(next));
    window.dispatchEvent(new Event(eventName));
  } catch {
    return getPwaWorkflowProgress(scope);
  }
  return next;
}

export function subscribeToPwaWorkflowProgress(
  scope: string,
  onUpdate: () => void,
): () => void {
  if (typeof window === "undefined") return () => undefined;
  const key = keyFor(scope);
  const onStorage = (event: StorageEvent) => {
    if (event.key === key) onUpdate();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(eventName, onUpdate);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(eventName, onUpdate);
  };
}
