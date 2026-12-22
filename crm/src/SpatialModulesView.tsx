import './spatial-modules.css';

export type SpatialModuleId =
  | 'inicio' | 'agenda' | 'clientes' | 'cotizaciones' | 'ventas' | 'marketing' | 'proyectos' | 'instalaciones'
  | 'inventario' | 'contabilidad' | 'cuentas' | 'cobranza' | 'gastos' | 'proveedores' | 'compras'
  | 'reportes' | 'archivos' | 'usuarios' | 'catalogo' | 'historial' | 'revisiones';

type ModuleItem = { id: SpatialModuleId; label: string; icon: string; permission?: string; permissions?: string[] };
const groups: Array<{ label: string; icon:string; items: ModuleItem[] }> = [
  { label: 'Espacio', icon:'⌂', items: [{ id: 'inicio', label: 'Inicio', icon: '⌂', permissions: ['customers:read','quotes:read'] }, { id: 'agenda', label: 'Agenda', icon: '◷', permissions: ['customers:read','installations:read','receivables:read'] }] },
  { label: 'Comercial', icon:'♙', items: [
    { id: 'clientes', label: 'Clientes', icon: '♙', permission: 'customers:read' },
    { id: 'cotizaciones', label: 'Cotizaciones', icon: '▤', permission: 'quotes:read' },
    { id: 'ventas', label: 'Ventas', icon: '▣', permission: 'sales:read' },
    { id: 'marketing', label: 'Seguimientos', icon: '◷', permission: 'customers:read' },
    { id: 'catalogo', label: 'Catálogo', icon: '▤', permission: 'quotes:read' },
  ] },
  { label: 'Operación', icon:'▦', items: [
    { id: 'proyectos', label: 'Proyectos', icon: '▧', permission: 'installations:read' },
    { id: 'instalaciones', label: 'Instalaciones', icon: '⌂', permission: 'installations:read' },
    { id: 'inventario', label: 'Inventario', icon: '▦', permission: 'inventory:read' },
  ] },
  { label: 'Finanzas', icon:'$', items: [
    { id: 'contabilidad', label: 'Contabilidad', icon: '◒', permission: 'accounts:read' },
    { id: 'cuentas', label: 'Caja / bancos', icon: '⇄', permission: 'accounts:read' },
    { id: 'cobranza', label: 'Cobranza', icon: '$', permission: 'receivables:read' },
    { id: 'gastos', label: 'Gastos', icon: '↘', permission: 'expenses:read' },
    { id: 'proveedores', label: 'Proveedores', icon: '♧', permission: 'suppliers:read' },
    { id: 'compras', label: 'Compras', icon: '🛒', permission: 'purchases:read' },
    { id: 'reportes', label: 'Reportes', icon: '▥', permission: 'reports:read' },
  ] },
  { label: 'Sistema', icon:'⚙', items: [
    { id: 'archivos', label: 'Drive / archivos', icon: '☁', permission: 'team:manage' },
    { id: 'usuarios', label: 'Administración', icon: '♙', permission: 'team:manage' },
    { id: 'historial', label: 'History cards', icon: '↺', permission: 'team:manage' },
    { id: 'revisiones', label: 'Revisión storycards', icon: '☷', permission: 'history_cards:review' },
  ] },
];

/** Spatial module switcher. Parent owns routing and must pass the current permission set. */
export function SpatialModulesView({ active, permissions, availableModules, onSelect }: {
  active: SpatialModuleId;
  permissions?: ReadonlySet<string>;
  availableModules?: ReadonlySet<SpatialModuleId>;
  onSelect: (module: SpatialModuleId) => void;
}) {
  const available=groups.map(group=>({...group,items:group.items.filter(item=>(!availableModules||availableModules.has(item.id))&&(!permissions||(!item.permission&&!item.permissions)||(item.permission?permissions.has(item.permission):item.permissions?.some(permission=>permissions.has(permission)))))})).filter(group=>group.items.length>0);
  return <nav className="sp-module-switcher" aria-label="Módulos de Arco Energy">
    <div className="sp-module-all-groups">{available.map(group=><section className="sp-module-group" key={group.label} aria-label={group.label}>
      <div className="sp-module-group-heading"><div><span className="sp-module-group-icon">{group.icon}</span><span><h2>{group.label}</h2></span></div><span>{group.items.length}</span></div>
      <div className="sp-module-card-grid">{group.items.map(item=><button type="button" key={item.id} className={active===item.id?'active':''} aria-current={active===item.id?'page':undefined} onClick={()=>onSelect(item.id)}>
        <span aria-hidden="true">{item.icon}</span><b>{item.label}</b><i>↗</i>
      </button>)}</div>
    </section>)}</div>
  </nav>;
}
