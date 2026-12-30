import { useMemo, useState } from 'react';
import './spatial-operations.css';

export type OperationInventoryItem = { id: string; code?: string | null; name: string; category?: string; subcategory?: string; unit: string; quantity: number; available_quantity?: number; minimum_quantity: number; unit_cost?: number; active?: boolean };
export type OperationMovement = { id: string; folio?: string; item_name: string; signed_quantity: number; unit: string; movement_type: string; created_at: string; created_by: string; reason?: string; supplier_name?: string; invoice_reference?: string };
export type OperationPackage = { id: string; panel_count: number; panel_brand: string; panel_watts: number; price_mxn: number; structure_name: string; default_inverter: string; enabled: boolean; pricing_approved: boolean; payment_methods: string[] };
export type OperationPromotion = { id: string; panel_count: number; period_label: string; generation_estimate_bimonthly: number; list_price_mxn: number; down_payment_percent: number; term_months: number; monthly_payment_mxn: number; bimonthly_payment_mxn: number; cash_price_mxn: number; enabled: boolean };
type Tab = 'inventario' | 'catalogo';
const peso = (n: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(Number(n) || 0);
const movementDate = (value: string) => { const date = new Date(value); return Number.isNaN(date.getTime()) ? 'Fecha pendiente' : new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date); };

export function SpatialOperationsView({ items, movements, packages, promotions, canReadCosts = false, canManageInventory = false, canIssueInventory = false, canManageCatalog = false, onInventoryAction, onEditPackage, onEditPromotion }: {
  items: OperationInventoryItem[]; movements: OperationMovement[]; packages: OperationPackage[]; promotions: OperationPromotion[]; canReadCosts?: boolean; canManageInventory?: boolean; canIssueInventory?: boolean; canManageCatalog?: boolean;
  onInventoryAction?: (action: 'product' | 'entry' | 'exit' | 'kardex' | 'reports' | 'settings') => void; onEditPackage?: (item: OperationPackage) => void; onEditPromotion?: (item: OperationPromotion) => void;
}) {
  const [tab, setTab] = useState<Tab>('inventario');
  const [query, setQuery] = useState('');
  const visible = useMemo(() => items.filter(item => (item.name + ' ' + (item.code || '') + ' ' + (item.category || '')).toLowerCase().includes(query.toLowerCase())), [items, query]);
  const low = items.filter(item => (item.available_quantity ?? item.quantity) <= item.minimum_quantity)
    .sort((a, b) => ((a.available_quantity ?? a.quantity) - a.minimum_quantity) - ((b.available_quantity ?? b.quantity) - b.minimum_quantity));
  const stockValue = items.reduce((sum, item) => sum + Number(item.unit_cost || 0) * Number(item.quantity || 0), 0);
  const latestMovements = movements.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 6);
  const availableUnits = items.reduce((sum, item) => sum + Number(item.available_quantity ?? item.quantity), 0);

  return <section className="spatial-operations" aria-label="Inventario Arco Energy">
    <header className="sop-heading"><div><h1>Inventario</h1></div><div className="sop-actions">
      {tab === 'inventario' && <>{canManageInventory&&<button onClick={() => onInventoryAction?.('entry')}>＋ Entrada</button>}{(canManageInventory||canIssueInventory)&&<button className="sop-primary" onClick={() => onInventoryAction?.('exit')}>＋ Salida</button>}</>}
      {tab === 'catalogo' && canManageCatalog && <button className="sop-primary" onClick={() => packages[0] && onEditPackage?.(packages[0])}>Editar catálogo</button>}
    </div></header>
    <div className="sop-tabs" role="tablist" aria-label="Vistas de operaciones">
      <button role="tab" aria-selected={tab === 'inventario'} className={tab === 'inventario' ? 'active' : ''} onClick={() => setTab('inventario')}>▦ Inventario</button>
      <button role="tab" aria-selected={tab === 'catalogo'} className={tab === 'catalogo' ? 'active' : ''} onClick={() => setTab('catalogo')}>▤ Catálogo de paquetes</button>
    </div>
    {tab === 'inventario' ? <>
      <div className="sop-home-intro"><div><span>ESTADO DEL INVENTARIO</span><p>Un vistazo a las existencias, los artículos que requieren atención y la actividad más reciente.</p></div><div className="sop-home-context"><b>{items.length} artículos</b><i /> {availableUnits.toLocaleString('es-MX')} unidades disponibles</div></div>
      <div className="sop-metrics">
        <article><span>ARTÍCULOS ACTIVOS</span><b>{items.filter(item => item.active !== false).length}</b><small>En el catálogo de inventario</small></article>
        <article className={low.length ? 'has-warning' : ''}><span>REQUIEREN REABASTO</span><b className="warn">{low.length}</b><small>En su mínimo o por debajo</small></article>
        <article><span>UNIDADES DISPONIBLES</span><b>{availableUnits.toLocaleString('es-MX')}</b><small>Stock listo para asignar</small></article>
        <article><span>VALOR DE INVENTARIO</span><b>{canReadCosts ? peso(stockValue) : '••••••'}</b><small>{canReadCosts ? 'Costo estimado del stock' : 'Información restringida'}</small></article>
      </div>
      <div className="sop-home-grid">
        <section className="sop-panel sop-movements sop-activity"><div className="sop-panel-heading"><div><span>ACTIVIDAD</span><h2>Movimientos recientes</h2></div><button onClick={() => onInventoryAction?.('kardex')}>Abrir kardex →</button></div>
          {latestMovements.map(movement => <article key={movement.id}><i className={movement.signed_quantity < 0 ? 'out' : 'in'}>{movement.signed_quantity < 0 ? '↑' : '↓'}</i><div><b>{movement.item_name}</b><small>{movement.folio || movement.movement_type} · {movement.created_by || 'Equipo'} · {movementDate(movement.created_at)}</small></div><strong className={movement.signed_quantity < 0 ? 'out' : 'in'}>{movement.signed_quantity > 0 ? '+' : ''}{movement.signed_quantity} {movement.unit}</strong></article>)}
          {latestMovements.length === 0 && <div className="sop-home-empty"><span>↗</span><b>Sin actividad reciente</b><p>Las entradas y salidas registradas aparecerán aquí.</p>{canManageInventory && <button onClick={() => onInventoryAction?.('entry')}>Registrar entrada</button>}</div>}
        </section>
        <aside className="sop-panel sop-attention"><div className="sop-panel-heading"><div><span>ATENCIÓN</span><h2>Artículos por reabastecer</h2></div><strong className={low.length ? 'sop-count-warning' : 'sop-count-clear'}>{low.length}</strong></div>
          {low.slice(0, 5).map(item => { const available = item.available_quantity ?? item.quantity; const shortage = Math.max(0, item.minimum_quantity - available); return <article key={item.id}><div className="sop-attention-icon">!</div><div><b>{item.name}</b><small>{item.code || item.category || 'Sin código'} · mínimo {item.minimum_quantity} {item.unit}</small></div><strong>{available} {item.unit}<small>{shortage > 0 ? `faltan ${shortage}` : 'en mínimo'}</small></strong></article>; })}
          {low.length === 0 && <div className="sop-home-empty compact"><span>✓</span><b>Todo en nivel</b><p>No hay artículos por debajo de su mínimo.</p></div>}
          {low.length > 5 && <button className="sop-attention-more" onClick={() => onInventoryAction?.('reports')}>Ver los {low.length} artículos →</button>}
        </aside>
      </div>
      <section className="sop-panel sop-inventory-collection"><div className="sop-panel-heading"><div><span>EXISTENCIAS</span><h2>En el espacio de trabajo</h2></div><label><span className="sop-sr">Buscar productos</span><input value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar material" /></label></div>
        {visible.length ? <div className="sop-inventory-grid">{visible.slice(0, 8).map(item => { const available = item.available_quantity ?? item.quantity; const needsRestock = available <= item.minimum_quantity; return <article className="sop-inventory-card" key={item.id}><div className="sop-inventory-card-top"><span>{item.category || 'Material'}</span><i className={needsRestock ? 'needs-restock' : 'in-stock'}>{available <= 0 ? 'Agotado' : needsRestock ? 'Reabastecer' : 'Disponible'}</i></div><h3>{item.name}</h3><small>{item.code || item.subcategory || 'Sin código'}</small><div className="sop-stock-level"><strong>{available.toLocaleString('es-MX')} <i>{item.unit}</i></strong><span>Mínimo {item.minimum_quantity} {item.unit}</span></div>{canReadCosts && <footer>Costo unitario DEMO <b>{peso(item.unit_cost || 0)}</b></footer>}</article>; })}</div> : <div className="sop-empty" role="status"><b>{items.length ? 'No hay resultados' : 'Aún no hay materiales'}</b><p>{items.length ? 'Prueba con otro nombre, código o categoría.' : 'Agrega los artículos de prueba que almacén usa en sus actividades.'}</p></div>}
        {visible.length > 8 && <button type="button" className="sop-collection-more" onClick={() => onInventoryAction?.('product')}>Ver los {visible.length} materiales en inventario ↗</button>}
        {!visible.length && items.length === 0 && canManageInventory && <button type="button" className="sop-collection-create" onClick={() => onInventoryAction?.('product')}>Agregar el primer material ↗</button>}
      </section>
    </> : <div className="sop-catalog-layout">
      <section className="sop-panel"><div className="sop-panel-heading"><div><span>PAQUETES SOLARES</span><h2>Catálogo comercial</h2></div><span>{packages.length} paquetes</span></div><div className="sop-card-grid">{packages.map(item => <article className="sop-package" key={item.id}><div className="sop-package-top"><b>{item.panel_count} paneles</b><span className={item.enabled ? 'enabled' : 'disabled'}>{item.enabled ? 'Activo' : 'Inactivo'}</span></div><h3>{item.panel_brand} · {item.panel_watts} W</h3><p>{(item.panel_count * item.panel_watts / 1000).toFixed(2)} kWp · {item.structure_name}</p><p>Inversor: {item.default_inverter}</p><strong>{peso(item.price_mxn)}</strong><small>{item.pricing_approved ? 'Precio aprobado' : 'Pendiente de aprobación'} · {item.payment_methods.join(' · ') || 'Sin formas de pago'}</small>{canManageCatalog && <button onClick={() => onEditPackage?.(item)}>Editar paquete</button>}</article>)}</div>{packages.length === 0 && <p className="sop-empty">No hay paquetes disponibles en el catálogo.</p>}</section>
      <section className="sop-panel"><div className="sop-panel-heading"><div><span>PROMOCIONES</span><h2>Planes de pago</h2></div><span>{promotions.length}</span></div><div className="sop-promo-list">{promotions.map(item => <article key={item.id}><div><b>{item.panel_count} paneles</b><small>{item.period_label} · {item.term_months} meses</small></div><div><span>Enganche {item.down_payment_percent}%</span><b>{peso(item.monthly_payment_mxn)} / mes</b></div><div><span>Contado</span><b>{peso(item.cash_price_mxn)}</b></div>{canManageCatalog && <button onClick={() => onEditPromotion?.(item)}>Editar</button>}</article>)}</div>{promotions.length === 0 && <p className="sop-empty">No hay promociones registradas.</p>}</section>
    </div>}
  </section>;
}
