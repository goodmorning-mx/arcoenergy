import { useEffect, useState } from "react";
import type { PwaWorkbenchMessage } from "./PwaDemoWorkbench";
import type { PwaActivitySuggestion } from "./pwa-activity-catalog";
import type { PwaAgentConfirmation } from "./pwa-agent-chat";
import "./pwa-agentic-conversation.css";

type Props = {
  messages: PwaWorkbenchMessage[];
  suggestions?: PwaActivitySuggestion[];
  onSelectPrompt?: (prompt: string) => void;
  confirmation?: PwaAgentConfirmation;
  onConfirm?: () => void;
  onEditConfirmation?: (arguments_: Record<string, unknown>) => void;
  confirming?: boolean;
};

export default function PwaAgenticConversation({
  messages,
  suggestions = [],
  onSelectPrompt,
  confirmation,
  onConfirm,
  onEditConfirmation,
  confirming = false,
}: Props) {
  const [arguments_, setArguments] = useState<Record<string, unknown>>(
    confirmation?.arguments || {},
  );
  const [argumentsChanged, setArgumentsChanged] = useState(false);
  useEffect(() => {
    setArguments(confirmation?.arguments || {});
    setArgumentsChanged(false);
  }, [confirmation]);
  const updateArgument = (key: string, value: unknown) => {
    const next = { ...arguments_, [key]: value };
    setArguments(next);
    setArgumentsChanged(JSON.stringify(next) !== JSON.stringify(confirmation?.arguments || {}));
  };

  const labelFor = (key: string) => key.replace(/([A-Z])/g, " $1").replace(/[_-]/g, " ").replace(/^./, (first) => first.toLocaleUpperCase());
  return (
    <section className="pwa-agentic-conversation" aria-label="Conversación Agentical">
      <div className="pwa-agentic-conversation-stream" aria-live="polite">
        {messages.length === 0 && suggestions.length > 0 && (
          <div className="pwa-agentic-conversation-empty">
            <p>Prueba con una de estas opciones</p>
            <div className="pwa-agentic-conversation-suggestions" aria-label="Ejemplos de lo que puedes pedir">
              {suggestions.map((suggestion) => (
                <button
                  key={suggestion.id}
                  type="button"
                  onClick={() => onSelectPrompt?.(suggestion.prompt)}
                >
                  <span aria-hidden="true">{suggestion.icon}</span>
                  <strong>{suggestion.label}</strong>
                  <small>{suggestion.detail}</small>
                </button>
              ))}
            </div>
          </div>
        )}
        <ol className="pwa-agentic-conversation-messages" aria-label="Mensajes de la conversación">
          {messages.map((item) => (
            <li className={`pwa-agentic-message is-${item.role}`} key={item.id}>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
        {confirmation && (
          <section className="pwa-agentic-confirmation" aria-label="Revisar acción propuesta">
            <div className="pwa-agentic-confirmation-heading">
              <span aria-hidden="true">◇</span>
              <div><strong>Revisa antes de confirmar</strong><small>{confirmation.summary || "GM Agent preparó esta acción."}</small></div>
            </div>
            <div className="pwa-agentic-confirmation-fields">
              {Object.entries(arguments_).map(([key, value]) => {
                const inputType = typeof value === "number" ? "number" : /date|fecha/i.test(key) ? "date" : "text";
                return <label key={key}>
                  <span>{labelFor(key)}</span>
                  {typeof value === "boolean" ? <input type="checkbox" checked={value} onChange={(event) => updateArgument(key, event.target.checked)} /> : <input type={inputType} value={value === null || value === undefined ? "" : String(value)} onChange={(event) => updateArgument(key, typeof value === "number" ? (event.target.value === "" ? "" : Number(event.target.value)) : event.target.value)} />}
                </label>;
              })}
            </div>
            {confirmation.details && confirmation.details.length > 0 && <ul>{confirmation.details.map((detail, index) => <li key={`${index}-${detail}`}>{detail}</li>)}</ul>}
            <div className="pwa-agentic-confirmation-actions">
              {onEditConfirmation && <button type="button" disabled={confirming} onClick={() => onEditConfirmation(arguments_)}>{confirmation.tool === "arcoenergy.create_customer" ? "Editar con actividad" : "Pedir ajuste"}</button>}
              {onConfirm && <button type="button" disabled={confirming || argumentsChanged} onClick={onConfirm}>{confirming ? "Confirmando…" : "Confirmar acción"}</button>}
            </div>
          </section>
        )}
      </div>
    </section>
  );
}
