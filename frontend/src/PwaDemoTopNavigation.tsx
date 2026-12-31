import { useEffect, useRef } from "react";
import type { PwaModuleId } from "./pwa-permissions";

export type PwaTopNavigationItem = {
  id: PwaModuleId;
  label: string;
  icon?: string;
};

type Props = {
  view: string;
  items: PwaTopNavigationItem[];
  immersive: boolean;
  conversationTitle?: string;
  onOpenHistory: () => void;
  onSelectModule: (id: PwaModuleId) => void;
  onCloseImmersive: () => void;
};

export default function PwaDemoTopNavigation({
  view,
  items,
  immersive,
  conversationTitle,
  onOpenHistory,
  onSelectModule,
  onCloseImmersive,
}: Props) {
  const navScroll = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (view === "hoy") navScroll.current?.scrollTo({ left: 0, behavior: "auto" });
  }, [view]);

  return (
    <nav className="pwa-demo-module-nav" aria-label="Módulos">
      <div className="pwa-demo-module-nav-scroll" ref={navScroll}>
        <button
          className="pwa-demo-agentic-nav-history"
          type="button"
          aria-label="Abrir historial de chats"
          onClick={onOpenHistory}
        >
          <span aria-hidden="true">☰</span>
        </button>
        {!immersive && items.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`${view === item.id ? "is-active" : ""}${item.id === "hoy" ? " is-home" : ""}`}
            aria-current={view === item.id ? "page" : undefined}
            onClick={() => onSelectModule(item.id)}
          >
            {item.icon && <span aria-hidden="true">{item.icon}</span>}{item.icon ? " " : ""}{item.label}
          </button>
        ))}
      </div>
      {immersive && conversationTitle && (
        <strong className="pwa-demo-agentic-nav-title">{conversationTitle}</strong>
      )}
      {immersive && (
        <button
          className="pwa-demo-agentic-nav-close"
          type="button"
          aria-label="Cerrar chat agentic"
          onClick={onCloseImmersive}
        >
          <span aria-hidden="true">×</span>
        </button>
      )}
    </nav>
  );
}
