import type { PwaActivityModuleId } from "./pwa-activity-catalog";
import type { WorkflowDefinition } from "./pwa-workflows";
import "./pwa-workflow-proposal.css";

type Props = {
  moduleId: PwaActivityModuleId;
  activity: WorkflowDefinition;
  saving?: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
};

const moduleLabels: Record<PwaActivityModuleId, string> = {
  ventas: "Ventas",
  obras: "Obras",
  gastos: "Gastos",
  stock: "Materiales",
  cobranza: "Cobranza",
  clientes: "Clientes",
  proveedores: "Proveedores",
  agenda: "Agenda",
};

export default function PwaWorkflowProposal({
  moduleId,
  activity,
  saving = false,
  error = "",
  onConfirm,
  onCancel,
}: Props) {
  const fields = new Map(
    activity.slides.flatMap((slide) =>
      slide.fields.map((field) => [field.id, field.label] as const),
    ),
  );
  const outputRows = Object.entries(activity.output.fields).map(([key, source]) => ({
    key,
    label: fields.get(source) || (source === "derived:quoteTotal" ? "Total estimado" : key),
    source,
  }));

  return (
    <div className="pwa-workflow-proposal-backdrop">
      <section
        className="pwa-workflow-proposal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-workflow-proposal-title"
      >
        <header className="pwa-workflow-proposal-header">
          <span className="pwa-workflow-proposal-mark" aria-hidden="true">✦</span>
          <div>
            <span className="pwa-workflow-proposal-kicker">PROPUESTA DE GM AGENT</span>
            <h1 id="pwa-workflow-proposal-title">Revisa la actividad</h1>
          </div>
          <button
            className="pwa-workflow-proposal-close"
            type="button"
            onClick={onCancel}
            disabled={saving}
            aria-label="Cancelar propuesta"
          >
            ×
          </button>
        </header>

        <main className="pwa-workflow-proposal-content">
          <div className="pwa-workflow-proposal-summary">
            <span className="pwa-workflow-proposal-module">{moduleLabels[moduleId]}</span>
            <h2>{activity.title}</h2>
            <p>{activity.home?.summary || activity.output.title}</p>
          </div>

          <section className="pwa-workflow-proposal-section" aria-labelledby="pwa-workflow-proposal-steps">
            <h2 id="pwa-workflow-proposal-steps">Pasos</h2>
            <ol className="pwa-workflow-proposal-slides">
              {activity.slides.map((slide, index) => (
                <li key={slide.id}>
                  <span className="pwa-workflow-proposal-step-number" aria-hidden="true">{index + 1}</span>
                  <div className="pwa-workflow-proposal-step-copy">
                    <strong>{slide.title}</strong>
                    <p>{slide.prompt}</p>
                    <ul>
                      {slide.tasks.map((task) => (
                        <li key={task.id}>
                          <span>{task.title}</span>
                          {task.fieldIds.length > 0 && (
                            <small>{task.fieldIds.map((id) => fields.get(id) || id).join(" · ")}</small>
                          )}
                        </li>
                      ))}
                    </ul>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section className="pwa-workflow-proposal-section" aria-labelledby="pwa-workflow-proposal-output">
            <h2 id="pwa-workflow-proposal-output">Resultado</h2>
            <div className="pwa-workflow-proposal-output">
              <strong>{activity.output.title}</strong>
              <small>Se preparará con estos datos:</small>
              <ul>
                {outputRows.map(({ key, label, source }) => (
                  <li key={key}>
                    <span>{label}</span>
                    <small>{source.startsWith("derived:") ? "Valor calculado" : "Dato capturado"}</small>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {error && <p className="pwa-workflow-proposal-error" role="alert">{error}</p>}
        </main>

        <footer className="pwa-workflow-proposal-footer">
          <button className="pwa-workflow-proposal-cancel" type="button" onClick={onCancel} disabled={saving}>
            Cancelar
          </button>
          <button className="pwa-workflow-proposal-confirm" type="button" onClick={onConfirm} disabled={saving}>
            {saving ? "Guardando…" : "Confirmar actividad"}
            {!saving && <span aria-hidden="true">→</span>}
          </button>
        </footer>
      </section>
    </div>
  );
}
