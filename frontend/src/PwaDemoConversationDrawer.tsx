import type { PwaWorkbenchState } from "./PwaDemoWorkbench";

export type PwaConversationDrawerItem = {
  id: string;
  kind: "installation" | "expense" | "quote" | "chat";
  state: PwaWorkbenchState;
  title: string;
  subtitle: string;
};

type Props = {
  query: string;
  items: PwaConversationDrawerItem[];
  activeId?: string;
  profileName: string;
  profileDetail: string;
  onQueryChange: (query: string) => void;
  onClose: () => void;
  onNew: () => void;
  onSelect: (id: string) => void;
  onLogout: () => void;
};

export default function PwaDemoConversationDrawer({
  query,
  items,
  activeId,
  profileName,
  profileDetail,
  onQueryChange,
  onClose,
  onNew,
  onSelect,
  onLogout,
}: Props) {
  return (
    <div
      className="pwa-demo-chat-history-backdrop"
      role="presentation"
      onClick={onClose}
    >
      <aside
        className="pwa-demo-chat-history"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pwa-demo-chat-history-title"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="pwa-demo-chat-history-header">
          <div>
            <span className="pwa-demo-kicker">AGENTICAL UI</span>
            <h2 id="pwa-demo-chat-history-title">Conversaciones</h2>
            <p>Selecciona una para abrirla aquí o empieza un chat nuevo.</p>
          </div>
          <button type="button" aria-label="Cerrar historial" onClick={onClose}>
            ×
          </button>
        </header>
        <button className="pwa-demo-chat-history-new" type="button" onClick={onNew}>
          <span aria-hidden="true">＋</span> Nuevo chat
        </button>
        <label className="pwa-demo-chat-history-search">
          <span aria-hidden="true">⌕</span>
          <input
            type="search"
            value={query}
            onChange={(event) => onQueryChange(event.target.value)}
            placeholder="Buscar en tus chats"
            aria-label="Buscar en tus chats"
          />
        </label>
        <div className="pwa-demo-chat-history-list">
          <span className="pwa-demo-chat-history-label">Recientes</span>
          {items.length ? (
            items.map((item) => (
              <button
                className={`pwa-demo-chat-history-item${activeId === item.id ? " is-current" : ""}`}
                key={item.id}
                type="button"
                onClick={() => onSelect(item.id)}
              >
                <span className="pwa-demo-chat-history-icon" aria-hidden="true">
                  {item.kind === "quote" ? "◇" : item.kind === "expense" ? "$" : item.kind === "installation" ? "⌂" : "✦"}
                </span>
                <span className="pwa-demo-chat-history-copy">
                  <strong>{item.title}</strong>
                  <small>{item.subtitle}</small>
                </span>
                <span className="pwa-demo-chat-history-state">
                  {item.state === "completed" ? "Guardado" : item.state === "cancelled" ? "Cancelado" : item.state === "proposal" ? "Por revisar" : "Borrador"}
                </span>
              </button>
            ))
          ) : (
            <div className="pwa-demo-chat-history-empty">
              <span aria-hidden="true">✦</span>
              <strong>{query ? "No encontramos ese chat" : "Tus chats aparecerán aquí"}</strong>
              <p>Las conversaciones y actividades que abras se guardan en este dispositivo.</p>
            </div>
          )}
        </div>
        <footer className="pwa-demo-chat-history-footer">
          <span className="pwa-demo-chat-history-avatar" aria-hidden="true">
            {profileName.trim().charAt(0).toLocaleUpperCase() || "A"}
          </span>
          <span className="pwa-demo-chat-history-profile">
            <strong>{profileName}</strong>
            <small>{profileDetail}</small>
          </span>
          <button
            type="button"
            className="pwa-demo-chat-history-logout"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            onClick={onLogout}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 17l5-5-5-5" />
              <path d="M15 12H3" />
              <path d="M11 3h7a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-7" />
            </svg>
          </button>
        </footer>
      </aside>
    </div>
  );
}
