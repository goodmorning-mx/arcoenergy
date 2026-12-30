import type { PwaDemoState } from "./pwa-demo-store";
import type {
  PwaActivitySuggestion,
  PwaHomeActivity,
} from "./pwa-activity-catalog";
import type { PwaWorkflowProgress } from "./pwa-workflow-progress";
import PwaAgenticWelcome from "./PwaAgenticWelcome";
import "./pwa-admin-home.css";

export type PwaAdminHomeProps = {
  state: PwaDemoState;
  onOpenQuotes: () => void;
  onOpenOperations: () => void;
  onOpenInstallation: (id: string) => void;
  onOpenExpenses: () => void;
  onOpenActivity: () => void;
  activities: PwaHomeActivity[];
  pendingWorkflows: PwaWorkflowProgress[];
  suggestions: PwaActivitySuggestion[];
  onStartActivity: (workflowId: string) => void;
  onResumeWorkflow: (workflowId: string) => void;
  onSelectPrompt: (prompt: string) => void;
};

const money = (amount: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(amount);

const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));

const syncLabel = (state: string) => {
  if (state === "synced") return "Sincronizado";
  if (state === "pending") return "Pendiente de sincronizar";
  if (state === "conflict") return "Por revisar";
  if (state === "failed") return "Error de guardado";
  return "Guardado localmente";
};

export default function PwaAdminHome({
  state,
  onOpenQuotes,
  onOpenOperations,
  onOpenInstallation,
  onOpenExpenses,
  onOpenActivity,
  activities,
  pendingWorkflows,
  suggestions,
  onStartActivity,
  onResumeWorkflow,
  onSelectPrompt,
}: PwaAdminHomeProps) {
  const activeQuotes = state.quotes.filter(
    (quote) => quote.status === "draft" || quote.status === "ready",
  );
  const activeProjects = state.projects.filter(
    (project) => project.status !== "complete",
  );
  const activeInstallations = state.installations.filter(
    (installation) => installation.status !== "complete",
  );
  const shortages = activeInstallations.flatMap((installation) => {
    const customer = state.customers.find(
      (item) => item.id === installation.customerId,
    );
    const items = installation.materials.flatMap((line) => {
      const material = state.materials.find(
        (item) => item.id === line.materialId,
      );
      if (!material || material.availableQuantity >= line.requiredQuantity)
        return [];
      return [
        {
          installationId: installation.id,
          customerName: customer?.name || "Instalación",
          materialName: material.name,
          available: material.availableQuantity,
          required: line.requiredQuantity,
          unit: material.unit,
        },
      ];
    });
    return items;
  });
  const localExpenses = state.expenses.filter(
    (expense) => !expense.reversalOfId,
  );
  const expenseTotal = localExpenses.reduce(
    (total, expense) => total + expense.amount,
    0,
  );
  const recentExpenses = [...state.expenses].sort(
    (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
  );
  const attentionExpenses = recentExpenses.filter(
    (expense) =>
      expense.syncState === "local" ||
      expense.syncState === "pending" ||
      expense.syncState === "conflict" ||
      expense.syncState === "failed",
  );
  const draftQuote = activeQuotes.find((quote) => quote.status === "draft");
  const latestExpense = recentExpenses[0];
  const recentActivities = [...state.activities]
    .sort(
      (left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt),
    )
    .slice(0, 4);
  const firstShortage = shortages[0];

  return (
    <section className="pwa-admin-home" aria-label="Resumen del negocio">
      <header className="pwa-admin-home-header">
        <h1>Hoy</h1>
      </header>

      <PwaAgenticWelcome
        suggestions={suggestions}
        onSelectPrompt={onSelectPrompt}
      />
      <section
        className="pwa-admin-home-metrics"
        aria-label="Indicadores actuales"
      >
        <button type="button" onClick={onOpenQuotes}>
          <span className="pwa-admin-home-metric-label">
            Cotizaciones abiertas
          </span>
          <strong>{activeQuotes.length}</strong>
          <small>
            {activeQuotes.length === 1
              ? "propuesta activa"
              : "propuestas activas"}
          </small>
        </button>
        <button type="button" onClick={onOpenOperations}>
          <span className="pwa-admin-home-metric-label">
            Proyectos en curso
          </span>
          <strong>{activeProjects.length}</strong>
          <small>
            {activeInstallations.length}{" "}
            {activeInstallations.length === 1 ? "instalación" : "instalaciones"}{" "}
            abiertas
          </small>
        </button>
        <button type="button" onClick={onOpenOperations}>
          <span className="pwa-admin-home-metric-label">
            Faltantes de material
          </span>
          <strong>{shortages.length}</strong>
          <small>
            {shortages.length
              ? "requieren coordinación"
              : "sin alertas de stock"}
          </small>
        </button>
        <button type="button" onClick={onOpenExpenses}>
          <span className="pwa-admin-home-metric-label">
            Gastos registrados
          </span>
          <strong>{money(expenseTotal)}</strong>
          <small>
            {localExpenses.length}{" "}
            {localExpenses.length === 1 ? "movimiento" : "movimientos"} ·
            historial local
          </small>
        </button>
      </section>

      <section
        className="pwa-admin-home-attention"
        aria-labelledby="pwa-admin-home-attention-title"
      >
        <div className="pwa-admin-home-section-heading">
          <div>
            <h2 id="pwa-admin-home-attention-title">Requiere atención</h2>
          </div>
          <span
            className="pwa-admin-home-count"
            aria-label={`${shortages.length + (draftQuote ? 1 : 0) + attentionExpenses.length} pendientes`}
          >
            {shortages.length + (draftQuote ? 1 : 0) + attentionExpenses.length}
          </span>
        </div>

        <div className="pwa-admin-home-action-list">
          {firstShortage && (
            <button
              className="pwa-admin-home-action"
              type="button"
              onClick={() => onOpenInstallation(firstShortage.installationId)}
            >
              <span className="pwa-admin-home-action-icon" aria-hidden="true">
                !
              </span>
              <span className="pwa-admin-home-action-copy">
                <strong>
                  Falta material para {firstShortage.customerName}
                </strong>
                <small>
                  {firstShortage.materialName}: {firstShortage.available} de{" "}
                  {firstShortage.required} {firstShortage.unit} disponibles
                </small>
              </span>
              <span className="pwa-admin-home-action-arrow" aria-hidden="true">
                ›
              </span>
            </button>
          )}

          {draftQuote && (
            <button
              className="pwa-admin-home-action"
              type="button"
              onClick={onOpenQuotes}
            >
              <span className="pwa-admin-home-action-icon" aria-hidden="true">
                ◇
              </span>
              <span className="pwa-admin-home-action-copy">
                <strong>
                  Cotización de {draftQuote.customerName} por retomar
                </strong>
                <small>
                  {draftQuote.panelCount} paneles · {money(draftQuote.total)}{" "}
                  cotizados
                </small>
              </span>
              <span className="pwa-admin-home-action-arrow" aria-hidden="true">
                ›
              </span>
            </button>
          )}

          {attentionExpenses[0] && (
            <button
              className="pwa-admin-home-action"
              type="button"
              onClick={onOpenExpenses}
            >
              <span className="pwa-admin-home-action-icon" aria-hidden="true">
                $
              </span>
              <span className="pwa-admin-home-action-copy">
                <strong>
                  Revisar gasto de {attentionExpenses[0].category}
                </strong>
                <small>
                  {money(attentionExpenses[0].amount)} ·{" "}
                  {syncLabel(attentionExpenses[0].syncState)}
                </small>
              </span>
              <span className="pwa-admin-home-action-arrow" aria-hidden="true">
                ›
              </span>
            </button>
          )}

          {!firstShortage && !draftQuote && !attentionExpenses.length && (
            <div className="pwa-admin-home-clear" role="status">
              <span aria-hidden="true">✓</span>
              <p>Todo está al día. Las nuevas prioridades aparecerán aquí.</p>
            </div>
          )}
        </div>
      </section>

      {pendingWorkflows.length > 0 && (
        <section className="pwa-admin-home-pending" aria-labelledby="pwa-admin-home-pending-title">
          <div className="pwa-admin-home-section-heading">
            <div><h2 id="pwa-admin-home-pending-title">Actividades pendientes</h2></div>
            <span className="pwa-admin-home-count" aria-label={`${pendingWorkflows.length} actividades pendientes`}>{pendingWorkflows.length}</span>
          </div>
          <div className="pwa-admin-home-action-list">
            {pendingWorkflows.map((pending) => (
              <button className="pwa-admin-home-action" type="button" key={pending.workflowId} onClick={() => onResumeWorkflow(pending.workflowId)}>
                <span className="pwa-admin-home-action-icon" aria-hidden="true">↗</span>
                <span className="pwa-admin-home-action-copy">
                  <strong>Continuar {pending.workflowTitle}</strong>
                  <small>Paso {pending.slideIndex + 1} de {pending.slideCount}</small>
                </span>
                <span className="pwa-admin-home-action-arrow" aria-hidden="true">›</span>
              </button>
            ))}
          </div>
        </section>
      )}

      <div className="pwa-admin-home-shortcuts">
        {activities.map((activity) => (
          <button
            key={activity.id}
            type="button"
            onClick={() => onStartActivity(activity.id)}
          >
            <span aria-hidden="true">{activity.home.icon}</span>
            <span>
              <strong>{activity.home.label}</strong>
              <small>{activity.home.summary}</small>
            </span>
            <span aria-hidden="true">↗</span>
          </button>
        ))}
        <button type="button" onClick={onOpenExpenses}>
          <span aria-hidden="true">＋</span>
          <span>
            <strong>Ver gastos</strong>
            <small>Movimientos registrados en el historial local</small>
          </span>
          <span aria-hidden="true">↗</span>
        </button>
      </div>

      <section
        className="pwa-admin-home-activity"
        aria-labelledby="pwa-admin-home-activity-title"
      >
        <div className="pwa-admin-home-section-heading">
          <div>
            <h2 id="pwa-admin-home-activity-title">Lo más reciente</h2>
          </div>
          <button type="button" onClick={onOpenActivity}>
            Ver historial <span aria-hidden="true">→</span>
          </button>
        </div>
        {recentActivities.length ? (
          <div className="pwa-admin-home-activity-list">
            {recentActivities.map((activity) => {
              const project = state.projects.find(
                (item) => item.id === activity.projectId,
              );
              return (
                <button
                  className="pwa-admin-home-activity-item"
                  key={activity.id}
                  type="button"
                  onClick={onOpenActivity}
                >
                  <span
                    className="pwa-admin-home-activity-dot"
                    aria-hidden="true"
                  />
                  <span className="pwa-admin-home-activity-copy">
                    <strong>{activity.title}</strong>
                    <small>{activity.summary}</small>
                    <small>
                      {project?.name || "Actividad del negocio"} ·{" "}
                      {dateLabel(activity.createdAt)}
                    </small>
                  </span>
                  <span className="pwa-admin-home-activity-sync">
                    {syncLabel(activity.syncState)}
                  </span>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="pwa-admin-home-empty">
            <strong>Aún no hay movimientos</strong>
            <p>Las actividades confirmadas aparecerán aquí.</p>
          </div>
        )}
        {latestExpense && (
          <p className="pwa-admin-home-local-note">
            Gasto más reciente: {money(latestExpense.amount)} ·{" "}
            {latestExpense.category} · {syncLabel(latestExpense.syncState)}. Los
            importes mostrados corresponden a movimientos guardados en esta
            sesión local.
          </p>
        )}
      </section>
    </section>
  );
}
