/** Data contract for agent-defined, slide-based PWA activities. */

export type WorkflowFieldBase = {
  id: string;
  label: string;
  help?: string;
  required?: boolean;
};

export type WorkflowFieldDefinition =
  | (WorkflowFieldBase & { type: "text" | "textarea" | "date" })
  | (WorkflowFieldBase & {
      type: "number";
      min?: number;
      max?: number;
      step?: number;
    })
  | (WorkflowFieldBase & {
      type: "select";
      options?: Array<{ value: string; label: string }>;
    })
  | (WorkflowFieldBase & { type: "checkbox" });

export type WorkflowTaskDefinition = {
  id: string;
  title: string;
  description?: string;
  fieldIds: string[];
};

export type WorkflowSlideDefinition = {
  id: string;
  type: "input" | "review";
  title: string;
  prompt: string;
  fields: WorkflowFieldDefinition[];
  tasks: WorkflowTaskDefinition[];
};

export type WorkflowOutputDefinition = {
  kind: "quote" | "document" | "activity";
  title: string;
  templateId?: string;
  /** Maps output property names to captured field IDs or derived expressions. */
  fields: Record<string, string>;
};

export type WorkflowDefinition = {
  id: string;
  title: string;
  home?: {
    label: string;
    summary: string;
    icon: string;
  };
  version: number;
  slides: WorkflowSlideDefinition[];
  output: WorkflowOutputDefinition;
};

/** Resolve the small, named set of derived values supported by workflow outputs. */
export function resolveWorkflowOutputValue(
  source: string,
  values: Record<string, unknown>,
  outputFields?: Record<string, string>,
): unknown {
  if (source === "derived:quoteTotal") {
    const panelCount = Number(values[outputFields?.panelCount || "panelCount"]) || 8;
    const inverter = String(values[outputFields?.inverter || "inverter"] || "");
    return panelCount * 5550 + (inverter.includes("8 kW") ? 13500 : 9500) + 12000;
  }
  return source.startsWith("derived:") ? undefined : values[source];
}

const fieldTypes = new Set([
  "text",
  "textarea",
  "date",
  "number",
  "select",
  "checkbox",
]);
const identifierPattern = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

/** Runtime guard for workflow definitions received from an agent or storage. */
export function isWorkflowDefinition(value: unknown): value is WorkflowDefinition {
  if (!isRecord(value)) return false;
  if (
    !hasOnlyKeys(value, ["id", "title", "home", "version", "slides", "output"]) ||
    !isIdentifier(value.id) ||
    !isBoundedString(value.title, 1, 120) ||
    !isRecord(value.home) ||
    !hasOnlyKeys(value.home, ["label", "summary", "icon"]) ||
    !isBoundedString(value.home.label, 1, 80) ||
    !isBoundedString(value.home.summary, 1, 180) ||
    !isBoundedString(value.home.icon, 1, 8) ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    !Array.isArray(value.slides) ||
    value.slides.length === 0 ||
    value.slides.length > 12 ||
    !isRecord(value.output) ||
    !hasOnlyKeys(value.output, ["kind", "title", "templateId", "fields"]) ||
    !["quote", "document", "activity"].includes(String(value.output.kind)) ||
    !isBoundedString(value.output.title, 1, 120) ||
    (value.output.templateId !== undefined &&
      (typeof value.output.templateId !== "string" ||
        !/^[A-Za-z0-9_-]{1,80}$/.test(value.output.templateId))) ||
    !isRecord(value.output.fields) ||
    Object.keys(value.output.fields).length < 1 ||
    Object.keys(value.output.fields).length > 30 ||
    !Object.values(value.output.fields).every((source) => typeof source === "string")
  ) {
    return false;
  }

  const slideIds = new Set<string>();
  const fieldIds = new Set<string>();
  const fieldTypesById = new Map<string, WorkflowFieldDefinition["type"]>();
  let totalFieldCount = 0;
  let reviewCount = 0;
  for (const [slideIndex, slide] of value.slides.entries()) {
    if (
      !isRecord(slide) ||
      !hasOnlyKeys(slide, ["id", "type", "title", "prompt", "fields", "tasks"]) ||
      !isIdentifier(slide.id) ||
      !["input", "review"].includes(String(slide.type)) ||
      slideIds.has(slide.id) ||
      !isBoundedString(slide.title, 1, 120) ||
      !isBoundedString(slide.prompt, 1, 500) ||
      !Array.isArray(slide.fields) ||
      slide.fields.length > 1 ||
      !Array.isArray(slide.tasks) ||
      slide.tasks.length !== 1
    ) {
      return false;
    }
    slideIds.add(slide.id);

    if (
      (slide.type === "input" && slide.fields.length !== 1) ||
      (slide.type === "review" && (slide.fields.length !== 0 || slideIndex !== value.slides.length - 1))
    ) return false;
    if (slide.type === "review") reviewCount += 1;

    const currentFieldIds = new Set<string>();
    for (const field of slide.fields) {
      if (
        !isRecord(field) ||
        !hasOnlyKeys(field, ["id", "type", "label", "help", "required", "min", "max", "step", "options"]) ||
        !isIdentifier(field.id) ||
        fieldIds.has(field.id) ||
        !isBoundedString(field.label, 1, 120) ||
        typeof field.type !== "string" ||
        !fieldTypes.has(field.type) ||
        (field.help !== undefined && !isBoundedString(field.help, 0, 300)) ||
        (field.required !== undefined && typeof field.required !== "boolean")
      ) {
        return false;
      }
      if (field.type === "number") {
        if ([field.min, field.max, field.step].some((bound) => bound !== undefined && (typeof bound !== "number" || !Number.isFinite(bound)))) return false;
        if (typeof field.min === "number" && typeof field.max === "number" && field.min > field.max) return false;
        if (typeof field.step === "number" && field.step <= 0) return false;
      } else if (field.min !== undefined || field.max !== undefined || field.step !== undefined) return false;
      if (field.type === "select") {
        if (field.options !== undefined && (!Array.isArray(field.options) || field.options.length > 30 || !field.options.every((option) =>
          isRecord(option) && hasOnlyKeys(option, ["value", "label"]) &&
          isBoundedString(option.value, 1, 120) && isBoundedString(option.label, 1, 160),
        ))) return false;
      } else if (field.options !== undefined && (!Array.isArray(field.options) || field.options.length > 0)) return false;
      fieldIds.add(field.id);
      fieldTypesById.set(field.id, field.type as WorkflowFieldDefinition["type"]);
      currentFieldIds.add(field.id);
    }
    totalFieldCount += slide.fields.length;

    const taskIds = new Set<string>();
    for (const task of slide.tasks) {
      if (
        !isRecord(task) ||
        !hasOnlyKeys(task, ["id", "title", "description", "fieldIds"]) ||
        !isIdentifier(task.id) ||
        taskIds.has(task.id) ||
        !isBoundedString(task.title, 1, 120) ||
        (task.description !== undefined && !isBoundedString(task.description, 0, 300)) ||
        !Array.isArray(task.fieldIds) ||
        task.fieldIds.length > 30 ||
        !task.fieldIds.every((fieldId) => typeof fieldId === "string" && currentFieldIds.has(fieldId))
      ) return false;
      taskIds.add(task.id);
    }
    const taskFieldIds = slide.tasks[0].fieldIds;
    if (
      (slide.type === "input" && (taskFieldIds.length !== 1 || taskFieldIds[0] !== slide.fields[0].id)) ||
      (slide.type === "review" && taskFieldIds.length !== 0)
    ) return false;
  }
  if (totalFieldCount > 80 || reviewCount !== 1) return false;

  const outputMappingsValid = Object.entries(value.output.fields).every(([key, source]) =>
    fieldIds.has(source as string) ||
    (value.output.kind === "quote" && key === "total" && source === "derived:quoteTotal"),
  );
  if (!outputMappingsValid || ![...fieldIds].every((fieldId) => Object.values(value.output.fields as Record<string, string>).includes(fieldId))) return false;
  if (value.output.kind === "quote") {
    const mappings = value.output.fields as Record<string, string>;
    const requiredKeys = ["customerId", "panelCount", "inverter", "paymentMethod", "total"];
    if (
      Object.keys(mappings).length !== requiredKeys.length ||
      !requiredKeys.every((key) => typeof mappings[key] === "string") ||
      mappings.total !== "derived:quoteTotal" ||
      fieldTypesById.get(mappings.customerId) !== "select" ||
      fieldTypesById.get(mappings.panelCount) !== "number" ||
      !["select", "text"].includes(fieldTypesById.get(mappings.inverter) || "") ||
      !["select", "text"].includes(fieldTypesById.get(mappings.paymentMethod) || "")
    ) return false;
  }
  return true;
}

/** Upgrade previously saved multi-field workflow drafts without dropping their output data. */
export function normalizeWorkflowDefinition(value: unknown): WorkflowDefinition | null {
  if (isWorkflowDefinition(value)) return value;
  if (!isRecord(value) || !Array.isArray(value.slides) || !isRecord(value.output)) return null;

  const slides: WorkflowSlideDefinition[] = [];
  let reviewPrompt = "Revisa el resultado preparado y corrige cualquier dato antes de confirmarlo.";
  for (const sourceSlide of value.slides) {
    if (!isRecord(sourceSlide) || !Array.isArray(sourceSlide.fields)) return null;
    if (sourceSlide.fields.length === 0) {
      if (typeof sourceSlide.prompt === "string" && (sourceSlide.type === "review" || /revisi[oó]n|review/i.test(String(sourceSlide.title || "")))) {
        reviewPrompt = sourceSlide.prompt;
      }
      continue;
    }
    for (const field of sourceSlide.fields) {
      if (!isRecord(field) || typeof field.id !== "string" || typeof field.label !== "string") return null;
      const step = slides.length + 1;
      const taskDescription = Array.isArray(sourceSlide.tasks)
        ? sourceSlide.tasks.find((task) => isRecord(task) && Array.isArray(task.fieldIds) && task.fieldIds.includes(field.id))?.description
        : undefined;
      const instruction = typeof field.help === "string" && field.help.trim()
        ? field.help
        : typeof taskDescription === "string" && taskDescription.trim()
          ? taskDescription
          : typeof sourceSlide.prompt === "string" && sourceSlide.prompt.trim()
            ? sourceSlide.prompt
            : `Completa ${field.label.toLocaleLowerCase()}.`;
      slides.push({
        id: `step-${step}`,
        type: "input",
        title: field.label,
        prompt: instruction,
        fields: [field as unknown as WorkflowFieldDefinition],
        tasks: [{ id: `task-${step}`, title: field.label, fieldIds: [field.id] }],
      });
    }
  }
  if (slides.length === 0) return null;

  const outputFields = { ...(isRecord(value.output.fields) ? value.output.fields as Record<string, string> : {}) };
  if (value.output.kind !== "quote") {
    for (const slide of slides) {
      const field = slide.fields[0];
      if (Object.values(outputFields).includes(field.id)) continue;
      const key = outputFields[field.id] === undefined ? field.id : `captured_${field.id}`;
      outputFields[key] = field.id;
    }
  }

  const normalized = {
    ...value,
    slides: [...slides, {
      id: "review",
      type: "review" as const,
      title: "Revisión",
      prompt: reviewPrompt,
      fields: [],
      tasks: [{ id: "review-result", title: "Revisar resultado", fieldIds: [] }],
    }],
    output: { ...value.output, fields: outputFields },
  };
  return isWorkflowDefinition(normalized) ? normalized : null;
}

function isRecord(value: unknown): value is Record<string, any> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isBoundedString(value: unknown, min: number, max: number): value is string {
  return typeof value === "string" && value.length >= min && value.length <= max;
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && identifierPattern.test(value);
}
