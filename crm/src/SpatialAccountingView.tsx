import type { KeyboardEvent, ReactNode } from 'react';
import './spatial-accounting.css';

export type SpatialAccountingSection='balance'|'income'|'cash'|'accounts';
export type SpatialAccountingSectionTab={id:SpatialAccountingSection;label:string;icon:string};
export type SpatialAccountingViewProps={activeSection:SpatialAccountingSection;onSectionChange:(section:SpatialAccountingSection)=>void;sections?:SpatialAccountingSectionTab[];children:ReactNode;periodLabel?:string;projectLabel?:string;loading?:boolean};
const defaultSections:SpatialAccountingSectionTab[]=[{id:'balance',label:'Balance general',icon:'◫'},{id:'income',label:'Estado de resultados',icon:'↗'},{id:'cash',label:'Flujo de efectivo',icon:'⇄'},{id:'accounts',label:'Cuentas',icon:'▤'}];
export function SpatialAccountingView({activeSection,onSectionChange,sections=defaultSections,children,periodLabel,projectLabel,loading=false}:SpatialAccountingViewProps){
  const moveTab=(event:KeyboardEvent<HTMLElement>)=>{const current=sections.findIndex(section=>section.id===activeSection);let next=current;if(event.key==='ArrowRight')next=(current+1)%sections.length;else if(event.key==='ArrowLeft')next=(current-1+sections.length)%sections.length;else if(event.key==='Home')next=0;else if(event.key==='End')next=sections.length-1;else return;event.preventDefault();onSectionChange(sections[next].id);document.getElementById(`accounting-tab-${sections[next].id}`)?.focus();};
  return <main className="sp-accounting"><header className="sac-heading"><p>Estados financieros y cuentas derivados de movimientos registrados.</p><div className="sac-context">{periodLabel&&<span>Periodo · {periodLabel}</span>}{projectLabel&&<span>{projectLabel}</span>}<span className="sac-validation" title="El criterio de cálculo fiscal aún requiere validación del contador.">IVA · criterio por validar</span></div></header>
    <nav className="sac-tabs" aria-label="Secciones de contabilidad" role="tablist" onKeyDown={moveTab}>{sections.map(section=><button key={section.id} id={`accounting-tab-${section.id}`} type="button" role="tab" tabIndex={activeSection===section.id?0:-1} aria-controls="accounting-panel" aria-selected={activeSection===section.id} className={activeSection===section.id?'active':''} onClick={()=>onSectionChange(section.id)}><span aria-hidden="true">{section.icon}</span>{section.label}</button>)}</nav>
    <section id="accounting-panel" className="sac-content" role="tabpanel" aria-labelledby={`accounting-tab-${activeSection}`} aria-busy={loading} tabIndex={0}>{loading&&<div className="sac-loading" role="status">Actualizando información financiera…</div>}{children}</section>
  </main>;
}
