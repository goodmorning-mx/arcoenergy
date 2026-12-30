import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import "./pwa-demo-workbench.css";

export type PwaWorkbenchState =
  | "ready"
  | "asking"
  | "preparing"
  | "proposal"
  | "blocked"
  | "error"
  | "confirmed"
  | "completed"
  | "cancelled";

export type PwaWorkbenchMessage = {
  id: string;
  role: "agent" | "person" | "system";
  text: string;
  time?: string;
};

export type PwaDemoWorkbenchProps = {
  title: string;
  contextLabel: string;
  state: PwaWorkbenchState;
  children: ReactNode;
  messages: PwaWorkbenchMessage[];
  composerValue: string;
  onComposerChange: (value: string) => void;
  onSend: () => void;
  onClose: () => void;
  onCancel: () => void;
  onEdit?: () => void;
  onConfirm?: () => void;
  onRetry?: () => void;
  onPrimary?: () => void;
  primaryActionLabel?: string;
  proposalSummary?: ReactNode;
  helperText?: string;
  blockedMessage?: string;
  errorMessage?: string;
  isSending?: boolean;
  actionDisabled?: boolean;
  onOpenHistory?: () => void;
  attachmentNames?: string[];
  conversationOnly?: boolean;
};

const stateMeta: Record<
  PwaWorkbenchState,
  { icon: string; label: string; description: string }
> = {
  ready: {
    icon: "○",
    label: "Listo",
    description: "Puedes trabajar directamente o pedir ayuda al agente.",
  },
  asking: {
    icon: "?",
    label: "Falta información",
    description: "Completa el dato pendiente para preparar una propuesta.",
  },
  preparing: {
    icon: "◌",
    label: "Preparando",
    description: "El agente está organizando la información de esta actividad.",
  },
  proposal: {
    icon: "◇",
    label: "Propuesta para revisar",
    description: "Revisa los datos y el efecto antes de confirmar.",
  },
  blocked: {
    icon: "!",
    label: "Requiere revisión",
    description: "Hay una condición que debe resolverse antes de continuar.",
  },
  error: {
    icon: "×",
    label: "No se pudo guardar",
    description: "La captura permanece disponible para revisar o reintentar.",
  },
  confirmed: {
    icon: "✓",
    label: "Confirmado",
    description: "La propuesta fue confirmada y quedó en la historia local.",
  },
  completed: {
    icon: "✓",
    label: "Resultado guardado",
    description: "El cambio se guardó en la historia local.",
  },
  cancelled: {
    icon: "↶",
    label: "Propuesta cancelada",
    description: "No se aplicó ningún cambio a la historia local.",
  },
};

function PwaDemoWorkbench({
  title,
  contextLabel,
  state,
  children,
  messages,
  composerValue,
  onComposerChange,
  onSend,
  onClose,
  onCancel,
  onEdit,
  onConfirm,
  onRetry,
  onPrimary,
  primaryActionLabel,
  proposalSummary,
  helperText,
  blockedMessage,
  errorMessage,
  isSending = false,
  actionDisabled = false,
  onOpenHistory,
  attachmentNames = [],
  conversationOnly = false,
}: PwaDemoWorkbenchProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const agentScroll = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);
  const meta = stateMeta[state];
  const hasProposal = state === "proposal";
  const isFinished = state === "completed" || state === "cancelled";
  const actionLabel =
    primaryActionLabel ||
    (hasProposal
      ? "Confirmar propuesta"
      : state === "error"
        ? "Reintentar guardado"
        : "Guardar");

  useEffect(() => {
    if (state === "asking" || state === "blocked" || state === "error")
      setDetailsOpen(true);
  }, [state]);

  useLayoutEffect(() => {
    previousFocus.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButton.current?.focus();
    return () => previousFocus.current?.focus();
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useLayoutEffect(() => {
    const panel = agentScroll.current;
    const lastMessage = panel?.querySelector<HTMLElement>(
      ".pwa-demo-workbench-messages .pwa-demo-message:last-child",
    );
    if (!panel || !lastMessage) return;

    const frame = window.requestAnimationFrame(() => {
      const panelRect = panel.getBoundingClientRect();
      const messageRect = lastMessage.getBoundingClientRect();
      const inset = 16;
      let nextScrollTop = panel.scrollTop;

      if (messageRect.bottom > panelRect.bottom - inset) {
        nextScrollTop += messageRect.bottom - (panelRect.bottom - inset);
      } else if (messageRect.top < panelRect.top + inset) {
        nextScrollTop -= panelRect.top + inset - messageRect.top;
      } else {
        return;
      }

      panel.scrollTo({
        top: Math.max(0, nextScrollTop),
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });

    return () => window.cancelAnimationFrame(frame);
  }, [messages.length]);

  useEffect(() => {
    const keepFocusInside = (event: KeyboardEvent) => {
      if (event.key !== "Tab") return;
      const dialog = document.querySelector<HTMLElement>(
        '.pwa-demo-workbench[role="dialog"]',
      );
      if (!dialog) return;
      const focusable = [
        ...dialog.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      ].filter(
        (element) =>
          !element.closest('[aria-hidden="true"]') &&
          element.getClientRects().length > 0,
      );
      if (!focusable.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          !dialog.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last ||
          !dialog.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", keepFocusInside);
    return () => document.removeEventListener("keydown", keepFocusInside);
  }, []);

  const handlePrimary = () => {
    if (state === "error") onRetry?.();
    else if (hasProposal) onConfirm?.();
    else onPrimary?.();
  };
  const hasPrimaryAction =
    state === "error"
      ? Boolean(onRetry)
      : hasProposal
        ? Boolean(onConfirm)
        : Boolean(onPrimary);

  return (
    <div className="pwa-demo-workbench-backdrop">
      <section
        className="pwa-demo-workbench"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-demo-workbench-title"
        aria-describedby="pwa-demo-workbench-context"
      >
        <header className="pwa-demo-workbench-header">
          <div className="pwa-demo-workbench-heading">
            <span className="pwa-demo-workbench-kicker">AGENTICAL UI</span>
            <h1 id="pwa-demo-workbench-title">{title}</h1>
            <p id="pwa-demo-workbench-context">{contextLabel}</p>
          </div>
          <div className="pwa-demo-workbench-header-actions">
            {onOpenHistory && (
              <button
                className="pwa-demo-workbench-history"
                type="button"
                onClick={onOpenHistory}
                aria-label="Cambiar conversación"
                title="Cambiar conversación"
              >
                <span aria-hidden="true">☰</span>
              </button>
            )}
            <button
              ref={closeButton}
              className="pwa-demo-workbench-close"
              type="button"
              onClick={onClose}
              aria-label="Cerrar actividad y volver al contexto"
            >
              <span aria-hidden="true">×</span>
            </button>
          </div>
        </header>

        <div
          className="pwa-demo-workbench-status"
          data-state={state}
          role="status"
          aria-live="polite"
        >
          <span className="pwa-demo-workbench-status-icon" aria-hidden="true">
            {meta.icon}
          </span>
          <span className="pwa-demo-workbench-status-copy">
            <strong>{meta.label}</strong>
            <small>
              {blockedMessage || errorMessage || helperText || meta.description}
            </small>
          </span>
          <span className="pwa-demo-workbench-demo-tag">Local</span>
        </div>

        <div className="pwa-demo-workbench-panels">
          <section
            id="pwa-demo-panel-agent"
            className="pwa-demo-workbench-panel pwa-demo-workbench-agent is-active"
            aria-label="Conversación y actividad"
            ref={agentScroll}
            tabIndex={0}
          >
            <div className="pwa-demo-workbench-agent-intro">
              <span
                className="pwa-demo-workbench-agent-mark"
                aria-hidden="true"
              >
                ✦
              </span>
              <div>
                <strong>GM Agent</strong>
                <small>
                  {conversationOnly
                    ? "Mantiene el hilo de esta conversación y te ayuda a convertir ideas en siguientes pasos."
                    : "Te ayuda a preparar y revisar esta tarea antes de guardar cambios."}
                </small>
              </div>
            </div>
            <ol
              className="pwa-demo-workbench-messages"
              aria-label="Conversación"
            >
              {messages.map((message) => (
                <li
                  className={`pwa-demo-message is-${message.role}`}
                  key={message.id}
                >
                  <span className="pwa-demo-message-role">
                    {message.role === "person"
                      ? "Tú"
                      : message.role === "system"
                        ? "Estado"
                        : "Agente"}
                  </span>
                  <p>{message.text}</p>
                  {message.time && <time>{message.time}</time>}
                </li>
              ))}
            </ol>
            {attachmentNames.length > 0 && (
              <div
                className="pwa-demo-workbench-attachments"
                aria-label="Archivos adjuntos"
              >
                {attachmentNames.map((name) => (
                  <div className="pwa-demo-workbench-attachment" key={name}>
                    <span aria-hidden="true">▤</span>
                    <div>
                      <strong>{name}</strong>
                      <small>
                        Adjunto local · el contenido no se analizó
                        automáticamente.
                      </small>
                    </div>
                  </div>
                ))}
              </div>
            )}
            {proposalSummary && (
              <article
                className="pwa-demo-workbench-proposal"
                aria-label="Resumen para revisar"
              >
                {proposalSummary}
              </article>
            )}
            {!conversationOnly && <section
              className={`pwa-demo-workbench-details${detailsOpen ? " is-open" : ""}`}
            >
              <button
                className="pwa-demo-workbench-details-toggle"
                type="button"
                aria-expanded={detailsOpen}
                aria-controls="pwa-demo-workbench-details-content"
                onClick={() => setDetailsOpen((value) => !value)}
              >
                <span>
                  <span aria-hidden="true">▤</span>
                  <strong>
                    {detailsOpen
                      ? "Ocultar detalles"
                      : "Revisar o editar detalles"}
                  </strong>
                  <small>
                    {title} · {meta.label}
                  </small>
                </span>
                <b aria-hidden="true">{detailsOpen ? "−" : "+"}</b>
              </button>
              {detailsOpen && (
                <div
                  id="pwa-demo-workbench-details-content"
                  className="pwa-demo-workbench-activity-content"
                >
                  {children}
                </div>
              )}
            </section>}
            {(state === "blocked" || state === "error") && (
              <div className="pwa-demo-workbench-recovery" role="note">
                <strong>
                  {state === "blocked"
                    ? "Siguiente paso"
                    : "Tu captura se conserva"}
                </strong>
                <p>
                  {state === "blocked"
                    ? blockedMessage ||
                      "Revisa el dato pendiente y vuelve a intentar."
                    : errorMessage || "Revisa el detalle y reintenta."}
                </p>
              </div>
            )}
            {(state === "completed" || state === "confirmed") && (
              <div className="pwa-demo-workbench-receipt" role="status">
                <span aria-hidden="true">✓</span>
                <div>
                  <strong>Resultado guardado en este dispositivo</strong>
                  <small>
                    El cambio quedó en la historia local de esta aplicación. No
                    se envió a un servicio externo.
                  </small>
                </div>
              </div>
            )}
            {state === "cancelled" && (
              <div className="pwa-demo-workbench-recovery" role="status">
                <strong>Sin cambios</strong>
                <p>
                  La propuesta se canceló; el contexto original permanece
                  disponible.
                </p>
              </div>
            )}
            <div className="pwa-demo-workbench-conversation-note">
              {conversationOnly
                ? "Esta conversación se conserva en el historial de este dispositivo."
                : "La actividad se guarda localmente en este entorno."}
            </div>
          </section>
        </div>

        <div className="pwa-demo-workbench-composer-wrap">
          <form
            className="pwa-demo-workbench-composer"
            onSubmit={(event) => {
              event.preventDefault();
              if (!isSending && composerValue.trim()) onSend();
            }}
          >
            <label
              className="pwa-demo-sr-only"
              htmlFor="pwa-demo-workbench-input"
            >
              Escribe al agente
            </label>
            <textarea
              id="pwa-demo-workbench-input"
              value={composerValue}
              onChange={(event) => onComposerChange(event.target.value)}
              placeholder="Escribe una instrucción o pregunta…"
              rows={1}
              disabled={isSending || isFinished}
            />
            <button
              type="submit"
              aria-label="Enviar mensaje al agente"
              disabled={!composerValue.trim() || isSending || isFinished}
            >
              <span aria-hidden="true">{isSending ? "…" : "↑"}</span>
            </button>
          </form>
          <small>
            {conversationOnly
              ? "Tu conversación se conserva en este dispositivo."
              : "GM Agent usa el contexto de esta actividad y guarda la captura localmente."}
          </small>
        </div>

        {!conversationOnly && <footer className="pwa-demo-workbench-footer">
          <div className="pwa-demo-workbench-footer-secondary">
            {hasProposal && onEdit && (
              <button
                className="pwa-demo-workbench-text-button"
                type="button"
                onClick={onEdit}
              >
                Editar propuesta
              </button>
            )}
            {!isFinished && (
              <button
                className="pwa-demo-workbench-text-button"
                type="button"
                onClick={onCancel}
              >
                Cancelar
              </button>
            )}
          </div>
          <button
            className="pwa-demo-workbench-primary"
            type="button"
            onClick={isFinished ? onClose : handlePrimary}
            disabled={!isFinished && (actionDisabled || !hasPrimaryAction)}
          >
            {isFinished ? "Volver al contexto" : actionLabel}
            <span aria-hidden="true">{isFinished ? "↗" : "→"}</span>
          </button>
        </footer>}
      </section>
    </div>
  );
}

export default PwaDemoWorkbench;
