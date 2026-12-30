import { useEffect, useState } from 'react';
import './spatial-catalog.css';

export type SpatialPackage = {
  id: string;
  panel_count: number;
  panel_brand: string;
  panel_watts: number;
  panel_unit_price: number;
  structure_name: string;
  structure_price: number;
  inverter_options: Array<{ name: string; price_mxn: number }>;
  default_inverter: string;
  payment_methods: string[];
  enabled: boolean;
  pricing_approved: boolean;
  price_mxn: number;
  system_kw: number;
};

export type SpatialPromotion = {
  id: string;
  panel_count: number;
  period_label: string;
  generation_estimate_bimonthly: number;
  list_price_mxn: number;
  down_payment_percent: number;
  term_months: number;
  bimonthly_savings_estimate: number;
  cash_discount_percent: number;
  enabled: boolean;
  initial_payment_mxn: number;
  financed_balance_mxn: number;
  monthly_payment_mxn: number;
  bimonthly_payment_mxn: number;
  bimonthly_payment_count: number;
  monthly_installments_total_mxn: number;
  investment_total_mxn: number;
  cash_price_mxn: number;
};

type CatalogSection = 'packages' | 'promotions' | 'technical';
type Props = {
  packages: SpatialPackage[];
  promotions: SpatialPromotion[];
  loading: boolean;
  canEdit: boolean;
  onEditPackage: (item: SpatialPackage) => void;
  onEditPromotion: (item: SpatialPromotion) => void;
  onAddPromotion: (panelCount: number) => void;
  onTogglePackage?: (item: SpatialPackage) => void;
  onTogglePromotion?: (item: SpatialPromotion) => void;
};

const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value || 0);
const fmt = (value: number) => Number(value || 0).toLocaleString('es-MX');

export function SpatialCatalogView({ packages, promotions, loading, canEdit, onEditPackage, onEditPromotion, onAddPromotion, onTogglePackage, onTogglePromotion }: Props) {
  const [section, setSection] = useState<CatalogSection>('packages');
  const existingCounts = new Set(promotions.map(item => item.panel_count));
  const nextCounts = Array.from({ length: 17 }, (_, index) => index + 4).filter(count => !existingCounts.has(count));
  const [count, setCount] = useState(4);
  useEffect(() => {
    if (!nextCounts.includes(count) && nextCounts.length) setCount(nextCounts[0]);
  }, [count, promotions]);

  const promotionByCount = new Map(promotions.map(item => [item.panel_count, item]));
  const orderedPackages = [...packages].sort((a, b) => a.panel_count - b.panel_count);
  const orderedPromotions = [...promotions].sort((a, b) => a.panel_count - b.panel_count);

  return <main className="sc-view" aria-label="Catálogo comercial">
    <header className="sc-head">
      <div className="sc-section-summary">
        <span>CATÁLOGO COMERCIAL</span>
        <h2>{section === 'packages' ? 'Catálogo de paquetes' : section === 'promotions' ? 'Promociones' : 'Configuración técnica'}</h2>
        <p>{section === 'packages' ? 'Paquetes fotovoltaicos disponibles y sus condiciones comerciales.' : section === 'promotions' ? 'Precios, enganches y mensualidades por cantidad de paneles.' : 'Componentes y métodos de pago configurados para cada paquete.'}</p>
      </div>
      {section === 'promotions' && <div className="sc-add">
        <select value={count} onChange={event => setCount(Number(event.target.value))} aria-label="Cantidad de paneles para la promoción">
          {nextCounts.map(value => <option key={value} value={value}>{value} paneles</option>)}
          {!nextCounts.length && <option value={count}>Todas las cantidades tienen promoción</option>}
        </select>
        <button type="button" disabled={!canEdit || !nextCounts.length} onClick={() => onAddPromotion(count)}>＋ Agregar promoción</button>
      </div>}
    </header>

    <nav className="sc-tabs" role="tablist" aria-label="Secciones de catálogo">
      <button type="button" role="tab" aria-selected={section === 'packages'} className={section === 'packages' ? 'active' : ''} onClick={() => setSection('packages')}>Catálogo de paquetes</button>
      <button type="button" role="tab" aria-selected={section === 'promotions'} className={section === 'promotions' ? 'active' : ''} onClick={() => setSection('promotions')}>Promociones</button>
      <button type="button" role="tab" aria-selected={section === 'technical'} className={section === 'technical' ? 'active' : ''} onClick={() => setSection('technical')}>Configuración técnica</button>
    </nav>

    {loading ? <div className="sc-state" role="status"><span className="sc-spinner"/>Cargando catálogo…</div> : <>
      {section === 'packages' && <section className="sc-panel" role="tabpanel" aria-label="Catálogo de paquetes">
        <div className="sc-panel-heading"><div><span>PAQUETES SOLARES</span><h3>{orderedPackages.length} paquetes configurados</h3></div><small>Catálogo comercial y técnico</small></div>
        {orderedPackages.length ? <div className="sc-table-scroll"><table className="sc-table"><thead><tr><th>Paquete</th><th>Paneles / potencia</th><th>Inversor</th><th>Promoción</th><th>Precio paquete</th><th>Precio contado</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
          {orderedPackages.map(item => {
            const promotion = promotionByCount.get(item.panel_count);
            return <tr key={item.id}>
              <td><b>{item.panel_count} paneles</b><small>{item.system_kw.toFixed(2)} kWp · {item.panel_brand}</small></td>
              <td>{item.panel_watts} W c/u<small>{item.panel_count} módulos</small></td>
              <td>{item.default_inverter || 'Sin configurar'}<small>{item.inverter_options.length} opciones</small></td>
              <td>{promotion ? <><b>{promotion.period_label}</b><small>{promotion.term_months} meses · {promotion.down_payment_percent}% enganche</small></> : <span className="sc-muted">Sin promoción</span>}</td>
              <td><b>{money(item.price_mxn)}</b><small>Precio técnico</small></td>
              <td>{promotion ? <b>{money(promotion.cash_price_mxn)}</b> : <span className="sc-muted">—</span>}</td>
              <td><span className={`sc-state-pill ${item.enabled ? 'is-enabled' : 'is-disabled'}`}>{item.enabled ? 'Disponible' : 'Inactivo'}</span><small className="sc-approval">{item.pricing_approved ? 'Precio aprobado' : 'Pendiente de aprobación'}</small></td>
              <td><div className="sc-row-actions"><button type="button" disabled={!canEdit} onClick={() => onEditPackage(item)}>Editar paquete</button>{promotion && <button type="button" disabled={!canEdit} onClick={() => onEditPromotion(promotion)}>Editar precio</button>}</div></td>
            </tr>;
          })}
        </tbody></table></div> : <div className="sc-state"><b>Aún no hay paquetes configurados</b><span>La configuración técnica aparecerá aquí cuando se registre un paquete.</span></div>}
      </section>}

      {section === 'promotions' && <section className="sc-panel" role="tabpanel" aria-label="Promociones">
        <div className="sc-panel-heading"><div><span>PRECIOS Y FINANCIAMIENTO</span><h3>{orderedPromotions.length} promociones configuradas</h3></div><small>Importes en MXN</small></div>
        {orderedPromotions.length ? <div className="sc-table-scroll"><table className="sc-table sc-promotion-table"><thead><tr><th>Paneles</th><th>Generación bimestral</th><th>Precio de lista</th><th>Enganche</th><th>Plazo</th><th>Pago inicial</th><th>Pago mensual</th><th>Pago bimestral</th><th>Ahorro bimestral</th><th>Total mensualidades</th><th>Inversión total</th><th>Contado</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>
          {orderedPromotions.map(item => <tr key={item.id}>
            <td><b>{item.panel_count}</b><small>paneles</small></td><td>{fmt(item.generation_estimate_bimonthly)}<small>kWh · {item.period_label}</small></td><td><b>{money(item.list_price_mxn)}</b></td><td>{item.down_payment_percent}%<small>{money(item.initial_payment_mxn)}</small></td><td>{item.term_months} meses</td><td>{money(item.initial_payment_mxn)}</td><td><b>{money(item.monthly_payment_mxn)}</b></td><td>{money(item.bimonthly_payment_mxn)}<small>{item.bimonthly_payment_count} pagos aprox.</small></td><td>{money(item.bimonthly_savings_estimate)}</td><td>{money(item.monthly_installments_total_mxn)}</td><td>{money(item.investment_total_mxn)}</td><td><b>{money(item.cash_price_mxn)}</b><small>{item.cash_discount_percent}% descuento</small></td><td><span className={`sc-state-pill ${item.enabled ? 'is-enabled' : 'is-disabled'}`}>{item.enabled ? 'Visible' : 'Archivada'}</span></td><td><div className="sc-row-actions"><button type="button" disabled={!canEdit} onClick={() => onEditPromotion(item)}>Editar</button>{onTogglePromotion && <button type="button" disabled={!canEdit} onClick={() => onTogglePromotion(item)}>{item.enabled ? 'Archivar' : 'Activar'}</button>}</div></td>
          </tr>)}
        </tbody></table></div> : <div className="sc-state"><b>No hay promociones configuradas</b><span>Elige una cantidad de paneles para agregar la primera promoción.</span></div>}
      </section>}

      {section === 'technical' && <section className="sc-panel" role="tabpanel" aria-label="Configuración técnica">
        <div className="sc-panel-heading"><div><span>CONFIGURACIÓN DE PAQUETES</span><h3>{orderedPackages.length} fichas técnicas</h3></div><small>Componentes e inversores</small></div>
        {orderedPackages.length ? <div className="sc-table-scroll"><table className="sc-table"><thead><tr><th>Paneles</th><th>Módulo fotovoltaico</th><th>Precio por panel</th><th>Estructura</th><th>Inversores disponibles</th><th>Formas de pago</th><th>Precio técnico</th><th>Acciones</th></tr></thead><tbody>
          {orderedPackages.map(item => <tr key={item.id}>
            <td><b>{item.panel_count} paneles</b><small>{item.system_kw.toFixed(2)} kWp</small></td><td><b>{item.panel_brand}</b><small>{item.panel_watts} W</small></td><td>{money(item.panel_unit_price)}</td><td><b>{item.structure_name || 'Sin configurar'}</b><small>{money(item.structure_price)}</small></td><td className="sc-wrap-cell">{item.inverter_options.map(option => `${option.name} (${money(option.price_mxn)})`).join(' · ') || 'Sin opciones'}<small>Predeterminado: {item.default_inverter || 'pendiente'}</small></td><td className="sc-wrap-cell">{item.payment_methods.join(' · ') || 'Sin formas configuradas'}</td><td><b>{money(item.price_mxn)}</b></td><td><div className="sc-row-actions"><button type="button" disabled={!canEdit} onClick={() => onEditPackage(item)}>Editar ficha</button>{onTogglePackage && <button type="button" disabled={!canEdit} onClick={() => onTogglePackage(item)}>{item.enabled ? 'Desactivar' : 'Activar'}</button>}</div></td>
          </tr>)}
        </tbody></table></div> : <div className="sc-state"><b>No hay fichas técnicas</b><span>Configura primero un paquete para editar paneles, estructura e inversores.</span></div>}
      </section>}
    </>}
  </main>;
}
