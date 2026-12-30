import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './spatial-agentic-workbench.css';

/** Shared focused surface for a Spatial activity: contextual agent and live work artifact. */
export function SpatialAgenticWorkbench({ title, context, agent, activity, onClose, className = '' }: {
  title: string;
  context: string;
  agent: ReactNode;
  activity: ReactNode;
  onClose: () => void;
  className?: string;
}) {
  const titleId = useId();
  const closeRef = useRef(onClose);
  const dialogRef = useRef<HTMLElement>(null);
  useEffect(() => { closeRef.current = onClose; }, [onClose]);
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKeyDown);
    document.body.classList.add('sp-agentic-workbench-open');
    dialogRef.current?.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled),select:not(:disabled),textarea:not(:disabled)')?.focus();
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.classList.remove('sp-agentic-workbench-open');
      previous?.focus();
    };
  }, []);

  return createPortal(<div className="sp-aw-scrim" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
    <section ref={dialogRef} className={`sp-aw-window ${className}`} role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="sp-aw-header"><div><h2 id={titleId}>{title}</h2><p>{context}</p></div><button type="button" className="sp-aw-close" aria-label={`Cerrar ${title}`} onClick={onClose}>×</button></header>
      <div className="sp-aw-grid"><section className="sp-aw-agent" aria-label="Agente de la actividad">{agent}</section><section className="sp-aw-activity" aria-label={`Actividad: ${title}`}>{activity}</section></div>
    </section>
  </div>, document.body);
}
