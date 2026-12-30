import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AgentChat, clearAgentChat } from '@goodmorning/gm-agent';
import { useAuth } from './persistent-auth';
import { SpatialModulesView, type SpatialModuleId } from './SpatialModulesView';
import './spatial-workspace.css';

const moduleTitles: Record<SpatialModuleId, string> = {
  inicio: 'Inicio', agenda: 'Agenda',
  clientes: 'Clientes', cotizaciones: 'Cotizaciones', ventas: 'Ventas', marketing: 'Marketing',
  proyectos: 'Proyectos', instalaciones: 'Instalaciones', inventario: 'Inventario',
  contabilidad: 'Contabilidad', cuentas: 'Caja / bancos', cobranza: 'Cobranza', gastos: 'Gastos', proveedores: 'Proveedores',
  compras: 'Compras', reportes: 'Reportes', archivos: 'Drive / archivos', usuarios: 'Administración',
  catalogo: 'Catálogo', historial: 'History cards', revisiones: 'Revisión storycards',
};

const primaryNavigation: Array<{ id: SpatialModuleId; label: string; icon: string; permissions: string[] }> = [
  { id: 'inicio', label: 'Inicio', icon: '⌂', permissions: ['customers:read', 'quotes:read'] },
  { id: 'agenda', label: 'Agenda', icon: '◷', permissions: ['customers:read', 'installations:read', 'receivables:read'] },
  { id: 'clientes', label: 'Clientes', icon: '♙', permissions: ['customers:read'] },
  { id: 'cotizaciones', label: 'Cotizaciones', icon: '▤', permissions: ['quotes:read'] },
  { id: 'ventas', label: 'Ventas', icon: '▣', permissions: ['sales:read'] },
  { id: 'marketing', label: 'Marketing', icon: '◷', permissions: ['customers:read'] },
  { id: 'proyectos', label: 'Proyectos', icon: '▧', permissions: ['installations:read'] },
  { id: 'instalaciones', label: 'Instalaciones', icon: '⌂', permissions: ['installations:read'] },
  { id: 'inventario', label: 'Inventario', icon: '▦', permissions: ['inventory:read'] },
  { id: 'contabilidad', label: 'Contabilidad', icon: '◒', permissions: ['accounts:read'] },
  { id: 'cobranza', label: 'Cobranza', icon: '$', permissions: ['receivables:read'] },
  { id: 'gastos', label: 'Gastos', icon: '↘', permissions: ['expenses:read'] },
  { id: 'cuentas', label: 'Caja / bancos', icon: '⇄', permissions: ['accounts:read'] },
  { id: 'proveedores', label: 'Proveedores', icon: '♧', permissions: ['suppliers:read'] },
  { id: 'compras', label: 'Compras', icon: '🛒', permissions: ['purchases:read'] },
  { id: 'reportes', label: 'Reportes', icon: '▥', permissions: ['reports:read'] },
  { id: 'catalogo', label: 'Catálogo', icon: '▤', permissions: ['quotes:read'] },
  { id: 'archivos', label: 'Drive / archivos', icon: '☁', permissions: ['team:manage'] },
  { id: 'usuarios', label: 'Administración', icon: '⚙', permissions: ['team:manage'] },
  { id: 'historial', label: 'History cards', icon: '↺', permissions: ['team:manage'] },
  { id: 'revisiones', label: 'Revisión storycards', icon: '☷', permissions: ['history_cards:review'] },
];

const workspaceProductModules = new Set<SpatialModuleId>(['inicio', 'agenda', 'clientes', 'cotizaciones', 'ventas', 'marketing', 'proyectos', 'instalaciones', 'inventario', 'contabilidad', 'cuentas', 'cobranza', 'gastos', 'proveedores', 'compras', 'reportes', 'catalogo']);
const workspacePrimaryModules = new Set<SpatialModuleId>(['inicio', 'agenda', 'clientes', 'cotizaciones', 'proyectos', 'instalaciones', 'inventario', 'gastos', 'cobranza', 'cuentas']);
export type WorkspaceDemoProfile = 'owner' | 'accountant' | 'coordinator' | 'installer' | 'sales';
const demoProfiles: Array<{ id: WorkspaceDemoProfile; label: string }> = [{ id: 'owner', label: 'Dueño' }, { id: 'accountant', label: 'Contador' }, { id: 'coordinator', label: 'Coordinación' }, { id: 'installer', label: 'Instalador' }, { id: 'sales', label: 'Ventas' }];

export function SpatialWorkspace({ children, enabled = true, activeModule = 'clientes', permissions, availableModules, onSelectModule, agentOpen: controlledAgentOpen, onAgentOpenChange, title, demoProfile = null, onDemoProfileChange }: {
  children?: ReactNode;
  enabled?: boolean;
  activeModule?: SpatialModuleId;
  permissions?: ReadonlySet<string>;
  availableModules?: ReadonlySet<SpatialModuleId>;
  onSelectModule?: (module: SpatialModuleId) => void;
  agentOpen?: boolean;
  onAgentOpenChange?: (open: boolean) => void;
  title?: string;
  demoProfile?: WorkspaceDemoProfile | null;
  onDemoProfileChange?: (profile: WorkspaceDemoProfile) => void;
}) {
  const { identity, logout } = useAuth();
  const [internalAgentOpen, setInternalAgentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [moduleDrawerOpen, setModuleDrawerOpen] = useState(false);
  const navigationRef = useRef<HTMLElement>(null);
  const agentOpen = controlledAgentOpen ?? internalAgentOpen;
  const changeAgentOpen = (open: boolean) => { setInternalAgentOpen(open); onAgentOpenChange?.(open); };
  const userName = identity?.name || 'Equipo Arco';
  if (!enabled) return <>{children}</>;
  const heading = title || moduleTitles[activeModule];
  const userPermissions = permissions ?? new Set(identity?.permissions || []);
  const workspaceModules = availableModules ? new Set([...availableModules].filter(module => workspaceProductModules.has(module))) : workspaceProductModules;
  const visiblePrimaryNavigation = primaryNavigation.filter(item => workspacePrimaryModules.has(item.id) && workspaceModules.has(item.id) && item.permissions.some(permission => userPermissions.has(permission)));
  const displayHeading = activeModule === 'inicio' ? 'Hola, ArcoEnergy' : heading;
  useEffect(() => {
    navigationRef.current?.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
  }, [activeModule]);
  const closeWorkspace = async () => {
    clearAgentChat(`arcoenergy-agent:${identity?.user_id || 'demo'}`);
    await logout();
    window.location.replace('/workspace/login');
  };

  return <main className={`sp-workspace sp-workspace-hosted ${agentOpen ? 'agent-is-open' : ''}`}>
    <div className="sp-backdrop" aria-hidden="true"><i/><i/><i/></div>
    <div className="sp-account-control">
      <button type="button" className="sp-account-trigger" aria-label="Opciones de cuenta" aria-expanded={accountMenuOpen} onClick={() => setAccountMenuOpen(open => !open)}>{(identity?.name || identity?.email || 'AE').trim().slice(0, 1).toLocaleUpperCase()}</button>
      {accountMenuOpen && <section className="sp-account-menu" aria-label="Cuenta de usuario">
        <div><b>{userName}</b><small>{identity?.email}</small></div>
        <div className="sp-demo-profile-switch"><span>Perfil de prueba</span>{demoProfiles.map(profile=><button type="button" key={profile.id} className={demoProfile===profile.id?'active':''} aria-pressed={demoProfile===profile.id} onClick={()=>onDemoProfileChange?.(profile.id)}>{profile.label}{demoProfile===profile.id&&<i>Activo</i>}</button>)}</div>
        <button type="button" title="Cerrar sesión" onClick={() => void closeWorkspace()}>Cerrar sesión <span aria-hidden="true">↗</span></button>
      </section>}
    </div>
    <div className="sp-stage">
      <div className="sp-stage-title"><h1>{displayHeading}</h1><div className="sp-stage-tools"><span className="sp-prototype-badge">DEMO · USABILITY</span><button type="button" className="sp-module-menu-trigger" aria-expanded={moduleDrawerOpen} onClick={() => setModuleDrawerOpen(open => !open)}><span aria-hidden="true">▦</span> Módulos</button></div></div>
      <div key={activeModule} className="sp-content sp-hosted-content">{children}</div>
    </div>
    <nav ref={navigationRef} className="sp-view-switch sp-primary-nav" aria-label="Navegación principal">
      {visiblePrimaryNavigation.map(item => <button type="button" key={item.id} className={activeModule === item.id ? 'active' : ''} aria-current={activeModule === item.id ? 'page' : undefined} title={item.label} onClick={() => onSelectModule?.(item.id)}>
        <span aria-hidden="true">{item.icon}</span><b>{item.label}</b>
      </button>)}
    </nav>
    {moduleDrawerOpen && <><button type="button" className="sp-module-scrim" aria-label="Cerrar selector de módulos" onClick={() => setModuleDrawerOpen(false)} /><aside className="sp-module-drawer" role="dialog" aria-modal="true" aria-label="Módulos de ArcoEnergy"><header><div><b>Actividades</b><small>Elige dónde continuar tu trabajo</small></div><button type="button" aria-label="Cerrar módulos" onClick={() => setModuleDrawerOpen(false)}>×</button></header><SpatialModulesView active={activeModule} permissions={userPermissions} availableModules={workspaceModules} onSelect={module => { setModuleDrawerOpen(false); onSelectModule?.(module); }} /></aside></>}
    {agentOpen && <aside className="sp-agent-dock" aria-label="Agente de Arco Energy">
      <header><span className="sp-agent-dock-mark">✦</span><div><b>ArcoEnergy · AI</b><small>Trabaja contigo en este espacio</small></div><button type="button" onClick={() => changeAgentOpen(false)} aria-label="Cerrar panel del agente">×</button></header>
      <div className="sp-agent-context"><i/> Contexto activo <b>{heading}</b></div>
      <div className="sp-agent-chat"><AgentChat key={identity?.user_id || 'demo'} persistenceKey={identity ? `arcoenergy-agent:${identity.user_id}` : undefined} title="¿Qué hacemos ahora?" client={async (prompt, conversationId) => {
        setBusy(true);
        try {
          await new Promise(resolve => window.setTimeout(resolve, 320));
          const normalized = prompt.toLocaleLowerCase('es-MX');
          const target: SpatialModuleId | undefined = normalized.includes('cobran') || normalized.includes('pago') ? 'cobranza' : normalized.includes('gasto') || normalized.includes('compra') ? 'gastos' : normalized.includes('instal') || normalized.includes('material') ? 'instalaciones' : normalized.includes('cotiz') || normalized.includes('cliente') ? 'cotizaciones' : undefined;
          const guidance = target ? `Puedo llevarte a ${moduleTitles[target]}. Ahí revisas y confirmas la actividad con datos DEMO.` : 'Puedo orientarte a una actividad del Workspace. Prueba “cotización”, “instalación”, “material”, “gasto” o “cobranza”. Las propuestas y cambios de este prototipo son DEMO.';
          return { conversationId: conversationId || `demo-${Date.now()}`, content: guidance };
        } catch (error) { throw error; }
        finally { setBusy(false); }
      }} initialMessages={[{ role: 'assistant', content: `Hola ${userName.split(' ')[0]}. Soy el agente DEMO del Workspace. Dime qué actividad buscas y te llevo al espacio para revisarla.` }]} />{busy && <span className="sp-agent-thinking">Preparando respuesta…</span>}<div className="sp-agent-shortcuts" aria-label="Abrir una actividad"><button type="button" onClick={() => { changeAgentOpen(false); onSelectModule?.('cotizaciones'); }}>Preparar cotización <span>↗</span></button><button type="button" onClick={() => { changeAgentOpen(false); onSelectModule?.('instalaciones'); }}>Revisar instalaciones <span>↗</span></button><button type="button" onClick={() => { changeAgentOpen(false); onSelectModule?.('gastos'); }}>Registrar gasto <span>↗</span></button></div></div>
      <small className="sp-agent-safety">Simulación DEMO: el agente orienta y cada actividad muestra su propuesta antes de confirmar.</small>
    </aside>}
    {!agentOpen && <button type="button" className="sp-agent-fab" onClick={() => changeAgentOpen(true)} aria-label="Abrir agente ArcoEnergy"><span>✦</span><b>ArcoEnergy · AI</b><i>↗</i></button>}
  </main>;
}
