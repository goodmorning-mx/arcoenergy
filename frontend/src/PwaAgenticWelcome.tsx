import "./pwa-agentic-welcome.css";
import type { PwaActivitySuggestion } from "./pwa-activity-catalog";

export type PwaAgenticWelcomeProps = {
  suggestions: PwaActivitySuggestion[];
  onSelectPrompt: (prompt: string) => void;
};

export default function PwaAgenticWelcome({
  suggestions,
  onSelectPrompt,
}: PwaAgenticWelcomeProps) {
  return (
    <section
      className="pwa-agentic-welcome"
      aria-labelledby="pwa-agentic-welcome-title"
    >
      <div className="pwa-agentic-welcome-heading">
        <span className="pwa-agentic-welcome-mark" aria-hidden="true">
          ✦
        </span>
        <div>
          <span className="pwa-agentic-welcome-eyebrow">AGENTICAL</span>
          <h2 id="pwa-agentic-welcome-title">¿Qué necesitas resolver?</h2>
          <p>
            Puedo ayudarte a preparar una actividad y revisar el cambio contigo.
          </p>
        </div>
      </div>

      <div
        className="pwa-agentic-welcome-suggestions"
        aria-label="Ideas para empezar"
      >
        {suggestions.map((suggestion) => (
          <button
            className="pwa-agentic-welcome-suggestion"
            key={suggestion.id}
            type="button"
            onClick={() => onSelectPrompt(suggestion.prompt)}
          >
            <span className="pwa-agentic-welcome-icon" aria-hidden="true">
              {suggestion.icon}
            </span>
            <span className="pwa-agentic-welcome-copy">
              <strong>{suggestion.label}</strong>
              <small>{suggestion.detail}</small>
            </span>
            <span className="pwa-agentic-welcome-arrow" aria-hidden="true">
              ↗
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
