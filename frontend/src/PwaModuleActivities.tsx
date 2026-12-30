import type { WorkflowDefinition } from "./pwa-workflows";
import type { PwaWorkflowProgress } from "./pwa-workflow-progress";
import "./pwa-module-activities.css";

type Props = {
  moduleTitle: string;
  activities: WorkflowDefinition[];
  pendingWorkflows: PwaWorkflowProgress[];
  onRun: (workflowId: string) => void;
};

export default function PwaModuleActivities({
  moduleTitle,
  activities,
  pendingWorkflows,
  onRun,
}: Props) {
  if (activities.length === 0) return null;

  const progressById = new Map(
    pendingWorkflows.map((progress) => [progress.workflowId, progress]),
  );

  return (
    <section
      className="pwa-module-activities"
      aria-label={`Actividades de ${moduleTitle}`}
    >
      {activities.map((activity) => {
        const progress = progressById.get(activity.id);
        const summary = activity.home?.summary ||
          activity.slides[0]?.tasks[0]?.title ||
          activity.output.title;
        const action = progress ? "Continuar" : "Iniciar";

        return (
          <button
            className="pwa-module-activity"
            key={activity.id}
            type="button"
            onClick={() => onRun(activity.id)}
            aria-label={progress
              ? `${action} ${activity.title}, paso ${progress.slideIndex + 1} de ${progress.slideCount}`
              : `${action} ${activity.title}`}
          >
            <span className="pwa-module-activity-copy">
              <strong>{activity.title}</strong>
              <small>{summary}</small>
              {progress && (
                <small className="pwa-module-activity-progress">
                  Paso {progress.slideIndex + 1} de {progress.slideCount}
                </small>
              )}
            </span>
            <span className="pwa-module-activity-action" aria-hidden="true">
              {progress ? "↻" : "→"}
            </span>
          </button>
        );
      })}
    </section>
  );
}
