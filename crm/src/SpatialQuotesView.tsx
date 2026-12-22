import { useEffect, useMemo, useState } from 'react';
import { AgenticQuoteView, type QuoteCatalogPackage } from './AgenticQuoteView';
import { SpatialEntityModal } from './SpatialEntityModal';
import './spatial-quotes.css';

export type SpatialQuote = {
  id:string; folio:string; customer_name:string; panel_count:number; panel_brand?:string; panel_watts?:number;
  total:number; status:string; payment_method?:string; installation_city?:string; created_at?:string; pricing_approved?:boolean;
};
type Props = {
  quotes:SpatialQuote[]; loading:boolean; canWrite:boolean;
  onCreate:(panelCount?:number, customerName?:string)=>void; onDownload:(quote:SpatialQuote)=>void; onShare:(quote:SpatialQuote)=>void;
  onMarkSent:(quote:SpatialQuote)=>void; onAccept:(quote:SpatialQuote)=>void;
  accessToken?:string; packages?:QuoteCatalogPackage[]; shareBusyId?:string;
  resumeQuoteId?:string; onResumeQuoteHandled?:()=>void;
};
const money=(value:number)=>new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value||0);
const statusLabel:Record<string,string>={draft:'Borrador',sent:'Enviada',accepted:'Aceptada',rejected:'No aceptada',expired:'Vencida'};

export function SpatialQuotesView({quotes,loading,canWrite,onCreate,onDownload,onShare,onMarkSent,onAccept,accessToken='',packages=[],shareBusyId,resumeQuoteId,onResumeQuoteHandled}:Props){
  const [query,setQuery]=useState('');const [filter,setFilter]=useState('all');
  const [agenticOpen,setAgenticOpen]=useState(false);
  const [selectedQuote,setSelectedQuote]=useState<SpatialQuote|null>(null);
  const rows=useMemo(()=>quotes.filter(q=>(filter==='all'||q.status===filter)&&`${q.folio} ${q.customer_name} ${q.installation_city||''}`.toLowerCase().includes(query.toLowerCase())),[quotes,filter,query]);
  useEffect(()=>{if(!resumeQuoteId||loading)return;const target=document.getElementById(`sp-quote-${resumeQuoteId}`);if(!target)return;target.scrollIntoView({behavior:'smooth',block:'center'});const timer=window.setTimeout(()=>onResumeQuoteHandled?.(),2600);return()=>window.clearTimeout(timer)},[resumeQuoteId,loading,rows,onResumeQuoteHandled]);
  return <main className="sq-view">
    <header className="sq-heading"><div><h1>Cotizaciones</h1></div><div className="sq-actions"><button type="button" className="sq-ai-action" onClick={()=>setAgenticOpen(open=>!open)} disabled={!canWrite} aria-expanded={agenticOpen} aria-controls="sq-ai-panel">✦ {agenticOpen?'Cerrar cotizador':'Cotizar con IA'}</button><button type="button" className="sq-create" onClick={()=>onCreate()} disabled={!canWrite}>＋ Crear cotización</button></div></header>
    {agenticOpen&&<section className="sq-ai-panel" id="sq-ai-panel"><div className="sq-ai-panel-head"><div><span>✦ COTIZADOR AGÉNTICO</span><strong>Analiza el recibo y revisa la propuesta</strong></div><button type="button" onClick={()=>setAgenticOpen(false)} aria-label="Cerrar cotizador">×</button></div><AgenticQuoteView accessToken={accessToken} packages={packages} onContinue={result=>{setAgenticOpen(false);onCreate(result.panel_count, String(result.extracted.customer_name||''))}}/></section>}
    <section className="sq-tools"><label className="sq-search"><span>⌕</span><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Buscar folio, cliente o ciudad" aria-label="Buscar cotizaciones"/></label><div className="sq-filters" role="group" aria-label="Filtrar por estado">{[['all','Todas'],['draft','Borrador'],['sent','Enviadas'],['accepted','Aceptadas']].map(([value,label])=><button type="button" key={value} aria-pressed={filter===value} className={filter===value?'active':''} onClick={()=>setFilter(value)}>{label}</button>)}</div></section>
    {loading?<div className="sq-empty">Cargando cotizaciones…</div>:rows.length===0?<div className="sq-empty"><span>✧</span><strong>{quotes.length?'No encontramos cotizaciones':'Todavía no hay cotizaciones'}</strong><small>{quotes.length?'Cambia los filtros o la búsqueda.':'Crea una propuesta para iniciar el seguimiento comercial.'}</small></div>:<div className="sq-grid">{rows.map(q=><article id={`sp-quote-${q.id}`} className={`sq-card ${resumeQuoteId===q.id?'is-resuming':''}`} key={q.id} role="button" tabIndex={0} aria-label={`Ver cotización ${q.folio} de ${q.customer_name}`} onClick={()=>setSelectedQuote(q)} onKeyDown={event=>{if(event.target===event.currentTarget&&(event.key==='Enter'||event.key===' ')){event.preventDefault();setSelectedQuote(q)}}}>
      <div className="sq-card-top"><span className="sq-folio">{q.folio}</span><span className={`sq-status sq-${q.status}`}>{statusLabel[q.status]||q.status}</span></div>
      <h2>{q.customer_name}</h2><p className="sq-system">{q.panel_count} paneles{q.panel_brand?` · ${q.panel_brand}`:''}{q.panel_watts?` ${q.panel_watts} W`:''}</p>
      <div className="sq-total"><small>INVERSIÓN</small><strong>{money(q.total)}</strong></div>
      <div className="sq-meta"><span>{q.installation_city||'Ubicación pendiente'}</span><span>{q.payment_method||'Forma de pago pendiente'}</span></div>
      <footer><button type="button" onClick={event=>{event.stopPropagation();onDownload(q)}}>PDF</button><button type="button" onClick={event=>{event.stopPropagation();onShare(q)}} disabled={shareBusyId===q.id}>{shareBusyId===q.id?'Preparando…':'Compartir'}</button>{canWrite&&q.status==='draft'&&<button type="button" onClick={event=>{event.stopPropagation();onMarkSent(q)}}>Marcar enviada</button>}{canWrite&&q.status==='sent'&&<button type="button" className="sq-accept" onClick={event=>{event.stopPropagation();onAccept(q)}}>Aceptar</button>}</footer>
    </article>)}</div>}
    <SpatialEntityModal entity={selectedQuote?{id:selectedQuote.id,kind:'Cotización',title:selectedQuote.customer_name,subtitle:`${selectedQuote.panel_count} paneles${selectedQuote.panel_brand?` · ${selectedQuote.panel_brand}`:''}${selectedQuote.panel_watts?` ${selectedQuote.panel_watts} W`:''}`,status:statusLabel[selectedQuote.status]||selectedQuote.status,fields:[{label:'Inversión',value:money(selectedQuote.total)},{label:'Ciudad',value:selectedQuote.installation_city||'Pendiente'},{label:'Forma de pago',value:selectedQuote.payment_method||'Pendiente'},{label:'Folio',value:selectedQuote.folio},{label:'Creada',value:selectedQuote.created_at?new Date(selectedQuote.created_at).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'}):'—'},{label:'Paquete',value:`${selectedQuote.panel_count} paneles`}]}:null} onClose={()=>setSelectedQuote(null)}>
      {selectedQuote&&<div className="sp-entity-actions"><button type="button" onClick={()=>onDownload(selectedQuote)}>Descargar PDF</button><button type="button" onClick={()=>onShare(selectedQuote)} disabled={shareBusyId===selectedQuote.id}>{shareBusyId===selectedQuote.id?'Preparando…':'Compartir'}</button>{canWrite&&selectedQuote.status==='draft'&&<button type="button" onClick={()=>onMarkSent(selectedQuote)}>Marcar enviada</button>}{canWrite&&selectedQuote.status==='sent'&&<button type="button" className="primary" onClick={()=>onAccept(selectedQuote)}>Aceptar cotización</button>}</div>}
    </SpatialEntityModal>
  </main>;
}
