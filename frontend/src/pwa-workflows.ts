/** Data contract for agent-defined, slide-based PWA activities. */

export type WorkflowFieldBase = {
  id: string;
  label: string;
  help?: string;
  required?: boolean;
  visibleWhen?: { fieldId: string; equals: string };
};

export type WorkflowFieldDefinition =
  | (WorkflowFieldBase & { type: "text" | "email" | "phone" | "textarea" | "date" })
  | (WorkflowFieldBase & { type: "attachment" | "image"; accept?: string })
  | (WorkflowFieldBase & {
      type: "number" | "currency" | "range";
      min?: number;
      max?: number;
      step?: number;
      currency?: string;
    })
  | (WorkflowFieldBase & {
      type: "select" | "choice";
      display?: "cards" | "segmented";
      options?: Array<{ value: string; label: string; description?: string; icon?: string }>;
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
  subworkflow?: {
    workflowId: string;
    prompt: string;
    label: string;
  };
};

export type WorkflowOutputDefinition = {
  kind: "quote" | "document" | "activity";
  title: string;
  templateId?: string;
  /** Maps output property names to captured field IDs or derived expressions. */
  fields: Record<string, string>;
  /** Optional list of output keys to include in review and completion screens. */
  reviewFields?: string[];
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
  "email",
  "phone",
  "textarea",
  "date",
  "attachment",
  "image",
  "number",
  "currency",
  "range",
  "select",
  "choice",
  "checkbox",
]);
const identifierPattern = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;

function hasOnlyKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).every((key) => keys.includes(key));
}

function isWorkflowHome(value: unknown): boolean {
  return isRecord(value) &&
    hasOnlyKeys(value, ["label", "summary", "icon"]) &&
    isBoundedString(value.label, 1, 80) &&
    isBoundedString(value.summary, 1, 180) &&
    isBoundedString(value.icon, 1, 8);
}

/** Runtime guard for workflow definitions received from an agent or storage. */
export function isWorkflowDefinition(value: unknown): value is WorkflowDefinition {
  if (!isRecord(value)) return false;
  if (
    !hasOnlyKeys(value, ["id", "title", "home", "version", "slides", "output"]) ||
    !isIdentifier(value.id) ||
    !isBoundedString(value.title, 1, 120) ||
    (value.home !== undefined && !isWorkflowHome(value.home)) ||
    typeof value.version !== "number" ||
    !Number.isInteger(value.version) ||
    value.version < 1 ||
    !Array.isArray(value.slides) ||
    value.slides.length === 0 ||
    value.slides.length > 12 ||
    !isRecord(value.output) ||
    !hasOnlyKeys(value.output, ["kind", "title", "templateId", "fields", "reviewFields"]) ||
    !["quote", "document", "activity"].includes(String(value.output.kind)) ||
    !isBoundedString(value.output.title, 1, 120) ||
    (value.output.templateId !== undefined &&
      (typeof value.output.templateId !== "string" ||
        !/^[A-Za-z0-9_-]{1,80}$/.test(value.output.templateId))) ||
    !isRecord(value.output.fields) ||
    Object.keys(value.output.fields).length < 1 ||
    Object.keys(value.output.fields).length > 30 ||
    !Object.values(value.output.fields).every((source) => typeof source === "string")
    || (value.output.reviewFields !== undefined && (
      !Array.isArray(value.output.reviewFields) ||
      value.output.reviewFields.length > 30 ||
      !value.output.reviewFields.every((key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(value.output.fields, key)) ||
      new Set(value.output.reviewFields).size !== value.output.reviewFields.length
    ))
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
      !hasOnlyKeys(slide, ["id", "type", "title", "prompt", "fields", "tasks", "subworkflow"]) ||
      !isIdentifier(slide.id) ||
      !["input", "review"].includes(String(slide.type)) ||
      slideIds.has(slide.id) ||
      !isBoundedString(slide.title, 1, 120) ||
      !isBoundedString(slide.prompt, 1, 500) ||
      !Array.isArray(slide.fields) ||
      slide.fields.length > 8 ||
      !Array.isArray(slide.tasks) ||
      slide.tasks.length !== 1 ||
      (slide.subworkflow !== undefined && (
        !isRecord(slide.subworkflow) ||
        !hasOnlyKeys(slide.subworkflow, ["workflowId", "prompt", "label"]) ||
        !isIdentifier(slide.subworkflow.workflowId) ||
        !isBoundedString(slide.subworkflow.prompt, 1, 120) ||
        !isBoundedString(slide.subworkflow.label, 1, 80) ||
        slide.type !== "input"
      ))
    ) {
      return false;
    }
    slideIds.add(slide.id);

    if (
      (slide.type === "input" && (slide.fields.length < 1 || slide.fields.length > 8)) ||
      (slide.type === "review" && (slide.fields.length !== 0 || slideIndex !== value.slides.length - 1))
    ) return false;
    if (slide.type === "review") reviewCount += 1;

    const currentFieldIds = new Set<string>();
    for (const field of slide.fields) {
      if (
        !isRecord(field) ||
        !hasOnlyKeys(field, ["id", "type", "label", "help", "required", "visibleWhen", "min", "max", "step", "currency", "display", "options", "accept"]) ||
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
      if (field.visibleWhen !== undefined && (
        !isRecord(field.visibleWhen) ||
        !hasOnlyKeys(field.visibleWhen, ["fieldId", "equals"]) ||
        !isIdentifier(field.visibleWhen.fieldId) ||
        !isBoundedString(field.visibleWhen.equals, 1, 120)
      )) return false;
      if (["number", "currency", "range"].includes(field.type)) {
        if ([field.min, field.max, field.step].some((bound) => bound !== undefined && (typeof bound !== "number" || !Number.isFinite(bound)))) return false;
        if (typeof field.min === "number" && typeof field.max === "number" && field.min > field.max) return false;
        if (typeof field.step === "number" && field.step <= 0) return false;
        if (field.type === "currency" && field.currency !== undefined && (typeof field.currency !== "string" || !/^[A-Z]{3}$/.test(field.currency))) return false;
        if (field.type !== "currency" && field.currency !== undefined) return false;
      } else if (field.min !== undefined || field.max !== undefined || field.step !== undefined || field.currency !== undefined) return false;
      if (field.type === "attachment" || field.type === "image") {
        if (field.accept !== undefined && (
          typeof field.accept !== "string" ||
          field.accept.length > 200 ||
          !/^(?:\.[A-Za-z0-9]+|[A-Za-z0-9.+-]+\/(?:\*|[A-Za-z0-9.+-]+))(?:\s*,\s*(?:\.[A-Za-z0-9]+|[A-Za-z0-9.+-]+\/(?:\*|[A-Za-z0-9.+-]+)))*$/.test(field.accept)
        )) return false;
      } else if (field.accept !== undefined) return false;
      if (field.type === "select" || field.type === "choice") {
        if (field.options !== undefined && (!Array.isArray(field.options) || field.options.length > 30 || !field.options.every((option) =>
          isRecord(option) && hasOnlyKeys(option, ["value", "label", "description", "icon"]) &&
          isBoundedString(option.value, 1, 120) && isBoundedString(option.label, 1, 160) &&
          (option.description === undefined || isBoundedString(option.description, 0, 240)) &&
          (option.icon === undefined || isBoundedString(option.icon, 1, 12)),
        ))) return false;
        if (field.display !== undefined && (field.type !== "choice" || !["cards", "segmented"].includes(field.display))) return false;
        if (field.type === "choice" && (!Array.isArray(field.options) || field.options.length < 2)) return false;
      } else if (field.options !== undefined || field.display !== undefined) return false;
      if (field.type === "range" && (typeof field.min !== "number" || typeof field.max !== "number" || field.min === field.max)) return false;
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
      (slide.type === "input" && (taskFieldIds.length !== slide.fields.length || !slide.fields.every((field) => taskFieldIds.includes(field.id)))) ||
      (slide.type === "review" && taskFieldIds.length !== 0)
    ) return false;
  }
  if (totalFieldCount > 80 || reviewCount !== 1) return false;
  for (const slide of value.slides as WorkflowSlideDefinition[]) {
    for (const field of slide.fields) {
      if (field.visibleWhen && (
        !fieldIds.has(field.visibleWhen.fieldId) ||
        field.visibleWhen.fieldId === field.id ||
        !["select", "choice"].includes(fieldTypesById.get(field.visibleWhen.fieldId) || "")
      )) return false;
    }
  }

  const outputMappingsValid = Object.entries(value.output.fields).every(([key, source]) =>
    fieldIds.has(source as string) ||
    (value.output.kind === "quote" && key === "total" && source === "derived:quoteTotal"),
  );
  const conditionalControllerIds = new Set(
    (value.slides as WorkflowSlideDefinition[]).flatMap((slide) => slide.fields.flatMap((field) => field.visibleWhen ? [field.visibleWhen.fieldId] : [])),
  );
  if (!outputMappingsValid || ![...fieldIds].filter((fieldId) => !conditionalControllerIds.has(fieldId)).every((fieldId) => Object.values(value.output.fields as Record<string, string>).includes(fieldId))) return false;
  if (value.output.kind === "quote") {
    const mappings = value.output.fields as Record<string, string>;
    const requiredKeys = ["customerId", "panelCount", "inverter", "paymentMethod", "total"];
    if (
      Object.keys(mappings).length !== requiredKeys.length ||
      !requiredKeys.every((key) => typeof mappings[key] === "string") ||
      mappings.total !== "derived:quoteTotal" ||
      fieldTypesById.get(mappings.customerId) !== "select" ||
      !["number", "range"].includes(fieldTypesById.get(mappings.panelCount) || "") ||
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
