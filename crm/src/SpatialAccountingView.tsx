import type { ReactNode } from 'react';
import './spatial-accounting.css';

export type SpatialAccountingSection='balance'|'income'|'cash'|'accounts';
export type SpatialAccountingSectionTab={id:SpatialAccountingSection;label:string;icon:string};
export type SpatialAccountingViewProps={activeSection:SpatialAccountingSection;onSectionChange:(section:SpatialAccountingSection)=>void;sections?:SpatialAccountingSectionTab[];children:ReactNode;periodLabel?:string;projectLabel?:string;loading?:boolean};
const defaultSections:SpatialAccountingSectionTab[]=[{id:'balance',label:'Balance general',icon:'◫'},{id:'income',label:'Estado de resultados',icon:'↗'},{id:'cash',label:'Flujo de efectivo',icon:'⇄'},{id:'accounts',label:'Cuentas',icon:'▤'}];
export function SpatialAccountingView({activeSection,onSectionChange,sections=defaultSections,children,periodLabel,projectLabel,loading=false}:SpatialAccountingViewProps){
  return <main className="sp-accounting"><header className="sac-heading"><div><span className="sac-kicker">ARCO ENERGY · LIBRO FINANCIERO</span><h1>Contabilidad</h1><p>Estados financieros y cuentas derivados de movimientos registrados.</p></div><div className="sac-context">{periodLabel&&<span>{periodLabel}</span>}{projectLabel&&<span>{projectLabel}</span>}</div></header>
    <nav className="sac-tabs" aria-label="Secciones de contabilidad" role="tablist">{sections.map(section=><button key={section.id} id={`accounting-tab-${section.id}`} type="button" role="tab" aria-controls="accounting-panel" aria-selected={activeSection===section.id} className={activeSection===section.id?'active':''} onClick={()=>onSectionChange(section.id)}><span aria-hidden="true">{section.icon}</span>{section.label}</button>)}</nav>
    <section id="accounting-panel" className="sac-content" role="tabpanel" aria-labelledby={`accounting-tab-${activeSection}`} aria-busy={loading} tabIndex={0}>{loading&&<div className="sac-loading" role="status">Actualizando información financiera…</div>}{children}</section>
  </main>;
}
