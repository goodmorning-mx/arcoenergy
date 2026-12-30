import type { PwaWorkbenchMessage } from "./PwaDemoWorkbench";
import "./pwa-agentic-conversation.css";

type Props = {
  messages: PwaWorkbenchMessage[];
};

export default function PwaAgenticConversation({
  messages,
}: Props) {
  return (
    <section className="pwa-agentic-conversation" aria-label="Conversación Agentical">
      <div className="pwa-agentic-conversation-stream" aria-live="polite">
        <ol className="pwa-agentic-conversation-messages" aria-label="Mensajes de la conversación">
          {messages.map((item) => (
            <li className={`pwa-agentic-message is-${item.role}`} key={item.id}>
              <p>{item.text}</p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
