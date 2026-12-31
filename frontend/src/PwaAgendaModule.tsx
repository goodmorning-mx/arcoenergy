import { useMemo, useState } from "react";
import type { DemoCustomer, DemoProject } from "./pwa-demo-store";
import "./pwa-agenda-module.css";

export type PwaAgendaEventType =
  | "seguimiento"
  | "instalacion"
  | "cobranza"
  | "visita"
  | "reunion";

export type PwaAgendaEvent = {
  id: string;
  type: PwaAgendaEventType;
  title: string;
  date: string;
  time?: string;
  durationMinutes?: number;
  detail: string;
  assignedTo?: string;
  status: string;
  customerId?: string;
  projectId?: string;
};

type Props = {
  events: PwaAgendaEvent[];
  customers: Pick<DemoCustomer, "id" | "name">[];
  projects: Pick<DemoProject, "id" | "name">[];
  onSelectEvent?: (event: PwaAgendaEvent) => void;
};

const eventTypes: PwaAgendaEventType[] = [
  "seguimiento",
  "instalacion",
  "cobranza",
  "visita",
  "reunion",
];

const typeLabels: Record<PwaAgendaEventType, string> = {
  seguimiento: "Seguimiento",
  instalacion: "Instalación",
  cobranza: "Cobranza",
  visita: "Visita",
  reunion: "Reunión",
};

const isoDate = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const parseDate = (value: string) => new Date(`${value}T12:00:00`);

const monthLabel = (date: Date) =>
  new Intl.DateTimeFormat("es-MX", { month: "long", year: "numeric" }).format(date);

const dayLabel = (value: string) => {
  const date = parseDate(value);
  if (Number.isNaN(date.getTime())) return "Fecha por confirmar";
  return new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(date);
};

export default function PwaAgendaModule({
  events,
  customers,
  projects,
  onSelectEvent,
}: Props) {
  const today = isoDate(new Date());
  const [selectedDate, setSelectedDate] = useState(today);
  const [month, setMonth] = useState(() => {
    const date = parseDate(today);
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const [activeType, setActiveType] = useState<PwaAgendaEventType | "todos">("todos");

  const visibleEvents = useMemo(
    () => events.filter((event) => activeType === "todos" || event.type === activeType),
    [activeType, events],
  );
  const eventsByDate = useMemo(() => {
    const grouped = new Map<string, PwaAgendaEvent[]>();
    for (const event of visibleEvents) {
      const dayEvents = grouped.get(event.date) || [];
      dayEvents.push(event);
      grouped.set(event.date, dayEvents);
    }
    return grouped;
  }, [visibleEvents]);
  const dayEvents = [...(eventsByDate.get(selectedDate) || [])].sort((a, b) =>
    (a.time || "").localeCompare(b.time || ""),
  );
  const monthDays = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const leadingDays = (new Date(month.getFullYear(), month.getMonth(), 1).getDay() + 6) % 7;
  const cells = [
    ...Array.from({ length: leadingDays }, () => null),
    ...Array.from({ length: monthDays }, (_, index) => index + 1),
  ];
  const customerNames = useMemo(() => new Map(customers.map((item) => [item.id, item.name])), [customers]);
  const projectNames = useMemo(() => new Map(projects.map((item) => [item.id, item.name])), [projects]);
  const typeCounts = eventTypes.map((type) => ({
    type,
    count: dayEvents.filter((event) => event.type === type).length,
  }));

  const moveMonth = (delta: number) =>
    setMonth((current) => new Date(current.getFullYear(), current.getMonth() + delta, 1));

  return (
    <section className="pwa-agenda" aria-label="Agenda de actividades">
      <div className="pwa-agenda-calendar-surface">
        <header className="pwa-agenda-calendar-heading">
          <div className="pwa-agenda-month-nav" aria-label="Navegar meses">
            <button type="button" aria-label="Mes anterior" onClick={() => moveMonth(-1)}>‹</button>
            <strong>{monthLabel(month)}</strong>
            <button type="button" aria-label="Mes siguiente" onClick={() => moveMonth(1)}>›</button>
          </div>
          <button
            className="pwa-agenda-today"
            type="button"
            onClick={() => {
              setSelectedDate(today);
              const current = parseDate(today);
              setMonth(new Date(current.getFullYear(), current.getMonth(), 1));
            }}
          >
            Hoy
          </button>
        </header>

        <div className="pwa-agenda-filters" aria-label="Filtrar eventos por tipo">
          <button
            type="button"
            className={activeType === "todos" ? "is-active" : ""}
            aria-pressed={activeType === "todos"}
            onClick={() => setActiveType("todos")}
          >
            Todos
          </button>
          {eventTypes.map((type) => (
            <button
              key={type}
              type="button"
              className={`type-${type}${activeType === type ? " is-active" : ""}`}
              aria-pressed={activeType === type}
              onClick={() => setActiveType(type)}
            >
              {typeLabels[type]}
            </button>
          ))}
        </div>

        <div className="pwa-agenda-grid" role="grid" aria-label={`Calendario de ${monthLabel(month)}`}>
          {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((weekday) => (
            <span className="pwa-agenda-weekday" role="columnheader" key={weekday}>{weekday}</span>
          ))}
          {cells.map((day, index) => {
            if (!day) return <span className="pwa-agenda-empty-cell" key={`empty-${index}`} aria-hidden="true" />;
            const date = isoDate(new Date(month.getFullYear(), month.getMonth(), day));
            const dateEvents = eventsByDate.get(date) || [];
            const kinds = [...new Set(dateEvents.map((event) => event.type))];
            const label = `${day} de ${monthLabel(month)}${dateEvents.length ? `, ${dateEvents.length} eventos` : ""}`;
            return (
              <button
                className={`pwa-agenda-day${date === today ? " is-today" : ""}${date === selectedDate ? " is-selected" : ""}${dateEvents.length ? " has-events" : ""}`}
                type="button"
                role="gridcell"
                key={date}
                aria-label={label}
                aria-pressed={date === selectedDate}
                onClick={() => setSelectedDate(date)}
              >
                <span>{day}</span>
                {dateEvents.length > 0 && <b aria-label={`${dateEvents.length} eventos`}>{dateEvents.length}</b>}
                {kinds.length > 0 && (
                  <i className="pwa-agenda-day-types" aria-hidden="true">
                    {kinds.map((type) => <span className={`type-${type}`} key={type} />)}
                  </i>
                )}
              </button>
            );
          })}
        </div>

        <footer className="pwa-agenda-legend" aria-label="Tipos de evento">
          {eventTypes.map((type) => (
            <span key={type}><i className={`type-${type}`} />{typeLabels[type]}</span>
          ))}
        </footer>
      </div>

      <aside className="pwa-agenda-day-panel" aria-live="polite">
        <header className="pwa-agenda-day-heading">
          <h2>{dayLabel(selectedDate)}</h2>
          <span>{dayEvents.length} {dayEvents.length === 1 ? "evento" : "eventos"}</span>
        </header>
        <div className="pwa-agenda-day-counts" aria-label="Resumen por tipo">
          {typeCounts.map(({ type, count }) => (
            <button
              type="button"
              className={`type-${type}`}
              key={type}
              disabled={!count}
              aria-label={`${typeLabels[type]}: ${count}`}
              onClick={() => setActiveType(type)}
            >
              <span>{typeLabels[type]}</span><b>{count}</b>
            </button>
          ))}
        </div>
        {dayEvents.length ? (
          <div className="pwa-agenda-event-list">
            {dayEvents.map((event) => {
              const customerName = event.customerId ? customerNames.get(event.customerId) : undefined;
              const projectName = event.projectId ? projectNames.get(event.projectId) : undefined;
              const context = [
                event.assignedTo ? `Responsable: ${event.assignedTo}` : undefined,
                customerName,
                projectName,
              ].filter(Boolean);
              return (
                <article className={`pwa-agenda-event type-${event.type}`} key={event.id}>
                  <i aria-hidden="true" />
                  <div>
                    <header>
                      <span>{typeLabels[event.type]}</span>
                      {event.time && <time dateTime={`${event.date}T${event.time}`}>{event.time}</time>}
                    </header>
                    <h3>{event.title}</h3>
                    <p>{event.detail}</p>
                    {event.durationMinutes && <small>{event.durationMinutes} min</small>}
                    {context.length > 0 && (
                      <small>{context.join(" · ")}</small>
                    )}
                    <footer>
                      <span>{event.status}</span>
                      {onSelectEvent && (
                        <button type="button" onClick={() => onSelectEvent(event)}>
                          Ver detalle <span aria-hidden="true">→</span>
                        </button>
                      )}
                    </footer>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="pwa-agenda-empty" role="status">
            <strong>Sin actividades para este día</strong>
            <p>Elige otra fecha o cambia el filtro para consultar la agenda.</p>
          </div>
        )}
      </aside>
    </section>
  );
}
