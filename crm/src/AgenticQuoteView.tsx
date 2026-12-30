import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import './agentic-quote-view.css';

export type BillAnalysisResult = {
  extracted: Record<string, string | number | null>;
  panel_count?: number;
  confidence?: number | null;
  source?: string;
};
export type QuoteCatalogPackage = { panel_count:number; panel_brand:string; panel_watts:number; price_mxn:number; enabled:boolean; pricing_approved:boolean; system_kw?:number };
export type QuoteCatalogPromotion = {panel_count:number;period_label:string;generation_estimate_bimonthly:number;investment_total_mxn:number;cash_price_mxn:number;monthly_payment_mxn:number;bimonthly_payment_mxn:number;bimonthly_payment_count:number;term_months:number;enabled:boolean};
export type QuoteActivityState = { stage: 'idle'|'ready'|'requesting'|'reading'|'recommending'|'review'; title: string; detail: string };
export type QuoteHistoryItem = { id:string; customer_name:string; panel_count:number; total:number; status:string; created_at?:string; installation_city?:string };
type QuoteSurfaces = { agent:ReactNode; activity:ReactNode };
type Props = { accessToken:string; packages?:QuoteCatalogPackage[]; promotions?:QuoteCatalogPromotion[]; onContinue?:(result:BillAnalysisResult)=>void; onActivityChange?:(state:QuoteActivityState)=>void; persistenceKey?:string; freshSessionId?:string; historyQuotes?:QuoteHistoryItem[]; onResumeQuote?:(id:string)=>void; workbench?:(surfaces:QuoteSurfaces)=>ReactNode };
type QuoteWorkflowStep = 'requesting'|'processing'|'catalog'|'done'|'error';
type ChatMessage = { id:string; role:'assistant'|'user'; text:string; pending?:boolean; workflow?:QuoteWorkflowStep };

const currency = (value:number) => new Intl.NumberFormat('es-MX',{style:'currency',currency:'MXN'}).format(value||0);
const makeId=()=>globalThis.crypto?.randomUUID?.()||`demo-${Date.now()}-${Math.random().toString(36).slice(2)}`;
const newMessage = (role:ChatMessage['role'],text:string,extra:Partial<ChatMessage>={}) => ({id:makeId(),role,text,...extra});
const wait = (ms:number) => new Promise(resolve=>window.setTimeout(resolve,ms));
const workflowLabels:Record<QuoteWorkflowStep,string> = {requesting:'Preparando propuesta',processing:'Revisando datos',catalog:'Consultando catálogo DEMO',done:'Propuesta lista para revisar',error:'Proceso detenido'};

/** Local deterministic quote workbench for usability sessions. No agent, OCR, or business API calls. */
export function AgenticQuoteView({packages=[],promotions=[],onContinue,onActivityChange,persistenceKey,freshSessionId,historyQuotes=[],onResumeQuote,workbench}:Props) {
  const log=useRef<HTMLDivElement>(null);
  const storageKey=`arcoenergy-cotizador-chat:${persistenceKey||'local'}`;
  const [busy,setBusy]=useState(false);
  const [busyStage,setBusyStage]=useState<QuoteActivityState['stage']>('idle');
  const [draft,setDraft]=useState('');
  const [values,setValues]=useState<Record<string,string>>({});
  const [panelCount,setPanelCount]=useState<number|''>('');
  const [messages,setMessages]=useState<ChatMessage[]>(()=>{
    if(!freshSessionId){try{const stored=localStorage.getItem(storageKey);if(stored){const parsed=JSON.parse(stored);if(Array.isArray(parsed)&&parsed.length)return parsed as ChatMessage[];}}catch{/* Local storage may be disabled in the test browser. */}}
    return [newMessage('assistant','Hola. Dime el nombre del cliente, la ciudad y cuántos paneles necesita. También puedes elegir el paquete y completar los datos en Actividad.')];
  });
  const choices=packages.filter(item=>item.enabled&&item.pricing_approved&&item.panel_count>=4&&item.panel_count<=20).sort((a,b)=>a.panel_count-b.panel_count);
  const selectedPackage=choices.find(item=>item.panel_count===panelCount);
  const selectedPromotion=promotions.find(item=>item.panel_count===panelCount&&item.enabled);
  const ready=Boolean(selectedPackage?.pricing_approved&&values.customer_name?.trim()&&values.installation_city?.trim());

  useEffect(()=>{
    const state:QuoteActivityState=busy?{stage:busyStage==='requesting'?'requesting':'recommending',title:'Preparando propuesta DEMO',detail:'El agente ordena los datos y consulta el paquete seleccionado.'}:ready?{stage:'review',title:'Propuesta lista para revisar',detail:'Revisa cliente, ubicación y precio de catálogo antes de continuar.'}:panelCount?{stage:'ready',title:'Paquete seleccionado',detail:'Completa cliente y ciudad para revisar la propuesta.'}:{stage:'idle',title:'Cotizador listo',detail:'Describe la propuesta o elige un paquete de catálogo DEMO.'};
    onActivityChange?.(state);
  },[busy,busyStage,ready,panelCount,onActivityChange]);
  useEffect(()=>{log.current?.scrollTo({top:log.current.scrollHeight,behavior:'smooth'});if(!freshSessionId){try{localStorage.setItem(storageKey,JSON.stringify(messages));}catch{/* Local storage may be disabled in the test browser. */}}},[messages,storageKey,freshSessionId]);

  function append(message:ChatMessage){setMessages(current=>[...current,message]);return message.id;}
  function updateMessage(id:string,update:Partial<ChatMessage>){setMessages(current=>current.map(message=>message.id===id?{...message,...update}:message));}
  async function sendMessage(event?:FormEvent){
    event?.preventDefault();
    const prompt=draft.trim();if(!prompt||busy)return;
    setDraft('');append(newMessage('user',prompt));
    const countMatch=prompt.match(/\b(4|[5-9]|1\d|20)\s*(?:panel(?:es)?|m[oó]dulos?)\b/i);
    const nextCount=countMatch?Number(countMatch[1]):panelCount;
    const nameMatch=prompt.match(/\b(?:cliente\s*:?\s*|para\s+)([\p{L}][\p{L} .'-]{1,60}?)(?=\s+(?:en|ubicad[oa] en)\b|[,.;]|$)/iu);
    const cityMatch=prompt.match(/\b(?:en|ubicad[oa] en)\s+([\p{L}][\p{L} .'-]{1,40}?)(?=\s+(?:con|y|para)\b|[,.;]|$)/iu);
    const nextValues={...values,...(nameMatch?{customer_name:nameMatch[1].trim()}:{}),...(cityMatch?{installation_city:cityMatch[1].trim()}:{} )};
    if(nextCount)setPanelCount(nextCount);
    setValues(nextValues);
    const packageFound=choices.find(item=>item.panel_count===nextCount);
    const responseId=append(newMessage('assistant','',{pending:true,workflow:'requesting'}));setBusy(true);setBusyStage('requesting');
    await wait(280);setBusyStage('recommending');updateMessage(responseId,{workflow:'catalog'});
    const missing=[!nextValues.customer_name?.trim()?'nombre del cliente':'',!nextValues.installation_city?.trim()?'ciudad de instalación':'',!nextCount?'paquete de paneles':''].filter(Boolean);
    const answer=missing.length
      ? `Voy preparando la propuesta DEMO. Para dejarla lista necesito ${missing.join(', ')}. Puedes escribir esos datos aquí o completarlos en Actividad.`
      : packageFound
        ? `Preparé una propuesta DEMO de ${nextCount} paneles para ${nextValues.customer_name} en ${nextValues.installation_city}. El importe viene del catálogo aprobado; revisa el detalle antes de continuar.`
        : `No encontré un paquete de ${nextCount} paneles aprobado en el catálogo DEMO. Elige uno de los paquetes disponibles en Actividad.`;
    await wait(180);updateMessage(responseId,{pending:false,workflow:'done',text:answer});setBusy(false);setBusyStage('idle');
  }
  function handleKeyDown(event:KeyboardEvent<HTMLTextAreaElement>){if(event.key==='Enter'&&!event.shiftKey){event.preventDefault();void sendMessage();}}

  const agentSurface=<section className="aq-chat-pane" aria-label="Conversación del cotizador">
    <div className="aq-chat-heading"><span>{busy?'Preparando propuesta DEMO…':'Agente de cotización · DEMO'}</span><span className={`aq-status-dot ${busy?'is-busy':''}`} aria-hidden="true"/></div>
    <div className="aq-message-list" ref={log} role="log" aria-live="polite" aria-label="Mensajes del cotizador">
      {messages.map(message=><article className={`aq-message aq-message-${message.role}`} key={message.id}><div className={`aq-workflow aq-workflow-${message.workflow||'done'}`} aria-label={workflowLabels[message.workflow||'done']}><span className="aq-workflow-orb">{message.pending?<i/>:message.workflow==='error'?'!':'✓'}</span><span>{workflowLabels[message.workflow||'done']}</span>{message.pending&&<span className="aq-workflow-dots" aria-hidden="true"><i/><i/><i/></span>}</div>{message.text&&<p>{message.pending&&<i className="aq-thinking"/>}{message.text}</p>}</article>)}
    </div>
    <form className="aq-composer" onSubmit={sendMessage}>
      <span className="aq-attach-button aq-attach-disabled" aria-label="Análisis automático de recibo disponible después" title="Análisis de recibo: fase posterior">＋</span>
      <textarea value={draft} rows={1} placeholder="Ej. cotiza 12 paneles para Ana López en Tampico" onChange={event=>setDraft(event.target.value)} onKeyDown={handleKeyDown} aria-label="Mensaje para el cotizador" disabled={busy}/>
      <button type="submit" className="aq-send-button" disabled={!draft.trim()||busy} aria-label="Enviar mensaje">↑</button>
    </form>
    <p className="aq-demo-note">El análisis automático de recibos se evaluará en una fase posterior. Esta propuesta usa datos DEMO.</p>
  </section>;

  const activitySurface=<section className="aq-preview" aria-live="polite" aria-label="Propuesta de cotización DEMO">
    <div className="aq-preview-top"><h2>{selectedPackage?'Propuesta para revisar':'Recibo y propuesta'}</h2><span className={`aq-ready ${busy?'aq-preview-active':''} ${selectedPackage?'':'aq-preview-wait'}`}>{busy?'Preparando…':selectedPackage?'En revisión':'Lista para iniciar'}</span></div>
    <div className="aq-manual-fields"><label>Nombre del cliente<input value={values.customer_name||''} onChange={event=>setValues(current=>({...current,customer_name:event.target.value}))} placeholder="Nombre completo" autoComplete="name"/></label><label>Ciudad de instalación<input value={values.installation_city||''} onChange={event=>setValues(current=>({...current,installation_city:event.target.value}))} placeholder="Ej. Tampico" autoComplete="address-level2"/></label></div>
    <section className="aq-package-select"><div className="aq-package-heading"><h3>Elige un paquete</h3><p>Precio de catálogo DEMO aprobado.</p></div>{choices.length?<div className="aq-package-grid">{choices.map(item=>{const promotion=promotions.find(candidate=>candidate.panel_count===item.panel_count&&candidate.enabled);const selected=item.panel_count===panelCount;return <button type="button" key={item.panel_count} className={`aq-package-option ${selected?'is-selected':''}`} aria-pressed={selected} onClick={()=>setPanelCount(item.panel_count)}><span className="aq-package-size">{item.panel_count} paneles</span><span className="aq-package-brand">{item.panel_brand} · {item.panel_watts} W</span><strong>{(item.system_kw||item.panel_count*item.panel_watts/1000).toFixed(2)} kWp</strong><span className="aq-package-price">{currency(item.price_mxn)}</span>{promotion&&<small>{currency(promotion.monthly_payment_mxn)} / mes · {promotion.term_months} meses</small>}</button>})}</div>:<p>No hay paquetes aprobados en el catálogo. Configura un paquete antes de preparar una propuesta.</p>}</section>
    {selectedPackage&&<section className="aq-quote-live-summary"><h3>Resumen actual</h3><dl><div><dt>Cliente</dt><dd>{values.customer_name||'Pendiente'}</dd></div><div><dt>Instalación</dt><dd>{values.installation_city||'Pendiente'}</dd></div><div><dt>Sistema</dt><dd>{selectedPackage.panel_count} paneles · {selectedPackage.panel_brand} {selectedPackage.panel_watts} W</dd></div><div><dt>Inversión DEMO</dt><dd>{currency(selectedPackage.price_mxn)}</dd></div><div><dt>Pago</dt><dd>{selectedPromotion?.period_label||'Forma de pago por elegir en el siguiente paso'}</dd></div></dl></section>}
    <button type="button" className="aq-primary" disabled={!ready||busy} onClick={()=>{if(!selectedPackage)return;const nextResult:BillAnalysisResult={source:'Selección manual · catálogo DEMO',panel_count:selectedPackage.panel_count,extracted:{customer_name:values.customer_name||'',installation_city:values.installation_city||''}};onContinue?.(nextResult)}}>Continuar a la cotización <span>→</span></button>
    {historyQuotes.length>0&&<section className="aq-history" aria-label="Historial de cotizaciones"><div className="aq-history-heading"><h2>Retomar una cotización</h2><span>{historyQuotes.length} abiertas</span></div><div className="aq-history-list">{historyQuotes.map(quote=><button type="button" className="aq-history-item" key={quote.id} onClick={()=>onResumeQuote?.(quote.id)} disabled={!onResumeQuote}><span><strong>{quote.customer_name}</strong><small>{quote.panel_count} paneles{quote.installation_city?` · ${quote.installation_city}`:''}</small></span><b>{currency(quote.total)}</b><i aria-hidden="true">↗</i></button>)}</div></section>}
  </section>;

  return workbench?workbench({agent:agentSurface,activity:activitySurface}):<section className="aq-view" aria-label="Cotizador"><div className="aq-layout">{agentSurface}{activitySurface}</div></section>;
}
