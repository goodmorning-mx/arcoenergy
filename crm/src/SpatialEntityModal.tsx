import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './spatial-entity-modal.css';

export type SpatialEntityField = { label:string; value:ReactNode };
export type SpatialEntity = { id?:string; kind:string; title:string; subtitle?:string; status?:string; fields:SpatialEntityField[] };

export function SpatialEntityModal({entity,onClose,children}:{entity:SpatialEntity|null;onClose:()=>void;children?:ReactNode}){
  useEffect(()=>{if(!entity)return;const close=(event:KeyboardEvent)=>{if(event.key==='Escape')onClose()};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[entity,onClose]);
  if(!entity)return null;
  return createPortal(<div className="sp-entity-scrim" onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}>
    <button type="button" className="sp-entity-os-close" onClick={onClose} aria-label="Cerrar ventana de detalle" title="Cerrar">×</button>
    <section className="sp-entity-card" role="dialog" aria-modal="true" aria-labelledby="sp-entity-title">
      <header className="sp-entity-head"><div><span>{entity.kind}</span><h2 id="sp-entity-title">{entity.title}</h2>{entity.subtitle&&<p>{entity.subtitle}</p>}</div><div className="sp-entity-head-actions">{entity.status&&<span className="sp-entity-status">{entity.status}</span>}</div></header>
      <dl className="sp-entity-facts">{entity.fields.map((field,index)=><div className="sp-entity-fact" key={`${field.label}-${index}`}><dt>{field.label}</dt><dd>{field.value||'—'}</dd></div>)}</dl>
      {children&&<div className="sp-entity-extra">{children}</div>}
    </section>
  </div>,document.body);
}
