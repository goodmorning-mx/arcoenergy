import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { QuoteActivityState } from './AgenticQuoteView';
import { SpatialEntityModal, type SpatialEntity } from './SpatialEntityModal';
import './spatial-home.css';

export type SpatialInstallationPreview = {
  id: string;
  title: string;
  customerName: string;
  city: string;
  scheduledAt: string | null;
  scheduledDay: string;
  installers: string[];
  inProgress: boolean;
  panelCount?: number;
  status?: string;
};

export type SpatialAgentActivity = {
  id: string;
  title: string;
  detail: string;
  actionLabel?: string;
  tone?: 'mint' | 'amber' | 'blue';
  needsApproval?: boolean;
};
export type SpatialQuotePreview = { id:string; customerName:string; description:string; amount:number; status:string; folio?:string; city?:string; createdAt?:string };
export type SpatialHomeMetric = { id:string; label:string; value:string; detail:string; icon:string };

export type SpatialHomeProps = {
  name: string;
  quotes?: { openCount: number; openAmount: number; items:SpatialQuotePreview[]; loading?: boolean };
  operations?: {
    activeInstallations: number;
    inProgress: number;
    dueToday: number;
    dueTomorrow: number;
    todayDate: string;
    tomorrowDate: string;
    upcoming: SpatialInstallationPreview[];
    loading?: boolean;
  };
  showOperations?: boolean;
  financialSummary?: SpatialHomeMetric[];
  onOpenFinancialSummary?: (id:string) => void;
  agentActivity?: SpatialAgentActivity[];
  agentActivityLoading?: boolean;
  agenticQuoteSlot?: ReactNode;
  agenticQuoteOpen?: boolean;
  quoteActivity?: QuoteActivityState;
  onAgenticQuoteOpenChange?: (open: boolean) => void;
  onStartAgenticQuote?: () => void;
  onOpenAgenda?: () => void;
  onOpenQuotes?: () => void;
  onResumeQuote?: (quoteId:string) => void;
  onOpenInstallations?: () => void;
  onOpenAgentActivity?: () => void;
  onSelectInstallation?: (installation: SpatialInstallationPreview) => void;
  onAgentAction?: (activity: SpatialAgentActivity) => void;
};

const money = (value?: number | null) => value === undefined || value === null
  ? '—'
  : new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(value);

const dateParts = (value: string | null) => {
  if (!value) return { day: '—', month: 'Fecha pendiente', time: 'Hora pendiente' };
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return { day: '—', month: 'Fecha pendiente', time: 'Hora pendiente' };
  return {
    day: new Intl.DateTimeFormat('es-MX', { day: '2-digit' }).format(date),
    month: new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short' }).format(date),
    time: new Intl.DateTimeFormat('es-MX', { hour: '2-digit', minute: '2-digit' }).format(date),
  };
};

const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase() || 'AE';

function OperationRow({ item, onSelect, dayLabel }: { item: SpatialInstallationPreview; onSelect?: (installation: SpatialInstallationPreview) => void; dayLabel: string }) {
  const date = dateParts(item.scheduledAt);
  const assigned = item.installers.length ? item.installers.join(' · ') : 'Cuadrilla sin asignar';
  return <button type="button" className="sp-operation-row" onClick={() => onSelect?.(item)} disabled={!onSelect}>
    <span className={`sp-operation-date ${item.inProgress ? 'is-live' : ''}`}><b>{item.inProgress ? '●' : date.day}</b><small>{item.inProgress ? 'CAMPO' : dayLabel}</small></span>
    <span className="sp-operation-copy"><strong>{item.title}</strong><small>{item.customerName} · {item.city || 'Ubicación pendiente'} · {date.time}</small><span><i>{initials(item.installers[0] || '')}</i>{assigned}</span></span>
    <span className="sp-operation-arrow" aria-hidden="true">↗</span>
  </button>;
}

export function SpatialHomeView({
  name, quotes, operations, showOperations = false, financialSummary, onOpenFinancialSummary, agentActivity, agentActivityLoading = false,
  agenticQuoteSlot, agenticQuoteOpen = false, quoteActivity, onAgenticQuoteOpenChange, onStartAgenticQuote,
  onOpenAgenda, onOpenQuotes, onResumeQuote, onOpenInstallations, onOpenAgentActivity, onSelectInstallation, onAgentAction,
}: SpatialHomeProps) {
  const [activityExpanded, setActivityExpanded] = useState(false);
  const [selectedEntity, setSelectedEntity] = useState<SpatialEntity|null>(null);
  const [quotePeriod, setQuotePeriod] = useState<'all'|'today'|'yesterday'|'week'>('all');
  const [quoteSearch, setQuoteSearch] = useState('');
  const actions = agentActivity || [];
  const quoteItems = (quotes?.items || []).slice().sort((a,b)=>Date.parse(b.createdAt||'')-Date.parse(a.createdAt||''));
  const dateKey = (value?:string) => {
    if (!value) return '';
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) return '';
    const parts = new Intl.DateTimeFormat('en-US',{timeZone:'America/Cancun',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(date);
    const part = (type:Intl.DateTimeFormatPartTypes) => parts.find(item=>item.type===type)?.value||'';
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  const todayKey = dateKey(new Date().toISOString());
  const yesterdayDate = new Date(`${todayKey}T12:00:00Z`);
  yesterdayDate.setUTCDate(yesterdayDate.getUTCDate()-1);
  const yesterdayKey = yesterdayDate.toISOString().slice(0,10);
  const todayUtc = new Date(`${todayKey}T12:00:00Z`);
  const mondayOffset = (todayUtc.getUTCDay()+6)%7;
  const weekStart = new Date(todayUtc); weekStart.setUTCDate(weekStart.getUTCDate()-mondayOffset);
  const weekStartKey = weekStart.toISOString().slice(0,10);
  const visibleQuoteItems = quoteItems.filter(quote=>{
    const key = dateKey(quote.createdAt);
    const matchesSearch = `${quote.customerName} ${quote.description} ${quote.city||''}`.toLocaleLowerCase('es-MX').includes(quoteSearch.trim().toLocaleLowerCase('es-MX'));
    if (!matchesSearch) return false;
    if (quotePeriod==='all') return true;
    if (!key) return false;
    if (quotePeriod==='today') return key===todayKey;
    if (quotePeriod==='yesterday') return key===yesterdayKey;
    return key>=weekStartKey && key<=todayKey;
  });
  const inProgress = operations?.upcoming.filter(item => item.inProgress) || [];
  const today = operations?.upcoming.filter(item => !item.inProgress && item.scheduledDay === operations.todayDate) || [];
  const tomorrow = operations?.upcoming.filter(item => !item.inProgress && item.scheduledDay === operations.tomorrowDate) || [];
  const inspectOperation=(item:SpatialInstallationPreview)=>setSelectedEntity({id:item.id,kind:'Operación',title:item.title,subtitle:item.customerName,status:item.inProgress?'En campo':item.status||'Programada',fields:[{label:'Ubicación',value:item.city||'Pendiente'},{label:'Fecha',value:item.scheduledAt?new Date(item.scheduledAt).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'}):'Pendiente'},{label:'Cuadrilla',value:item.installers.join(' · ')||'Por asignar'},{label:'Sistema',value:item.panelCount?`${item.panelCount} paneles`:'Instalación solar'}]});
  const inspectQuote=(quote:SpatialQuotePreview)=>setSelectedEntity({id:quote.id,kind:'Cotización',title:quote.customerName,subtitle:quote.description,status:quote.status,fields:[{label:'Inversión',value:money(quote.amount)},{label:'Ubicación',value:quote.city||'Pendiente'},{label:'Creada',value:quote.createdAt?new Date(quote.createdAt).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'}):'—'},{label:'Propuesta',value:quote.folio||'Cotización'}]});
  useEffect(() => {
    if (!agenticQuoteOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') onAgenticQuoteOpenChange?.(false); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [agenticQuoteOpen, onAgenticQuoteOpenChange]);

  return <div className="sp-home sp-home-priority" aria-label={`Inicio de ${name}`}>
    <nav className="sp-home-shortcuts" aria-label="Accesos rápidos">
      <button type="button" className="sp-home-shortcut sp-home-shortcut-ai" onClick={onStartAgenticQuote} disabled={!agenticQuoteSlot} aria-label="Cotizador AI"><span aria-hidden="true">✦</span><b>Cotizador AI</b>{quoteActivity&&['requesting','reading','recommending'].includes(quoteActivity.stage)&&<i>{quoteActivity.stage==='requesting'?'Enviando':quoteActivity.stage==='recommending'?'Pensando':'Leyendo'}</i>}</button>
      <button type="button" className="sp-home-shortcut" onClick={onOpenQuotes} disabled={!onOpenQuotes}><span aria-hidden="true">▤</span><b>Cotizaciones</b><small>{quotes?.loading ? '…' : `${quotes?.openCount ?? 0} abiertas · ${money(quotes?.openAmount)}`}</small></button>
      <button type="button" className="sp-home-shortcut" onClick={onOpenInstallations} disabled={!onOpenInstallations}><span aria-hidden="true">⌂</span><b>Operaciones</b><small>{operations?.loading ? '…' : `${operations?.activeInstallations ?? 0} instalaciones activas`}</small></button>
    </nav>

    {financialSummary?.length ? <section className="sp-panel sp-home-financial" aria-label="Resumen financiero de demostración"><header><div><span>VISTA DEL DUEÑO</span><h2>Estado del negocio</h2></div><small>DEMO · cifras para revisión</small></header><div className="sp-home-financial-grid">{financialSummary.map(metric=><button type="button" key={metric.id} onClick={()=>onOpenFinancialSummary?.(metric.id)}><i aria-hidden="true">{metric.icon}</i><span><small>{metric.label}</small><strong>{metric.value}</strong><em>{metric.detail}</em></span><b aria-hidden="true">↗</b></button>)}</div><p>IVA trasladado e IVA acreditable: criterio contable por validar; no se presenta como cálculo fiscal.</p></section> : null}

    <section className="sp-panel sp-home-quotes">
      <div className="sp-operations-head"><div><h2>Cotizaciones</h2></div></div>
      <div className="sp-home-quote-controls"><div className="sp-home-quote-tabs" role="tablist" aria-label="Periodo de cotizaciones">{([{id:'all',label:'Todas'},{id:'today',label:'Hoy'},{id:'yesterday',label:'Ayer'},{id:'week',label:'Esta semana'}] as const).map(tab=><button type="button" role="tab" aria-selected={quotePeriod===tab.id} className={quotePeriod===tab.id?'active':''} key={tab.id} onClick={()=>setQuotePeriod(tab.id)}>{tab.label}</button>)}</div><div className="sp-home-quote-search-actions"><label className="sp-home-quote-search"><span aria-hidden="true">⌕</span><input type="search" value={quoteSearch} onChange={event=>setQuoteSearch(event.target.value)} placeholder="Buscar cotización" aria-label="Buscar cotizaciones por cliente, descripción o ciudad"/></label>{onOpenQuotes&&<button type="button" className="sp-home-quote-view-all" onClick={onOpenQuotes}>Ver todas <span>↗</span></button>}</div></div>
      {quotes?.loading?<div className="sp-operations-empty">Actualizando propuestas…</div>:visibleQuoteItems.length?<div className="sp-home-quote-grid">{visibleQuoteItems.map(quote=><article className="sp-home-quote-card" key={quote.id} onClick={()=>inspectQuote(quote)} onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();inspectQuote(quote)}}} role="button" tabIndex={0} aria-label={`Ver cotización de ${quote.customerName}`}><span className="sp-home-quote-status">{quote.status}</span><strong>{quote.customerName}</strong><small>{quote.description}{quote.city?` · ${quote.city}`:''}</small><b>{money(quote.amount)} <i>MXN</i></b><button type="button" className="sp-home-quote-resume" onClick={event=>{event.stopPropagation();onResumeQuote?.(quote.id)}} disabled={!onResumeQuote}>Retomar</button></article>)}</div>:<div className="sp-operations-empty">{quoteItems.length?'No hay cotizaciones en este periodo.':'Aún no hay propuestas abiertas.'}</div>}
    </section>

    <section className={`sp-panel sp-focus ${activityExpanded ? 'is-expanded' : ''}`}>
      <div className="sp-priority-heading"><div><span className="sp-live-indicator"/><h2>Actividad</h2></div>{actions.length > 0 && <span className="sp-filter-active">{actions.length} pendientes</span>}</div>
      <button type="button" className="sp-ai-preview" onClick={onOpenAgentActivity} disabled={!onOpenAgentActivity}><span className="sp-ai-orb">✳</span><span><b>{actions[0]?.title || 'Todo al día'}</b><small>{actions[0]?.detail || 'Las tareas que requieren atención aparecerán aquí.'}</small></span><i>↗</i></button>
      <button type="button" className="sp-agent-collapse" aria-expanded={activityExpanded} onClick={() => setActivityExpanded(value => !value)}>{activityExpanded ? 'Cerrar actividad' : 'Ver pendientes'}<span>{activityExpanded ? '⌃' : '⌄'}</span></button>
      {activityExpanded && <div className="sp-agent-expanded">{agentActivityLoading ? <div className="sp-data-empty">Actualizando actividad…</div> : actions.length ? <div className="sp-agent-items">{actions.map(item => <article className="sp-agent-item" key={item.id}><span className={`sp-agent-icon ${item.tone || 'mint'}`}>{item.tone === 'amber' ? '◈' : item.tone === 'blue' ? '◷' : '▤'}</span><div className="sp-agent-copy"><b>{item.title}</b><small>{item.detail}</small>{item.actionLabel && <button type="button" onClick={() => onAgentAction?.(item)} disabled={!onAgentAction}>{item.actionLabel} <span>→</span></button>}</div>{item.needsApproval && <span className="sp-agent-state" aria-label="Requiere revisión">•</span>}</article>)}</div> : <div className="sp-data-empty sp-agent-empty"><b>Todo al día</b><small>Cuando haya una tarea pendiente, la verás aquí.</small></div>}{onOpenAgentActivity && <button type="button" className="sp-agent-all" onClick={onOpenAgentActivity}>Hablar con el agente <b>↗</b></button>}</div>}
    </section>

    {showOperations && <section className="sp-panel sp-operations-summary">
      <div className="sp-operations-head"><div><h2>Operaciones</h2><p>Lo que ocurre hoy y mañana en campo.</p></div><div className="sp-operations-totals"><span><b>{operations?.loading ? '…' : operations?.inProgress ?? 0}</b> en instalación</span><i/><span><b>{operations?.loading ? '…' : operations?.dueToday ?? 0}</b> hoy</span><i/><span><b>{operations?.loading ? '…' : operations?.dueTomorrow ?? 0}</b> mañana</span></div></div>
      {operations?.loading ? <div className="sp-operations-empty">Sincronizando órdenes…</div> : <div className="sp-operations-columns">
        <section className="sp-operations-day"><header><span>En campo ahora</span><b>{inProgress.length}</b></header>{inProgress.length ? inProgress.map(item => <OperationRow key={item.id} item={item} onSelect={inspectOperation} dayLabel="En campo"/>) : <p>No hay instalaciones en curso.</p>}{today.length > 0 && <div className="sp-operations-subhead">Resto de hoy</div>}{today.map(item => <OperationRow key={item.id} item={item} onSelect={inspectOperation} dayLabel="Hoy"/>)}</section>
        <section className="sp-operations-day"><header><span>Mañana · {operations?.tomorrowDate ? new Intl.DateTimeFormat('es-MX',{day:'numeric',month:'short',timeZone:'UTC'}).format(new Date(`${operations.tomorrowDate}T12:00:00Z`)) : 'próximo día'}</span><b>{tomorrow.length}</b></header>{tomorrow.length ? tomorrow.map(item => <OperationRow key={item.id} item={item} onSelect={inspectOperation} dayLabel="Mañana"/>) : <p>No hay instalaciones programadas para mañana.</p>}</section>
      </div>}
      <footer className="sp-operations-footer">{onOpenAgenda && <button type="button" onClick={onOpenAgenda}>Abrir agenda <span>↗</span></button>}{onOpenInstallations && <button type="button" onClick={onOpenInstallations}>Ver instalaciones <span>↗</span></button>}</footer>
    </section>}

    <SpatialEntityModal entity={selectedEntity} onClose={()=>setSelectedEntity(null)}>{selectedEntity?.kind==='Operación'&&<div className="sp-entity-actions"><button type="button" className="primary" onClick={()=>{const item=operations?.upcoming.find(row=>row.id===selectedEntity.id);setSelectedEntity(null);if(item)onSelectInstallation?.(item);else onOpenInstallations?.()}}>Abrir instalación ↗</button></div>}{selectedEntity?.kind==='Cotización'&&<div className="sp-entity-actions"><button type="button" className="primary" onClick={()=>{const quote=quoteItems.find(row=>row.id===selectedEntity.id);setSelectedEntity(null);if(quote)onResumeQuote?.(quote.id)}}>Retomar cotización ↗</button></div>}</SpatialEntityModal>
    {agenticQuoteOpen && agenticQuoteSlot && createPortal(<div className="sp-agent-focus-scrim" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) onAgenticQuoteOpenChange?.(false); }}><section className="sp-agent-focus" role="dialog" aria-modal="true" aria-labelledby="sp-agent-focus-title"><header className="sp-agent-focus-head"><div><h2 id="sp-agent-focus-title">Cotizador AI</h2></div><button type="button" onClick={() => onAgenticQuoteOpenChange?.(false)} aria-label="Cerrar cotizador">×</button></header><div className="sp-agent-focus-body"><div className="sp-agent-focus-tool">{agenticQuoteSlot}</div></div></section></div>, document.body)}
  </div>;
}
