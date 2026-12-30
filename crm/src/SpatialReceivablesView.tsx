import { useMemo, useState } from 'react';
import { SpatialAgenticWorkbench } from './SpatialAgenticWorkbench';
import './spatial-receivables.css';

export type SpatialReceivable = { id: string; customerId: string; customerName: string; dueDate: string; amount: number; balance: number; installmentNumber: number; status: string; paymentMethod?: string };
export type SpatialReceivablesCustomer = { id: string; name: string; city?: string; phone?: string };
export type SpatialReminderKind='upcoming'|'today'|'overdue';
export type SpatialReminderChannel='whatsapp'|'email'|'call';
export type SpatialReminderDetails={scheduledDate:string;channel:SpatialReminderChannel};
type PreparedReminder=SpatialReminderDetails&{message:string};
type ReminderTask={receivable:SpatialReceivable;kind:SpatialReminderKind};
type Props = { items: SpatialReceivable[]; customers: SpatialReceivablesCustomer[]; canWrite: boolean; onMovements: (customerId: string) => void; onDetails: (customerId: string) => void; onRegisterPayment: (receivable: SpatialReceivable) => void; onPrepareReminder?: (receivable:SpatialReceivable,message:string,details:SpatialReminderDetails)=>void };
const reminderKind=(receivable:SpatialReceivable,today:string):SpatialReminderKind=>receivable.dueDate<today||receivable.status==='overdue'?'overdue':receivable.dueDate===today?'today':'upcoming';
const reminderLabel=(kind:SpatialReminderKind)=>kind==='overdue'?'Pago atrasado':kind==='today'?'Pago de hoy':'Pago próximo';
const reminderChannelLabel=(channel:SpatialReminderChannel)=>channel==='whatsapp'?'WhatsApp · solo preparar':channel==='email'?'Correo · solo preparar':'Llamada · nota local';
const reminderTemplate=(receivable:SpatialReceivable,kind:SpatialReminderKind)=>{const date=dateLabel(receivable.dueDate);const amount=money(receivable.balance);const name=receivable.customerName||'cliente';return kind==='overdue'?`Hola, ${name}. Te recordamos que tu pago de ${amount}, con vencimiento el ${date}, aparece pendiente. Si ya lo realizaste, puedes compartirnos la referencia para actualizarlo. Quedamos atentos.`:kind==='today'?`Hola, ${name}. Hoy vence tu pago de ${amount} (${date}). Si ya lo realizaste, puedes compartirnos la referencia para actualizarlo. Quedamos atentos.`:`Hola, ${name}. Te recordamos que se aproxima tu pago de ${amount}, con vencimiento el ${date}. Si necesitas revisar algún detalle, estamos para ayudarte.`};
const todayIso = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Cancun' }).format(new Date());
const shift = (iso: string, days: number) => { const date = new Date(`${iso}T12:00:00`); date.setDate(date.getDate() + days); return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`; };
const money = (value: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 0 }).format(value || 0);
const dateLabel = (value: string) => new Date(`${value}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' });
type CustomerCard = { customer?: SpatialReceivablesCustomer; rows: SpatialReceivable[]; first: SpatialReceivable; dueMonth: number; balance: number };

export function SpatialReceivablesView({ items, customers, canWrite, onMovements, onDetails, onRegisterPayment, onPrepareReminder }: Props) {
  const today = todayIso();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState('');
  const [reminderTask,setReminderTask]=useState<ReminderTask|null>(null);
  const [reminderMessage,setReminderMessage]=useState('');
  const [reminderPrepared,setReminderPrepared]=useState(false);
  const [reminderDate,setReminderDate]=useState(today);
  const [reminderChannel,setReminderChannel]=useState<SpatialReminderChannel>('whatsapp');
  const [preparedMessages,setPreparedMessages]=useState<Record<string,PreparedReminder>>({});
  const openReminder=(receivable:SpatialReceivable)=>{const kind=reminderKind(receivable,today);const prepared=preparedMessages[receivable.id];setReminderTask({receivable,kind});setReminderMessage(prepared?.message||reminderTemplate(receivable,kind));setReminderDate(prepared?.scheduledDate||today);setReminderChannel(prepared?.channel||'whatsapp');setReminderPrepared(Boolean(prepared));};
  const closeReminder=()=>{setReminderTask(null);setReminderPrepared(false);};
  const [year, monthNo] = month.split('-').map(Number);
  const days = new Date(Date.UTC(year, monthNo, 0)).getUTCDate();
  const offset = (new Date(Date.UTC(year, monthNo - 1, 1, 12)).getUTCDay() + 6) % 7;
  const open = items.filter(item => item.balance > 0 && item.status !== 'paid');
  const byDay = useMemo(() => { const calendar = new Map<string, SpatialReceivable[]>(); open.forEach(item => calendar.set(item.dueDate, [...(calendar.get(item.dueDate) || []), item])); return calendar; }, [items]);
  const [currentYear, currentMonth] = today.slice(0, 7).split('-').map(Number);
  const currentMonthEnd = `${today.slice(0, 7)}-${String(new Date(Date.UTC(currentYear, currentMonth, 0)).getUTCDate()).padStart(2, '0')}`;
  const dueCards = (selected ? open.filter(item => item.dueDate === selected) : open).reduce<Map<string, SpatialReceivable[]>>((grouped, item) => grouped.set(item.customerId, [...(grouped.get(item.customerId) || []), item]), new Map());
  const cards: CustomerCard[] = [...dueCards.entries()].map(([customerId, rows]) => {
    const sorted = rows.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const allOpen = open.filter(item => item.customerId === customerId);
    return { customer: customers.find(customer => customer.id === customerId), rows: sorted, first: sorted[0], dueMonth: allOpen.filter(item => item.dueDate.startsWith(today.slice(0, 7))).reduce((sum, item) => sum + item.balance, 0), balance: allOpen.reduce((sum, item) => sum + item.balance, 0) };
  }).filter(card => card.first).sort((a, b) => a.first.dueDate.localeCompare(b.first.dueDate));
  const tomorrow = shift(today, 1), fortnightEnd = shift(today, 14);
  const groups = [
    { id: 'overdue', label: 'Vencidos', tone: 'overdue', rows: cards.filter(card => card.first.dueDate < today) },
    { id: 'today', label: 'Hoy', tone: 'today', rows: cards.filter(card => card.first.dueDate === today) },
    { id: 'tomorrow', label: 'Mañana', tone: 'tomorrow', rows: cards.filter(card => card.first.dueDate === tomorrow) },
    { id: 'fortnight', label: 'Próximos 14 días', tone: 'fortnight', rows: cards.filter(card => card.first.dueDate > tomorrow && card.first.dueDate <= fortnightEnd) },
    { id: 'later', label: 'Después', tone: 'month', rows: cards.filter(card => card.first.dueDate > fortnightEnd) },
  ].filter(group => group.rows.length > 0);
  const balanceFor = (predicate: (item: SpatialReceivable) => boolean) => open.filter(predicate).reduce((sum, item) => sum + item.balance, 0);
  const overdueBalance = balanceFor(item => item.dueDate < today);
  const todayBalance = balanceFor(item => item.dueDate === today);
  const nextBalance = balanceFor(item => item.dueDate > today && item.dueDate <= fortnightEnd);
  const totalBalance = open.reduce((sum, item) => sum + item.balance, 0);
  const moveMonth = (delta: number) => setMonth(current => { const [currentYear, currentMonth] = current.split('-').map(Number); const next = new Date(currentYear, currentMonth - 1 + delta, 1); return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`; });
  const shownMonth = new Date(`${month}-15T12:00:00`).toLocaleDateString('es-MX', { month: 'long', year: 'numeric' });

  return <main className="sp-receivables">
    <div className="sr-workspace-grid">
      <section className="sr-workfeed" aria-label="Pagos pendientes">
        <header className="sr-feed-heading"><div><h2>{selected ? `Vencimientos · ${dateLabel(selected)}` : 'Pagos por atender'}</h2></div>{selected && <button type="button" onClick={() => setSelected('')}>Ver todos los pagos</button>}</header>
        {open.length === 0 ? <div className="sr-empty-state" role="status"><strong>{items.length ? 'Cartera al corriente' : 'Sin pagos programados'}</strong><p>{items.length ? 'No hay saldos pendientes por cobrar.' : 'Las parcialidades pendientes aparecerán aquí cuando se registren ventas a crédito.'}</p></div> : groups.length ? <div className="sr-groups">{groups.map(group => <section className={`sr-group ${group.tone}`} key={group.id}><header><h3>{group.label}</h3><span>{group.rows.length}</span></header><div className="sr-cards">{group.rows.map(({ customer, rows, first, dueMonth, balance }) => <article className="sr-card" key={`${customer?.id || first.customerId}-${first.id}`}>
          <div className="sr-card-top"><time dateTime={first.dueDate}>{dateLabel(first.dueDate)}</time><span>Cuota {first.installmentNumber}</span></div><h4>{customer?.name || first.customerName}</h4><p>{customer?.city || 'Cliente Arco Energy'} · {first.paymentMethod || 'Pago programado'}</p>
          <div className="sr-amounts"><div><small>Paga este mes</small><strong>{money(dueMonth)}</strong></div><div><small>Saldo pendiente</small><strong>{money(balance)}</strong></div></div>
          {rows.length > 1 && <small className="sr-installment-count">{rows.length} cuotas en esta fecha</small>}
          {preparedMessages[first.id]&&<span className="sr-reminder-prepared-chip">Recordatorio preparado · DEMO</span>}
          <footer><button type="button" onClick={() => onMovements(first.customerId)}>Movimientos</button><button type="button" onClick={() => onDetails(first.customerId)}>Detalle</button>{canWrite && <><button type="button" onClick={()=>openReminder(first)}>{preparedMessages[first.id]?'Revisar aviso':'Preparar aviso'}</button><button type="button" className="primary" onClick={() => onRegisterPayment(first)}>Registrar pago</button></>}</footer>
        </article>)}</div></section>)}</div> : <div className="sr-empty-state" role="status"><strong>Sin vencimientos en esta fecha</strong><p>Selecciona otro día o muestra todos los pagos pendientes.</p></div>}
      </section>
      <section className="sr-pulse" aria-label="Resumen de cobranza">
        <h2>Resumen</h2>
        <div className="sr-pulse-metrics">
          <article className={overdueBalance ? 'is-overdue' : ''}><small>Vencido</small><strong>{money(overdueBalance)}</strong></article>
          <article><small>Hoy</small><strong>{money(todayBalance)}</strong></article>
          <article><small>Próximos 14 días</small><strong>{money(nextBalance)}</strong></article>
          <article><small>Saldo pendiente</small><strong>{money(totalBalance)}</strong></article>
        </div>
      </section>
      <aside className="sr-calendar glass-surface"><header><div><span className="sr-kicker">CALENDARIO</span><h2>Fechas de pago</h2></div><div className="sr-month"><button type="button" aria-label="Mes anterior" onClick={() => moveMonth(-1)}>‹</button><strong>{shownMonth}</strong><button type="button" aria-label="Mes siguiente" onClick={() => moveMonth(1)}>›</button></div></header><div className="sr-grid">{['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'].map((day, index) => <b className="sr-weekday" key={`${day}-${index}`}>{day}</b>)}{Array.from({ length: offset }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: days }, (_, index) => { const iso = `${month}-${String(index + 1).padStart(2, '0')}`, rows = byDay.get(iso) || []; const state = iso < today && rows.length ? 'vencido' : iso === today ? 'hoy' : iso === tomorrow ? 'mañana' : ''; return <button type="button" key={iso} className={`sr-day ${state} ${selected === iso ? 'selected' : ''}`} aria-pressed={selected === iso} aria-current={iso === today ? 'date' : undefined} aria-label={`${dateLabel(iso)}${rows.length ? `, ${rows.length} pagos por ${money(rows.reduce((sum, item) => sum + item.balance, 0))}` : ''}${state ? `, ${state}` : ''}`} onClick={() => setSelected(selected === iso ? '' : iso)}><span>{index + 1}</span>{state && <small>{state}</small>}{rows.length > 0 && <em>{rows.length} · {money(rows.reduce((sum, item) => sum + item.balance, 0))}</em>}</button>; })}</div></aside>
    </div>
    {reminderTask&&<SpatialAgenticWorkbench title="Preparar recordatorio" context={`${reminderLabel(reminderTask.kind)} · ${reminderTask.receivable.customerName} · DEMO`} onClose={closeReminder} className="sr-reminder-workbench" agent={<section className="sr-reminder-agent"><span className="sr-reminder-agent-tag">AGENTE DE COBRANZA · DEMO</span><h3>{reminderLabel(reminderTask.kind)}</h3><p>Preparé un texto con el nombre, saldo y vencimiento de esta cuenta. Revísalo y edítalo antes de marcarlo como preparado.</p><div className="sr-reminder-agent-facts"><span>Cliente<strong>{reminderTask.receivable.customerName}</strong></span><span>Saldo<strong>{money(reminderTask.receivable.balance)}</strong></span><span>Vence<strong>{dateLabel(reminderTask.receivable.dueDate)}</strong></span></div><p className="sr-reminder-agent-note">Confirmar solo agrega el recordatorio a la actividad DEMO. No se envía ningún mensaje.</p></section>} activity={<section className="sr-reminder-activity">{reminderPrepared?<><div className="sr-reminder-result" role="status"><span aria-hidden="true">✓</span><div><h3>Recordatorio preparado · DEMO</h3><p>Quedó listo para revisión. No se envió al cliente.</p></div></div><dl className="sr-reminder-facts"><div><dt>Cliente</dt><dd>{reminderTask.receivable.customerName}</dd></div><div><dt>Saldo</dt><dd>{money(reminderTask.receivable.balance)}</dd></div><div><dt>Vencimiento de pago</dt><dd>{dateLabel(reminderTask.receivable.dueDate)}</dd></div><div><dt>Preparar para</dt><dd>{dateLabel(reminderDate)}</dd></div><div><dt>Canal</dt><dd>{reminderChannelLabel(reminderChannel)}</dd></div><div><dt>Tipo</dt><dd>{reminderLabel(reminderTask.kind)}</dd></div></dl><blockquote className="sr-reminder-quote">{reminderMessage}</blockquote><footer><button type="button" onClick={()=>setReminderPrepared(false)}>Editar mensaje</button><button type="button" className="primary" onClick={closeReminder}>Listo</button></footer></>:<><header><span className="sr-reminder-eyebrow">ACTIVIDAD · {reminderLabel(reminderTask.kind).toLocaleUpperCase('es-MX')}</span><h3>{reminderTask.receivable.customerName}</h3><p>Cuota {reminderTask.receivable.installmentNumber} · {reminderTask.receivable.paymentMethod||'Forma de pago pendiente'}</p></header><dl className="sr-reminder-facts"><div><dt>Saldo pendiente</dt><dd>{money(reminderTask.receivable.balance)}</dd></div><div><dt>Fecha de pago</dt><dd>{dateLabel(reminderTask.receivable.dueDate)}</dd></div></dl><div className="sr-reminder-edit-grid"><label className="sr-reminder-field"><span>Preparar recordatorio para</span><input type="date" value={reminderDate} min={today} onChange={event=>setReminderDate(event.target.value)} required/></label><label className="sr-reminder-field"><span>Canal de preparación</span><select value={reminderChannel} onChange={event=>setReminderChannel(event.target.value as SpatialReminderChannel)}><option value="whatsapp">WhatsApp · solo preparar</option><option value="email">Correo · solo preparar</option><option value="call">Llamada · dejar nota</option></select></label></div><label className="sr-reminder-message-field"><span>Mensaje / nota · editable</span><textarea value={reminderMessage} onChange={event=>setReminderMessage(event.target.value)} rows={6} maxLength={500}/></label><small className="sr-reminder-count">{reminderMessage.length}/500 · No se enviará por ningún canal.</small><footer><button type="button" onClick={closeReminder}>Cancelar</button><button type="button" className="primary" disabled={!reminderMessage.trim()||!reminderDate||reminderDate<today} onClick={()=>{const details={scheduledDate:reminderDate,channel:reminderChannel};setPreparedMessages(current=>({...current,[reminderTask.receivable.id]:{...details,message:reminderMessage.trim()}}));onPrepareReminder?.(reminderTask.receivable,reminderMessage.trim(),details);setReminderPrepared(true);}}>Marcar mensaje preparado</button></footer></>}</section>}/>}
  </main>;
}
