import { useEffect, useMemo, useState } from "react";
import {
  resolveWorkflowOutputValue,
  type WorkflowDefinition,
  type WorkflowFieldDefinition,
} from "./pwa-workflows";
import "./pwa-workflow-runner.css";

export type PwaWorkflowValues = Record<string, string | number | boolean | null>;
export type PwaWorkflowOption = { value: string; label: string; description?: string; icon?: string };

type Props = {
  workflow: WorkflowDefinition;
  onClose: () => void;
  onComplete: (values: PwaWorkflowValues) => void | Promise<void>;
  initialValues?: PwaWorkflowValues;
  initialSlideIndex?: number;
  needsFileReselection?: boolean;
  onProgressChange?: (slideIndex: number, values: PwaWorkflowValues, needsFileReselection: boolean) => void;
  fieldOptions?: Record<string, PwaWorkflowOption[]>;
  formatOutputValue?: (key: string, value: unknown, values: PwaWorkflowValues) => string;
  onStartSubworkflow?: (workflowId: string, slideIndex: number, values: PwaWorkflowValues) => void;
  isSubprocess?: boolean;
};

const emptyValue = (field: WorkflowFieldDefinition) =>
  field.type === "checkbox" ? false : field.type === "range" ? field.min ?? 0 : "";

const fileAccept = (field: WorkflowFieldDefinition) => {
  if (field.type !== "attachment" && field.type !== "image") return undefined;
  return field.accept || (field.type === "image" ? "image/*" : ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,image/*");
};

const fileMetadataLabel = (value: unknown) => {
  if (typeof value !== "string" || !value) return "";
  try {
    const metadata = JSON.parse(value) as { name?: unknown; type?: unknown; size?: unknown };
    if (typeof metadata.name !== "string") return value;
    const details = [metadata.type, typeof metadata.size === "number" ? `${Math.max(1, Math.round(metadata.size / 1024))} KB` : undefined]
      .filter((part): part is string => typeof part === "string" && part.length > 0);
    return details.length ? `${metadata.name} · ${details.join(" · ")}` : metadata.name;
  } catch {
    return value;
  }
};

const displayValue = (value: unknown) => {
  if (typeof value === "boolean") return value ? "Sí" : "No";
  if (value === null || value === undefined || value === "") return "Sin completar";
  return String(value);
};

export default function PwaWorkflowRunner({
  workflow,
  onClose,
  onComplete,
  initialValues = {},
  initialSlideIndex = 0,
  onProgressChange,
  fieldOptions = {},
  formatOutputValue = (_key, value) => displayValue(value),
  onStartSubworkflow,
  isSubprocess = false,
}: Props) {
  const [slideIndex, setSlideIndex] = useState(() =>
    Math.max(0, Math.min(initialSlideIndex, workflow.slides.length - 1)),
  );
  const [values, setValues] = useState<PwaWorkflowValues>(() => {
    const defaults: PwaWorkflowValues = {};
    for (const slide of workflow.slides) {
      for (const field of slide.fields) defaults[field.id] = emptyValue(field);
    }
    return { ...defaults, ...initialValues };
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [finished, setFinished] = useState(false);
  const [focusedCurrency, setFocusedCurrency] = useState<string | null>(null);
  const [slideDirection, setSlideDirection] = useState<"next" | "previous" | null>(null);
  const slide = workflow.slides[slideIndex];
  const fieldById = useMemo(
    () => new Map(workflow.slides.flatMap((item) => item.fields.map((field) => [field.id, field] as const))),
    [workflow],
  );

  useEffect(() => {
    if (!finished) {
      onProgressChange?.(slideIndex, values, false);
    }
  }, [finished, onProgressChange, slideIndex, values]);

  const setFieldValue = (id: string, value: PwaWorkflowValues[string]) => {
    const hiddenFieldIds = workflow.slides.flatMap((item) => item.fields.flatMap((field) =>
      field.visibleWhen?.fieldId === id && field.visibleWhen.equals !== value ? [field.id] : [],
    ));
    setValues((current) => ({
      ...current,
      [id]: value,
      ...Object.fromEntries(hiddenFieldIds.map((fieldId) => {
        const field = fieldById.get(fieldId);
        return [fieldId, field ? emptyValue(field) : ""];
      })),
    }));
    setErrors((current) => {
      const next = { ...current };
      delete next[id];
      hiddenFieldIds.forEach((fieldId) => delete next[fieldId]);
      return next;
    });
    setNotice("");
  };

  const isFieldVisible = (field: WorkflowFieldDefinition) =>
    !field.visibleWhen || values[field.visibleWhen.fieldId] === field.visibleWhen.equals;

  const validateSlide = () => {
    const nextErrors: Record<string, string> = {};
    for (const field of slide.fields.filter(isFieldVisible)) {
      const value = values[field.id];
      const blank = value === null || value === undefined || value === "";
      if (field.required && (blank || (field.type === "checkbox" && value !== true))) {
        nextErrors[field.id] = field.type === "checkbox" ? "Confirma este punto para continuar." : "Completa este dato para continuar.";
        continue;
      }
      if ((field.type === "number" || field.type === "currency" || field.type === "range") && !blank) {
        const numericValue = Number(value);
        if (!Number.isFinite(numericValue)) nextErrors[field.id] = "Escribe un importe válido.";
        if (field.min !== undefined && numericValue < field.min) nextErrors[field.id] = `El mínimo es ${field.min}.`;
        if (field.max !== undefined && numericValue > field.max) nextErrors[field.id] = `El máximo es ${field.max}.`;
      }
      if (field.type === "email" && !blank && (typeof value !== "string" || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()))) {
        nextErrors[field.id] = "Escribe un correo válido.";
      }
      if (field.type === "phone" && !blank && (typeof value !== "string" || (value.match(/\d/g) || []).length < 7 || !/^[+\d().\s-]+$/.test(value.trim()))) {
        nextErrors[field.id] = "Escribe un teléfono válido con al menos 7 dígitos.";
      }
    }
    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const complete = async () => {
    if (!validateSlide()) {
      setNotice("Revisa los datos marcados antes de confirmar.");
      return;
    }
    setSaving(true);
    setNotice("");
    try {
      await onComplete(values);
      setFinished(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "No se pudo guardar. Puedes revisar los datos e intentar de nuevo.");
    } finally {
      setSaving(false);
    }
  };

  const renderField = (field: WorkflowFieldDefinition) => {
    const value = values[field.id];
    const error = errors[field.id];
    const common = {
      id: `${workflow.id}-${field.id}`,
      "aria-invalid": Boolean(error),
      "aria-describedby": error ? `${workflow.id}-${field.id}-error` : undefined,
    };
    let control;
    if (field.type === "select") {
      const dynamicOptions = fieldOptions[field.id] || [];
      const options = [
        ...dynamicOptions,
        ...(field.options || []).filter((option) => !dynamicOptions.some((dynamic) => dynamic.value === option.value)),
      ];
      control = <select {...common} value={typeof value === "string" ? value : ""} onChange={(event) => setFieldValue(field.id, event.target.value)}>
        <option value="">Seleccionar…</option>
        {options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
      </select>;
    } else if (field.type === "choice") {
      const options = field.options || [];
      control = <div className={`pwa-workflow-choice${field.display === "cards" ? " is-cards" : ""}`} role="radiogroup" aria-label={field.label} aria-describedby={common["aria-describedby"]}>
        {options.map((option) => <button type="button" role="radio" aria-checked={value === option.value} className={value === option.value ? "is-selected" : ""} key={option.value} onClick={() => setFieldValue(field.id, option.value)}>
          <span className="pwa-workflow-choice-heading"><span className="pwa-workflow-choice-icon" aria-hidden="true">{option.icon || (value === option.value ? "✓" : "○")}</span><strong>{option.label}</strong></span>
          {option.description && <small>{option.description}</small>}
        </button>)}
      </div>;
    } else if (field.type === "checkbox") {
      control = <span className="pwa-workflow-checkbox-row"><input {...common} type="checkbox" checked={value === true} onChange={(event) => setFieldValue(field.id, event.target.checked)} /><span>{field.help || "Marcar cuando esté listo"}</span></span>;
    } else if (field.type === "textarea") {
      control = <textarea {...common} placeholder={field.label} value={typeof value === "string" ? value : ""} onChange={(event) => setFieldValue(field.id, event.target.value)} rows={4} />;
    } else if (field.type === "currency") {
      const currency = field.currency || "MXN";
      const numberValue = Number(value);
      const display = value === "" || value === null || value === undefined
        ? ""
        : focusedCurrency === field.id
          ? String(value)
          : new Intl.NumberFormat("es-MX", { style: "currency", currency, maximumFractionDigits: 2 }).format(numberValue);
      control = <span className="pwa-workflow-currency-wrap"><input {...common} type="text" inputMode="decimal" placeholder="0.00" value={display} onFocus={() => setFocusedCurrency(field.id)} onBlur={() => setFocusedCurrency(null)} min={field.min} max={field.max} step={field.step || "any"} onChange={(event) => {
        const raw = event.target.value.replace(/[^\d.,-]/g, "").replace(/,/g, "");
        setFieldValue(field.id, raw === "" || raw === "-" ? raw : Number(raw));
      }} /><span className="pwa-workflow-currency-code">{currency}</span></span>;
    } else if (field.type === "range") {
      const rangeValue = Number(value || field.min || 0);
      control = <span className="pwa-workflow-range-wrap"><input {...common} className="pwa-workflow-range" type="range" value={rangeValue} min={field.min ?? 0} max={field.max ?? 100} step={field.step ?? 1} onChange={(event) => setFieldValue(field.id, Number(event.target.value))} /><output htmlFor={common.id}>{rangeValue}</output><span className="pwa-workflow-range-ends"><small>{field.min ?? 0}</small><small>{field.max ?? 100}</small></span></span>;
    } else if (field.type === "attachment" || field.type === "image") {
      const metadata = fileMetadataLabel(value);
      control = <span className="pwa-workflow-file-control"><input {...common} type="file" accept={fileAccept(field)} onChange={(event) => {
        const file = event.target.files?.[0];
        if (!file) return;
        // Keep only serializable metadata. File bytes never enter workflow state.
        setFieldValue(field.id, JSON.stringify({ name: file.name, type: file.type, size: file.size, lastModified: file.lastModified }));
      }} /><small className="pwa-workflow-file-metadata" aria-live="polite">{metadata ? `Seleccionado: ${metadata}` : "El archivo se conserva localmente solo como referencia de demo."}</small></span>;
    } else {
      const type = field.type === "number" ? "number" : field.type === "phone" ? "tel" : field.type;
      control = <input {...common} type={type} inputMode={field.type === "phone" ? "tel" : undefined} autoComplete={field.type === "email" ? "email" : field.type === "phone" ? "tel" : undefined} placeholder={field.type === "text" || field.type === "number" ? field.label : undefined} value={typeof value === "string" || typeof value === "number" ? value : ""} min={field.type === "number" ? field.min : undefined} max={field.type === "number" ? field.max : undefined} step={field.type === "number" ? field.step : undefined} onChange={(event) => setFieldValue(field.id, field.type === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value)} />;
    }
    return <label className={`pwa-workflow-field${error ? " has-error" : ""}`} key={field.id} htmlFor={field.type === "checkbox" || field.type === "choice" ? undefined : common.id}>
      <span className={`pwa-workflow-field-label${field.type === "choice" ? " pwa-workflow-visually-hidden" : ""}`}>{field.label}{field.required && <b aria-hidden="true">*</b>}</span>
      {control}
      {field.help && <small className="pwa-workflow-field-help">{field.help}</small>}
      {error && <small className="pwa-workflow-field-error" id={`${workflow.id}-${field.id}-error`} role="alert">{error}</small>}
    </label>;
  };

  const outputEntries = Object.entries(workflow.output.fields).filter(([key, source]) =>
    (!workflow.output.reviewFields || workflow.output.reviewFields.includes(key)) &&
    (source.startsWith("derived:") || (fieldById.has(source) && isFieldVisible(fieldById.get(source)!))),
  );
  const slideIndexByFieldId = new Map(
    workflow.slides.flatMap((item, index) => item.fields.map((field) => [field.id, index] as const)),
  );

  return <div className="pwa-workflow-backdrop">
    <section className={`pwa-workflow${isSubprocess ? " is-subprocess" : ""}`} role="dialog" aria-modal="true" aria-labelledby={`${workflow.id}-title`}>
      <header className="pwa-workflow-header">
        <button type="button" className="pwa-workflow-close" onClick={onClose} aria-label={finished ? "Volver" : "Cerrar actividad"}>{finished ? "←" : "×"}</button>
        <span aria-hidden="true" />
        <span aria-hidden="true" />
      </header>

      {finished ? <main className="pwa-workflow-content is-finished" aria-live="polite">
        <div className="pwa-workflow-success" aria-hidden="true">✓</div>
        <span className="pwa-workflow-kicker">ACTIVIDAD COMPLETADA</span>
        <h1 id={`${workflow.id}-title`}>Resultado listo</h1>
        <strong className="pwa-workflow-result-title">{workflow.output.title}</strong>
        <p>El resultado quedó preparado para continuar con la actividad.</p>
        <div className="pwa-workflow-result">
          {outputEntries.map(([key, source]) => <div key={key}><span>{fieldById.get(source)?.label || (key === "total" ? "Importe total" : key)}</span><strong>{formatOutputValue(key, resolveWorkflowOutputValue(source, values, workflow.output.fields), values)}</strong></div>)}
        </div>
        <button className="pwa-workflow-primary" type="button" onClick={onClose}>Volver a actividades <span aria-hidden="true">→</span></button>
      </main> : <>
        <main className={`pwa-workflow-content${slide.type === "input" ? " is-input-slide" : ""}${slideDirection ? ` is-entering-${slideDirection}` : ""}`} key={slide.id}>
          <div className="pwa-workflow-screen-heading">
            <h1 id={`${workflow.id}-title`}>{workflow.title}</h1>
            <div className="pwa-workflow-progress" role="progressbar" aria-valuemin={1} aria-valuemax={workflow.slides.length} aria-valuenow={finished ? workflow.slides.length : slideIndex + 1} aria-label={`Paso ${finished ? workflow.slides.length : slideIndex + 1} de ${workflow.slides.length}`}>
              {workflow.slides.map((item, index) => <span key={item.id} className={index <= (finished ? workflow.slides.length - 1 : slideIndex) ? "is-active" : ""} />)}
              <small>Paso {Math.min(slideIndex + 1, workflow.slides.length)} de {workflow.slides.length}</small>
            </div>
          </div>
          {slide.type === "input" ? <h2 className="pwa-workflow-question">{slide.prompt}</h2> : <div className="pwa-workflow-agent"><span aria-hidden="true">✦</span><p>{slide.prompt}</p></div>}
          <section className="pwa-workflow-slide">
            {slide.type === "input" && <div className={`pwa-workflow-fields${slide.fields.length > 1 || slide.subworkflow ? " is-multiple" : ""}`}>{slide.fields.filter(isFieldVisible).map(renderField)}</div>}
            {slide.type === "input" && slide.subworkflow && <div className="pwa-workflow-subworkflow">
              <span>{slide.subworkflow.prompt}</span>
              <button type="button" onClick={() => onStartSubworkflow?.(slide.subworkflow!.workflowId, slideIndex, values)}>{slide.subworkflow.label}<span aria-hidden="true">→</span></button>
            </div>}
            {slide.type === "review" && <section className="pwa-workflow-review" aria-label="Resumen del resultado">
              <h2>Revisa el resultado</h2>
              <p>{workflow.output.title}</p>
              {outputEntries.map(([key, source]) => {
                const field = fieldById.get(source);
                const editIndex = slideIndexByFieldId.get(source);
                return <div className="pwa-workflow-review-row" key={key}>
                  <span>{field?.label || (key === "total" ? "Importe total" : key)}</span>
                  <strong>{formatOutputValue(key, resolveWorkflowOutputValue(source, values, workflow.output.fields), values)}</strong>
                  {editIndex !== undefined && <button type="button" onClick={() => { setSlideDirection(editIndex < slideIndex ? "previous" : "next"); setSlideIndex(editIndex); setNotice(""); setErrors({}); }}>Editar</button>}
                </div>;
              })}
            </section>}
            {notice && <p className="pwa-workflow-notice" role="alert">{notice}</p>}
          </section>
        </main>
        <footer className="pwa-workflow-footer">
          {slideIndex > 0 ? <button className="pwa-workflow-back" type="button" onClick={() => { setSlideDirection("previous"); setSlideIndex((current) => current - 1); setNotice(""); setErrors({}); }}>Atrás</button> : <button className="pwa-workflow-back" type="button" onClick={onClose}>Cancelar</button>}
          <button className="pwa-workflow-primary" type="button" disabled={saving} onClick={() => {
            if (slideIndex === workflow.slides.length - 1) void complete();
            else if (validateSlide()) { setSlideDirection("next"); setSlideIndex((current) => current + 1); setErrors({}); setNotice(""); }
            else setNotice("Revisa los datos marcados antes de continuar.");
          }}>{saving ? "Guardando…" : slide.type === "review" ? `Aceptar y ${workflow.output.title.toLocaleLowerCase()}` : "Continuar"}<span aria-hidden="true">→</span></button>
        </footer>
      </>}
    </section>
  </div>;
}
