import { useEffect, useMemo, useState } from 'react';
import './spatial-clients.css';

export type SpatialCustomer = {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string;
  address: string;
  status: string;
  source: string;
  created_at?: string;
};

export type SpatialQuote = {
  id: string;
  folio: string;
  customer_id: string;
  customer?: SpatialCustomer;
  panel_count: number;
  panel_brand: string;
  panel_watts: number;
  inverter: string;
  payment_method: string;
  total: number;
  status: string;
  pricing_approved: boolean;
  installation_city: string;
  installation_address: string;
  created_at: string;
};

export type SpatialClientsViewProps = {
  customers: SpatialCustomer[];
  quotes: SpatialQuote[];
  accountBalances?: Array<{ customer_id: string; balance: number }>;
  loading?: boolean;
  canWrite?: boolean;
  onSelectCustomer: (customer: SpatialCustomer) => void;
  onCreateCustomer?: () => void;
  onCreateQuote: (customer?: SpatialCustomer) => void;
  onDownloadQuote: (quote: SpatialQuote) => void;
  onShareQuote: (quote: SpatialQuote) => void;
  onMarkSent: (quote: SpatialQuote) => void;
  onAcceptQuote: (quote: SpatialQuote) => void;
  shareBusyId?: string;
};

function money(amount: number) {
  return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(amount || 0);
}

function initials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toLocaleUpperCase('es-MX') || 'CL';
}

function statusLabel(status: string) {
  return ({ draft: 'Borrador', sent: 'Enviada', accepted: 'Aceptada', rejected: 'No aceptada', expired: 'Vencida' } as Record<string, string>)[status] || status || 'Sin estado';
}

function statusKind(status: string) {
  if (status === 'accepted') return 'sent';
  if (status === 'sent') return 'review';
  return 'draft';
}

function quoteDate(date: string) {
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(date);
  const parsed = new Date(dateOnly ? `${date}T12:00:00` : date);
  return Number.isNaN(parsed.getTime()) ? 'Fecha pendiente' : parsed.toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
}

export function SpatialClientsView({
  customers,
  quotes,
  accountBalances = [],
  loading = false,
  canWrite = false,
  onSelectCustomer,
  onCreateCustomer,
  onCreateQuote,
  onDownloadQuote,
  onShareQuote,
  onMarkSent,
  onAcceptQuote,
  shareBusyId = '',
}: SpatialClientsViewProps) {
  const [selectedCustomerId, setSelectedCustomerId] = useState('');
  const [query, setQuery] = useState('');
  const [detailsOpen, setDetailsOpen] = useState(false);
  const normalizedQuery = query.trim().toLocaleLowerCase('es-MX');

  const quotesByCustomer = useMemo(() => {
    const grouped = new Map<string, SpatialQuote[]>();
    for (const quote of quotes) {
      grouped.set(quote.customer_id, [...(grouped.get(quote.customer_id) || []), quote]);
    }
    for (const rows of grouped.values()) rows.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
    return grouped;
  }, [quotes]);

  const visibleCustomers = useMemo(() => {
    const byId = new Map(customers.map(customer => [customer.id, customer]));
    for (const quote of quotes) {
      if (quote.customer && !byId.has(quote.customer_id)) byId.set(quote.customer_id, quote.customer);
    }
    const searchCustomer = (customer: SpatialCustomer) => {
      const customerQuotes = quotesByCustomer.get(customer.id) || [];
      return `${customer.name} ${customer.city || ''} ${customer.address || ''} ${customer.phone || ''} ${customer.email || ''} ${customerQuotes.map(quote => `${quote.folio} ${quote.status} ${quote.panel_count} ${quote.panel_brand}`).join(' ')}`.toLocaleLowerCase('es-MX').includes(normalizedQuery);
    };
    return [...byId.values()].filter(searchCustomer).sort((a, b) => {
      const aDate = quotesByCustomer.get(a.id)?.[0]?.created_at || '';
      const bDate = quotesByCustomer.get(b.id)?.[0]?.created_at || '';
      return Date.parse(bDate) - Date.parse(aDate) || a.name.localeCompare(b.name, 'es-MX');
    });
  }, [customers, quotes, quotesByCustomer, normalizedQuery]);

  useEffect(() => {
    if (!visibleCustomers.length) {
      setSelectedCustomerId('');
      return;
    }
    if (!visibleCustomers.some(customer => customer.id === selectedCustomerId)) setSelectedCustomerId(visibleCustomers[0].id);
  }, [visibleCustomers, selectedCustomerId]);

  const selectedCustomer = visibleCustomers.find(customer => customer.id === selectedCustomerId) || null;
  const selectedQuote = selectedCustomer ? quotesByCustomer.get(selectedCustomer.id)?.[0] || null : null;
  const visibleQuoteCount = visibleCustomers.reduce((count, customer) => count + (quotesByCustomer.get(customer.id)?.length || 0), 0);
  const balanceByCustomer = useMemo(() => new Map(accountBalances.map(row => [row.customer_id, Number(row.balance)])), [accountBalances]);

  function selectCustomer(customer: SpatialCustomer) {
    setSelectedCustomerId(customer.id);
    setDetailsOpen(false);
    onSelectCustomer(customer);
  }

  return <section className="spatial-clients" aria-label="Clientes y cotizaciones">
    <header className="spatial-clients__heading">
      <div className="spatial-clients__intro">
        <span className="spatial-eyebrow">RELACIONES · PROPUESTAS</span>
        <h1>Clientes</h1>
        <p>Consulta la cartera y las cotizaciones vinculadas a cada cliente.</p>
      </div>
      <div className="spatial-clients__heading-tools">
        {canWrite && <button type="button" className="spatial-create-customer" onClick={onCreateCustomer} disabled={!onCreateCustomer}>＋ Agregar cliente</button>}
        <div className="spatial-clients__quick-stat" aria-live="polite"><span className="spatial-clients__quick-stat-icon" aria-hidden="true">↗</span><span><b>{visibleQuoteCount} cotizaciones</b><small>{visibleCustomers.length} clientes visibles</small></span></div>
        <label className="spatial-search">
          <span aria-hidden="true">⌕</span>
          <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar cliente o folio" aria-label="Buscar por nombre, ubicación, contacto o folio de cotización" />
          {query && <button type="button" onClick={() => setQuery('')} aria-label="Limpiar búsqueda">×</button>}
        </label>
      </div>
    </header>

    <div className="spatial-clients__workspace">
      <aside className="spatial-client-list" aria-label="Clientes y propuestas recientes">
        <div className="spatial-panel-title">
          <div><span className="spatial-eyebrow">CARTERA COMERCIAL</span><h2>Propuestas recientes</h2></div>
          <span className="spatial-panel-count" aria-label={`${visibleCustomers.length} clientes`}>{visibleCustomers.length.toString().padStart(2, '0')}</span>
        </div>
        <div className="spatial-client-list__items" aria-live="polite" aria-busy={loading}>
          {visibleCustomers.map(customer => {
            const latestQuote = quotesByCustomer.get(customer.id)?.[0];
            const selected = selectedCustomerId === customer.id;
            return <button
              type="button"
              className={`spatial-client-row ${selected ? 'is-active' : ''}`}
              key={customer.id}
              onClick={() => selectCustomer(customer)}
              aria-pressed={selected}
            >
              <span className="spatial-avatar" aria-hidden="true">{initials(customer.name)}</span>
              <span className="spatial-client-row__body">
                <span className="spatial-client-row__top"><b>{customer.name}</b>{latestQuote && <i className={`spatial-status spatial-status--${statusKind(latestQuote.status)}`}>{statusLabel(latestQuote.status)}</i>}</span>
                <small>{customer.city || customer.address || 'Ubicación pendiente'}</small>
                <span className="spatial-client-row__quote">{latestQuote ? <><span>{latestQuote.folio} · {quoteDate(latestQuote.created_at)}</span><strong>{money(latestQuote.total)}</strong></> : <span>Sin cotizaciones registradas</span>}</span>
                {balanceByCustomer.has(customer.id) && <span className="spatial-client-row__balance"><small>Saldo de subcuenta</small><strong>{money(balanceByCustomer.get(customer.id) || 0)}</strong></span>}
              </span>
              <span className="spatial-client-row__arrow" aria-hidden="true">↗</span>
            </button>;
          })}
          {!loading && !visibleCustomers.length && <div className="spatial-empty"><span aria-hidden="true">⌕</span><b>{query ? 'Sin resultados' : 'Aún no hay clientes'}</b><small>{query ? 'Prueba con otro nombre, ciudad, contacto o folio.' : 'Los clientes registrados aparecerán aquí junto con sus propuestas.'}</small></div>}
          {loading && <div className="spatial-empty" role="status"><span className="spatial-loading-dot"/><b>Cargando cartera</b><small>Sincronizando clientes y cotizaciones.</small></div>}
        </div>
        <div className="spatial-client-list__footer"><span className="spatial-live-dot"/> Datos sincronizados con Arco Energy</div>
      </aside>

      <article className={`spatial-proposal-card ${selectedCustomer ? '' : 'is-empty'}`} aria-live="polite">
        <div className="spatial-proposal-card__wash" aria-hidden="true"/>
        <div className="spatial-proposal-card__art" aria-hidden="true"><span/><span/><span/><i/><i/><i/></div>
        {selectedCustomer && selectedQuote ? <div className="spatial-proposal-card__content">
          <div className="spatial-proposal-card__topline"><span className="spatial-eyebrow">COTIZACIÓN MÁS RECIENTE</span><span className="spatial-proposal-folio">{selectedQuote.folio}</span></div>
          <div className="spatial-proposal-client"><span className="spatial-avatar spatial-avatar--large" aria-hidden="true">{initials(selectedCustomer.name)}</span><div><small>CLIENTE</small><h2>{selectedCustomer.name}</h2><p>{selectedCustomer.city || selectedCustomer.address || 'Ubicación pendiente'}</p></div></div>
          <div className="spatial-proposal-system"><span aria-hidden="true">☼</span><div><small>SISTEMA FOTOVOLTAICO</small><b>{selectedQuote.panel_count} paneles <i>·</i> {(selectedQuote.panel_count * selectedQuote.panel_watts / 1000).toFixed(2)} kWp</b><p>{selectedQuote.panel_brand} · {selectedQuote.panel_watts} W · Inversor {selectedQuote.inverter}</p></div></div>
          <div className="spatial-proposal-investment"><div><small>INVERSIÓN COTIZADA</small><strong>{money(selectedQuote.total)}<i>MXN</i></strong></div><span className="spatial-proposal-payment"><b>{selectedQuote.pricing_approved ? 'Precio aprobado' : 'Revisión pendiente'}</b><small>{selectedQuote.payment_method || 'Forma de pago pendiente'}</small></span></div>
          {balanceByCustomer.has(selectedCustomer.id) && <div className="spatial-proposal-balance"><span><small>SUBCUENTA · CUENTAS POR COBRAR</small><b>Saldo actual del cliente</b></span><strong>{money(balanceByCustomer.get(selectedCustomer.id) || 0)}</strong></div>}
          <div className="spatial-proposal-bottom"><span className={`spatial-status spatial-status--${statusKind(selectedQuote.status)}`}><i/> {statusLabel(selectedQuote.status)}</span><small>{quoteDate(selectedQuote.created_at)}</small><button type="button" onClick={() => setDetailsOpen(open => !open)} aria-expanded={detailsOpen}>{detailsOpen ? 'Ocultar resumen' : 'Ver resumen'} <span>{detailsOpen ? '−' : '＋'}</span></button></div>
          {detailsOpen && <div className="spatial-proposal-details"><div><small>FORMA DE PAGO</small><b>{selectedQuote.payment_method || 'No especificada'}</b></div><div><small>INVERSOR</small><b>{selectedQuote.inverter || 'No especificado'}</b></div><div><small>UBICACIÓN DE INSTALACIÓN</small><b>{selectedQuote.installation_address || selectedCustomer.address || 'Domicilio pendiente'} · {selectedQuote.installation_city || selectedCustomer.city || 'Ciudad pendiente'}</b></div><div><small>ESTADO DEL PRECIO</small><b>{selectedQuote.pricing_approved ? 'Aprobado' : 'Pendiente de aprobación'}</b></div></div>}
          <div className="spatial-proposal-actions"><button type="button" onClick={() => onDownloadQuote(selectedQuote)}>Descargar PDF</button><button type="button" onClick={() => onShareQuote(selectedQuote)} disabled={shareBusyId === selectedQuote.id}>{shareBusyId === selectedQuote.id ? 'Preparando…' : 'Compartir'}</button>{canWrite && selectedQuote.status === 'draft' && <button type="button" onClick={() => onMarkSent(selectedQuote)}>Marcar enviada</button>}{canWrite && selectedQuote.status === 'sent' && <button type="button" onClick={() => onAcceptQuote(selectedQuote)}>Registrar aceptación</button>}</div>
        </div> : selectedCustomer ? <div className="spatial-proposal-empty"><span className="spatial-avatar spatial-avatar--large" aria-hidden="true">{initials(selectedCustomer.name)}</span><span className="spatial-eyebrow">CLIENTE SELECCIONADO</span><h2>{selectedCustomer.name}</h2><p>Este cliente aún no tiene cotizaciones. Cuando registres una propuesta, aparecerá aquí.</p>{canWrite && <button type="button" onClick={() => onCreateQuote(selectedCustomer)}>Crear cotización</button>}</div> : <div className="spatial-proposal-empty"><span aria-hidden="true">⌕</span><h2>{query ? 'No encontramos clientes' : loading ? 'Cargando información' : 'Tu cartera empieza aquí'}</h2><p>{query ? 'Prueba otra búsqueda para localizar un cliente o una cotización.' : loading ? 'Estamos sincronizando los datos del CRM.' : 'Los clientes y sus cotizaciones aparecerán aquí al registrarlos en el CRM.'}</p></div>}
      </article>
    </div>
  </section>;
}
