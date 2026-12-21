import { useEffect, useMemo, useState } from 'react';
import './spatial-resources.css';

export type SpatialResourceTab = 'inventario' | 'finanzas';

export type SpatialProduct = {
  id: string;
  name: string;
  description?: string;
  category?: string;
  subcategory?: string;
  brand?: string;
  model?: string;
  unit: string;
  quantity: number;
  reserved_quantity?: number;
  available_quantity?: number;
  minimum_quantity: number;
  unit_cost: number;
};

export type SpatialInventoryMovement = {
  id: string;
  item_id: string;
  item_name: string;
  unit: string;
  quantity: number;
  signed_quantity: number;
  movement_type: string;
  unit_cost?: number | null;
  reason: string;
  created_by: string;
  created_at: string;
  installation_id?: string | null;
};

export type SpatialFinancialAccount = {
  id: string;
  name: string;
  account_type: 'cash' | 'bank';
  opening_balance: number;
  opening_balance_date: string;
  current_balance: number;
  movement_count: number;
};

export type SpatialCashMovement = {
  id: string;
  account_id: string;
  direction: 'in' | 'out';
  amount: number;
  category: string;
  description: string;
  occurred_on: string;
  source_type: string;
  source_id: string | null;
  reversal_of_id: string | null;
  created_by: string;
};

export type SpatialResourcesViewProps = {
  /** Datos de inventario ya cargados por el CRM. */
  products: SpatialProduct[];
  inventoryMovements: SpatialInventoryMovement[];
  /** Cuentas y movimientos de caja/bancos ya cargados por el CRM. */
  accounts: SpatialFinancialAccount[];
  cashMovements: SpatialCashMovement[];
  initialTab?: SpatialResourceTab;
  loading?: boolean;
  error?: string | null;
};

type Period = 'Esta semana' | 'Este mes' | 'Este año';
type FlowBucket = { label: string; start: Date; end: Date; income: number; expense: number };

const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(value || 0);
const count = (value: number) => new Intl.NumberFormat('es-MX', { maximumFractionDigits: 0 }).format(value || 0);
const dayDate = (isoDate: string) => new Date(`${isoDate.slice(0, 10)}T12:00:00`);
const availableStock = (item: SpatialProduct) => Number(item.available_quantity ?? (item.quantity - (item.reserved_quantity || 0)));
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(part => part[0] || '').join('').toLocaleUpperCase('es-MX');

function flowBuckets(period: Period, now = new Date()): FlowBucket[] {
  const year = now.getFullYear();
  const month = now.getMonth();
  if (period === 'Esta semana') {
    const monday = new Date(year, month, now.getDate());
    monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, index) => {
      const start = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index);
      const end = new Date(start.getFullYear(), start.getMonth(), start.getDate() + 1);
      return { label: start.toLocaleDateString('es-MX', { weekday: 'short' }), start, end, income: 0, expense: 0 };
    });
  }
  if (period === 'Este año') return Array.from({ length: 12 }, (_, index) => {
    const start = new Date(year, index, 1);
    const end = new Date(year, index + 1, 1);
    return { label: start.toLocaleDateString('es-MX', { month: 'short' }), start, end, income: 0, expense: 0 };
  });
  const monthStart = new Date(year, month, 1);
  const monthEnd = new Date(year, month + 1, 1);
  const days = Math.ceil((monthEnd.getTime() - monthStart.getTime()) / 86_400_000);
  const sections = Math.min(5, Math.ceil(days / 7));
  return Array.from({ length: sections }, (_, index) => {
    const start = new Date(year, month, 1 + index * 7);
    const end = new Date(year, month, Math.min(1 + (index + 1) * 7, days + 1));
    return { label: `Sem ${index + 1}`, start, end, income: 0, expense: 0 };
  });
}

function periodContains(period: Period, occurredOn: string, now = new Date()) {
  const date = dayDate(occurredOn);
  if (period === 'Este año') return date.getFullYear() === now.getFullYear();
  if (period === 'Este mes') return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const monday = new Date(today);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const nextMonday = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + 7);
  return date >= monday && date < nextMonday;
}

function movementDateLabel(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(date);
}

export function SpatialResourcesView({ products, inventoryMovements, accounts, cashMovements, initialTab = 'inventario', loading = false, error = null }: SpatialResourcesViewProps) {
  const [screen, setScreen] = useState<SpatialResourceTab>(initialTab);
  const [period, setPeriod] = useState<Period>('Este mes');
  useEffect(() => setScreen(initialTab), [initialTab]);

  return <section className="spatial-resource-view" aria-label={screen === 'inventario' ? 'Inventario' : 'Finanzas'}>
    <div className="sr-switch" role="tablist" aria-label="Área de trabajo">
      <button type="button" role="tab" aria-selected={screen === 'inventario'} className={screen === 'inventario' ? 'active' : ''} onClick={() => setScreen('inventario')}>▦ Inventario</button>
      <button type="button" role="tab" aria-selected={screen === 'finanzas'} className={screen === 'finanzas' ? 'active' : ''} onClick={() => setScreen('finanzas')}>◒ Finanzas</button>
    </div>
    {error && <div className="sr-error" role="alert"><b>No se pudo cargar esta vista</b><span>{error}</span></div>}
    {screen === 'inventario'
      ? <InventoryResourcesView products={products} movements={inventoryMovements} loading={loading} />
      : <FinanceResourcesView accounts={accounts} movements={cashMovements} period={period} onPeriodChange={setPeriod} loading={loading} />}
  </section>;
}

export function InventoryResourcesView({ products, movements, loading = false }: { products: SpatialProduct[]; movements: SpatialInventoryMovement[]; loading?: boolean }) {
  const availableValue = products.reduce((total, item) => total + availableStock(item) * Number(item.unit_cost || 0), 0);
  const lowStock = products.filter(item => availableStock(item) <= Number(item.minimum_quantity || 0));
  const stockedItems = products.filter(item => availableStock(item) > Number(item.minimum_quantity || 0)).length;
  const categories = useMemo(() => {
    const byName = new Map<string, number>();
    products.forEach(item => {
      const name = item.category?.trim() || 'Sin categoría';
      byName.set(name, (byName.get(name) || 0) + 1);
    });
    return [...byName.entries()].map(([label, quantity]) => ({ label, quantity })).sort((a, b) => b.quantity - a.quantity).slice(0, 6);
  }, [products]);
  const latest = [...movements].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, 5);
  const maxCategoryCount = Math.max(1, ...categories.map(category => category.quantity));
  const healthPercent = products.length ? Math.round(stockedItems / products.length * 100) : 0;

  return <>
    <header className="sr-heading"><div><span className="sr-kicker">OPERACIÓN · EXISTENCIAS</span><h2>Inventario</h2><p>Stock, valor disponible y los materiales que necesitan atención.</p></div></header>
    <div className="sr-metrics sr-inventory-metrics">
      <MetricCard icon="◈" tone="mint" label="Valor disponible" value={money(availableValue)} note="Costo unitario × stock disponible" />
      <MetricCard icon="▦" tone="blue" label="Productos activos" value={count(products.length)} note="En catálogo de inventario" />
      <MetricCard icon="↘" tone="amber" label="Debajo del mínimo" value={count(lowStock.length)} note="Requieren reposición" warm />
      <MetricCard icon="⌁" tone="violet" label="Stock sobre mínimo" value={`${healthPercent}%`} note={`${count(stockedItems)} de ${count(products.length)} productos`} />
    </div>
    <div className="sr-inventory-grid">
      <article className="sr-panel sr-category-panel">
        <div className="sr-panel-title"><div><span className="sr-kicker">{count(products.length)} PRODUCTOS</span><h3>Distribución por categoría</h3></div><span className="sr-round-icon" aria-hidden="true">⌁</span></div>
        {categories.length ? <>
          <div className="sr-category-chart" role="img" aria-label={`Productos por categoría: ${categories.map(category => `${category.label}, ${category.quantity}`).join('; ')}`}>
            {categories.map((category, index) => <div className="sr-category-column" key={category.label}><div className="sr-category-count" style={{ bottom: `${Math.max(13, category.quantity / maxCategoryCount * 82)}%` }}>{count(category.quantity)}</div><div className="sr-category-track"><span className={['mint', 'blue', 'amber', 'violet'][index % 4]} style={{ height: `${Math.max(9, category.quantity / maxCategoryCount * 100)}%` }}/></div><small title={category.label}>{category.label}</small></div>)}
          </div>
          <div className="sr-chart-footnote"><span><i className="sr-dot mint"/>Productos por categoría</span><b>{categories.length} categorías visibles</b></div>
        </> : <EmptyResourceState title="Aún no hay productos" body="Cuando el CRM tenga artículos registrados, aquí verás su distribución por categoría." loading={loading} />}
      </article>
      <article className="sr-panel sr-stock-panel">
        <div className="sr-panel-title"><div><span className="sr-kicker">ATENCIÓN DE ALMACÉN</span><h3>Existencias actuales</h3></div></div>
        {products.length ? <div className="sr-stock-list">{products.slice().sort((a, b) => availableStock(a) - availableStock(b)).slice(0, 7).map(item => {
          const available = availableStock(item);
          const minimum = Number(item.minimum_quantity || 0);
          const tone = available <= minimum ? (available <= 0 ? 'critical' : 'warn') : 'good';
          const state = available <= 0 ? 'Agotado' : available <= minimum ? 'Stock bajo' : 'Disponible';
          const max = Math.max(minimum * 1.5, available, 1);
          return <div className="sr-stock-row" key={item.id}>
            <span className="sr-stock-icon" aria-hidden="true">◈</span>
            <div className="sr-product"><strong>{item.name}</strong><small>{[item.brand, item.model, item.category || item.subcategory].filter(Boolean).join(' · ') || item.description || 'Artículo de inventario'}</small><span className="sr-stock-track" aria-hidden="true"><i className={tone} style={{ width: `${Math.min(100, Math.round(available / max * 100))}%` }}/></span></div>
            <strong className="sr-qty">{count(available)}<small> {item.unit}</small></strong><span className={`sr-status ${tone}`}>{state}</span>
          </div>;
        })}</div> : <EmptyResourceState title="Sin existencias registradas" body="No hay productos para mostrar en el inventario." loading={loading} />}
      </article>
    </div>
    <article className="sr-panel sr-recent-panel">
      <div className="sr-panel-title"><div><span className="sr-kicker">ACTIVIDAD RECIENTE</span><h3>Movimientos de almacén</h3></div></div>
      {latest.length ? <div className="sr-recent-list">{latest.map(movement => {
        const positive = Number(movement.signed_quantity) >= 0;
        return <div className="sr-recent-row" key={movement.id}>
          <span className={`sr-move-icon ${positive ? 'in' : 'out'}`} aria-hidden="true">{positive ? '↓' : '↑'}</span>
          <span className="sr-move-main"><strong>{movement.item_name}</strong><small>{movement.reason || movement.movement_type} · {movement.created_by || 'Responsable pendiente'}</small></span>
          <b className={positive ? 'in-text' : 'out-text'}>{positive ? '+' : '−'}{count(Math.abs(Number(movement.signed_quantity)))} <small>{movement.unit}</small></b><time dateTime={movement.created_at}>{movementDateLabel(movement.created_at)}</time>
        </div>;
      })}</div> : <EmptyResourceState title="Sin movimientos recientes" body="Las entradas, salidas y devoluciones aparecerán aquí." loading={loading} />}
    </article>
  </>;
}

export function FinanceResourcesView({ accounts, movements, period, onPeriodChange, loading = false }: { accounts: SpatialFinancialAccount[]; movements: SpatialCashMovement[]; period: Period; onPeriodChange: (period: Period) => void; loading?: boolean }) {
  const buckets = useMemo(() => {
    const rows = flowBuckets(period);
    movements.forEach(movement => {
      const date = dayDate(movement.occurred_on);
      const bucket = rows.find(item => date >= item.start && date < item.end);
      if (!bucket) return;
      if (movement.direction === 'in') bucket.income += Number(movement.amount);
      else bucket.expense += Number(movement.amount);
    });
    return rows;
  }, [period, movements]);
  const periodMovements = movements.filter(movement => periodContains(period, movement.occurred_on));
  const income = periodMovements.filter(item => item.direction === 'in').reduce((sum, item) => sum + Number(item.amount), 0);
  const expense = periodMovements.filter(item => item.direction === 'out').reduce((sum, item) => sum + Number(item.amount), 0);
  const liquidBalance = accounts.reduce((sum, account) => sum + Number(account.current_balance), 0);
  const cashBalance = accounts.filter(account => account.account_type === 'cash').reduce((sum, account) => sum + Number(account.current_balance), 0);
  const bankBalance = accounts.filter(account => account.account_type === 'bank').reduce((sum, account) => sum + Number(account.current_balance), 0);
  const maxFlow = Math.max(1, ...buckets.flatMap(bucket => [bucket.income, bucket.expense]));
  const latest = movements.slice().sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)).slice(0, 5);

  return <>
    <header className="sr-heading"><div><span className="sr-kicker">PULSO DEL NEGOCIO</span><h2>Finanzas</h2><p>Saldo de caja y bancos, con entradas y salidas registradas.</p></div>
      <label className="sr-period-select"><span>Periodo</span><select value={period} onChange={event => onPeriodChange(event.target.value as Period)} aria-label="Filtrar movimientos por periodo"><option>Esta semana</option><option>Este mes</option><option>Este año</option></select></label>
    </header>
    <div className="sr-metrics sr-finance-metrics">
      <MetricCard icon="↗" tone="mint" label={`Entradas · ${period.toLocaleLowerCase('es-MX')}`} value={money(income)} note="Movimientos de entrada registrados" />
      <MetricCard icon="↘" tone="coral" label={`Salidas · ${period.toLocaleLowerCase('es-MX')}`} value={money(expense)} note="Movimientos de salida registrados" />
      <MetricCard icon="▤" tone="blue" label="Saldo en caja y bancos" value={money(liquidBalance)} note={`${money(cashBalance)} en caja · ${money(bankBalance)} en bancos`} />
      <MetricCard icon="✦" tone="mint" label="Flujo neto del periodo" value={money(income - expense)} note="Entradas menos salidas" warm={income >= expense} />
    </div>
    <div className="sr-finance-grid">
      <article className="sr-panel sr-flow">
        <div className="sr-panel-title"><div><span className="sr-kicker">MOVIMIENTOS DE EFECTIVO</span><h3>Entradas y salidas</h3></div><span className="sr-chart-period">{period}</span></div>
        <div className="sr-chart-legend"><span><i className="income-dot"/>Entradas</span><span><i className="expense-dot"/>Salidas</span><b>MXN</b></div>
        {periodMovements.length ? <>
          <div className="sr-bars" role="img" aria-label={`Flujo de efectivo real para ${period}. Entradas ${money(income)}; salidas ${money(expense)}.`}>
            <div className="sr-y-axis" aria-hidden="true"><span>{money(maxFlow)}</span><span>{money(maxFlow * .75)}</span><span>{money(maxFlow * .5)}</span><span>{money(maxFlow * .25)}</span><span>$0</span></div>
            <div className="sr-chart-columns">{buckets.map((bucket, index) => <div className="sr-bar-col" key={`${bucket.label}-${index}`} title={`${bucket.label}: entradas ${money(bucket.income)}, salidas ${money(bucket.expense)}`}><div className="sr-bar-pair"><span className="income-bar" style={{ height: `${Math.max(bucket.income ? 3 : 0, bucket.income / maxFlow * 100)}%` }}/><span className="expense-bar" style={{ height: `${Math.max(bucket.expense ? 3 : 0, bucket.expense / maxFlow * 100)}%` }}/></div><small>{bucket.label}</small></div>)}</div>
          </div>
          <div className="sr-flow-summary"><div><small>TOTAL DE ENTRADAS</small><b>{money(income)}</b></div><div><small>TOTAL DE SALIDAS</small><b>{money(expense)}</b></div><div><small>RESULTADO DEL PERIODO</small><b>{money(income - expense)}</b></div></div>
        </> : <EmptyResourceState title="Sin movimientos en este periodo" body="Cuando haya entradas o salidas de caja y bancos, aparecerán aquí." loading={loading} />}
      </article>
      <article className="sr-panel sr-movements-panel">
        <div className="sr-panel-title"><div><span className="sr-kicker">CUENTAS DISPONIBLES</span><h3>Caja y bancos</h3></div><span className="sr-round-icon" aria-hidden="true">▤</span></div>
        {accounts.length ? <div className="sr-finance-list">{accounts.map(account => <div className="sr-finance-row" key={account.id}>
          <span className={`sr-move-icon ${account.account_type === 'cash' ? 'in' : ''}`} aria-hidden="true">{account.account_type === 'cash' ? '$' : '▤'}</span>
          <span className="sr-move-main"><strong>{account.name}</strong><small>{account.account_type === 'cash' ? 'Efectivo' : 'Cuenta bancaria'} · {count(account.movement_count)} movimientos</small></span>
          <span className="sr-finance-amount"><b>{money(Number(account.current_balance))}</b><small>Saldo actual</small></span>
        </div>)}</div> : <EmptyResourceState title="No hay cuentas registradas" body="Las cuentas de caja y bancos aparecerán cuando se agreguen al CRM." loading={loading} />}
        {latest.length > 0 && <>
          <div className="sr-panel-title sr-transactions-title"><div><span className="sr-kicker">BITÁCORA</span><h3>Movimientos recientes</h3></div></div>
          <div className="sr-finance-list">{latest.slice(0, 4).map(movement => <div className="sr-finance-row" key={movement.id}>
            <span className={`sr-move-icon ${movement.direction === 'in' ? 'in' : 'out'}`} aria-hidden="true">{movement.direction === 'in' ? '↓' : '↑'}</span>
            <span className="sr-move-main"><strong>{movement.description || movement.category}</strong><small>{movement.category} · {movementDateLabel(movement.occurred_on)}</small></span>
            <span className="sr-finance-amount"><b className={movement.direction === 'in' ? 'in-text' : 'out-text'}>{movement.direction === 'in' ? '+' : '−'}{money(Number(movement.amount))}</b></span>
          </div>)}</div>
        </>}
      </article>
    </div>
  </>;
}

function MetricCard({ icon, tone, label, value, note, warm = false }: { icon: string; tone: string; label: string; value: string; note: string; warm?: boolean }) {
  return <article className="sr-metric-card"><span className={`sr-metric-icon ${tone}`} aria-hidden="true">{icon}</span><small>{label}</small><strong className={warm ? 'warm-number' : ''}>{value}</strong><span>{note}</span></article>;
}

function EmptyResourceState({ title, body, loading }: { title: string; body: string; loading: boolean }) {
  return <div className="sr-empty-state" role={loading ? 'status' : undefined}><span aria-hidden="true">{loading ? '◌' : '✦'}</span><b>{loading ? 'Cargando información…' : title}</b>{!loading && <p>{body}</p>}</div>;
}
