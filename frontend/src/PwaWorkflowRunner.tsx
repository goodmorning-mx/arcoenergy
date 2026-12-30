import { useEffect, useMemo, useState } from "react";
import {
  resolveWorkflowOutputValue,
  type WorkflowDefinition,
  type WorkflowFieldDefinition,
} from "./pwa-workflows";
import "./pwa-workflow-runner.css";

export type PwaWorkflowValues = Record<string, string | number | boolean | null>;
export type PwaWorkflowOption = { value: string; label: string };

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
};

const emptyValue = (field: WorkflowFieldDefinition) =>
  field.type === "checkbox" ? false : field.type === "number" ? "" : "";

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
    setValues((current) => ({ ...current, [id]: value }));
    setErrors((current) => {
      if (!current[id]) return current;
      const next = { ...current };
      delete next[id];
      return next;
    });
    setNotice("");
  };

  const validateSlide = () => {
    const nextErrors: Record<string, string> = {};
    for (const field of slide.fields) {
      const value = values[field.id];
      const blank = value === null || value === undefined || value === "";
      if (field.required && (blank || (field.type === "checkbox" && value !== true))) {
        nextErrors[field.id] = field.type === "checkbox" ? "Confirma este punto para continuar." : "Completa este dato para continuar.";
        continue;
      }
      if (field.type === "number" && !blank && typeof value === "number") {
        if (field.min !== undefined && value < field.min) nextErrors[field.id] = `El mínimo es ${field.min}.`;
        if (field.max !== undefined && value > field.max) nextErrors[field.id] = `El máximo es ${field.max}.`;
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
      "aria-describedby": error ? `${workflow.id}-${field.id}-error` : field.help ? `${workflow.id}-${field.id}-help` : undefined,
    };
    let control;
    if (field.type === "select") {
      const options = fieldOptions[field.id] || field.options || [];
      control = <select {...common} value={typeof value === "string" ? value : ""} onChange={(event) => setFieldValue(field.id, event.target.value)}>
        <option value="">Seleccionar…</option>
        {options.map((option) => <option value={option.value} key={option.value}>{option.label}</option>)}
      </select>;
    } else if (field.type === "checkbox") {
      control = <span className="pwa-workflow-checkbox-row"><input {...common} type="checkbox" checked={value === true} onChange={(event) => setFieldValue(field.id, event.target.checked)} /><span>{field.help || "Marcar cuando esté listo"}</span></span>;
    } else if (field.type === "textarea") {
      control = <textarea {...common} value={typeof value === "string" ? value : ""} onChange={(event) => setFieldValue(field.id, event.target.value)} rows={4} />;
    } else {
      const type = field.type === "number" ? "number" : field.type;
      control = <input {...common} type={type} value={typeof value === "string" || typeof value === "number" ? value : ""} min={field.type === "number" ? field.min : undefined} max={field.type === "number" ? field.max : undefined} step={field.type === "number" ? field.step : undefined} onChange={(event) => setFieldValue(field.id, field.type === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value)} />;
    }
    return <label className={`pwa-workflow-field${error ? " has-error" : ""}`} key={field.id} htmlFor={field.type === "checkbox" ? undefined : common.id}>
      <span className="pwa-workflow-field-label">{field.label}{field.required && <b aria-hidden="true"> ·</b>}</span>
      {control}
      {field.help && field.type !== "checkbox" && <small id={`${workflow.id}-${field.id}-help`}>{field.help}</small>}
      {error && <small className="pwa-workflow-field-error" id={`${workflow.id}-${field.id}-error`} role="alert">{error}</small>}
    </label>;
  };

  const outputEntries = Object.entries(workflow.output.fields).filter(([, source]) => source.startsWith("derived:") || fieldById.has(source));

  return <div className="pwa-workflow-backdrop">
    <section className="pwa-workflow" role="dialog" aria-modal="true" aria-labelledby={`${workflow.id}-title`}>
      <header className="pwa-workflow-header">
        <button type="button" className="pwa-workflow-close" onClick={onClose} aria-label={finished ? "Volver" : "Cerrar actividad"}>{finished ? "←" : "×"}</button>
        <strong className="pwa-workflow-name">{workflow.title}</strong>
        <div className="pwa-workflow-progress" role="progressbar" aria-valuemin={1} aria-valuemax={workflow.slides.length} aria-valuenow={finished ? workflow.slides.length : slideIndex + 1} aria-label={`Paso ${finished ? workflow.slides.length : slideIndex + 1} de ${workflow.slides.length}`}>
          {workflow.slides.map((item, index) => <span key={item.id} className={index <= (finished ? workflow.slides.length - 1 : slideIndex) ? "is-active" : ""} />)}
        </div>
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
        <main className="pwa-workflow-content" key={slide.id}>
          <div className="pwa-workflow-agent"><span aria-hidden="true">✦</span><p>{slide.prompt}</p></div>
          <section className="pwa-workflow-slide">
            <span className="pwa-workflow-kicker">PASO {slideIndex + 1} · {slide.title}</span>
            <h1 id={`${workflow.id}-title`}>{slide.title}</h1>
            {slide.tasks.map((task) => {
              const taskFields = task.fieldIds.map((id) => slide.fields.find((field) => field.id === id)).filter((field): field is WorkflowFieldDefinition => Boolean(field));
              return <div className="pwa-workflow-task" key={task.id}>
                <div><strong>{task.title}</strong>{task.description && <small>{task.description}</small>}</div>
                {taskFields.map(renderField)}
              </div>;
            })}
            {slide.fields.filter((field) => !slide.tasks.some((task) => task.fieldIds.includes(field.id))).map(renderField)}
            {slideIndex === workflow.slides.length - 1 && outputEntries.length > 0 && <section className="pwa-workflow-review" aria-label="Resumen del resultado">
              <h2>Revisa el resultado</h2>
              {outputEntries.map(([key, source]) => <div key={key}><span>{fieldById.get(source)?.label || (key === "total" ? "Importe total" : key)}</span><strong>{formatOutputValue(key, resolveWorkflowOutputValue(source, values, workflow.output.fields), values)}</strong></div>)}
            </section>}
            {notice && <p className="pwa-workflow-notice" role="alert">{notice}</p>}
          </section>
        </main>
        <footer className="pwa-workflow-footer">
          {slideIndex > 0 ? <button className="pwa-workflow-back" type="button" onClick={() => { setSlideIndex((current) => current - 1); setNotice(""); setErrors({}); }}>Atrás</button> : <button className="pwa-workflow-back" type="button" onClick={onClose}>Cancelar</button>}
          <button className="pwa-workflow-primary" type="button" disabled={saving} onClick={() => {
            if (slideIndex === workflow.slides.length - 1) void complete();
            else if (validateSlide()) { setSlideIndex((current) => current + 1); setErrors({}); setNotice(""); }
            else setNotice("Revisa los datos marcados antes de continuar.");
          }}>{saving ? "Guardando…" : slideIndex === workflow.slides.length - 1 ? `Confirmar ${workflow.output.title.toLocaleLowerCase()}` : "Continuar"}<span aria-hidden="true">→</span></button>
        </footer>
      </>}
    </section>
  </div>;
}
