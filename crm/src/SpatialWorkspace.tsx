import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AgentChat, clearAgentChat } from '@goodmorning/gm-agent';
import { useAuth } from './persistent-auth';
import type { SpatialModuleId } from './SpatialModulesView';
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

// El workspace se está entregando por etapas. Mantener visibles solo los flujos
// acordados para esta fase; los demás módulos siguen disponibles en el CRM clásico.
const workspacePhaseModules = new Set<SpatialModuleId>(['inicio', 'agenda', 'cotizaciones', 'inventario', 'gastos', 'cobranza', 'catalogo']);

export function SpatialWorkspace({ children, enabled = true, activeModule = 'clientes', permissions, availableModules, onSelectModule, agentOpen: controlledAgentOpen, onAgentOpenChange, title }: {
  children?: ReactNode;
  enabled?: boolean;
  activeModule?: SpatialModuleId;
  permissions?: ReadonlySet<string>;
  availableModules?: ReadonlySet<SpatialModuleId>;
  onSelectModule?: (module: SpatialModuleId) => void;
  agentOpen?: boolean;
  onAgentOpenChange?: (open: boolean) => void;
  title?: string;
}) {
  const { identity, accessToken, logout } = useAuth();
  const [internalAgentOpen, setInternalAgentOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const navigationRef = useRef<HTMLElement>(null);
  const agentOpen = controlledAgentOpen ?? internalAgentOpen;
  const changeAgentOpen = (open: boolean) => { setInternalAgentOpen(open); onAgentOpenChange?.(open); };
  const userName = identity?.name || 'Equipo Arco';
  if (!enabled) return <>{children}</>;
  const heading = title || moduleTitles[activeModule];
  const userPermissions = permissions ?? new Set(identity?.permissions || []);
  // App supplies the route and permission-filtered module set. The phase allowlist
  // limits this workspace to the seven flows currently being built and delivered.
  const visiblePrimaryNavigation = primaryNavigation.filter(item => workspacePhaseModules.has(item.id) && (!availableModules || availableModules.has(item.id)) && item.permissions.some(permission => userPermissions.has(permission)));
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
        <button type="button" title="Cerrar sesión" onClick={() => void closeWorkspace()}>Cerrar sesión <span aria-hidden="true">↗</span></button>
      </section>}
    </div>
    <div className="sp-stage">
      <div className="sp-stage-title"><h1>{displayHeading}</h1></div>
      <div key={activeModule} className="sp-content sp-hosted-content">{children}</div>
    </div>
    <nav ref={navigationRef} className="sp-view-switch sp-primary-nav" aria-label="Navegación principal">
      {visiblePrimaryNavigation.map(item => <button type="button" key={item.id} className={activeModule === item.id ? 'active' : ''} aria-current={activeModule === item.id ? 'page' : undefined} title={item.label} onClick={() => onSelectModule?.(item.id)}>
        <span aria-hidden="true">{item.icon}</span><b>{item.label}</b>
      </button>)}
    </nav>
    {agentOpen && <aside className="sp-agent-dock" aria-label="Agente de Arco Energy">
      <header><span className="sp-agent-dock-mark">✦</span><div><b>ArcoEnergy · AI</b><small>Trabaja contigo en este espacio</small></div><button type="button" onClick={() => changeAgentOpen(false)} aria-label="Cerrar panel del agente">×</button></header>
      <div className="sp-agent-context"><i/> Contexto activo <b>{heading}</b></div>
      <div className="sp-agent-chat"><AgentChat key={identity?.user_id || 'demo'} persistenceKey={identity ? `arcoenergy-agent:${identity.user_id}` : undefined} title="¿Qué hacemos ahora?" client={async (prompt, conversationId, confirmation) => {
        setBusy(true);
        try {
          const response = await fetch('/api/v1/agent/chat', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}) }, body: JSON.stringify({ prompt, conversation_id: conversationId, confirmation }) });
          const body = await response.json().catch(() => ({}));
          if (!response.ok) throw new Error(body.detail || 'No se pudo consultar al agente.');
          return body;
        } catch (error) { if (error instanceof Error && /authentication required/i.test(error.message)) changeAgentOpen(false); throw error; }
        finally { setBusy(false); }
      }} initialMessages={[{ role: 'assistant', content: `Hola ${userName.split(' ')[0]}. Puedo ayudarte a revisar clientes, preparar propuestas y organizar instalaciones. Las acciones que modifican datos requieren tu confirmación.` }]} />{busy && <span className="sp-agent-thinking">Preparando respuesta…</span>}</div>
      <small className="sp-agent-safety">El agente propone y ejecuta con permisos de tu cuenta. Las acciones sensibles requieren confirmación.</small>
    </aside>}
    {!agentOpen && <button type="button" className="sp-agent-fab" onClick={() => changeAgentOpen(true)} aria-label="Abrir agente ArcoEnergy"><span>✦</span><b>ArcoEnergy · AI</b><i>↗</i></button>}
  </main>;
}
