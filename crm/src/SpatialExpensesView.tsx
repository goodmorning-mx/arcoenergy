import { useMemo, useState } from 'react';
import './spatial-expenses.css';

export type SpatialExpense = { id: string; occurredOn: string; projectName: string; projectCode?: string; category: string; expenseType: 'fixed' | 'variable' | 'unclassified'; description: string; amount: number; accountName?: string | null; responsible: string; receiptAvailable?: boolean; canCorrect?: boolean };
type Props = { items: SpatialExpense[]; canWrite: boolean; canCorrect: boolean; onCreate: () => void; onViewReceipt: (expense: SpatialExpense) => void; onCorrect: (expense: SpatialExpense) => void };
const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(value || 0);
const date = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('es-MX', { day: '2-digit', month: 'short', year: 'numeric' });
const currentCancunMonth = () => {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
  const year = parts.find(part => part.type === 'year')?.value;
  const month = parts.find(part => part.type === 'month')?.value;
  return year && month ? `${year}-${month}` : '';
};
const expenseTypeLabel = (value: SpatialExpense['expenseType']) => value === 'fixed' ? 'Fijo' : value === 'variable' ? 'Variable' : 'Sin clasificar';

export function SpatialExpensesView({ items, canWrite, canCorrect, onCreate, onViewReceipt, onCorrect }: Props) {
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<'all' | 'month'>('all');
  const month = currentCancunMonth();
  const total = items.reduce((sum, item) => sum + Number(item.amount), 0);
  const monthItems = items.filter(item => item.occurredOn.startsWith(month));
  const monthTotal = monthItems.reduce((sum, item) => sum + Number(item.amount), 0);
  const projectCount = new Set(items.map(item => item.projectName).filter(Boolean)).size;
  const rows = useMemo(() => items.slice().sort((a, b) => b.occurredOn.localeCompare(a.occurredOn) || b.id.localeCompare(a.id)).filter(item => {
    if (period === 'month' && !item.occurredOn.startsWith(month)) return false;
    return `${item.projectName} ${item.projectCode || ''} ${item.category} ${item.description} ${item.responsible}`.toLocaleLowerCase('es-MX').includes(query.trim().toLocaleLowerCase('es-MX'));
  }), [items, month, period, query]);

  return <main className="sp-expenses">
    <header className="se-heading"><div><span className="se-kicker">ARCO ENERGY · FINANZAS</span><h1>Gastos por proyecto</h1><p>Registro operativo y comprobantes asociados a cada proyecto.</p></div>{canWrite && <button className="se-create" onClick={onCreate}>＋ Registrar gasto</button>}</header>
    <section className="se-summary" aria-label="Pulso de gastos"><article><small>ESTE MES</small><strong>{money(monthTotal)}</strong><span>{monthItems.length} movimientos</span></article><article><small>REGISTRADO</small><strong>{money(total)}</strong><span>{items.length} movimientos</span></article><article><small>PROYECTOS</small><strong>{projectCount}</strong><span>Con gastos asociados</span></article><article><small>COMPROBANTES</small><strong>{items.filter(item => item.receiptAvailable).length}</strong><span>Disponibles para consultar</span></article></section>
    <section className="se-feed" aria-label="Actividad de gastos">
      <header className="se-feed-heading"><div><span>ACTIVIDAD</span><h2>Movimientos de gasto</h2></div><div className="se-feed-controls"><div className="se-period-filter" role="group" aria-label="Periodo de gastos"><button type="button" aria-pressed={period === 'all'} className={period === 'all' ? 'active' : ''} onClick={() => setPeriod('all')}>Todos</button><button type="button" aria-pressed={period === 'month'} className={period === 'month' ? 'active' : ''} onClick={() => setPeriod('month')}>Este mes</button></div><label className="se-search"><span aria-hidden="true">⌕</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Buscar gasto" aria-label="Buscar por proyecto, categoría o responsable" /></label></div></header>
      {rows.length ? <div className="se-feed-list">{rows.map(item => <article className="se-expense-card" key={item.id}>
        <div className="se-expense-date"><time dateTime={item.occurredOn}>{date(item.occurredOn)}</time><i aria-hidden="true" /></div>
        <div className="se-expense-main"><div className="se-expense-title"><div><span className="se-expense-category">{item.category} · {expenseTypeLabel(item.expenseType)}</span><h3>{item.projectName || 'Gasto operativo'}</h3></div><strong className={item.amount < 0 ? 'se-negative' : ''}>{money(item.amount)}</strong></div>
          <p>{item.description || 'Sin descripción adicional'}</p><div className="se-expense-meta"><span>{item.projectCode || 'Sin folio de proyecto'}</span><span>{item.accountName || 'Sin cuenta vinculada'}</span><span>{item.responsible || 'Responsable no indicado'}</span></div>
          <footer>{item.receiptAvailable && <button type="button" onClick={() => onViewReceipt(item)}>Ver comprobante ↗</button>}{canCorrect && item.canCorrect !== false && <button type="button" onClick={() => onCorrect(item)}>Corregir movimiento</button>}</footer>
        </div>
      </article>)}</div> : <div className="se-empty" role="status"><span>✦</span><b>{items.length ? 'No encontramos gastos' : 'Sin gastos registrados'}</b><p>{items.length ? 'Prueba otro periodo o término de búsqueda.' : 'Los gastos y sus comprobantes aparecerán aquí conforme se registren.'}</p>{!items.length && canWrite && <button className="se-create" onClick={onCreate}>＋ Registrar primer gasto</button>}</div>}
    </section>
  </main>;
}
