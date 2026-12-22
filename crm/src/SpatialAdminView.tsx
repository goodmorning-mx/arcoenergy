import { useEffect, useState, type ReactNode } from 'react';
import './spatial-admin.css';

export type SpatialAdminSection='team'|'files'|'history'|'review';
export type SpatialAdminSlots=Record<SpatialAdminSection,ReactNode>;
export type SpatialAdminProps={slots:SpatialAdminSlots;canManageTeam:boolean;canManageFiles:boolean;canReviewHistory:boolean;initialSection?:SpatialAdminSection;onSectionChange?:(section:SpatialAdminSection)=>void;onSearch?:(section:SpatialAdminSection,query:string)=>void;onPrimaryAction?:(section:SpatialAdminSection)=>void};
const sections:Array<{id:SpatialAdminSection;label:string;description:string;action:string}>=[{id:'team',label:'Equipo',description:'Usuarios, roles y accesos.',action:'Invitar usuario'},{id:'files',label:'Drive / Files',description:'Documentos y archivos del negocio.',action:'Subir archivo'},{id:'history',label:'History cards',description:'Registro de las solicitudes y sus iteraciones.',action:'Nueva history card'},{id:'review',label:'Revisión',description:'Validación de storycards con los stakeholders.',action:'Revisar storycards'}];
export function SpatialAdminView({slots,canManageTeam,canManageFiles,canReviewHistory,initialSection='team',onSectionChange,onSearch,onPrimaryAction}:SpatialAdminProps){
 const [section,setSection]=useState<SpatialAdminSection>(initialSection);const [query,setQuery]=useState('');
 useEffect(()=>{setSection(initialSection);setQuery('')},[initialSection]);
 const permissions:Record<SpatialAdminSection,boolean>={team:canManageTeam,files:canManageFiles,history:canManageTeam,review:canReviewHistory};
 const available=sections.filter(item=>permissions[item.id]);const active=available.find(item=>item.id===section)||available[0];
 function select(next:SpatialAdminSection){setSection(next);setQuery('');onSectionChange?.(next)}
 if(!active)return <main className="sad-view"><div className="sad-empty">No tienes acceso a estas herramientas administrativas.</div></main>;
 return <main className="sad-view"><header className="sad-head">{onPrimaryAction&&<button className="sad-action" onClick={()=>onPrimaryAction(active.id)}>{active.action} <span>＋</span></button>}</header>
  <nav className="sad-tabs" aria-label="Administración">{available.map(item=><button key={item.id} className={active.id===item.id?'active':''} aria-current={active.id===item.id?'page':undefined} onClick={()=>select(item.id)}>{item.label}</button>)}</nav>
  {onSearch&&<label className="sad-search"><span>⌕</span><input value={query} onChange={e=>{setQuery(e.target.value);onSearch(active.id,e.target.value)}} placeholder={`Buscar en ${active.label.toLowerCase()}`} aria-label={`Buscar en ${active.label}`}/></label>}
  <section className="sad-content" aria-label={active.label}>{slots[active.id]}</section>
 </main>;
}
