import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react';
import DOMPurify from 'dompurify';
import { AgentChat, clearAgentChat } from '@goodmorning/gm-agent';
import { useAuth } from './persistent-auth';
import { themePalettes, useTheme, type ThemeSettings } from './theme';
import { QRCodeSVG } from 'qrcode.react';
import { OperationsReportView } from './OperationsReportView';
import { AccountingView, type AccountingSection } from './AccountingView';
import { InventoryIssueIntake } from './InventoryIssueIntake';
import { InventoryModuleView, type Section as InventorySection } from './InventoryModuleView';
import { StoryCardReviewView } from './StoryCardReviewView';
import { SpatialWorkspace, type WorkspaceDemoProfile } from './SpatialWorkspace';
import type { SpatialModuleId } from './SpatialModulesView';
import { AgenticQuoteView, type QuoteActivityState } from './AgenticQuoteView';
import { SpatialHomeView } from './SpatialHomeView';
import { SpatialCalendarView, type SpatialCalendarEvent } from './SpatialCalendarView';
import { SpatialQuotesView } from './SpatialQuotesView';
import { SpatialEntityModal } from './SpatialEntityModal';
import { SpatialClientsView } from './SpatialClientsView';
import { SpatialSalesView } from './SpatialSalesView';
import { SpatialAgendaView, type SpatialInstallation as SpatialInstallCard } from './SpatialAgendaView';
import { SpatialReceivablesView, type SpatialReceivable as SpatialReceivableCard } from './SpatialReceivablesView';
import { SpatialFollowupsView, type SpatialFollowupDraft } from './SpatialFollowupsView';
import { SpatialExpensesView, type SpatialExpense } from './SpatialExpensesView';
import { SpatialProjectsView, type SpatialProject } from './SpatialProjectsView';
import { SpatialAccountingView } from './SpatialAccountingView';
import { SpatialCashAccountsView } from './SpatialCashAccountsView';
import { SpatialOperationsView } from './SpatialOperationsView';
import { SpatialSuppliersView } from './SpatialSuppliersView';
import { SpatialAdminView, type SpatialAdminSection } from './SpatialAdminView';
import { SpatialReportsView, type SpatialReportSection } from './SpatialReportsView';
import { SpatialCatalogView } from './SpatialCatalogView';
import { SpatialPurchasesView } from './SpatialPurchasesView';
import { SpatialAgenticWorkbench } from './SpatialAgenticWorkbench';
import { readSharedPwaDemoState, recordWorkspaceInventoryExitInPwaDemo, subscribeSharedPwaDemo, syncWorkspaceInventoryToPwaDemo, writeSharedPwaDemoPatch, type SharedPwaDemoState } from './workspace-demo-sync';
import { addCalendarDaysToIsoDate, addLocalCalendarDays, localDateInputValue } from './dateUtils';
import './inventory-labels.css';
import './integrations.css';
import './receivables-calendar.css';
import './catalog-collection-calendar.css';
import './module-cards.css';
import './project-expenses.css';
import './agentic-quotes.css';
import './spatial-legacy-glass.css';

type View = 'inicio' | 'agenda' | 'clientes' | 'cotizaciones' | 'ventas' | 'seguimientos' | 'proyectos' | 'instalaciones' | 'inventario' | 'gastos' | 'cobranza' | 'cuentas' | 'contabilidad' | 'proveedores' | 'compras' | 'reportes' | 'catalogo' | 'equipo' | 'integraciones' | 'historial' | 'revisiones';
const workspaceDemoProfilePermissions: Record<WorkspaceDemoProfile, string[]> = {
  owner: ['customers:read','customers:write','quotes:read','quotes:write','sales:read','sales:write','installations:read','installations:write','inventory:read','inventory:write','inventory:manage','inventory:costs:read','inventory:issue','expenses:read','expenses:write','receivables:read','receivables:write','accounts:read','accounts:write','accounts:manage','suppliers:read','suppliers:manage','purchases:read','purchases:write','reports:read','team:manage'],
  accountant: ['customers:read','quotes:read','sales:read','expenses:read','expenses:write','receivables:read','receivables:write','accounts:read','accounts:write','accounts:manage','inventory:read','inventory:costs:read','suppliers:read','purchases:read','purchases:write','reports:read'],
  coordinator: ['customers:read','installations:read','installations:write','inventory:read','inventory:write','inventory:issue','expenses:read','expenses:write','purchases:read','suppliers:read'],
  installer: ['customers:read','installations:read','inventory:read','inventory:issue','expenses:read','expenses:write'],
  sales: ['customers:read','customers:write','quotes:read','quotes:write','sales:read','sales:write','installations:read','receivables:read'],
};
const spatialModuleViews: Record<SpatialModuleId, View> = { inicio: 'inicio', agenda: 'agenda', clientes: 'clientes', cotizaciones: 'cotizaciones', ventas: 'ventas', marketing: 'seguimientos', proyectos: 'proyectos', instalaciones: 'instalaciones', inventario: 'inventario', contabilidad: 'contabilidad', cuentas: 'cuentas', cobranza: 'cobranza', gastos: 'gastos', proveedores: 'proveedores', compras: 'compras', reportes: 'reportes', catalogo: 'catalogo', archivos: 'integraciones', usuarios: 'equipo', historial: 'historial', revisiones: 'revisiones' };
const viewSpatialModules: Partial<Record<View, SpatialModuleId>> = Object.fromEntries(Object.entries(spatialModuleViews).map(([module, view]) => [view, module])) as Partial<Record<View, SpatialModuleId>>;
function spatialRoute(module: SpatialModuleId, inventorySection: InventorySection, accountingSection: AccountingSection) {
  const view = spatialModuleViews[module] || 'inicio';
  if (view === 'inicio') return '/workspace';
  if (view === 'inventario') return `/workspace/inventario/${Object.entries(inventoryRouteSections).find(([, section]) => section === inventorySection)?.[0] || 'dashboard'}`;
  if (view === 'contabilidad') return `/workspace/contabilidad/${Object.entries(accountingRouteSections).find(([, section]) => section === accountingSection)?.[0] || 'balance-general'}`;
  const slug = view === 'equipo' ? 'administracion' : viewRouteSlugs[view];
  return `/workspace/${slug || module}`;
}
type Customer = { id: string; name: string; phone: string; email: string; city: string; address: string; status: string; source: string; created_at?: string };
type CustomerAccountBalance = { customer_id: string; balance: number; account_count: number };
type Quote = { id: string; folio: string; customer_id: string; customer?: Customer; panel_count: number; panel_brand: string; panel_watts: number; inverter: string; payment_method: string; total: number; status: string; pricing_approved: boolean; installation_city: string; installation_address: string; created_at: string };
type Package = { id: string; panel_count: number; panel_brand: string; panel_watts: number; panel_unit_price: number; structure_name: string; structure_price: number; inverter_options: Array<{ name: string; price_mxn: number }>; default_inverter: string; payment_methods: string[]; enabled: boolean; pricing_approved: boolean; price_mxn: number; system_kw: number };
type QuotePromotion = { id: string; panel_count: number; period_label: string; generation_estimate_bimonthly: number; list_price_mxn: number; down_payment_percent: number; term_months: number; bimonthly_savings_estimate: number; cash_discount_percent: number; enabled: boolean; initial_payment_mxn: number; financed_balance_mxn: number; monthly_payment_mxn: number; bimonthly_payment_mxn: number; bimonthly_payment_count: number; monthly_installments_total_mxn: number; investment_total_mxn: number; cash_price_mxn: number };
type FollowUp = { id: string; customer_id: string; due_date: string; note: string; done: boolean; assigned_to: string; customer?: Customer };
type Activity = { id: string; kind: string; note: string; created_by: string; created_at: string };
type TeamMember = { id: string; name: string; email: string; roles: string[]; permissions: string[] };
type RoleDefinition = { id: string; label: string; permissions: string[] };
type Project = { id:string; code:string; customer_id:string; name:string; notes:string; created_at:string; customer?:Customer; work_orders:Array<{id:string;folio:string|null;status:string;scheduled_at:string|null}>; status:'planning'|'active'|'completed' };
type Installation = { id: string; folio?: string | null; project_id?:string|null; project?:{id:string;code:string;name:string}|null; scheduled_at: string | null; lead_installer: string; assigned_installers?: string[]; confirmed_installers?: string[]; status: string; notes: string; customer?: Customer; quote_id?: string | null; materials?: Array<{ id: string; item_id: string; item_name: string; requested_quantity: number; preissued_quantity: number; consumed_quantity: number; remaining_quantity: number; remaining_to_issue: number; available_for_order: number | null; shortage_quantity: number }> };
type InventoryItem = { id: string; name: string; description?: string; category?: string; subcategory?:string; brand?: string; model?: string; supplier_id?: string | null; barcode?: string | null; unit: string; quantity: number; reserved_quantity?: number; available_quantity?: number; minimum_quantity: number; restock_responsible_email?: string; unit_cost: number };
type InventoryMovement = { id: string; item_id: string; item_name: string; unit: string; quantity: number; signed_quantity: number; movement_type: string; unit_cost?: number | null; reason: string; created_by: string; created_at: string; installation_id?: string | null; related_movement_id?: string | null; returnable_quantity?: number; can_reverse?: boolean; correction_note?: string | null };
type ProjectExpense = { id: string; installation_id: string | null; project_id?:string|null; project_code?:string; account_id: string | null; account_name: string | null; category: string; expense_type: 'fixed' | 'variable' | 'unclassified'; description: string; amount: number; receipt_url: string; receipt_available?: boolean; receipt_drive_available?: boolean; receipt_filename?: string | null; occurred_on: string; created_by: string; project_customer: string; project_city: string; reversal_of_id?: string | null; can_reverse?: boolean };
type FinancialAccount = { id: string; name: string; account_type: 'cash' | 'bank'; opening_balance: number; opening_balance_date: string; current_balance: number; movement_count: number };
type CashMovement = { id: string; account_id: string; direction: 'in' | 'out'; amount: number; category: string; description: string; occurred_on: string; source_type: string; source_id: string | null; reversal_of_id: string | null; created_by: string };
type Supplier = { id: string; name: string; contact_name?: string; rfc: string; phone: string; email: string; payment_terms: 'cash' | 'credit'; credit_days: number; active: boolean; current_balance: number };
type Purchase = { id: string; folio: string; supplier_id: string; supplier?: { id: string; name: string }; invoice_number: string; invoice_available?: boolean; invoice_filename?: string; invoice_content_type?: string; payment_terms: 'cash' | 'credit'; purchase_date: string; due_date: string | null; total: number; paid_amount: number; balance: number; status: string; can_reverse?: boolean; correction?: { reason: string } | null; payments?: Array<{ id: string; amount: number; paid_on: string; reference: string; is_reversal: boolean; can_reverse: boolean }>; lines: Array<{ id: string; item_name: string; quantity: number; unit_cost: number; line_total: number }> };
type CfdiProposal = { invoice_reference:string; purchase_date:string; supplier_rfc:string; supplier_name:string; declared_subtotal:number; global_discount:number; declared_total:number; requires_accounting_review:boolean; concepts:Array<{identifier:string;product_service_key:string;description:string;quantity:number;unit:string;net_line_amount:number;unit_cost_before_global_adjustments:number}> };
type InvoiceSuggestionField = 'supplier_rfc'|'invoice_reference'|'purchase_date'|'declared_total';
type InvoiceFieldSuggestion = { value:string; source:string };
type InvoiceTextProposal = { filename:string; extraction_method:'texto_pdf'|'ocr'; extracted_text:string; suggestions:Record<InvoiceSuggestionField,InvoiceFieldSuggestion[]>; review_only:true; source_stored:false; purchase_created:false };
type Receivable = { id: string; customer_id: string; customer?: Customer; quote_id: string | null; due_date: string; amount: number; paid_amount: number; balance: number; installment_number: number; payment_method: string; status: 'pending' | 'partial' | 'overdue' | 'paid'; payments?: Array<{ id: string; amount: number; paid_on: string; reference: string; account_name: string; is_reversal: boolean; can_reverse: boolean }> };
type Installer = { email: string; name: string };
type Sale = { id: string; folio: string; customer_id: string; customer?: Customer; quote_id: string; quote?: { id: string; folio: string; payment_method: string }; installation_id: string; installation?: Installation; sale_type: 'cash' | 'credit'; total: number; receivable?: { due_date: string; amount: number; paid_amount: number } | null; receivables?: Array<{ installment_number: number; due_date: string; amount: number }>; installment_count?: number; materials: Array<{ id: string; item_name: string; quantity: number }>; created_at: string; can_reverse?: boolean; correction?: { reason: string; created_at: string; amount: number } | null };
type CatalogPayload = { packages: Package[]; promotions: QuotePromotion[]; payment_methods: string[]; catalog_note: string; promotion_notes: string[] };
function mapSharedPwaDemo(state:SharedPwaDemoState){
  const customers:Customer[]=state.customers.map(row=>({id:String(row.id),name:String(row.name),phone:String(row.phone||''),email:String(row.email||''),city:String(row.city||''),address:String(row.address||''),status:'active',source:'PWA DEMO'}));
  const customerById=new Map(customers.map(customer=>[customer.id,customer]));
  const projects:Project[]=state.projects.map(row=>({id:String(row.id),code:`PWA-${String(row.id).replace(/^project-demo-/,'').toUpperCase()}`,customer_id:String(row.customerId),name:String(row.name),notes:'Proyecto de la PWA · DEMO',created_at:state.updatedAt,customer:customerById.get(String(row.customerId)),work_orders:state.installations.filter(installation=>installation.projectId===row.id).map(installation=>({id:String(installation.id),folio:String(installation.folio||''),status:String(installation.status||'scheduled'),scheduled_at:String(installation.scheduledAt||'')})),status:row.status==='complete'?'completed':row.status==='in_progress'?'active':'planning'}));
  const materialById=new Map(state.materials.map(row=>[String(row.id),row]));
  const installations:Installation[]=state.installations.map(row=>({id:String(row.id),folio:String(row.folio||''),project_id:String(row.projectId),project:{id:String(row.projectId),code:`PWA-${String(row.projectId).replace(/^project-demo-/,'').toUpperCase()}`,name:String(state.projects.find(project=>project.id===row.projectId)?.name||'Instalación PWA DEMO')},scheduled_at:String(row.scheduledAt||''),lead_installer:String(row.assignedTo||'Instalador DEMO'),assigned_installers:[String(row.assignedTo||'Instalador DEMO')],confirmed_installers:[],status:String(row.status||'scheduled'),notes:String(row.systemSummary||''),customer:customerById.get(String(row.customerId)),materials:(Array.isArray(row.materials)?row.materials:[]).map((material:any)=>{const source=materialById.get(String(material.materialId));return{id:String(material.materialId),item_id:String(material.materialId),item_name:String(source?.name||'Material DEMO'),requested_quantity:Number(material.requiredQuantity||0),preissued_quantity:0,consumed_quantity:Number(material.consumedQuantity||0),remaining_quantity:Math.max(0,Number(material.requiredQuantity||0)-Number(material.consumedQuantity||0)),remaining_to_issue:Math.max(0,Number(material.requiredQuantity||0)-Number(material.consumedQuantity||0)),available_for_order:Number(source?.availableQuantity||0),shortage_quantity:Math.max(0,Number(material.requiredQuantity||0)-Number(source?.availableQuantity||0))}})}));
  const inventory:InventoryItem[]=state.materials.map(row=>({id:String(row.id),name:String(row.name),description:'Artículo sincronizado con la PWA DEMO',category:'Material de instalación',unit:String(row.unit||'pieza'),quantity:Number(row.availableQuantity||0)+Number(row.reservedQuantity||0),available_quantity:Number(row.availableQuantity||0),reserved_quantity:Number(row.reservedQuantity||0),minimum_quantity:Number(row.minimumQuantity||0),unit_cost:0}));
  const quotes:Quote[]=state.quotes.map(row=>({id:String(row.id),folio:`PWA-${String(row.id).replace(/^quote-demo-/,'').toUpperCase()}`,customer_id:String(row.customerId),customer:customerById.get(String(row.customerId)),panel_count:Number(row.panelCount||0),panel_brand:'DEMO',panel_watts:Number(row.panelWatts||0),inverter:String(row.inverter||'Inversor DEMO'),payment_method:String(row.paymentMethod||'Contado'),total:Number(row.total||0),status:String(row.status||'draft'),pricing_approved:true,installation_city:String(row.city||''),installation_address:String(customerById.get(String(row.customerId))?.address||''),created_at:String(row.createdAt||state.updatedAt)}));
  const expenses:ProjectExpense[]=state.expenses.map(row=>({id:String(row.id),installation_id:String(row.installationId||'')||null,project_id:String(row.projectId||'')||null,account_id:String(row.accountId||'')||null,account_name:String(row.accountName||'Cuenta PWA DEMO'),category:String(row.category||'Gasto de campo'),expense_type:'variable',description:String(row.description||''),amount:Number(row.amount||0),receipt_url:'',receipt_available:Boolean(row.receiptName),receipt_filename:String(row.receiptName||''),occurred_on:String(row.createdAt||state.updatedAt).slice(0,10),created_by:'Operación PWA DEMO',project_customer:customerById.get(String(row.customerId||''))?.name||'Proyecto PWA DEMO',project_city:customerById.get(String(row.customerId||''))?.city||'',reversal_of_id:row.reversalOfId||null,can_reverse:Boolean(String(row.operationId||'').startsWith('workspace-')&&!state.expenses.some(candidate=>candidate.reversalOfId===row.id))}));
  const activities:Activity[]=state.activities.map(row=>({id:String(row.id),kind:`PWA · ${String(row.kind||'actividad')}`,note:String(row.summary||row.title||'Actividad DEMO'),created_by:String(row.actor||'PWA DEMO'),created_at:String(row.createdAt||state.updatedAt)}));
  return{customers,projects,installations,inventory,quotes,expenses,activities};
}
type ProfitabilityRow = { project_id?:string|null; project_code?:string; installation_id: string | null; folio: string | null; project: string; city: string; sales: number; materials_cost: number | null; expenses: number; expenses_by_category: Record<string, number>; expenses_by_type: { fixed:number; variable:number; unclassified:number }; returns_and_bonifications:number; adjustments_by_type:{return:number;bonification:number}; preliminary_result: number | null; missing_cost_movements: number; material_events: number };
type ProfitabilityAdjustment = { id:string; installation_id:string|null; adjustment_type:'return'|'bonification'; description:string; amount:number; occurred_on:string; project:string; folio:string|null; can_reverse:boolean };
type ProfitabilityReport = { period: string; basis: string; rows: ProfitabilityRow[]; totals: { sales: number; materials_cost: number | null; expenses: number; expenses_by_type: { fixed:number; variable:number; unclassified:number }; returns_and_bonifications:number; adjustments_by_type:{return:number;bonification:number}; preliminary_result: number | null; missing_cost_movements: number }; returns_and_bonifications: { recorded: boolean; included: boolean; total:number }; complete_financial_statement: boolean };
type Notice = { type: 'success' | 'error' | 'info'; text: string };
type PendingQuoteShare = { quote: Quote; file: File; message: string; driveStatus: string };
type AdminFile = { id: string; filename: string; content_type: string; byte_size: number; created_by: string; created_at: string };

const apiBase = '/api/v1';
const STORY_REVIEW_PATH = '/crm/story-cards/review';
type CrmRoute = { view: View; inventorySection: InventorySection; accountingSection: AccountingSection };
const inventoryRouteSections: Record<string, InventorySection> = { dashboard: 'dashboard', catalogo: 'catalog', entradas: 'entries', salidas: 'exits', kardex: 'kardex', escaner: 'scanner', reportes: 'reports', configuracion: 'settings' };
const accountingRouteSections: Record<string, AccountingSection> = { 'balance-general': 'balance', 'estado-resultados': 'income', 'flujo-efectivo': 'cash', cuentas: 'accounts' };
const viewRouteSlugs: Partial<Record<View, string>> = { inicio: '', agenda: 'agenda', clientes: 'clientes', cotizaciones: 'cotizaciones', ventas: 'ventas', seguimientos: 'seguimientos', proyectos: 'proyectos', instalaciones: 'instalaciones', gastos: 'gastos', cobranza: 'cobranza', cuentas: 'caja-bancos', proveedores: 'proveedores', compras: 'compras', reportes: 'reportes', catalogo: 'catalogo', equipo: 'equipo', integraciones: 'drive-files', historial: 'history-cards', revisiones: 'revisiones' };
const spatialAliases: Record<string, View> = { administracion: 'equipo', usuarios: 'equipo', archivos: 'integraciones', drive: 'integraciones', finanzas: 'contabilidad', marketing: 'seguimientos', 'catalogo-paquetes': 'catalogo', cuentas: 'cuentas', 'cuentas-por-cobrar': 'cobranza', 'gastos-por-proyecto': 'gastos' };
function parseSpatialRoute(pathname: string, search = window.location.search): CrmRoute | null {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/workspace' || path === '/crm/workspace') {
    const params = new URLSearchParams(search);
    const module = (params.get('module') as SpatialModuleId) || 'inicio';
    return { view: spatialModuleViews[module] || 'inicio', inventorySection: inventoryRouteSections[params.get('inventory') || 'dashboard'] || 'dashboard', accountingSection: accountingRouteSections[params.get('accounting') || 'balance-general'] || 'balance' };
  }
  const prefix = path.startsWith('/crm/workspace/') ? '/crm/workspace/' : path.startsWith('/workspace/') ? '/workspace/' : '';
  if (!prefix) return null;
  const parts = path.slice(prefix.length).split('/').filter(Boolean);
  const slug = parts[0] || '';
  if (slug === 'inventario') return { view: 'inventario', inventorySection: inventoryRouteSections[parts[1] || 'dashboard'] || 'dashboard', accountingSection: 'balance' };
  if (slug === 'contabilidad') return { view: 'contabilidad', inventorySection: 'dashboard', accountingSection: accountingRouteSections[parts[1] || 'balance-general'] || 'balance' };
  const slugToView = Object.fromEntries(Object.entries(viewRouteSlugs).filter(([, value]) => value).map(([view, value]) => [value!, view])) as Record<string, View>;
  return { view: spatialAliases[slug] || slugToView[slug] || 'inicio', inventorySection: 'dashboard', accountingSection: 'balance' };
}
function parseCrmRoute(pathname: string): CrmRoute {
  const path = pathname.replace(/\/+$/, '') || '/';
  const defaults: CrmRoute = { view: 'inicio', inventorySection: 'dashboard', accountingSection: 'balance' };
  if (path === STORY_REVIEW_PATH) return { ...defaults, view: 'revisiones' };
  const parts = path.split('/').filter(Boolean);
  if (parts[0] !== 'crm' || !parts[1] || parts[1] === 'login') return defaults;
  if (parts[1] === 'inventario') return { ...defaults, view: 'inventario', inventorySection: inventoryRouteSections[parts[2] || 'dashboard'] || 'dashboard' };
  if (parts[1] === 'contabilidad') return { ...defaults, view: 'contabilidad', accountingSection: accountingRouteSections[parts[2] || 'balance-general'] || 'balance' };
  const slugToView = Object.fromEntries(Object.entries(viewRouteSlugs).map(([view, slug]) => [slug || 'dashboard', view])) as Record<string, View>;
  return { ...defaults, view: slugToView[parts[1]] || 'inicio' };
}
function crmPathFor(view: View, inventorySection: InventorySection, accountingSection: AccountingSection) {
  if (view === 'revisiones') return STORY_REVIEW_PATH;
  if (view === 'inventario') return `/crm/inventario/${Object.entries(inventoryRouteSections).find(([, value]) => value === inventorySection)?.[0] || 'dashboard'}`;
  if (view === 'contabilidad') return `/crm/contabilidad/${Object.entries(accountingRouteSections).find(([, value]) => value === accountingSection)?.[0] || 'balance-general'}`;
  const slug = viewRouteSlugs[view];
  return slug ? `/crm/${slug}` : '/crm/';
}
const money = (amount: number) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN', maximumFractionDigits: 2 }).format(amount || 0);
function supportsPdfFileShare(file: File) {
  try { return typeof navigator.share === 'function' && Boolean(navigator.canShare?.({ files: [file] })); }
  catch { return false; }
}
function downloadPdfFile(file: File) {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a'); anchor.href = url; anchor.download = file.name; anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
const cancunDate = () => {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
  const part = (type: string) => parts.find(item => item.type === type)?.value || '';
  return `${part('year')}-${part('month')}-${part('day')}`;
};
async function activeFieldServiceWorker() {
  const registration = await navigator.serviceWorker.register('/app/sw.js', { scope: '/app/' });
  if (registration.active) return registration;
  const worker = registration.installing || registration.waiting;
  if (!worker) throw new Error('No se pudo activar el servicio de notificaciones.');
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      if (worker.state === 'activated') resolve();
      else if (worker.state === 'redundant') reject(new Error('No se pudo activar el servicio de notificaciones.'));
    };
    worker.addEventListener('statechange', finish);
    finish();
  });
  return registration;
}
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
const roleLabel: Record<string, string> = { admin: 'Administrador', administrador: 'Administrador', contador: 'Contador', marketing: 'Marketing', instalador: 'Instalador', cliente: 'Cliente' };
const roleOptions = [['administrador', 'Administrador'], ['contador', 'Contador'], ['marketing', 'Marketing'], ['instalador', 'Instalador'], ['cliente', 'Cliente']] as const;
const permissionLabel: Record<string, string> = {
  'customers:read': 'Consultar clientes', 'customers:write': 'Crear y actualizar clientes',
  'quotes:read': 'Consultar cotizaciones', 'quotes:write': 'Crear cotizaciones',
  'installations:read': 'Consultar instalaciones', 'installations:write': 'Administrar instalaciones',
  'inventory:read': 'Consultar inventario', 'inventory:write': 'Registrar movimientos de inventario',
  'inventory:manage': 'Administrar catálogo y costos', 'inventory:costs:read': 'Consultar costos de inventario',
  'inventory:issue': 'Emitir y devolver material de órdenes',
  'expenses:read': 'Consultar gastos', 'expenses:write': 'Registrar gastos',
  'receivables:read': 'Consultar cuentas por cobrar', 'receivables:write': 'Registrar cobranza',
  'accounts:read': 'Consultar caja y bancos', 'accounts:write': 'Registrar movimientos de cuentas',
  'accounts:manage': 'Administrar cuentas financieras', 'suppliers:read': 'Consultar proveedores',
  'suppliers:manage': 'Administrar proveedores', 'purchases:read': 'Consultar compras y CxP',
  'purchases:write': 'Registrar compras y pagos', 'sales:read': 'Consultar ventas',
  'sales:write': 'Registrar ventas', 'reports:read': 'Consultar reportes',
  'team:manage': 'Administrar usuarios y roles', 'history_cards:review': 'Revisar user story cards', 'client:portal': 'Consultar su propio portal de cliente',
};

async function request<T>(path: string, token?: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${apiBase}${path}`, { ...init, headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new Error(body.detail || 'No se pudo completar la solicitud.');
  }
  return response.json() as Promise<T>;
}


export default function App() {
  const { identity, accessToken, logout, loading: authLoading } = useAuth();
  const { theme, update: updateTheme, reset: resetTheme } = useTheme();
  const [themeOpen, setThemeOpen] = useState(false);
  const routePath = window.location.pathname.replace(/\/$/, '');
  const initialSpatialRoute = parseSpatialRoute(window.location.pathname, window.location.search);
  const isSpatialWorkspace = initialSpatialRoute !== null;
  const [workspaceDemoProfile, setWorkspaceDemoProfile] = useState<WorkspaceDemoProfile | null>(() => {
    try { const stored = sessionStorage.getItem('arcoenergy-workspace-demo-profile'); return stored && Object.prototype.hasOwnProperty.call(workspaceDemoProfilePermissions, stored) ? stored as WorkspaceDemoProfile : (isSpatialWorkspace ? 'owner' : null); }
    catch { return isSpatialWorkspace ? 'owner' : null; }
  });
  const isLoginRoute = ['/login', '/crm/login', '/workspace/login'].includes(routePath);
  const clientAccount = identity?.roles.includes('cliente') || false;
  const redirectStarted = useRef(false);
  const [view, setView] = useState<View>(() => initialSpatialRoute?.view || parseCrmRoute(window.location.pathname).view);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [loading, setLoading] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customerAccountBalances, setCustomerAccountBalances] = useState<CustomerAccountBalance[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const [followups, setFollowups] = useState<FollowUp[]>([]);
  const [followupPushActive, setFollowupPushActive] = useState(false);
  const [catalog, setCatalog] = useState<CatalogPayload | null>(null);
  const [search, setSearch] = useState('');
  const [customerOpen, setCustomerOpen] = useState(false);
  const [quoteOpen, setQuoteOpen] = useState(false);
  const [resumeQuoteId, setResumeQuoteId] = useState('');
  const [agenticQuoteOpen, setAgenticQuoteOpen] = useState(false);
  const [agenticQuoteSession, setAgenticQuoteSession] = useState(0);
  const [quoteActivity, setQuoteActivity] = useState<QuoteActivityState>({ stage: 'idle', title: 'Cotizador listo', detail: 'Carga un recibo de CFE para iniciar.' });
  const [quoteInitialPanelCount, setQuoteInitialPanelCount] = useState<number | null>(null);
  const [quoteInitialCustomerId, setQuoteInitialCustomerId] = useState('');
  const [salesCreateSignal, setSalesCreateSignal] = useState(0);
  const [saleCorrectionRequest, setSaleCorrectionRequest] = useState<{ sale: Sale; nonce: number } | null>(null);
  const [selectedSale, setSelectedSale] = useState<Sale | null>(null);
  const [installationCreateOpen, setInstallationCreateOpen] = useState(false);
  const [expenseCreateOpen, setExpenseCreateOpen] = useState(false);
  const [expenseCorrection, setExpenseCorrection] = useState<ProjectExpense | null>(null);
  const [expenseCorrectionBusy, setExpenseCorrectionBusy] = useState(false);
  const [selectedSpatialProject, setSelectedSpatialProject] = useState<Project | null>(null);
  const [projectCreateSignal, setProjectCreateSignal] = useState(0);
  const [projectCreateOpen, setProjectCreateOpen] = useState(false);
  const [reportSection, setReportSection] = useState<SpatialReportSection>('operational');
  const [supplierCreateOpen, setSupplierCreateOpen] = useState(false);
  const [supplierDetail, setSupplierDetail] = useState('');
  const [pendingQuoteShare, setPendingQuoteShare] = useState<PendingQuoteShare|null>(null);
  const [quoteShareBusyId, setQuoteShareBusyId] = useState('');
  const [quoteShareError, setQuoteShareError] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [agentOpen, setAgentOpen] = useState(false);
  const [team, setTeam] = useState<TeamMember[]>([]);
  const [roleDefinitions, setRoleDefinitions] = useState<RoleDefinition[]>([]);
  const [installations, setInstallations] = useState<Installation[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [inventorySection, setInventorySection] = useState<InventorySection>(() => initialSpatialRoute?.inventorySection || parseCrmRoute(window.location.pathname).inventorySection);
  const [inventoryMenuOpen, setInventoryMenuOpen] = useState(false);
  const [customersMenuOpen, setCustomersMenuOpen] = useState(false);
  const [marketingMenuOpen, setMarketingMenuOpen] = useState(false);
  const [operationsMenuOpen, setOperationsMenuOpen] = useState(false);
  const [accountingSection, setAccountingSection] = useState<AccountingSection>(() => initialSpatialRoute?.accountingSection || parseCrmRoute(window.location.pathname).accountingSection);
  const [accountingMenuOpen, setAccountingMenuOpen] = useState(false);
  const [inventoryMovements, setInventoryMovements] = useState<InventoryMovement[]>([]);
  const [expenses, setExpenses] = useState<ProjectExpense[]>([]);
  const [pendingExpenseReceipt, setPendingExpenseReceipt] = useState<{expense:ProjectExpense;file:File}|null>(null);
  const [accounts, setAccounts] = useState<FinancialAccount[]>([]);
  const [selectedAccountId, setSelectedAccountId] = useState('');
  const [accountMovements, setAccountMovements] = useState<CashMovement[]>([]);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [receivables, setReceivables] = useState<Receivable[]>([]);
  const [workspacePaymentReceivable, setWorkspacePaymentReceivable] = useState<SpatialReceivableCard | null>(null);
  const [sales, setSales] = useState<Sale[]>([]);
  const [installers, setInstallers] = useState<Installer[]>([]);
  const [teamLoading, setTeamLoading] = useState(false);
  const [teamError, setTeamError] = useState('');
  const [teamName, setTeamName] = useState('');
  const [teamEmail, setTeamEmail] = useState('');
  const [teamPassword, setTeamPassword] = useState('');
  const [teamRole, setTeamRole] = useState('marketing');
  const [teamBusy, setTeamBusy] = useState(false);
  const [printQuote, setPrintQuote] = useState<Quote | null>(null);

  const can = useCallback((permission: string) => Boolean((isSpatialWorkspace && workspaceDemoProfile ? workspaceDemoProfilePermissions[workspaceDemoProfile] : identity?.permissions || []).includes(permission)), [identity, isSpatialWorkspace, workspaceDemoProfile]);
  const selectWorkspaceDemoProfile = (profile: WorkspaceDemoProfile) => {
    setWorkspaceDemoProfile(profile);
    try { sessionStorage.setItem('arcoenergy-workspace-demo-profile', profile); } catch { /* profile switch remains active for this session */ }
  };
  const navigateView = useCallback((next: View, inventoryNext = inventorySection, accountingNext = accountingSection) => {
    setView(next);
    const currentPath = window.location.pathname.replace(/\/$/, '');
    const isSpatialPath = currentPath === '/workspace' || currentPath.startsWith('/workspace/') || currentPath === '/crm/workspace' || currentPath.startsWith('/crm/workspace/');
    const destination = isSpatialPath
      ? spatialRoute(viewSpatialModules[next] || 'inicio', inventoryNext, accountingNext)
      : crmPathFor(next, inventoryNext, accountingNext);
    if (window.location.pathname !== destination) window.history.pushState({ crmView: next, inventorySection: inventoryNext, accountingSection: accountingNext }, '', destination);
  }, [accountingSection, inventorySection]);

  const selectInventorySection = useCallback((section: InventorySection) => { setInventorySection(section); navigateView('inventario', section, accountingSection); }, [accountingSection, navigateView]);
  const selectAccountingSection = useCallback((section: AccountingSection) => { setAccountingSection(section); navigateView('contabilidad', inventorySection, section); }, [inventorySection, navigateView]);
  const selectSpatialModule = useCallback((module: SpatialModuleId) => navigateView(spatialModuleViews[module]), [navigateView]);
  useEffect(() => { if (view === 'inventario') setInventoryMenuOpen(true); }, [view]);
  useEffect(() => {
    if (view === 'clientes' || view === 'cobranza') setCustomersMenuOpen(true);
    if (view === 'seguimientos') setMarketingMenuOpen(true);
    if (view === 'inventario' || view === 'instalaciones') setOperationsMenuOpen(true);
    if (view === 'contabilidad' || view === 'gastos' || view === 'cuentas') setAccountingMenuOpen(true);
  }, [view]);

  const allowedViews = useMemo(() => clientAccount ? [] : ([
    ...(can('customers:read') || can('quotes:read') ? ['inicio' as View] : []),
    ...(can('customers:read') || can('installations:read') || can('receivables:read') ? ['agenda' as View] : []),
    ...(can('customers:read') ? ['clientes' as View, 'seguimientos' as View] : []),
    ...(can('quotes:read') ? ['cotizaciones' as View] : []),
    ...(can('sales:read') ? ['ventas' as View] : []),
    ...(can('installations:read') ? ['proyectos' as View] : []),
    ...(can('installations:read') ? ['instalaciones' as View] : []),
    ...(can('inventory:read') ? ['inventario' as View] : []),
    ...(can('expenses:read') ? ['gastos' as View] : []),
    ...(can('receivables:read') ? ['cobranza' as View] : []),
    ...(can('accounts:read') ? ['cuentas' as View] : []),
    ...(can('accounts:read') ? ['contabilidad' as View] : []),
    ...(can('suppliers:read') ? ['proveedores' as View] : []),
    ...(can('purchases:read') ? ['compras' as View] : []),
    ...(can('reports:read') ? ['reportes' as View] : []),
    ...(can('quotes:read') ? ['catalogo' as View] : []),
    ...(can('team:manage') ? ['equipo' as View, 'integraciones' as View, 'historial' as View] : []),
    ...(can('history_cards:review') ? ['revisiones' as View] : []),
  ]), [can, clientAccount]);
  const allowedSpatialModules = useMemo(() => new Set(allowedViews.map(allowedView => viewSpatialModules[allowedView]).filter((module): module is SpatialModuleId => Boolean(module))), [allowedViews]);
  const title: Record<View, string> = { inicio: 'Resumen', agenda: 'Agenda', clientes: 'Clientes', cotizaciones: 'Cotizaciones', ventas: 'Ventas', seguimientos: 'Seguimientos', proyectos: 'Proyectos', instalaciones: 'Instalaciones', inventario: 'Inventario', gastos: 'Gastos', cobranza: 'Cobranza', cuentas: 'Caja y bancos', contabilidad: 'Contabilidad', proveedores: 'Proveedores', compras: 'Compras y cuentas por pagar', reportes: 'Reportes', catalogo: 'Catálogo', equipo: 'Administración', integraciones: 'Drive / Files', historial: 'History cards', revisiones: 'Revisión de storycards' };

  const announce = (text: string, type: Notice['type'] = 'success') => {
    setNotice({ text, type });
    window.setTimeout(() => setNotice(null), 4200);
  };

  const refresh = useCallback(async () => {
    // Workspace is a frontend-only usability prototype. Its data is seeded below,
    // and every supported interaction remains in this browser session.
    if (isSpatialWorkspace) return;
    setLoading(true);
    try {
      if (!accessToken) return;
      const publicCatalog = await request<CatalogPayload>('/catalog', accessToken);
      setCatalog(publicCatalog);
      const tasks: Promise<void>[] = [];
      if (can('customers:read')) tasks.push(request<Customer[]>('/customers', accessToken).then(setCustomers));
      if (can('quotes:read')) tasks.push(request<Quote[]>('/quotes', accessToken).then(setQuotes));
      if (can('customers:read')) tasks.push(request<FollowUp[]>('/followups', accessToken).then(setFollowups));
      if (can('sales:read')) tasks.push(request<Sale[]>('/sales', accessToken).then(setSales));
      if (can('installations:read')) tasks.push(request<Installation[]>('/installations', accessToken).then(setInstallations));
      if (can('installations:read')) tasks.push(request<Project[]>('/projects', accessToken).then(setProjects));
      if (can('inventory:read')) tasks.push(request<InventoryItem[]>('/inventory', accessToken).then(setInventory));
      if (can('expenses:read')) tasks.push(request<ProjectExpense[]>('/expenses', accessToken).then(setExpenses));
      if (can('suppliers:read')) tasks.push(request<Supplier[]>('/suppliers', accessToken).then(setSuppliers));
      await Promise.all(tasks);
    } catch (error) {
      announce(error instanceof Error ? error.message : 'No se pudieron cargar los datos.', 'error');
    } finally { setLoading(false); }
  }, [accessToken, can, isSpatialWorkspace]);

  useEffect(() => {
    if (!isSpatialWorkspace) return;
    const now = new Date();
    const iso = (days: number) => { const date = new Date(now); date.setDate(date.getDate() + days); return date.toISOString().slice(0, 10); };
    const created = now.toISOString();
    const sharedWorkspace=mapSharedPwaDemo(readSharedPwaDemoState());
    const demoCustomers: Customer[] = [
      { id:'demo-customer-abel', name:'Abel Agundiz', phone:'+52 833 555 0101', email:'abel.demo@arcoenergy.test', city:'Tampico', address:'Col. Petrolera, Tampico, Tamaulipas', status:'active', source:'DEMO', created_at:created },
      { id:'demo-customer-lucia', name:'Lucía Hernández', phone:'+52 833 555 0102', email:'lucia.demo@arcoenergy.test', city:'Altamira', address:'Zona Centro, Altamira, Tamaulipas', status:'prospect', source:'DEMO', created_at:created },
      { id:'demo-customer-marco', name:'Marco Salinas', phone:'+52 833 555 0103', email:'marco.demo@arcoenergy.test', city:'Ciudad Madero', address:'Ampliación Unidad Nacional, Ciudad Madero', status:'active', source:'DEMO', created_at:created },
      { id:'demo-customer-elena', name:'Elena Cruz', phone:'+52 833 555 0104', email:'elena.demo@arcoenergy.test', city:'Tampico', address:'Lomas de Rosales, Tampico', status:'prospect', source:'DEMO', created_at:created },
      { id:'demo-customer-roberto', name:'Roberto Díaz', phone:'+52 833 555 0105', email:'roberto.demo@arcoenergy.test', city:'Pueblo Viejo', address:'Zona Centro, Pueblo Viejo, Veracruz', status:'active', source:'DEMO', created_at:created },
    ];
    const packageCounts = [4,6,8,10,12,14,16,18,20];
    const demoPackages: Package[] = packageCounts.map(panel_count => {
      const inverter = panel_count <= 8 ? 'Inversor 5 kW' : panel_count <= 14 ? 'Inversor 8 kW' : 'Inversor 10 kW';
      const price_mxn = panel_count * 6850 + 18500;
      return { id:`demo-package-${panel_count}`, panel_count, panel_brand:'Longi DEMO', panel_watts:580, panel_unit_price:6850, structure_name:'Estructura aluminio estándar', structure_price:18500, inverter_options:[{name:inverter,price_mxn:0}], default_inverter:inverter, payment_methods:['Contado','Financiamiento 12 meses','Financiamiento 24 meses'], enabled:true, pricing_approved:true, price_mxn, system_kw:panel_count * .58 };
    });
    const demoAccounts: FinancialAccount[] = [
      { id:'demo-account-banco', name:'Débito · Banco DEMO 4421', account_type:'bank', opening_balance:152000, opening_balance_date:iso(-30), current_balance:184750, movement_count:18 },
      { id:'demo-account-caja', name:'Caja operativa DEMO', account_type:'cash', opening_balance:12000, opening_balance_date:iso(-30), current_balance:8650, movement_count:9 },
    ];
    const demoProjects: Project[] = [
      { id:'demo-project-001', code:'DEMO-P-001', customer_id:demoCustomers[0].id, name:'Sistema solar · Abel Agundiz', notes:'Instalación residencial de 20 paneles.', created_at:created, customer:demoCustomers[0], work_orders:[{id:'demo-install-001',folio:'DEMO-ORD-001',status:'confirmed',scheduled_at:`${iso(1)}T09:00:00-06:00`}], status:'active' },
      { id:'demo-project-002', code:'DEMO-P-002', customer_id:demoCustomers[2].id, name:'Sistema solar · Marco Salinas', notes:'Instalación completada; seguimiento de cierre.', created_at:created, customer:demoCustomers[2], work_orders:[{id:'demo-install-002',folio:'DEMO-ORD-002',status:'in_progress',scheduled_at:`${iso(-1)}T08:00:00-06:00`}], status:'active' },
      { id:'demo-project-003', code:'DEMO-P-003', customer_id:demoCustomers[4].id, name:'Sistema solar · Roberto Díaz', notes:'Preparación de materiales y fecha por confirmar.', created_at:created, customer:demoCustomers[4], work_orders:[], status:'planning' },
    ];
    setCustomers([...demoCustomers,...sharedWorkspace.customers]);
    setCustomerAccountBalances(demoCustomers.map((customer,index)=>({customer_id:customer.id,balance:[38200,0,16400,0,9200][index],account_count:index%2?0:1})));
    setCatalog({ packages:demoPackages, promotions:[], payment_methods:['Contado','Financiamiento 12 meses','Financiamiento 24 meses'], catalog_note:'Tarifas de demostración para usability testing.', promotion_notes:[] });
    setQuotes([...sharedWorkspace.quotes,
      {id:'demo-quote-001',folio:'DEMO-2026-001',customer_id:demoCustomers[0].id,customer:demoCustomers[0],panel_count:20,panel_brand:'Longi DEMO',panel_watts:580,inverter:'Inversor 10 kW',payment_method:'Financiamiento 24 meses',total:155500,status:'sent',pricing_approved:true,installation_city:'Tampico',installation_address:demoCustomers[0].address,created_at:created},
      {id:'demo-quote-002',folio:'DEMO-2026-002',customer_id:demoCustomers[1].id,customer:demoCustomers[1],panel_count:10,panel_brand:'Longi DEMO',panel_watts:580,inverter:'Inversor 8 kW',payment_method:'Contado',total:87000,status:'draft',pricing_approved:true,installation_city:'Altamira',installation_address:demoCustomers[1].address,created_at:created},
    ]);
    setFollowups([{id:'demo-followup-001',customer_id:demoCustomers[1].id,customer:demoCustomers[1],due_date:iso(3),note:'Confirmar dudas de la propuesta y revisar forma de pago.',done:false,assigned_to:'ventas@arcoenergy.test'},{id:'demo-followup-002',customer_id:demoCustomers[3].id,customer:demoCustomers[3],due_date:iso(0),note:'Compartir opciones de financiamiento.',done:false,assigned_to:'ventas@arcoenergy.test'}]);
    setProjects([...sharedWorkspace.projects,...demoProjects]);
    setInstallations([...sharedWorkspace.installations,
      {id:'demo-install-001',folio:'DEMO-ORD-001',project_id:demoProjects[0].id,project:{id:demoProjects[0].id,code:demoProjects[0].code,name:demoProjects[0].name},scheduled_at:`${iso(1)}T09:00:00-06:00`,lead_installer:'instalador1@arcoenergy.test',assigned_installers:['instalador1@arcoenergy.test','instalador2@arcoenergy.test'],confirmed_installers:['instalador1@arcoenergy.test'],status:'confirmed',notes:'Llegar a las 9:00; confirmar acceso con cliente.',customer:demoCustomers[0],materials:[]},
      {id:'demo-install-002',folio:'DEMO-ORD-002',project_id:demoProjects[1].id,project:{id:demoProjects[1].id,code:demoProjects[1].code,name:demoProjects[1].name},scheduled_at:`${iso(-1)}T08:00:00-06:00`,lead_installer:'instalador2@arcoenergy.test',assigned_installers:['instalador2@arcoenergy.test'],confirmed_installers:['instalador2@arcoenergy.test'],status:'in_progress',notes:'Revisar materiales pendientes antes del cierre.',customer:demoCustomers[2],materials:[]},
    ]);
    const stockNames=['Panel solar 580 W','Inversor 5 kW','Inversor 8 kW','Inversor 10 kW','Estructura coplanar','Riel aluminio 4.2 m','Abrazadera final','Abrazadera intermedia','Cable solar rojo','Cable solar negro','Conector MC4','Tubo conduit 1 pulg','Centro de carga','Interruptor termomagnético','Tornillería inoxidable'];
    const stockQty=[26,2,3,1,14,28,44,68,210,195,36,22,5,8,120];
    const stockMin=[8,2,2,1,4,8,12,16,60,60,10,8,2,3,30];
    const demoInventory: InventoryItem[] = stockNames.map((name,index)=>({id:`demo-stock-${index+1}`,name,description:'Artículo de demostración para instalaciones solares',category:index<4?'Paneles e inversores':'Material eléctrico',unit:index===0?'pieza':'pieza',quantity:stockQty[index],available_quantity:stockQty[index],reserved_quantity:0,minimum_quantity:stockMin[index],unit_cost:[2150,12400,18800,23900,820,310,28,24,19,19,65,95,1850,420,8][index]}));
    setInventory([...sharedWorkspace.inventory,...demoInventory]);
    setInventoryMovements(demoInventory.slice(0,3).map((item,index)=>({id:`demo-movement-${index+1}`,item_id:item.id,item_name:item.name,unit:item.unit,quantity:index===0?4:1,signed_quantity:index===0?4:-1,movement_type:index===0?'purchase':'installation',unit_cost:item.unit_cost,reason:index===0?'Compra DEMO':'Instalación DEMO-P-001',created_by:'Almacén DEMO',created_at:created,installation_id:index?'demo-install-001':null})));
    setAccounts(demoAccounts);
    setSelectedAccountId(demoAccounts[0].id);
    setAccountMovements([{id:'demo-cash-mov-001',account_id:demoAccounts[0].id,direction:'in',amount:38500,category:'Cobranza',description:'Abono de cliente DEMO',occurred_on:iso(-2),source_type:'receivable',source_id:'demo-rec-001',reversal_of_id:null,created_by:'Contabilidad DEMO'}]);
    const demoSuppliers: Supplier[]=[{id:'demo-supplier-001',name:'Solar Supply DEMO',contact_name:'Equipo comercial',rfc:'XAXX010101000',phone:'+52 833 555 0201',email:'proveedor@arcoenergy.test',payment_terms:'credit',credit_days:30,active:true,current_balance:22400},{id:'demo-supplier-002',name:'Material Eléctrico del Golfo DEMO',contact_name:'Ventas',rfc:'XAXX010101001',phone:'+52 833 555 0202',email:'ventas@arcoenergy.test',payment_terms:'cash',credit_days:0,active:true,current_balance:0}];
    setSuppliers(demoSuppliers);
    setPurchases([{id:'demo-purchase-001',folio:'DEMO-CMP-001',supplier_id:demoSuppliers[0].id,supplier:{id:demoSuppliers[0].id,name:demoSuppliers[0].name},invoice_number:'DEMO-A-104',invoice_available:false,payment_terms:'credit',purchase_date:iso(-5),due_date:iso(25),total:38400,paid_amount:16000,balance:22400,status:'partial',can_reverse:false,lines:[{id:'demo-line-001',item_name:'Panel solar 580 W',quantity:12,unit_cost:2150,line_total:25800},{id:'demo-line-002',item_name:'Conector MC4',quantity:40,unit_cost:315,line_total:12600}]}]);
    const dueA=iso(-2), dueB=iso(4), dueC=iso(12);
    setReceivables([{id:'demo-rec-001',customer_id:demoCustomers[0].id,customer:demoCustomers[0],quote_id:'demo-quote-001',due_date:dueA,amount:15500,paid_amount:0,balance:15500,installment_number:2,payment_method:'Financiamiento 24 meses',status:'overdue',payments:[]},{id:'demo-rec-002',customer_id:demoCustomers[2].id,customer:demoCustomers[2],quote_id:'demo-quote-002',due_date:dueB,amount:8200,paid_amount:0,balance:8200,installment_number:4,payment_method:'Financiamiento 12 meses',status:'pending',payments:[]},{id:'demo-rec-003',customer_id:demoCustomers[4].id,customer:demoCustomers[4],quote_id:null,due_date:dueC,amount:4600,paid_amount:0,balance:4600,installment_number:1,payment_method:'Transferencia',status:'pending',payments:[]}]);
    setExpenses([...sharedWorkspace.expenses,{id:'demo-expense-001',installation_id:'demo-install-001',project_id:demoProjects[0].id,project_code:demoProjects[0].code,account_id:demoAccounts[1].id,account_name:demoAccounts[1].name,category:'Viáticos',expense_type:'variable',description:'Combustible y traslado de cuadrilla',amount:2850,receipt_url:'',receipt_available:false,occurred_on:iso(-1),created_by:'Operaciones DEMO',project_customer:demoCustomers[0].name,project_city:demoCustomers[0].city,can_reverse:true},{id:'demo-expense-002',installation_id:null,project_id:demoProjects[1].id,project_code:demoProjects[1].code,account_id:demoAccounts[0].id,account_name:demoAccounts[0].name,category:'Herramientas',expense_type:'variable',description:'Consumibles de instalación',amount:1740,receipt_url:'',receipt_available:false,occurred_on:iso(-3),created_by:'Operaciones DEMO',project_customer:demoCustomers[2].name,project_city:demoCustomers[2].city,can_reverse:true}]);
    const demoTeam: TeamMember[]=[{id:'demo-team-1',name:'Coordinación DEMO',email:'coordinacion@arcoenergy.test',roles:['coordinador'],permissions:[]},{id:'demo-team-2',name:'Instalador 1 DEMO',email:'instalador1@arcoenergy.test',roles:['instalador'],permissions:[]},{id:'demo-team-3',name:'Instalador 2 DEMO',email:'instalador2@arcoenergy.test',roles:['instalador'],permissions:[]},{id:'demo-team-4',name:'Ventas DEMO',email:'ventas@arcoenergy.test',roles:['ventas'],permissions:[]}];
    setTeam(demoTeam); setInstallers(demoTeam.filter(member=>member.roles.includes('instalador')).map(member=>({name:member.name,email:member.email})));
    setSales([{id:'demo-sale-001',folio:'DEMO-VTA-001',customer_id:demoCustomers[0].id,customer:demoCustomers[0],quote_id:'demo-quote-001',quote:{id:'demo-quote-001',folio:'DEMO-2026-001',payment_method:'Financiamiento 24 meses'},installation_id:'demo-install-001',installation:{id:'demo-install-001',folio:'DEMO-ORD-001',scheduled_at:`${iso(1)}T09:00:00-06:00`,lead_installer:'instalador1@arcoenergy.test',assigned_installers:['instalador1@arcoenergy.test'],status:'confirmed',notes:'',customer:demoCustomers[0],materials:[]},sale_type:'credit',total:155500,receivable:{due_date:dueA,amount:15500,paid_amount:0},receivables:[{installment_number:2,due_date:dueA,amount:15500}],installment_count:24,materials:[{id:'demo-sale-material-001',item_name:'Panel solar 580 W',quantity:20}],created_at:created,can_reverse:false}]);
    setActivities([...sharedWorkspace.activities,{id:'demo-activity-start',kind:'Workspace inicializado',note:'Datos ficticios listos para explorar cotizaciones, instalaciones, inventario, gastos y cobranza.',created_by:'ArcoEnergy DEMO',created_at:created}]);
  }, [isSpatialWorkspace]);

  useEffect(()=>{
    if(!isSpatialWorkspace)return;
    return subscribeSharedPwaDemo(state=>{
      const shared=mapSharedPwaDemo(state);
      const merge=<T extends{id:string}>(current:T[],incoming:T[],isShared:(row:T)=>boolean)=>[...current.filter(row=>!isShared(row)&&!incoming.some(item=>item.id===row.id)),...incoming];
      setCustomers(current=>merge(current,shared.customers,row=>row.id.startsWith('customer-demo-')));
      setProjects(current=>merge(current,shared.projects,row=>row.id.startsWith('project-demo-')));
      setInstallations(current=>merge(current,shared.installations,row=>row.id.startsWith('installation-demo-')));
      setInventory(current=>merge(current,shared.inventory,row=>row.id.startsWith('material-demo-')));
      setQuotes(current=>merge(current,shared.quotes,row=>row.id.startsWith('quote-demo-')));
      setExpenses(current=>merge(current,shared.expenses,row=>row.id.startsWith('expense-')));
      setActivities(current=>merge(current,shared.activities,row=>row.id.startsWith('activity-')));
    });
  },[isSpatialWorkspace]);

  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(() => { if (allowedViews.length && !allowedViews.includes(view)) { const fallback = allowedViews[0]; setView(fallback); const destination = isSpatialWorkspace ? spatialRoute(viewSpatialModules[fallback] || 'inicio', inventorySection, accountingSection) : crmPathFor(fallback, inventorySection, accountingSection); window.history.replaceState({ crmView: fallback }, '', destination); } }, [accountingSection, allowedViews, inventorySection, isSpatialWorkspace, view]);
  useEffect(() => {
    const onPopState = () => {
      const spatialRoute = parseSpatialRoute(window.location.pathname, window.location.search);
      if (spatialRoute) {
        setView(allowedViews.includes(spatialRoute.view) ? spatialRoute.view : (allowedViews[0] || 'inicio'));
        setInventorySection(spatialRoute.inventorySection);
        setAccountingSection(spatialRoute.accountingSection);
      } else {
        const route = parseCrmRoute(window.location.pathname);
        setView(allowedViews.includes(route.view) ? route.view : (allowedViews[0] || 'inicio'));
        setInventorySection(route.inventorySection);
        setAccountingSection(route.accountingSection);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [allowedViews]);

  useEffect(() => {
    if (!accessToken || !can('customers:read') || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setFollowupPushActive(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      const registration = await navigator.serviceWorker.getRegistration('/app/');
      const subscription = await registration?.pushManager.getSubscription();
      if (!subscription) { if (!cancelled) setFollowupPushActive(false); return; }
      const status = await request<{ active: boolean }>(`/push/subscriptions/self?endpoint=${encodeURIComponent(subscription.endpoint)}`, accessToken);
      if (!cancelled) setFollowupPushActive(status.active);
    })().catch(() => { if (!cancelled) setFollowupPushActive(false); });
    return () => { cancelled = true; };
  }, [accessToken, can]);

  async function toggleFollowupPush() {
    if (!accessToken || !('Notification' in window) || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      announce('Este navegador no admite avisos push en segundo plano.', 'error');
      return;
    }
    try {
      const existingRegistration = await navigator.serviceWorker.getRegistration('/app/');
      const existingSubscription = await existingRegistration?.pushManager.getSubscription();
      if (followupPushActive && existingSubscription) {
        const response = await fetch(`${apiBase}/push/subscriptions`, {
          method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
          body: JSON.stringify({ endpoint: existingSubscription.endpoint }),
        });
        if (!response.ok) throw new Error('No se pudo desactivar este dispositivo.');
        await existingSubscription.unsubscribe();
        setFollowupPushActive(false);
        announce('Avisos de seguimiento desactivados en este dispositivo.');
        return;
      }

      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') throw new Error('El navegador no autorizó los avisos.');
      const registration = await activeFieldServiceWorker();
      const keyResponse = await fetch(`${apiBase}/push/vapid-public-key`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!keyResponse.ok) {
        const body = await keyResponse.json().catch(() => ({}));
        throw new Error(body.detail || 'No se pudo configurar el aviso push.');
      }
      const { public_key: publicKey } = await keyResponse.json();
      const applicationServerKey = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - publicKey.length % 4) % 4)), char => char.charCodeAt(0));
      const subscription = await registration.pushManager.getSubscription() || await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
      const saveResponse = await fetch(`${apiBase}/push/subscriptions`, {
        method: 'POST', headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(subscription.toJSON()),
      });
      if (!saveResponse.ok) {
        const body = await saveResponse.json().catch(() => ({}));
        throw new Error(body.detail || 'No se pudo guardar este dispositivo.');
      }
      setFollowupPushActive(true);
      announce('Avisos de seguimiento activados. Llegarán aunque cierres el CRM.');
    } catch (error) {
      announce(error instanceof Error ? error.message : 'No se pudieron activar los avisos.', 'error');
    }
  }

  useEffect(() => {
    if (isSpatialWorkspace) return;
    if (!selectedCustomer || !accessToken || !can('customers:read')) { setActivities([]); return; }
    void request<Activity[]>(`/customers/${selectedCustomer.id}/activity`, accessToken).then(setActivities).catch(error => announce(error.message, 'error'));
  }, [selectedCustomer, accessToken, can, isSpatialWorkspace]);

  useEffect(() => {
    if (isSpatialWorkspace) return;
    if (!['equipo', 'instalaciones'].includes(view) || !accessToken || !can('team:manage')) return;
    setTeamLoading(true); setTeamError('');
    const teamRequest = request<TeamMember[]>('/team', accessToken).then(setTeam);
    const rolesRequest = view === 'equipo' ? request<RoleDefinition[]>('/team/roles', accessToken).then(setRoleDefinitions) : Promise.resolve();
    void Promise.all([teamRequest, rolesRequest]).catch(error => setTeamError(error.message || 'No se pudo cargar el equipo y sus permisos.')).finally(() => setTeamLoading(false));
  }, [view, accessToken, can, isSpatialWorkspace]);

  useEffect(() => {
    if (isSpatialWorkspace || view !== 'inventario' || !accessToken || !can('inventory:read')) return;
    void request<InventoryMovement[]>('/inventory/movements', accessToken)
      .then(setInventoryMovements)
      .catch(error => announce(error instanceof Error ? error.message : 'No se pudo cargar el kardex.', 'error'));
  }, [view, accessToken, can, isSpatialWorkspace]);

  useEffect(() => {
    if (isSpatialWorkspace || view !== 'gastos' || !accessToken || !can('expenses:read')) return;
    void request<ProjectExpense[]>('/expenses', accessToken).then(setExpenses)
      .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar los gastos.', 'error'));
    if (can('accounts:read')) void request<FinancialAccount[]>('/accounts', accessToken).then(setAccounts)
      .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas para gastos.', 'error'));
  }, [view, accessToken, can, isSpatialWorkspace]);

  useEffect(() => {
    if (isSpatialWorkspace) return;
    if (view === 'clientes' && accessToken && can('customers:read')) {
      void request<Customer[]>('/customers', accessToken).then(setCustomers)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudo cargar la cartera de clientes.', 'error'));
      if (can('accounts:read')) void request<CustomerAccountBalance[]>('/customers/account-balances', accessToken).then(setCustomerAccountBalances)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las subcuentas de clientes.', 'error'));
    }
    if (view === 'cuentas' && accessToken && can('accounts:read')) {
      void request<FinancialAccount[]>('/accounts', accessToken).then(rows => {
        setAccounts(rows);
        setSelectedAccountId(current => rows.some(row => row.id === current) ? current : rows[0]?.id || '');
      }).catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas.', 'error'));
    }
    if ((view === 'proveedores' || view === 'compras' || view === 'inventario') && accessToken && can('suppliers:read')) {
      void request<Supplier[]>('/suppliers', accessToken).then(setSuppliers)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar los proveedores.', 'error'));
    }
    if (view === 'compras' && accessToken && can('purchases:read')) {
      void request<Purchase[]>('/purchases', accessToken).then(setPurchases)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las compras.', 'error'));
      if (can('accounts:read')) void request<FinancialAccount[]>('/accounts', accessToken).then(setAccounts)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas de pago.', 'error'));
    }
    if (view === 'cobranza' && accessToken && can('receivables:read')) {
      void request<Receivable[]>('/receivables', accessToken).then(setReceivables)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudo cargar la cartera.', 'error'));
      if (can('accounts:read')) void request<FinancialAccount[]>('/accounts', accessToken).then(setAccounts)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas para cobranza.', 'error'));
    }
    if (view === 'ventas' && accessToken && can('sales:read')) {
      void request<Sale[]>('/sales', accessToken).then(setSales)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las ventas.', 'error'));
      if (can('installations:read')) void request<Installer[]>('/installers', accessToken).then(setInstallers)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudo cargar el equipo de instalación.', 'error'));
      if (can('inventory:read')) void request<InventoryItem[]>('/inventory', accessToken).then(setInventory)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudo cargar el almacén.', 'error'));
      if (can('accounts:read')) void request<FinancialAccount[]>('/accounts', accessToken).then(setAccounts)
        .catch(error => announce(error instanceof Error ? error.message : 'No se pudieron cargar las cuentas.', 'error'));
    }
  }, [view, accessToken, can, isSpatialWorkspace]);

  useEffect(() => {
    if (isSpatialWorkspace) return;
    if (view !== 'cuentas' || !selectedAccountId || !accessToken) { setAccountMovements([]); return; }
    void request<{ movements: CashMovement[] }>(`/accounts/${selectedAccountId}/movements`, accessToken)
      .then(payload => setAccountMovements(payload.movements))
      .catch(error => announce(error instanceof Error ? error.message : 'No se pudo cargar el estado de cuenta.', 'error'));
  }, [view, selectedAccountId, accessToken, isSpatialWorkspace]);

  async function createExpense(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = { project_id: String(data.get('project_id') || '') || null, installation_id: String(data.get('installation_id') || '') || null, account_id: String(data.get('account_id') || '') || null, category: String(data.get('category') || 'Otro'), expense_type: String(data.get('expense_type') || 'unclassified'), description: String(data.get('description') || '').trim(), amount: Number(data.get('amount')), occurred_on: String(data.get('occurred_on')), receipt_url: String(data.get('receipt_url') || '').trim() };
    const receipt = data.get('receipt_file');
    const hasReceipt=receipt instanceof File&&receipt.size>0;
    if (hasReceipt && receipt.size > 12 * 1024 * 1024) { announce('El comprobante debe pesar 12 MB o menos.', 'error'); return false; }
    if (hasReceipt && !['application/pdf','image/jpeg','image/png','image/webp'].includes(receipt.type)) { announce('Adjunta un comprobante PDF, JPG, PNG o WebP.', 'error'); return false; }
    if (isSpatialWorkspace) {
      const project=projects.find(item=>item.id===payload.project_id); const account=accounts.find(item=>item.id===payload.account_id);
      const created: ProjectExpense={id:`demo-expense-${crypto.randomUUID()}`,installation_id:payload.installation_id,project_id:payload.project_id,project_code:project?.code,account_id:payload.account_id,account_name:account?.name||null,category:payload.category,expense_type:payload.expense_type as ProjectExpense['expense_type'],description:payload.description,amount:payload.amount,receipt_url:'',receipt_available:false,occurred_on:payload.occurred_on||cancunDate(),created_by:identity?.name||'Operaciones DEMO',project_customer:project?.customer?.name||'Gasto operativo',project_city:project?.customer?.city||'',can_reverse:true};
      setExpenses(rows=>[created,...rows]); if(account)setAccounts(rows=>rows.map(row=>row.id===account.id?{...row,current_balance:Number(row.current_balance)-payload.amount,movement_count:row.movement_count+1}:row));
      const shared=readSharedPwaDemoState();const sharedProject=shared.projects.find(row=>row.id===payload.project_id)||shared.projects[0];if(sharedProject){const operationId=`workspace-${created.id}`;const activityId=`activity-${operationId}`;const sharedCreatedAt=`${created.occurred_on}T12:00:00.000Z`;writeSharedPwaDemoPatch({expenses:[...shared.expenses,{id:created.id,operationId,projectId:String(sharedProject.id),installationId:String(payload.installation_id||shared.installations.find(row=>row.projectId===sharedProject.id)?.id||''),accountId:payload.account_id||undefined,accountName:account?.name||undefined,amount:created.amount,category:created.category,description:created.description,receiptName:receipt instanceof File&&receipt.size?receipt.name:undefined,createdAt:sharedCreatedAt,syncState:'local',label:'DEMO'}],activities:[...shared.activities,{id:activityId,operationId,kind:'expense',title:'Gasto de campo',summary:`${created.category} · $${created.amount.toFixed(2)} MXN · ${created.project_customer}.`,projectId:String(sharedProject.id),installationId:created.installation_id||undefined,createdAt:sharedCreatedAt,actor:created.created_by,syncState:'local',label:'DEMO'}],operations:[...shared.operations,{id:operationId,kind:'expense',status:'local',createdAt:sharedCreatedAt,updatedAt:sharedCreatedAt,activityId}]});}
      if(hasReceipt)announce('Gasto registrado en DEMO. El comprobante solo queda indicado en esta sesión; no se archiva en Drive.');else announce('Gasto registrado en DEMO y vinculado al proyecto.');
      form.reset(); return true;
    }
    if (!accessToken) return false;
    try {
      const created = await request<ProjectExpense>('/expenses', accessToken, { method: 'POST', body: JSON.stringify(payload) });
      setExpenses(rows => [created, ...rows]);
      form.reset();
      if (receipt instanceof File && receipt.size) {
        await attachExpenseReceipt(created, receipt);
      } else announce('Gasto registrado y vinculado a su cuenta de caja o banco.');
      if (can('accounts:read')) setAccounts(await request<FinancialAccount[]>('/accounts', accessToken));
      return true;
    }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo registrar el gasto.', 'error'); return false; }
  }

  async function attachExpenseReceipt(expense: ProjectExpense, file: File) {
    if (isSpatialWorkspace) { setExpenses(rows=>rows.map(row=>row.id===expense.id?{...row,receipt_available:true,receipt_filename:file.name}:row)); setPendingExpenseReceipt(null); announce('Comprobante adjunto al gasto DEMO para esta sesión.'); return; }
    if (!accessToken) return;
    try {
      const saved = await request<{filename:string}>(`/expenses/${expense.id}/receipt-file`, accessToken, { method:'PUT', headers:{'Content-Type':file.type,'X-Document-Name':encodeURIComponent(file.name)}, body:file });
      setExpenses(rows => rows.map(row => row.id === expense.id ? {...row, receipt_available:true, receipt_drive_available:true, receipt_filename:saved.filename} : row));
      setPendingExpenseReceipt(null);
      announce('Gasto y comprobante archivados en Drive.');
    } catch (error) {
      setPendingExpenseReceipt({expense,file});
      const message = error instanceof Error ? error.message : 'error de conexión.';
      announce(`El gasto quedó registrado, pero el comprobante sigue pendiente: ${message === 'drive_not_configured' ? 'Google Drive todavía no está conectado en este entorno.' : message}`, 'error');
    }
  }

  async function downloadExpenseReceipt(expense: ProjectExpense) {
    if (isSpatialWorkspace) { announce(expense.receipt_filename?`Vista previa DEMO: ${expense.receipt_filename}.`:'Este gasto no tiene un comprobante de demostración adjunto.','info'); return; }
    if (!accessToken) return;
    try {
      const response = await fetch(`/api/v1/expenses/${expense.id}/receipt-file`, {headers:{Authorization:`Bearer ${accessToken}`}});
      if (!response.ok) { const body=await response.json().catch(()=>({})); throw new Error(body.detail||'No se pudo descargar el comprobante.'); }
      const url=URL.createObjectURL(await response.blob()); const link=document.createElement('a'); link.href=url; link.download=expense.receipt_filename||'comprobante'; link.click(); window.setTimeout(()=>URL.revokeObjectURL(url),1000);
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo descargar el comprobante.', 'error'); }
  }

  async function reverseExpense(expense: ProjectExpense, reason: string) {
    if (isSpatialWorkspace) {
      const correction:ProjectExpense={...expense,id:`demo-expense-correction-${crypto.randomUUID()}`,amount:-Math.abs(expense.amount),description:`Corrección: ${reason}`,occurred_on:cancunDate(),can_reverse:false,reversal_of_id:expense.id};
      setExpenses(rows=>[correction,...rows.map(row=>row.id===expense.id?{...row,can_reverse:false}:row)]);
      if(expense.account_id)setAccounts(rows=>rows.map(row=>row.id===expense.account_id?{...row,current_balance:Number(row.current_balance)+Math.abs(expense.amount),movement_count:row.movement_count+1}:row));
      const shared=readSharedPwaDemoState();
      const original=shared.expenses.find(row=>row.id===expense.id);
      if(original){
        const operationId=`workspace-${correction.id}`;
        const activityId=`activity-${operationId}`;
        const createdAt=`${correction.occurred_on}T12:00:00.000Z`;
        writeSharedPwaDemoPatch({
          expenses:[...shared.expenses,{...original,id:correction.id,operationId,amount:correction.amount,description:correction.description,createdAt,syncState:'local',reversalOfId:expense.id}],
          activities:[...shared.activities,{id:activityId,operationId,kind:'expense',title:'Corrección de gasto',summary:`${expense.project_customer} · ${reason}`,projectId:String(original.projectId),installationId:original.installationId||undefined,createdAt,actor:identity?.name||'Workspace DEMO',syncState:'local',label:'DEMO'}],
          operations:[...shared.operations,{id:operationId,kind:'expense',status:'local',createdAt,updatedAt:createdAt,activityId}],
        });
      }
      announce('Corrección simulada; el historial DEMO conserva el gasto original y registra la reversa.');
      return;
    }
    if (!accessToken) return;
    try {
      const correction = await request<ProjectExpense>(`/expenses/${expense.id}/reverse`, accessToken, { method: 'POST', body: JSON.stringify({ reason }) });
      setExpenses(rows => [correction, ...rows.map(row => row.id === expense.id ? { ...row, can_reverse: false } : row)]);
      if (can('accounts:read')) setAccounts(await request<FinancialAccount[]>('/accounts', accessToken));
      announce('Corrección registrada. El gasto original y sus efectos relacionados conservan historial.');
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo corregir el gasto.', 'error'); }
  }

  async function createAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget; const data = new FormData(form);
    const payload = { name: String(data.get('name') || '').trim(), account_type: String(data.get('account_type')), opening_balance: Number(data.get('opening_balance')), opening_balance_date: String(data.get('opening_balance_date')) };
    if (isSpatialWorkspace) { const row:FinancialAccount={id:`demo-account-${crypto.randomUUID()}`,name:payload.name,account_type:payload.account_type as FinancialAccount['account_type'],opening_balance:payload.opening_balance,opening_balance_date:payload.opening_balance_date,current_balance:payload.opening_balance,movement_count:0}; setAccounts(rows=>[...rows,row]);setSelectedAccountId(row.id);form.reset();announce('Cuenta agregada a la sesión DEMO.');return; }
    if (!accessToken) return;
    try { const row = await request<FinancialAccount>('/accounts', accessToken, { method: 'POST', body: JSON.stringify(payload) }); setAccounts(rows => [...rows, row].sort((a,b)=>a.name.localeCompare(b.name))); setSelectedAccountId(row.id); form.reset(); announce('Cuenta registrada con el saldo inicial indicado.'); }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo registrar la cuenta.', 'error'); }
  }

  async function createCashMovement(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget; const data = new FormData(form);
    const payload = { account_id: selectedAccountId, direction: String(data.get('direction')), amount: Number(data.get('amount')), category: String(data.get('category')), description: String(data.get('description')), occurred_on: String(data.get('occurred_on')) };
    if (isSpatialWorkspace) { const amount=Math.abs(payload.amount)*(payload.direction==='out'?-1:1);const movement:CashMovement={id:`demo-cash-movement-${crypto.randomUUID()}`,account_id:selectedAccountId,direction:payload.direction as CashMovement['direction'],amount:Math.abs(payload.amount),category:payload.category,description:payload.description,occurred_on:payload.occurred_on||cancunDate(),source_type:'manual_demo',source_id:null,reversal_of_id:null,created_by:identity?.name||'Contabilidad DEMO'};setAccounts(rows=>rows.map(row=>row.id===selectedAccountId?{...row,current_balance:Number(row.current_balance)+amount,movement_count:row.movement_count+1}:row));setAccountMovements(rows=>[movement,...rows]);form.reset();announce('Movimiento agregado a la cuenta DEMO.');return; }
    if (!accessToken) return;
    try { await request<CashMovement>('/cash-movements', accessToken, { method: 'POST', body: JSON.stringify(payload) }); const [rows, report] = await Promise.all([request<FinancialAccount[]>('/accounts', accessToken), request<{ movements: CashMovement[] }>(`/accounts/${selectedAccountId}/movements`, accessToken)]); setAccounts(rows); setAccountMovements(report.movements); form.reset(); announce('Movimiento registrado en la cuenta.'); }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo registrar el movimiento.', 'error'); }
  }

  async function transferCash(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget; const data = new FormData(form);
    const payload = { source_account_id: selectedAccountId, destination_account_id: String(data.get('destination_account_id') || ''), amount: Number(data.get('amount')), description: String(data.get('description') || '').trim(), occurred_on: String(data.get('occurred_on') || '') };
    if (isSpatialWorkspace) {const source=accounts.find(row=>row.id===payload.source_account_id),destination=accounts.find(row=>row.id===payload.destination_account_id);if(!source||!destination||source.id===destination.id||payload.amount<=0){announce('Elige dos cuentas distintas y un monto mayor a cero.','error');return;}setAccounts(rows=>rows.map(row=>row.id===source.id?{...row,current_balance:row.current_balance-payload.amount,movement_count:row.movement_count+1}:row.id===destination.id?{...row,current_balance:row.current_balance+payload.amount,movement_count:row.movement_count+1}:row));setAccountMovements(rows=>[{id:`demo-transfer-${crypto.randomUUID()}`,account_id:source.id,direction:'out',amount:payload.amount,category:'Traspaso entre cuentas',description:payload.description,occurred_on:payload.occurred_on||cancunDate(),source_type:'transfer_demo',source_id:destination.id,reversal_of_id:null,created_by:identity?.name||'Contabilidad DEMO'},...rows]);form.reset();announce('Traspaso simulado entre cuentas DEMO.');return;}
    if (!accessToken) return;
    try {
      await request('/cash-transfers', accessToken, { method: 'POST', body: JSON.stringify(payload) });
      const [rows, report] = await Promise.all([request<FinancialAccount[]>('/accounts', accessToken), request<{ movements: CashMovement[] }>(`/accounts/${selectedAccountId}/movements`, accessToken)]);
      setAccounts(rows); setAccountMovements(report.movements); form.reset(); announce('Transferencia registrada en las dos cuentas.');
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo transferir entre cuentas.', 'error'); }
  }

  async function reverseCashMovement(movement: CashMovement, reason: string) {
    if (isSpatialWorkspace) {const correction:CashMovement={...movement,id:`demo-cash-reversal-${crypto.randomUUID()}`,direction:movement.direction==='in'?'out':'in',description:`Corrección: ${reason}`,reversal_of_id:movement.id};setAccountMovements(rows=>[correction,...rows]);setAccounts(rows=>rows.map(row=>row.id===movement.account_id?{...row,current_balance:movement.direction==='in'?row.current_balance-movement.amount:row.current_balance+movement.amount,movement_count:row.movement_count+1}:row));announce('Movimiento corregido en la sesión DEMO.');return;}
    if (!accessToken) return;
    try { await request<CashMovement>(`/cash-movements/${movement.id}/reverse`, accessToken, { method: 'POST', body: JSON.stringify({ reason }) }); const [rows, report] = await Promise.all([request<FinancialAccount[]>('/accounts', accessToken), request<{ movements: CashMovement[] }>(`/accounts/${selectedAccountId}/movements`, accessToken)]); setAccounts(rows); setAccountMovements(report.movements); announce('Corrección registrada con motivo y vínculo al movimiento original; se conservó el historial.'); }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo corregir el movimiento.', 'error'); }
  }

  async function createSupplier(event: FormEvent<HTMLFormElement>): Promise<boolean> {
    event.preventDefault();
    const form = event.currentTarget; const data = new FormData(form);
    const payload = { name: String(data.get('name') || '').trim(), rfc: String(data.get('rfc') || '').trim(), phone: String(data.get('phone') || '').trim(), email: String(data.get('email') || '').trim(), payment_terms: String(data.get('payment_terms')), credit_days: Number(data.get('credit_days') || 0) };
    if (isSpatialWorkspace) {const row:Supplier={id:`demo-supplier-${crypto.randomUUID()}`,...payload,payment_terms:payload.payment_terms as Supplier['payment_terms'],active:true,current_balance:0};setSuppliers(rows=>[row,...rows]);form.reset();announce(`${row.name} agregado a proveedores DEMO.`);return true;}
    if (!accessToken) return false;
    try { const row = await request<Supplier>('/suppliers', accessToken, { method: 'POST', body: JSON.stringify(payload) }); setSuppliers(rows => [...rows, row].sort((a,b)=>a.name.localeCompare(b.name))); form.reset(); announce('Proveedor guardado y vinculado al balance general.'); return true; }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo guardar el proveedor.', 'error'); return false; }
  }

  async function createCustomer(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const data = { name: String(form.get('name') || '').trim(), phone: String(form.get('phone') || '').trim(), email: String(form.get('email') || '').trim(), city: String(form.get('city') || '').trim(), address: String(form.get('address') || '').trim() };
    if (isSpatialWorkspace) {
      const customer: Customer = { id: `demo-customer-${crypto.randomUUID()}`, ...data, status: 'prospect', source: 'workspace_demo', created_at: new Date().toISOString() };
      setCustomers(rows => [customer, ...rows]);const shared=readSharedPwaDemoState();writeSharedPwaDemoPatch({customers:[...shared.customers,{id:customer.id,name:customer.name,city:customer.city,address:customer.address,phone:customer.phone,email:customer.email,label:'DEMO'}]}); setCustomerOpen(false); announce(`${customer.name} se agregó a la cartera DEMO.`); return;
    }
    if (!accessToken) return;
    try {
      await request<Customer>('/customers', accessToken, { method: 'POST', body: JSON.stringify(data) });
      setCustomerOpen(false); await refresh(); announce('Cliente guardado en tu cartera.');
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo guardar el cliente.', 'error'); }
  }

  async function addActivity(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedCustomer) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement); const note = String(form.get('note') || '').trim();
    if (!note) return;
    if (isSpatialWorkspace) {
      const item: Activity = { id: `demo-activity-${crypto.randomUUID()}`, kind: 'Nota DEMO', note, created_by: identity?.name || 'Equipo Arco DEMO', created_at: new Date().toISOString() };
      setActivities(rows => [item, ...rows]); formElement.reset(); announce('Nota agregada a la bitácora DEMO.'); return;
    }
    if (!accessToken) return;
    try { const item = await request<Activity>(`/customers/${selectedCustomer.id}/activity`, accessToken, { method: 'POST', body: JSON.stringify({ note, kind: 'nota' }) }); setActivities(rows => [item, ...rows]); formElement.reset(); }
    catch (error) { announce(error instanceof Error ? error.message : 'No se pudo guardar la nota.', 'error'); }
  }

  async function scheduleFollowup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!selectedCustomer) return;
    const formElement = event.currentTarget;
    const form = new FormData(formElement); const dueDate = String(form.get('due_date') || ''); const note = String(form.get('note') || '').trim();
    if (isSpatialWorkspace) {
      const assignedTo = String(form.get('assigned_to') || identity?.email || '').trim().toLowerCase();
      const item: FollowUp = { id: `demo-followup-${crypto.randomUUID()}`, customer_id: selectedCustomer.id, due_date: dueDate, note, done: false, assigned_to: assignedTo, customer: selectedCustomer };
      setFollowups(rows => [item, ...rows]);
      setActivities(rows => [{ id: `demo-activity-${crypto.randomUUID()}`, kind: 'Seguimiento DEMO', note: `${selectedCustomer.name}: ${note}`, created_by: identity?.name || 'Equipo Arco DEMO', created_at: new Date().toISOString() }, ...rows]);
      announce('Seguimiento programado en la actividad DEMO.'); formElement.reset(); return;
    }
    if (!accessToken) return;
    const assignedTo = String(form.get('assigned_to') || identity?.email || '').trim().toLowerCase();
    try { await request('/followups', accessToken, { method: 'POST', body: JSON.stringify({ customer_id: selectedCustomer.id, due_date: dueDate, note, assigned_to: assignedTo }) }); await refresh(); announce('Seguimiento programado y asignado.'); formElement.reset(); }
    catch (error) { announce(error instanceof Error ? error.message : 'No se pudo programar.', 'error'); }
  }

  async function completeFollowup(item: FollowUp) {
    if (isSpatialWorkspace) {
      setFollowups(rows => rows.map(row => row.id === item.id ? { ...row, done: true } : row));
      announce('Seguimiento marcado como completado en DEMO.'); return;
    }
    if (!accessToken) return;
    try { await request(`/followups/${item.id}`, accessToken, { method: 'PATCH', body: JSON.stringify({ done: true }) }); await refresh(); announce('Seguimiento marcado como completado.'); }
    catch (error) { announce(error instanceof Error ? error.message : 'No se pudo actualizar.', 'error'); }
  }

  function saveWorkspaceFollowup(draft: SpatialFollowupDraft) {
    const customer = customers.find(item => item.id === draft.customer_id);
    if (!customer) { announce('Selecciona un cliente de la lista DEMO.', 'error'); return; }
    const existing = draft.id ? followups.find(item => item.id === draft.id) : undefined;
    const item: FollowUp = { id: existing?.id || `demo-followup-${crypto.randomUUID()}`, customer_id: customer.id, due_date: draft.due_date, note: draft.note, done: false, assigned_to: draft.assigned_to, customer };
    setFollowups(rows => existing ? rows.map(row => row.id === existing.id ? item : row) : [item, ...rows]);
    setActivities(rows => [{ id: `demo-activity-${crypto.randomUUID()}`, kind: existing ? 'Seguimiento reprogramado DEMO' : 'Seguimiento programado DEMO', note: `${customer.name}: ${draft.note}`, created_by: identity?.name || 'Equipo Arco DEMO', created_at: new Date().toISOString() }, ...rows]);
    announce(existing ? 'Siguiente contacto actualizado en DEMO.' : 'Siguiente contacto guardado en DEMO.');
  }

  async function downloadQuote(quote: Quote) {
    if (isSpatialWorkspace) { announce(`Vista PDF DEMO de ${quote.folio} preparada; no se guardó en Drive ni se descargó.`); return; }
    if (!accessToken) return;
    try {
      const response = await fetch(`${apiBase}/quotes/${quote.id}/pdf`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error('No se pudo generar el PDF.');
      const url = URL.createObjectURL(await response.blob()); const anchor = document.createElement('a'); anchor.href = url; anchor.download = `${quote.folio}.pdf`; anchor.click(); URL.revokeObjectURL(url);
      const driveStatus = response.headers.get('X-Drive-Status');
      announce(driveStatus === 'saved' ? `PDF ${quote.folio} descargado y archivado en Drive.` : driveStatus === 'upload-failed' ? `PDF ${quote.folio} descargado; Drive no pudo archivarlo.` : `PDF ${quote.folio} descargado; Drive no está configurado y no se archivó.`, driveStatus === 'upload-failed' ? 'error' : 'success');
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo descargar el PDF.', 'error'); }
  }

  async function shareQuote(quote: Quote) {
    if (!quote.pricing_approved) { announce('Aprueba el precio del paquete antes de compartir la propuesta.', 'error'); return; }
    const phone = quote.customer?.phone?.replace(/\D/g, '') || '';
    const message = `Hola ${quote.customer?.name || ''}, te comparto la propuesta ${quote.folio} de Arco Energy por ${money(quote.total)}. Adjunto el PDF en esta conversación.`;
    if (isSpatialWorkspace) { setPendingQuoteShare({ quote, file: new File([], `${quote.folio}.pdf`, { type: 'application/pdf' }), message: phone ? message : `${message} Agrega el número o elige la conversación del cliente en WhatsApp.`, driveStatus: 'demo' }); setQuoteShareError(''); return; }
    setQuoteShareBusyId(quote.id); setQuoteShareError('');
    try {
      const response = await fetch(`${apiBase}/quotes/${quote.id}/pdf`, { headers: { Authorization: `Bearer ${accessToken}` } });
      if (!response.ok) throw new Error('No se pudo preparar el PDF para compartir.');
      const file = new File([await response.blob()], `${quote.folio}.pdf`, { type: 'application/pdf' });
      setPendingQuoteShare({ quote, file, message: phone ? message : `${message} Agrega el número o elige la conversación del cliente en WhatsApp.`, driveStatus: response.headers.get('X-Drive-Status') || 'unknown' });
      const driveNote = response.headers.get('X-Drive-Status') === 'saved' ? ' También quedó archivado en Drive.' : response.headers.get('X-Drive-Status') === 'upload-failed' ? ' Drive informó que no pudo archivar el archivo.' : ' Drive no está confirmado para este archivo.';
      announce(`PDF ${quote.folio} preparado. Elige cómo compartirlo.${driveNote}`, response.headers.get('X-Drive-Status') === 'upload-failed' ? 'info' : 'success');
    } catch (error) {
      announce(error instanceof Error ? error.message : 'No se pudo compartir la cotización.', 'error');
    } finally { setQuoteShareBusyId(''); }
  }

  async function sharePreparedQuote() {
    if (!pendingQuoteShare) return;
    const { quote, file, message } = pendingQuoteShare;
    if (isSpatialWorkspace) { setPendingQuoteShare(null); setQuoteShareError(''); announce(`Mensaje para ${quote.customer?.name || 'el cliente'} preparado en DEMO; no fue enviado.`); return; }
    if (!supportsPdfFileShare(file)) { setQuoteShareError('Este navegador no comparte archivos directamente. Usa la opción de descarga y WhatsApp.'); return; }
    try {
      await navigator.share({ files: [file], title: `Cotización ${quote.folio}`, text: message });
      setPendingQuoteShare(null); setQuoteShareError(''); announce('PDF compartido. Elige WhatsApp y la conversación abierta con el cliente.', 'success');
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') { setQuoteShareError('Compartir se canceló. Puedes intentar de nuevo o descargar el PDF y abrir WhatsApp.'); return; }
      setQuoteShareError('No se pudo abrir el selector de archivos compartidos. Prueba la opción de descarga y WhatsApp.');
    }
  }

  async function markQuoteSent(quote: Quote) {
    if (!quote.pricing_approved) { announce('Aprueba el catálogo comercial antes de marcar una propuesta como enviada.', 'error'); return; }
    if (isSpatialWorkspace) { setQuotes(rows => rows.map(item => item.id === quote.id ? { ...item, status: 'sent' } : item)); announce(`${quote.folio} marcada como enviada en DEMO.`); return; }
    if (!accessToken) return;
    try { await request(`/quotes/${quote.id}/status`, accessToken, { method: 'PATCH', body: JSON.stringify({ status: 'sent' }) }); await refresh(); announce('Cotización marcada como enviada.'); }
    catch (error) { announce(error instanceof Error ? error.message : 'No se pudo actualizar.', 'error'); }
  }

  async function acceptQuote(quote: Quote) {
    if (isSpatialWorkspace) {
      setQuotes(rows => rows.map(item => item.id === quote.id ? { ...item, status: 'accepted' } : item));
      const customer = quote.customer || customers.find(item => item.id === quote.customer_id);
      const project:Project={id:`demo-project-${crypto.randomUUID()}`,code:`DEMO-P-${String(projects.length+1).padStart(3,'0')}`,customer_id:quote.customer_id,name:`Instalación solar · ${customer?.name||'Cliente DEMO'}`,notes:`Creado al aceptar ${quote.folio}`,created_at:new Date().toISOString(),customer,work_orders:[],status:'planning'};
      setProjects(rows=>[project,...rows]);
      const shared=readSharedPwaDemoState();
      writeSharedPwaDemoPatch({customers:customer?[...shared.customers.filter(row=>row.id!==customer.id),{id:customer.id,name:customer.name,city:customer.city,address:customer.address,phone:customer.phone,email:customer.email,label:'DEMO'}]:shared.customers,projects:[...shared.projects,{id:project.id,customerId:project.customer_id,name:project.name,address:customer?.address||'',status:'scheduled',label:'DEMO'}]});
      announce(`Aceptación DEMO registrada; proyecto preparado para asignar instalación.`); return;
    }
    if (!accessToken) return;
    try { await request(`/quotes/${quote.id}/status`, accessToken, { method: 'PATCH', body: JSON.stringify({ status: 'accepted' }) }); await refresh(); announce(`Aceptación de ${quote.folio} registrada; ahora puedes preparar la venta y su orden.`); }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo registrar la aceptación.', 'error'); }
  }

  function recordWorkspacePayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspacePaymentReceivable) return;
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get('amount') || 0);
    const accountId = String(form.get('account_id') || '');
    const account = accounts.find(item => item.id === accountId);
    if (!Number.isFinite(amount) || amount <= 0 || amount > workspacePaymentReceivable.balance) { announce('Captura un abono mayor que cero y no mayor al saldo pendiente.', 'error'); return; }
    if (!account) { announce('Selecciona una cuenta DEMO receptora.', 'error'); return; }
    setReceivables(rows => rows.map(row => {
      if (row.id !== workspacePaymentReceivable.id) return row;
      const balance = Math.max(0, Number(row.balance) - amount);
      return { ...row, paid_amount: Number(row.paid_amount || 0) + amount, balance, status: balance === 0 ? 'paid' : row.due_date < cancunDate() ? 'overdue' : 'partial' };
    }));
    setAccounts(rows => rows.map(row => row.id === account.id ? { ...row, current_balance: Number(row.current_balance) + amount, movement_count: Number(row.movement_count || 0) + 1 } : row));
    setActivities(rows => [{ id: `demo-activity-${crypto.randomUUID()}`, kind: 'Cobranza DEMO', note: `${workspacePaymentReceivable.customerName} abonó ${money(amount)} a cuota ${workspacePaymentReceivable.installmentNumber}.`, created_by: identity?.name || 'Equipo Arco DEMO', created_at: new Date().toISOString() }, ...rows]);
    setWorkspacePaymentReceivable(null); announce(`Abono de ${money(amount)} registrado en DEMO.`);
  }

  function createWorkspaceInstallation(draft: { customer_id:string; project_id:string; assigned_installers:string[]; scheduled_at:string; notes:string }) {
    const customer = customers.find(item => item.id === draft.customer_id);
    if (!customer) { announce('Selecciona un cliente DEMO antes de asignar la instalación.', 'error'); return; }
    const existingProject = projects.find(item => item.id === draft.project_id);
    const installationId = `demo-installation-${crypto.randomUUID()}`;
    const folio = `DEMO-ORD-${String(installations.length + 1).padStart(3, '0')}`;
    const project: Project = existingProject ? { ...existingProject, work_orders: [{ id: installationId, folio, status: 'confirmed', scheduled_at: draft.scheduled_at || null }, ...existingProject.work_orders] } : { id: `demo-project-${crypto.randomUUID()}`, code: `DEMO-P-${String(projects.length + 1).padStart(3, '0')}`, customer_id: customer.id, name: `Instalación solar · ${customer.name}`, notes: draft.notes, created_at: new Date().toISOString(), customer, work_orders: [{ id: installationId, folio, status: 'confirmed', scheduled_at: draft.scheduled_at || null }], status: 'planning' };
    const assigned = draft.assigned_installers;
    const installation: Installation = { id: installationId, folio, project_id: project.id, project: { id: project.id, code: project.code, name: project.name }, scheduled_at: draft.scheduled_at ? new Date(draft.scheduled_at).toISOString() : null, lead_installer: assigned[0] || '', assigned_installers: assigned, confirmed_installers: [], status: 'confirmed', notes: draft.notes, customer, materials: [] };
    setProjects(rows => existingProject ? rows.map(item => item.id === project.id ? project : item) : [project, ...rows]);
    setInstallations(rows => [installation, ...rows]);
    const shared=readSharedPwaDemoState();
    const operationId=`workspace-${installation.id}`;const activityId=`activity-${operationId}`;const sharedCreatedAt=new Date().toISOString();
    writeSharedPwaDemoPatch({customers:[...shared.customers.filter(row=>row.id!==customer.id),{id:customer.id,name:customer.name,city:customer.city,address:customer.address,phone:customer.phone,email:customer.email,label:'DEMO'}],projects:[...shared.projects.filter(row=>row.id!==project.id),{id:project.id,customerId:customer.id,name:project.name,address:customer.address,status:'scheduled',label:'DEMO'}],installations:[...shared.installations.filter(row=>row.id!==installation.id),{id:installation.id,projectId:project.id,customerId:customer.id,folio,scheduledAt:installation.scheduled_at||sharedCreatedAt,assignedTo:'Instalador DEMO',assignedInstallers:assigned,status:'scheduled',systemSummary:project.name,checklist:[{id:'access',label:'Confirmar acceso y área de trabajo',done:false},{id:'materials',label:'Verificar materiales antes de iniciar',done:false},{id:'mounting',label:'Instalar estructura y paneles',done:false}],materials:[],label:'DEMO'}],activities:[...shared.activities,{id:activityId,operationId,kind:'checklist',title:'Instalación asignada',summary:`${folio} · ${customer.name} · ${customer.city}.`,projectId:project.id,installationId:installation.id,customerId:customer.id,createdAt:sharedCreatedAt,actor:identity?.name||'Coordinación DEMO',syncState:'local',label:'DEMO'}],operations:[...shared.operations,{id:operationId,kind:'checklist',status:'local',createdAt:sharedCreatedAt,updatedAt:sharedCreatedAt,activityId}]});
    setActivities(rows => [{ id: `demo-activity-${crypto.randomUUID()}`, kind: 'Instalación asignada DEMO', note: `${folio} · ${customer.name} · ${customer.city}`, created_by: identity?.name || 'Coordinación DEMO', created_at: new Date().toISOString() }, ...rows]);
    setInstallationCreateOpen(false); announce(`${folio} asignada a la cuadrilla en DEMO.`);
  }

  function updateWorkspaceInstallationStatus(item:SpatialInstallCard,status:string){
    setInstallations(rows=>rows.map(row=>row.id===item.id?{...row,status}:row));
    setProjects(rows=>rows.map(project=>({...project,work_orders:project.work_orders.map(order=>order.id===item.id?{...order,status}:order)})));
    const activity:Activity={id:`demo-activity-${crypto.randomUUID()}`,kind:'Etapa de instalación DEMO',note:`${item.folio||item.id} → ${status}`,created_by:identity?.name||'Coordinación DEMO',created_at:new Date().toISOString()};setActivities(rows=>[activity,...rows]);
    const shared=readSharedPwaDemoState();if(shared.installations.some(row=>row.id===item.id)){const pwaStatus=status==='done'||status==='completed'?'complete':status==='progress'||status==='in_progress'?'in_progress':status==='cfe'||status==='cfe_in_progress'?'waiting':'scheduled';const operationId=`workspace-${item.id}-${Date.now()}`;const activityId=`activity-${operationId}`;writeSharedPwaDemoPatch({installations:shared.installations.map(row=>row.id===item.id?{...row,status:pwaStatus}:row),activities:[...shared.activities,{id:activityId,operationId,kind:'checklist',title:'Avance de instalación',summary:`Etapa actualizada a ${status} desde Workspace · DEMO.`,projectId:String(shared.installations.find(row=>row.id===item.id)?.projectId||''),installationId:item.id,createdAt:activity.created_at,actor:activity.created_by,syncState:'local',label:'DEMO'}],operations:[...shared.operations,{id:operationId,kind:'checklist',status:'local',createdAt:activity.created_at,updatedAt:activity.created_at,activityId}]});}
    announce('La etapa de instalación se actualizó en DEMO.');
  }

  async function createQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const customerId = String(form.get('customer_id') || ''); const packageCount = Number(form.get('panel_count')); const selectedPackage = catalog?.packages.find(item => item.panel_count === packageCount);
    if (!selectedPackage || !customerId) { announce('Selecciona cliente y paquete.', 'error'); return; }
    const customer = customers.find(item => item.id === customerId);
    const inverter = String(form.get('inverter') || selectedPackage.default_inverter);
    const paymentMethod = String(form.get('payment_method') || selectedPackage.payment_methods[0] || 'Contado');
    const installationAddress = String(form.get('installation_address') || customer?.address || '');
    const installationCity = String(form.get('installation_city') || customer?.city || '');
    if (isSpatialWorkspace) {
      const quote: Quote = { id: `demo-quote-${crypto.randomUUID()}`, folio: `DEMO-${cancunDate().replace(/-/g, '')}-${String(quotes.length + 1).padStart(3, '0')}`, customer_id: customerId, customer, panel_count: packageCount, panel_brand: selectedPackage.panel_brand, panel_watts: selectedPackage.panel_watts, inverter, payment_method: paymentMethod, total: Number(selectedPackage.price_mxn || (selectedPackage.panel_unit_price * packageCount + selectedPackage.structure_price)), status: 'draft', pricing_approved: selectedPackage.pricing_approved, installation_city: installationCity, installation_address: installationAddress, created_at: new Date().toISOString() };
      setQuotes(rows => [quote, ...rows]);const shared=readSharedPwaDemoState();const operationId=`workspace-${quote.id}`;const activityId=`activity-${operationId}`;writeSharedPwaDemoPatch({customers:customer?[...shared.customers.filter(row=>row.id!==customer.id),{id:customer.id,name:customer.name,city:customer.city,address:customer.address,phone:customer.phone,email:customer.email,label:'DEMO'}]:shared.customers,quotes:[...shared.quotes,{id:quote.id,customerId:quote.customer_id,projectId:undefined,customerName:customer?.name||'Cliente DEMO',city:quote.installation_city,panelCount:quote.panel_count,panelWatts:quote.panel_watts,inverter:quote.inverter,paymentMethod:quote.payment_method.toLowerCase().includes('contado')?'Contado':'Crédito',total:quote.total,status:'draft',createdAt:quote.created_at,label:'DEMO'}],activities:[...shared.activities,{id:activityId,operationId,kind:'quote',title:'Propuesta de cotización',summary:`${customer?.name||'Cliente DEMO'} · ${quote.panel_count} paneles · ${money(quote.total)} · cotización lista para revisión.`,projectId:shared.projects.find(row=>row.customerId===quote.customer_id)?.id||shared.projects[0].id,customerId:quote.customer_id,createdAt:quote.created_at,actor:identity?.name||'Ventas DEMO',syncState:'local',label:'DEMO'}],operations:[...shared.operations,{id:operationId,kind:'quote',status:'local',createdAt:quote.created_at,updatedAt:quote.created_at,activityId}]}); setQuoteOpen(false); setQuoteInitialPanelCount(null); setQuoteInitialCustomerId(''); announce(`Cotización ${quote.folio} guardada en DEMO; revisa la propuesta antes de compartirla.`); return;
    }
    if (!accessToken) return;
    try {
      const quote = await request<Quote>('/quotes', accessToken, { method: 'POST', body: JSON.stringify({ customer_id: customerId, panel_count: packageCount, installation_address: installationAddress, installation_city: installationCity, inverter, payment_method: paymentMethod }) });
      setQuoteOpen(false); setQuoteInitialPanelCount(null); setQuoteInitialCustomerId(''); await refresh(); await downloadQuote(quote);
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo generar la cotización.', 'error'); }
  }

  async function savePackage(event: FormEvent<HTMLFormElement>, item: Package) {
    event.preventDefault(); if (!accessToken) return false;
    const form = new FormData(event.currentTarget); const inverterOptions = String(form.get('inverters') || '').split('\n').map(line => line.trim()).filter(Boolean).map(line => { const [name, price] = line.split('|').map(part => part.trim()); return { name, price_mxn: Number(price) }; });
    const payload = { panel_brand: String(form.get('panel_brand')), panel_watts: Number(form.get('panel_watts')), panel_unit_price: Number(form.get('panel_unit_price')), structure_name: String(form.get('structure_name')), structure_price: Number(form.get('structure_price')), inverter_options: inverterOptions, default_inverter: String(form.get('default_inverter')), payment_methods: form.getAll('payment_method').map(String), enabled: form.get('enabled') === 'on', approved_prices: form.get('approved_prices') === 'on' };
    if (isSpatialWorkspace) { setCatalog(current => current ? { ...current, packages: current.packages.map(pack => pack.panel_count === item.panel_count ? { ...pack, ...payload, pricing_approved: payload.approved_prices, price_mxn: payload.panel_unit_price * item.panel_count + payload.structure_price + (inverterOptions.find(option => option.name === payload.default_inverter)?.price_mxn || 0), inverter_options: inverterOptions, system_kw: item.system_kw } : pack) } : current); announce(payload.approved_prices ? 'Paquete DEMO guardado y aprobado para nuevas propuestas.' : 'Paquete DEMO guardado como borrador pendiente de aprobación.'); return true; }
    try { await request(`/catalog/${item.panel_count}`, accessToken, { method: 'PUT', body: JSON.stringify(payload) }); await refresh(); announce(payload.approved_prices ? 'Paquete guardado y aprobado para cotizar.' : 'Paquete guardado como borrador pendiente de aprobación.'); return true; }
    catch (error) { announce(error instanceof Error ? error.message : 'No se pudo guardar el paquete.', 'error'); return false; }
  }

  async function saveQuotePromotion(event: FormEvent<HTMLFormElement>, panelCount: number) {
    event.preventDefault(); if (!accessToken) return false;
    const form = new FormData(event.currentTarget);
    const payload = {
      period_label: String(form.get('period_label') || '').trim(),
      generation_estimate_bimonthly: Number(form.get('generation_estimate_bimonthly')),
      list_price_mxn: Number(form.get('list_price_mxn')),
      down_payment_percent: Number(form.get('down_payment_percent')),
      term_months: Number(form.get('term_months')),
      bimonthly_savings_estimate: Number(form.get('bimonthly_savings_estimate')),
      cash_discount_percent: Number(form.get('cash_discount_percent')),
      enabled: form.get('enabled') === 'on',
    };
    if (isSpatialWorkspace) { setCatalog(current => current ? { ...current, promotions: current.promotions.map(promotion => promotion.panel_count === panelCount ? { ...promotion, ...payload } : promotion) } : current); announce('Promoción DEMO guardada para futuras cotizaciones.'); return true; }
    try {
      await request(`/catalog/promotions/${panelCount}`, accessToken, { method: 'PUT', body: JSON.stringify(payload) });
      const updated = await request<CatalogPayload>('/catalog', accessToken);
      setCatalog(updated);
      announce('Promoción guardada en el catálogo de cotizaciones.');
      return true;
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo guardar la promoción.', 'error'); return false; }
  }

  async function createMember(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!accessToken) return;
    setTeamBusy(true); setTeamError('');
    try {
      const created = await request<TeamMember>('/team', accessToken, { method: 'POST', body: JSON.stringify({ name: teamName, email: teamEmail, password: teamPassword, role: teamRole }) });
      setTeam(rows => [created, ...rows]); setTeamName(''); setTeamEmail(''); setTeamPassword(''); announce(`Usuario creado como ${roleLabel[teamRole]}.`);
    } catch (error) { setTeamError(error instanceof Error ? error.message : 'No se pudo crear el usuario.'); }
    finally { setTeamBusy(false); }
  }

  async function updateMemberRole(id: string, role: string) {
    if (!accessToken) return;
    try { const updated = await request<TeamMember>(`/team/${id}`, accessToken, { method: 'PATCH', body: JSON.stringify({ role }) }); setTeam(rows => rows.map(row => row.id === id ? { ...row, roles: updated.roles, permissions: updated.permissions } : row)); announce(`Rol actualizado a ${roleLabel[role]}.`); }
    catch (error) { setTeamError(error instanceof Error ? error.message : 'No se pudo actualizar el rol.'); }
  }

  useEffect(() => {
    if (authLoading) return;
    if (identity && accessToken) {
      if (clientAccount) {
        if (window.location.pathname !== '/app/' && !redirectStarted.current) {
          redirectStarted.current = true;
          window.location.replace('/app/');
        }
        return;
      }
      redirectStarted.current = false;
      if (routePath === '/crm') {
        window.location.replace(spatialRoute('inicio', 'dashboard', 'balance'));
        return;
      }
      if (isLoginRoute) {
        if (!redirectStarted.current) {
          redirectStarted.current = true;
          window.location.replace(spatialRoute('inicio', 'dashboard', 'balance'));
        }
        return;
      }
      return;
    }
    if (!isLoginRoute) {
      const nextReturnTo = routePath === '/crm' || routePath === '/' || routePath === '/workspace/login'
        ? `?returnTo=${encodeURIComponent('/workspace?module=inicio')}`
        : routePath === '/workspace' || routePath.startsWith('/workspace/')
          ? `?returnTo=${encodeURIComponent(routePath + window.location.search)}`
          : routePath.startsWith('/crm/') && routePath !== '/crm/login'
            ? `?returnTo=${encodeURIComponent(routePath + window.location.search)}`
            : '';
      window.history.replaceState(null, '', `/workspace/login${nextReturnTo}`);
    }
  }, [accessToken, allowedViews, authLoading, can, clientAccount, identity, isLoginRoute, routePath]);

  if (authLoading) return <main className="workspace-login">
    <a className="workspace-login-brand" href="/" aria-label="ArcoEnergy, sitio principal"><span className="workspace-login-mark" aria-hidden="true"><i/><i/><i/></span><span><b>ArcoEnergy</b><small>WORKSPACE OPERATIVO</small></span></a>
    <section className="workspace-login-card workspace-login-loading" role="status" aria-live="polite">
      <div className="workspace-login-kicker"><i/> SESIÓN</div>
      <h1>Abriendo workspace</h1>
      <p className="workspace-login-intro">Comprobando tu acceso guardado en este dispositivo.</p>
      <span className="workspace-login-loading-spinner" aria-hidden="true" />
    </section>
    <small className="workspace-login-caption">ARCOENERGY · OPERACIÓN SOLAR</small>
  </main>;
  if (!identity || !accessToken) {
    return <LoginScreen />;
  }
  if (clientAccount) return <div className="login-screen"><section className="login-card">Abriendo tu espacio…</section></div>;
  const nav: Array<[View, string, string]> = [['inicio', '◫', 'Resumen'], ['cotizaciones', '▤', 'Cotizaciones'], ...(can('sales:read') ? [['ventas', '▣', 'Ventas / OT']] as Array<[View, string, string]> : []), ...(can('installations:read') ? [['proyectos','▧','Proyectos']] as Array<[View, string, string]> : []), ...(can('suppliers:read') ? [['proveedores', '♧', 'Proveedores']] as Array<[View, string, string]> : []), ...(can('purchases:read') ? [['compras', '▤', 'Compras / CxP']] as Array<[View, string, string]> : []), ...(can('reports:read') ? [['reportes', '▥', 'Reportes']] as Array<[View, string, string]> : []), ...(can('team:manage') ? [['catalogo', '⊞', 'Catálogo'], ['equipo', '♧', 'Equipo'], ['integraciones', '☁', 'Drive / Files'], ['historial', '↺', 'History cards']] as Array<[View, string, string]> : []), ...(can('history_cards:review') ? [['revisiones', '☷', 'Revisión storycards']] as Array<[View, string, string]> : [])];
  const navItems = (keys: View[]) => nav.filter(([key]) => keys.includes(key) && allowedViews.includes(key)).map(([key, icon, label]) => <button key={key} className={`sidebar-link ${view === key ? 'selected' : ''}`} onClick={() => navigateView(key)}><span>{icon}</span>{label}</button>);
  const visibleCustomers = customers.filter(item => `${item.name} ${item.city} ${item.email} ${item.phone}`.toLowerCase().includes(search.toLowerCase()));
  const workspaceMonth = cancunDate().slice(0, 7);
  const monthFor = (value: string) => {
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit' }).formatToParts(new Date(value));
    return `${parts.find(part => part.type === 'year')?.value || ''}-${parts.find(part => part.type === 'month')?.value || ''}`;
  };
  const monthKeys = (() => {
    const [year, month] = workspaceMonth.split('-').map(Number);
    return Array.from({ length: 6 }, (_, index) => {
      const date = new Date(Date.UTC(year, month - 1 - (5 - index), 1, 12));
      return { key: date.toISOString().slice(0, 7), label: date.toLocaleDateString('es-MX', { month: 'short', timeZone: 'UTC' }).replace('.', '') };
    });
  })();
  const salesByMonth = monthKeys.map(period => ({ ...period, amount: sales.filter(item => monthFor(item.created_at) === period.key).reduce((sum, item) => sum + Number(item.total || 0), 0) }));
  const currentMonthSales = sales.filter(item => monthFor(item.created_at) === workspaceMonth);
  const previousSales = salesByMonth[salesByMonth.length - 2]?.amount || 0;
  const currentSalesAmount = salesByMonth[salesByMonth.length - 1]?.amount || 0;
  const salesTrend = previousSales > 0 ? ((currentSalesAmount - previousSales) / previousSales) * 100 : null;
  const openQuotes = quotes.filter(item => ['draft', 'sent'].includes(item.status)).slice().sort((a,b)=>Date.parse(b.created_at||'')-Date.parse(a.created_at||''));
  const openReceivables = receivables.filter(item => Number(item.balance) > 0);
  const todayDate = cancunDate();
  const tomorrowDate = (() => { const value = new Date(`${todayDate}T12:00:00Z`); value.setUTCDate(value.getUTCDate() + 1); return value.toISOString().slice(0, 10); })();
  const nextPayments = openReceivables.slice().sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 4).map(item => ({ id: item.id, customerName: item.customer?.name || 'Cliente', dueDate: item.due_date, amount: Number(item.amount), balance: Number(item.balance) }));
  const activeInstallations = installations.filter(item => !['completed', 'complete', 'closed', 'terminada'].includes(item.status.toLowerCase()));
  const dateInCancun = (value: string | null) => {
    if (!value) return '';
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Cancun', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(value));
    const part = (type: string) => parts.find(item => item.type === type)?.value || '';
    return `${part('year')}-${part('month')}-${part('day')}`;
  };
  const installationPreview = activeInstallations.map(item => {
    const installationStatus = item.status.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const inProgress = !/(cfe|tramite|utility)/.test(installationStatus) && (['in_progress', 'progress', 'active', 'installing', 'en progreso'].includes(installationStatus) || (item.materials || []).some(material => Number(material.consumed_quantity) > 0));
    const rawAssigned = item.assigned_installers?.length ? item.assigned_installers : [item.lead_installer].filter(Boolean);
    const installers = rawAssigned.map(identifier => team.find(member => member.email === identifier || member.id === identifier)?.name || identifier.split('@')[0]);
    return { id: item.id, title: item.project?.name || item.project?.code || item.folio || 'Instalación', customerName: item.customer?.name || 'Cliente', city: item.customer?.city || '', scheduledAt: item.scheduled_at, scheduledDay: dateInCancun(item.scheduled_at), installers, inProgress, panelCount: item.materials?.find(material => /panel/i.test(material.item_name))?.requested_quantity, status: item.status };
  });
  const upcomingInstallations = installationPreview.filter(item => item.inProgress || item.scheduledDay === todayDate || item.scheduledDay === tomorrowDate).sort((a, b) => (a.scheduledAt || '9999').localeCompare(b.scheduledAt || '9999'));
  const spatialProjectEconomics = Object.fromEntries(projects.map(project => {
    const revenue = sales.filter(sale => sale.installation?.project_id === project.id).reduce((sum, sale) => sum + Number(sale.total || 0), 0);
    const projectExpenses = expenses.filter(expense => expense.project_id === project.id || (!expense.project_id && installations.some(installation => installation.id === expense.installation_id && installation.project_id === project.id))).reduce((sum, expense) => sum + Number(expense.amount || 0), 0);
    return [project.id, { revenue, expenses: projectExpenses, result: revenue - projectExpenses }];
  }));
  const workspaceActivities = [
    ...openReceivables.filter(item=>item.due_date.slice(0,10)<=tomorrowDate).sort((a,b)=>a.due_date.localeCompare(b.due_date)).slice(0,2).map(item=>({id:`receivable-${item.id}`,title:item.status==='overdue'?'Cobranza vencida':'Pago próximo',detail:`${item.customer?.name||'Cliente'} · saldo DEMO ${money(Number(item.balance))} · ${item.due_date.slice(0,10)}`,actionLabel:'Abrir cobranza',tone:'amber' as const,needsApproval:false})),
    ...followups.filter(item => !item.done).sort((a, b) => a.due_date.localeCompare(b.due_date)).slice(0, 3).map(item => ({ id: `followup-${item.id}`, title: 'Seguimiento pendiente', detail: `${item.customer?.name || 'Cliente'} · ${item.note || `Programado para ${item.due_date}`}`, actionLabel: 'Abrir cliente', tone: 'blue' as const, needsApproval: false })),
    ...activeInstallations.filter(item=>(item.materials||[]).some(material=>Number(material.shortage_quantity)>0)).slice(0,2).map(item=>({id:`installation-shortage-${item.id}`,title:'Falta material',detail:`${item.project?.name||item.folio||'Instalación'} · ${item.customer?.city||'Ubicación pendiente'}`,actionLabel:'Revisar materiales',tone:'amber' as const,needsApproval:true})),
    ...activeInstallations.filter(item=>!(item.assigned_installers?.length||item.lead_installer)).slice(0,1).map(item=>({id:`installation-unassigned-${item.id}`,title:'Instalación sin responsable',detail:`${item.project?.name||item.folio||'Instalación'} · ${item.customer?.name||'Cliente'}`,actionLabel:'Asignar cuadrilla',tone:'blue' as const,needsApproval:true})),
    ...openQuotes.filter(item => item.status === 'draft').slice(0, 2).map(item => ({ id: `quote-${item.id}`, title: 'Cotización por revisar', detail: `${item.customer?.name || 'Cliente'} · ${item.folio}`, actionLabel: 'Revisar propuesta', tone: 'amber' as const, needsApproval: true })),
    ...expenses.filter(item=>!item.receipt_available&&!item.reversal_of_id).slice(0,1).map(item=>({id:`expense-receipt-${item.id}`,title:'Comprobante pendiente',detail:`${item.project_customer||'Gasto operativo'} · ${money(Number(item.amount))} DEMO`,actionLabel:'Revisar gasto',tone:'blue' as const,needsApproval:false})),
  ].slice(0, 4);
  const agendaEvents: SpatialCalendarEvent[] = [
    ...followups.filter(item => !item.done).map(item => ({ id: `followup-${item.id}`, type: 'seguimiento' as const, title: item.customer?.name || 'Seguimiento a cliente', date: item.due_date.slice(0, 10), detail: item.note || `Responsable: ${item.assigned_to || 'Sin asignar'}`, status: item.assigned_to || 'Pendiente' })),
    ...installations.filter(item => item.scheduled_at).map(item => ({ id: `installation-${item.id}`, type: 'instalacion' as const, title: item.project?.name || item.folio || 'Instalación', date: (item.scheduled_at || '').slice(0, 10), detail: `${item.customer?.name || 'Cliente'} · ${item.customer?.city || item.customer?.address || 'Ubicación pendiente'}`, status: item.status })),
    ...openReceivables.map(item => ({ id: `receivable-${item.id}`, type: 'cobranza' as const, title: item.customer?.name || customers.find(customer => customer.id === item.customer_id)?.name || 'Cobranza', date: item.due_date.slice(0, 10), detail: `Saldo ${money(Number(item.balance))} · Cuota ${item.installment_number}`, status: item.status === 'overdue' ? 'Vencido' : 'Pendiente' })),
  ];
  const showOwnerSummary = workspaceDemoProfile ? ['owner','accountant'].includes(workspaceDemoProfile) : (can('accounts:read') || Boolean(identity?.roles.some(role => ['admin', 'administrador', 'owner', 'propietario', 'propietaria', 'dueno', 'dueño'].includes(role))));
  const currentMonthKey = todayDate.slice(0, 7);
  const demoCardDate = (days: number) => { const date = new Date(`${todayDate}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + days); return date.toISOString().slice(0, 10); };
  const demoCreditCards = [
    { id: 'demo-card-visa-4432', name: 'Visa negocio · DEMO 4432', available: 31800, inUse: 64200, msi: 28400, nextPaymentDate: demoCardDate(8) },
    { id: 'demo-card-mastercard-0187', name: 'Mastercard empresa · DEMO 0187', available: 14700, inUse: 27300, msi: 12600, nextPaymentDate: demoCardDate(17) },
  ];
  const availableInventoryUnits = inventory.reduce((sum, item) => sum + Math.max(0, Number(item.available_quantity ?? Number(item.quantity) - Number(item.reserved_quantity || 0))), 0);
  const inventoryValue = inventory.reduce((sum, item) => sum + Number(item.unit_cost || 0) * Number(item.quantity || 0), 0);
  const purchasedThisMonth = purchases.filter(item => item.purchase_date?.startsWith(currentMonthKey)).reduce((sum, item) => sum + Number(item.total || 0), 0);
  const operationExpensesThisMonth = expenses.filter(item => item.occurred_on?.startsWith(currentMonthKey) && item.expense_type !== 'unclassified' && !item.reversal_of_id).reduce((sum, item) => sum + Number(item.amount || 0), 0);
  const homeFinancialSummary = showOwnerSummary ? [
    { id: 'accounts', label: 'Efectivo y débito', value: money(accounts.reduce((sum, item) => sum + Number(item.current_balance || 0), 0)), detail: `${accounts.length} cuentas DEMO`, icon: '⇄' },
    { id: 'receivables', label: 'Clientes por cobrar', value: money(openReceivables.reduce((sum, item) => sum + Number(item.balance || 0), 0)), detail: `${openReceivables.length} saldos abiertos`, icon: '$' },
    { id: 'cards', label: 'Deuda en tarjetas', value: money(demoCreditCards.reduce((sum, card) => sum + card.inUse, 0)), detail: `${money(demoCreditCards.reduce((sum, card) => sum + card.msi, 0))} MSI · pago ${new Date(`${demoCreditCards[0].nextPaymentDate}T12:00:00`).toLocaleDateString('es-MX',{day:'numeric',month:'short'})}`, icon: '▤' },
    { id: 'inventory', label: 'Almacén disponible', value: `${availableInventoryUnits.toLocaleString('es-MX')} unidades`, detail: `Valor DEMO ${money(inventoryValue)}`, icon: '▦' },
    { id: 'purchases', label: 'Compra de inventario', value: money(purchasedThisMonth), detail: 'Compras de este mes · DEMO', icon: '↘' },
    { id: 'expenses', label: 'Gastos de operación', value: money(operationExpensesThisMonth), detail: 'Registrados este mes · DEMO', icon: '−' },
    { id: 'vat-charged', label: 'IVA trasladado cobrado', value: 'Criterio por validar', detail: 'Sin cálculo fiscal aprobado', icon: '＋' },
    { id: 'vat-creditable', label: 'IVA acreditable facturado', value: 'Criterio por validar', detail: 'Revisión contable pendiente', icon: '✓' },
  ] : undefined;
  const financialReportOnly = view === 'contabilidad' && ['balance', 'income', 'cash'].includes(accountingSection);
  const contentOnly = financialReportOnly || view === 'cobranza';
  return <div className={`crm-app ${isSpatialWorkspace ? 'spatial-app' : ''}`}>
    {!isSpatialWorkspace && <aside className="crm-sidebar">
      <a className="crm-brand" href="/"><span className="brand-mark">A</span><span>arco<span>energy</span><small>GESTIÓN SOLAR</small></span></a>
      <div className="sidebar-label">ESPACIO DE TRABAJO</div>
      <nav aria-label="Navegación principal">
        {navItems(['inicio'])}
        {(allowedViews.includes('clientes') || allowedViews.includes('cobranza')) && <div className="sidebar-group">
          <button type="button" className={`sidebar-link sidebar-group-toggle ${view === 'clientes' || view === 'cobranza' ? 'selected' : ''}`} aria-expanded={customersMenuOpen} onClick={() => { setCustomersMenuOpen(open => !open); if (view !== 'clientes' && view !== 'cobranza') navigateView(allowedViews.includes('clientes') ? 'clientes' : 'cobranza'); }}><span>♙</span>Clientes<i aria-hidden="true">{customersMenuOpen ? '⌄' : '›'}</i></button>
          {customersMenuOpen && <div className="sidebar-sublinks" aria-label="Opciones de clientes">{allowedViews.includes('clientes') && <button type="button" className={`sidebar-sublink ${view === 'clientes' ? 'selected' : ''}`} aria-current={view === 'clientes' ? 'page' : undefined} onClick={() => navigateView('clientes')}>Cartera de clientes</button>}{allowedViews.includes('cobranza') && <button type="button" className={`sidebar-sublink ${view === 'cobranza' ? 'selected' : ''}`} aria-current={view === 'cobranza' ? 'page' : undefined} onClick={() => navigateView('cobranza')}>Cobranza</button>}</div>}
        </div>}
        {navItems(['cotizaciones','ventas'])}
        {allowedViews.includes('seguimientos') && <div className="sidebar-group">
          <button type="button" className={`sidebar-link sidebar-group-toggle ${view === 'seguimientos' ? 'selected' : ''}`} aria-expanded={marketingMenuOpen} onClick={() => { setMarketingMenuOpen(open => !open); if (view !== 'seguimientos') navigateView('seguimientos'); }}><span>◷</span>Marketing<i aria-hidden="true">{marketingMenuOpen ? '⌄' : '›'}</i>{followups.length > 0 && <b>{followups.length}</b>}</button>
          {marketingMenuOpen && <div className="sidebar-sublinks" aria-label="Opciones de marketing"><button type="button" className={`sidebar-sublink ${view === 'seguimientos' ? 'selected' : ''}`} aria-current={view === 'seguimientos' ? 'page' : undefined} onClick={() => navigateView('seguimientos')}>Seguimientos</button></div>}
        </div>}
        {navItems(['proyectos'])}
        {(allowedViews.includes('instalaciones') || allowedViews.includes('inventario')) && <div className="sidebar-group">
          <button type="button" className={`sidebar-link sidebar-group-toggle ${view === 'instalaciones' || view === 'inventario' ? 'selected' : ''}`} aria-expanded={operationsMenuOpen} onClick={() => { setOperationsMenuOpen(open => !open); if (view !== 'instalaciones' && view !== 'inventario') navigateView(allowedViews.includes('instalaciones') ? 'instalaciones' : 'inventario'); }}><span>⌂</span>Operaciones<i aria-hidden="true">{operationsMenuOpen ? '⌄' : '›'}</i></button>
          {operationsMenuOpen && <div className="sidebar-sublinks" aria-label="Opciones de operaciones">{allowedViews.includes('instalaciones') && <button type="button" className={`sidebar-sublink ${view === 'instalaciones' ? 'selected' : ''}`} aria-current={view === 'instalaciones' ? 'page' : undefined} onClick={() => navigateView('instalaciones')}>Instalaciones</button>}{allowedViews.includes('inventario') && <div className="sidebar-nested-group"><button type="button" className={`sidebar-sublink sidebar-nested-toggle ${view === 'inventario' ? 'selected' : ''}`} aria-expanded={inventoryMenuOpen} onClick={() => { if (view !== 'inventario') selectInventorySection('dashboard'); else setInventoryMenuOpen(open => !open); }}>Inventario<i aria-hidden="true">{inventoryMenuOpen ? '⌄' : '›'}</i></button>{inventoryMenuOpen && <div className="sidebar-nested-links" aria-label="Secciones de inventario">{([['dashboard','Dashboard'],['catalog','Catálogo'],['entries','Entradas'],['exits','Salidas'],['kardex','Kardex'],['scanner','Escáner'],['reports','Reportes'],['settings','Configuración']] as Array<[InventorySection,string]>).map(([section,sectionLabel]) => <button type="button" key={section} className={`sidebar-sublink ${view === 'inventario' && inventorySection === section ? 'selected' : ''}`} aria-current={view === 'inventario' && inventorySection === section ? 'page' : undefined} onClick={() => selectInventorySection(section)}>{sectionLabel}</button>)}</div>}</div>}</div>}
        </div>}
        {(allowedViews.includes('contabilidad') || allowedViews.includes('gastos') || allowedViews.includes('cuentas')) && <div className="sidebar-group">
          <button type="button" className={`sidebar-link sidebar-group-toggle ${view === 'contabilidad' || view === 'gastos' || view === 'cuentas' ? 'selected' : ''}`} aria-expanded={accountingMenuOpen} onClick={() => { setAccountingMenuOpen(open => !open); if (view !== 'contabilidad' && view !== 'gastos' && view !== 'cuentas') navigateView(allowedViews.includes('contabilidad') ? 'contabilidad' : allowedViews.includes('gastos') ? 'gastos' : 'cuentas'); }}><span>▥</span>Contabilidad<i aria-hidden="true">{accountingMenuOpen ? '⌄' : '›'}</i></button>
          {accountingMenuOpen && <div className="sidebar-sublinks" aria-label="Opciones de contabilidad">{allowedViews.includes('gastos') && <button type="button" className={`sidebar-sublink ${view === 'gastos' ? 'selected' : ''}`} aria-current={view === 'gastos' ? 'page' : undefined} onClick={() => navigateView('gastos')}>Gastos</button>}{allowedViews.includes('cuentas') && <button type="button" className={`sidebar-sublink ${view === 'cuentas' ? 'selected' : ''}`} aria-current={view === 'cuentas' ? 'page' : undefined} onClick={() => navigateView('cuentas')}>Caja / bancos</button>}{allowedViews.includes('contabilidad') && ([['balance','Balance general'],['income','Estado de resultados'],['cash','Flujo de efectivo'],['accounts','Cuentas contables']] as Array<[AccountingSection,string]>).map(([section,sectionLabel]) => <button type="button" key={section} className={`sidebar-sublink ${view === 'contabilidad' && accountingSection === section ? 'selected' : ''}`} aria-current={view === 'contabilidad' && accountingSection === section ? 'page' : undefined} onClick={() => selectAccountingSection(section)}>{sectionLabel}</button>)}</div>}
        </div>}
        {navItems(['proveedores','compras','reportes','catalogo','equipo','integraciones','historial','revisiones'])}
      </nav>
      <div className="sidebar-spacer" />
      <button className="mobile-logout" title="Cerrar sesión" aria-label="Cerrar sesión" onClick={async () => { clearAgentChat(`arcoenergy-agent:${identity.user_id}`); await logout(); window.location.replace('/workspace/login'); }}>↗</button>
      <a className="sidebar-mobile-link" href="/app/">↗ App de campo</a>
      {identity?.permissions.includes('team:manage') && <button className="sidebar-mobile-link" onClick={() => navigateView('equipo')}>⚙ Administración</button>}
      <div className="account-chip"><span>{initials(identity.name || identity.email || 'AE')}</span><div><b>{identity.name}</b><small>{roleLabel[identity?.roles[0] || ''] || identity.email}</small></div><button title="Cerrar sesión" onClick={async () => { clearAgentChat(`arcoenergy-agent:${identity.user_id}`); await logout(); window.location.replace('/workspace/login'); }}>↗</button></div>
    </aside>}

    <SpatialWorkspace enabled={isSpatialWorkspace} activeModule={viewSpatialModules[view] || 'inicio'} permissions={new Set(isSpatialWorkspace&&workspaceDemoProfile?workspaceDemoProfilePermissions[workspaceDemoProfile]:identity.permissions)} availableModules={allowedSpatialModules} onSelectModule={selectSpatialModule} agentOpen={agentOpen} onAgentOpenChange={setAgentOpen} title={title[view]} demoProfile={workspaceDemoProfile} onDemoProfileChange={selectWorkspaceDemoProfile}>
    <div className={`crm-workspace ${agentOpen && !isSpatialWorkspace ? 'with-agent' : ''}`}>
    {agentOpen && !isSpatialWorkspace && <aside className="agent-panel" aria-label="Asistente de IA">
      <div className="agent-panel-head"><div><span className="agent-spark">✦</span><div><b>ArcoEnergy - AI</b><small>Consultas y acciones con confirmación</small></div></div><button onClick={() => setAgentOpen(false)} aria-label="Cerrar asistente">×</button></div>
      <AgentChat key={identity?.user_id || 'public'} persistenceKey={identity ? `arcoenergy-agent:${identity.user_id}` : undefined} title="¿Qué necesitas resolver?" client={async (prompt, conversationId, confirmation) => {
        try {
          return await request<{ conversationId: string; content?: string; confirmation?: { tool: string; arguments: Record<string, unknown>; summary?: string; details?: string[]; intent_id?: string; confirmation_token?: string; idempotency_key?: string; expires_at?: string } }>(accessToken ? '/agent/chat' : '/public/agent/chat', accessToken || undefined, { method: 'POST', body: JSON.stringify({ prompt, conversation_id: conversationId, confirmation }) });
        } catch (reason) {
          if (reason instanceof Error && /authentication required/i.test(reason.message)) setAgentOpen(false);
          throw reason;
        }
      }} initialMessages={[{ role: 'assistant', content: 'Puedo consultar resúmenes y paquetes comerciales aprobados, además de programar seguimientos con confirmación.' }]} />
      <div className="agent-safety">Las acciones de escritura requieren confirmación y respetan los permisos de tu cuenta.</div>
    </aside>}
    <main className="crm-main">
      {!isSpatialWorkspace && <header className="crm-topbar"><div className="breadcrumbs">Arco Energy <span>/</span> {title[view]}</div><div className="topbar-right"><a href="/workspace" className="mobile-app-link">Workspace ↗</a><a href="/app/" className="mobile-app-link">App de campo ↗</a><button className="theme-open-button" onClick={() => setThemeOpen(true)} aria-label="Personalizar tema" title="Personalizar tema">◐ <span>Tema</span></button><button className="icon-button" onClick={() => void refresh()} aria-label="Actualizar datos">↻</button></div></header>}
      <div className={`page-content ${financialReportOnly ? 'financial-report-only' : ''} ${view==='cobranza'?'collection-content':''}`}>
        {!(isSpatialWorkspace && view === 'inicio') && view !== 'ventas' && <div className={`page-heading${view === 'instalaciones' ? ' page-heading-installations' : ''}${view === 'gastos' ? ' page-heading-expenses' : ''}`}><h1>{view === 'inicio' ? `Hola${identity?.name ? `, ${identity.name.split(' ')[0]}` : ''}` : title[view]}</h1><div className="heading-actions">{view === 'clientes' && can('customers:write') && <button className="button button-primary" onClick={() => setCustomerOpen(true)}>＋ Nuevo cliente</button>}{view === 'cotizaciones' && can('quotes:write') && <button className="button button-primary" onClick={() => { setQuoteInitialPanelCount(null); setQuoteInitialCustomerId(''); setQuoteOpen(true); }}>＋ Crear cotización</button>}{view === 'gastos' && can('expenses:write') && <button className="button button-primary" onClick={() => setExpenseCreateOpen(true)}>＋ Registrar gasto</button>}</div></div>}


        {loading && <div className="inline-loading"><span className="spinner"/> Sincronizando información…</div>}

        {view === 'agenda' && <SpatialCalendarView events={agendaEvents} onOpenType={type=>navigateView(type==='seguimiento'?'seguimientos':type==='instalacion'?'instalaciones':'cobranza')} />}
        {view === 'inicio' && isSpatialWorkspace && <SpatialHomeView
          name="Arcoenergy"
          quotes={{ openCount: openQuotes.length, openAmount: openQuotes.reduce((sum, item) => sum + Number(item.total || 0), 0), items: openQuotes.map(item => ({ id: item.id, customerName: item.customer?.name || 'Cliente', city: item.installation_city, description: `${item.panel_count} paneles · ${item.panel_brand} ${item.panel_watts} W`, amount: Number(item.total), status: item.status, folio: item.folio, createdAt: item.created_at })), loading }}
          operations={{ activeInstallations: activeInstallations.length, inProgress: upcomingInstallations.filter(item => item.inProgress).length, dueToday: upcomingInstallations.filter(item => item.scheduledDay === todayDate).length, dueTomorrow: upcomingInstallations.filter(item => item.scheduledDay === tomorrowDate).length, todayDate, tomorrowDate, upcoming: upcomingInstallations, loading }}
          showOperations={workspaceDemoProfile ? ['owner','coordinator','installer'].includes(workspaceDemoProfile) : (can('team:manage') || Boolean(identity?.roles.some(role => ['admin', 'administrador', 'owner', 'propietario', 'propietaria', 'dueno', 'dueño'].includes(role))))}
          financialSummary={homeFinancialSummary}
          onOpenFinancialSummary={metric => navigateView(({accounts:'cuentas',receivables:'cobranza',cards:'cuentas',inventory:'inventario',purchases:'compras',expenses:'gastos','vat-charged':'contabilidad','vat-creditable':'contabilidad'} as Record<string,View>)[metric] || 'inicio')}
          agentActivity={workspaceActivities}
          agentActivityLoading={loading}
          agenticQuoteSlot={can('quotes:write') ? <AgenticQuoteView key={`new-${agenticQuoteSession}`} accessToken={accessToken || ''} persistenceKey={`arcoenergy-cotizador:${identity.user_id}`} freshSessionId={String(agenticQuoteSession)} historyQuotes={openQuotes.map(item=>({id:item.id,customer_name:item.customer?.name||'Cliente',panel_count:item.panel_count,total:Number(item.total),status:item.status,created_at:item.created_at,installation_city:item.installation_city}))} onResumeQuote={quoteId=>{setAgenticQuoteOpen(false);setResumeQuoteId(quoteId);navigateView('cotizaciones');}} packages={catalog?.packages || []} promotions={catalog?.promotions || []} onActivityChange={setQuoteActivity} onContinue={result => { const extractedName=String(result.extracted.customer_name||'').trim().toLocaleLowerCase('es-MX');const matchedCustomer=customers.find(customer=>customer.name.trim().toLocaleLowerCase('es-MX')===extractedName);setAgenticQuoteOpen(false);setQuoteInitialCustomerId(matchedCustomer?.id||'');setQuoteInitialPanelCount(result.panel_count || null);setQuoteOpen(true); }} /> : undefined}
          agenticQuoteOpen={agenticQuoteOpen}
          quoteActivity={quoteActivity}
          onAgenticQuoteOpenChange={setAgenticQuoteOpen}
          onStartAgenticQuote={() => { setAgenticQuoteSession(value=>value+1); setAgenticQuoteOpen(true); }}
          onOpenAgenda={() => navigateView('agenda')}
          onOpenQuotes={() => navigateView('cotizaciones')}
          onResumeQuote={quoteId => { setResumeQuoteId(quoteId); navigateView('cotizaciones'); }}
          onOpenInstallations={() => navigateView('instalaciones')}
          onOpenAgentActivity={() => setAgentOpen(true)}
          onSelectInstallation={() => navigateView('instalaciones')}
          onAgentAction={item => { const followup = followups.find(value => `followup-${value.id}` === item.id); if (followup?.customer) { setSelectedCustomer(followup.customer); return; } if (item.id.startsWith('receivable-')) { navigateView('cobranza'); return; } if (item.id.startsWith('installation-')) { navigateView('instalaciones'); return; } if (item.id.startsWith('expense-')) { navigateView('gastos'); return; } navigateView('cotizaciones'); }}
        />}
        {view === 'inicio' && !isSpatialWorkspace && <DashboardView sales={sales} quotes={quotes} receivables={receivables} installations={installations}/>}
        {view === 'clientes' && isSpatialWorkspace ? <SpatialClientsView
          customers={customers}
          quotes={quotes}
          accountBalances={customerAccountBalances}
          loading={loading}
          canWrite={can('customers:write')}
          onSelectCustomer={customer => setSelectedCustomer(customers.find(item => item.id === customer.id) || null)}
          onCreateCustomer={() => setCustomerOpen(true)}
          onCreateQuote={customer => { setQuoteInitialCustomerId(customer?.id || ''); setQuoteInitialPanelCount(null); setQuoteOpen(true); }}
          onDownloadQuote={quote => { const item = quotes.find(row => row.id === quote.id); if (item) downloadQuote(item); }}
          onShareQuote={quote => { const item = quotes.find(row => row.id === quote.id); if (item) shareQuote(item); }}
          onMarkSent={quote => { const item = quotes.find(row => row.id === quote.id); if (item) void markQuoteSent(item); }}
          onAcceptQuote={quote => { const item = quotes.find(row => row.id === quote.id); if (item) void acceptQuote(item); }}
          shareBusyId={quoteShareBusyId}
        /> : view === 'clientes' && <CustomersView customers={visibleCustomers} accountBalances={customerAccountBalances} search={search} onSearch={setSearch} canReadBalances={can('accounts:read')} onSelect={setSelectedCustomer} />}
        {view === 'cotizaciones' && isSpatialWorkspace ? <SpatialQuotesView
          quotes={quotes.map(item => ({ id: item.id, folio: item.folio, customer_name: item.customer?.name || 'Cliente', panel_count: item.panel_count, panel_brand: item.panel_brand, panel_watts: item.panel_watts, total: Number(item.total), status: item.status, payment_method: item.payment_method, installation_city: item.installation_city, created_at: item.created_at, pricing_approved: item.pricing_approved }))}
          loading={loading} canWrite={can('quotes:write')} resumeQuoteId={resumeQuoteId} onResumeQuoteHandled={()=>setResumeQuoteId('')}
          accessToken={accessToken || ''} packages={catalog?.packages || []}
          onCreate={(panelCount, customerName) => { const normalizedName=(customerName||'').trim().toLocaleLowerCase('es-MX'); const matchedCustomer=normalizedName?customers.find(customer=>customer.name.trim().toLocaleLowerCase('es-MX')===normalizedName):undefined; setQuoteInitialPanelCount(panelCount ?? null); setQuoteInitialCustomerId(matchedCustomer?.id || ''); setQuoteOpen(true); }}
          onDownload={item => { const quote = quotes.find(value => value.id === item.id); if (quote) downloadQuote(quote); }}
          onShare={item => { const quote = quotes.find(value => value.id === item.id); if (quote) shareQuote(quote); }} shareBusyId={quoteShareBusyId}
          onMarkSent={item => { const quote = quotes.find(value => value.id === item.id); if (quote) void markQuoteSent(quote); }}
          onAccept={item => { const quote = quotes.find(value => value.id === item.id); if (quote) void acceptQuote(quote); }}
        /> : view === 'cotizaciones' && <>
          {can('quotes:write') && <AgenticQuoteView accessToken={accessToken || ''} persistenceKey={`arcoenergy-cotizador:${identity.user_id}`} packages={catalog?.packages || []} promotions={catalog?.promotions || []} onContinue={result => { setQuoteInitialPanelCount(result.panel_count || null); setQuoteOpen(true); }} />}
          <QuotesView quotes={quotes} packages={catalog?.packages || []} promotions={catalog?.promotions || []} onCreate={panelCount => { setQuoteInitialPanelCount(panelCount ?? null); setQuoteInitialCustomerId(''); setQuoteOpen(true); }} onDownload={downloadQuote} onShare={shareQuote} shareBusyId={quoteShareBusyId} onMarkSent={markQuoteSent} onAccept={acceptQuote} canWrite={can('quotes:write')} />
        </>}
        {view === 'ventas' && isSpatialWorkspace ? <>
          <SpatialSalesView items={sales.map(item => ({ id: item.id, folio: item.folio, customer_name: item.customer?.name || 'Cliente', quote_folio: item.quote?.folio, installation_folio: item.installation?.folio || undefined, installation_name: item.installation?.project?.name || item.installation?.project?.code, sale_type: item.sale_type, total: Number(item.total), payment_method: item.quote?.payment_method, created_at: item.created_at, installment_count: item.installment_count, materials: item.materials, can_reverse: false, correction: item.correction ? { reason: item.correction.reason, amount: Number(item.correction.amount) } : null }))} loading={loading} canWrite={false} onCreate={() => announce('Las ventas de esta prueba están precargadas como casos DEMO.')} onOpen={item => { const sale = sales.find(row => row.id === item.id); if (sale) setSelectedSale(sale); }} onDownload={item => { const sale = sales.find(row => row.id === item.id); const quote = sale && quotes.find(row => row.id === sale.quote_id); if (quote) void downloadQuote(quote); else announce('PDF DEMO de esta venta no disponible; consulta la cotización vinculada.', 'info'); }} onCorrection={() => announce('Las correcciones de venta están fuera de este escenario de usability testing.','info')} />
          {selectedSale && <SpatialEntityModal entity={{id:selectedSale.id,kind:'Venta',title:selectedSale.customer?.name||'Cliente',subtitle:selectedSale.folio,status:selectedSale.sale_type==='credit'?'A crédito':'Contado',fields:[{label:'Total',value:money(Number(selectedSale.total))},{label:'Cotización',value:selectedSale.quote?.folio||'Sin cotización vinculada'},{label:'Orden de trabajo',value:`${selectedSale.installation?.folio||'Sin folio'} · ${selectedSale.installation?.project?.name||selectedSale.installation?.project?.code||'Proyecto pendiente'}`},{label:'Instalación',value:selectedSale.installation?.scheduled_at?new Date(selectedSale.installation.scheduled_at).toLocaleString('es-MX',{dateStyle:'medium',timeStyle:'short'}):'Fecha pendiente'},{label:'Cuadrilla',value:selectedSale.installation?.assigned_installers?.join(', ')||selectedSale.installation?.lead_installer||'Por asignar'},{label:'Cuotas',value:selectedSale.installment_count?`${selectedSale.installment_count} cuotas`:'Pago único'}]}} onClose={()=>setSelectedSale(null)}><section><h3>Materiales</h3>{selectedSale.materials.length?selectedSale.materials.map(item=><p key={item.id}>{item.item_name} × {item.quantity}</p>):<p>Sin materiales vinculados.</p>}{selectedSale.correction&&<p>Corrección: {selectedSale.correction.reason} · {money(Number(selectedSale.correction.amount))}</p>}</section></SpatialEntityModal>}
        </> : view === 'ventas' && <SalesView items={sales} quotes={quotes} inventory={inventory} installers={installers} accounts={accounts} canWrite={can('sales:write')} token={accessToken || ''} onItems={setSales} onAccounts={setAccounts} onInventory={setInventory} onRefresh={refresh} announce={announce} />}
        {view === 'seguimientos' && isSpatialWorkspace ? <SpatialFollowupsView items={followups.map(item=>({id:item.id,customer_id:item.customer_id,customer_name:item.customer?.name||'Cliente',customer_city:item.customer?.city,due_date:item.due_date.slice(0,10),note:item.note,done:item.done,assigned_to:item.assigned_to}))} loading={loading} onComplete={item=>{const original=followups.find(row=>row.id===item.id);if(original)void completeFollowup(original);}} onCustomer={id=>setSelectedCustomer(customers.find(customer=>customer.id===id)||null)} customers={customers.map(customer=>({id:customer.id,name:customer.name,city:customer.city}))} onSchedule={saveWorkspaceFollowup} pushActive={false} pushSupported={false} /> : view === 'seguimientos' && <FollowupsView items={followups} onComplete={completeFollowup} onCustomer={setSelectedCustomer} pushActive={followupPushActive} onTogglePush={()=>void toggleFollowupPush()} pushSupported={'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window} />}
        {view === 'proyectos' && isSpatialWorkspace ? <><SpatialProjectsView items={projects.map(item=>({id:item.id,code:item.code,name:item.name,notes:item.notes,created_at:item.created_at,status:item.status,customer:item.customer?{name:item.customer.name,city:item.customer.city}:undefined,work_orders:item.work_orders}))} economics={spatialProjectEconomics} canReadCosts={can('accounts:read')||can('reports:read')} canCreate={can('installations:write')} onCreate={()=>setProjectCreateOpen(true)} onOpenProject={item=>setSelectedSpatialProject(projects.find(project=>project.id===item.id)||null)} />{projectCreateOpen&&<SpatialProjectCreateDialog customers={customers} demoMode={isSpatialWorkspace} onCreate={(customerId,name,notes)=>{const customer=customers.find(item=>item.id===customerId);if(!customer){announce('Selecciona un cliente DEMO.','error');return;}const project:Project={id:`demo-project-${crypto.randomUUID()}`,code:`DEMO-P-${String(projects.length+1).padStart(3,'0')}`,customer_id:customer.id,name,notes,created_at:new Date().toISOString(),customer,work_orders:[],status:'planning'};setProjects(rows=>[project,...rows]);setProjectCreateOpen(false);announce(`${project.code} creado en DEMO.`);}} onClose={()=>setProjectCreateOpen(false)} announce={announce}/ >}{selectedSpatialProject&&<Modal title={selectedSpatialProject.name} subtitle={`${selectedSpatialProject.code} · ${selectedSpatialProject.customer?.name||'Cliente pendiente'}`} onClose={()=>setSelectedSpatialProject(null)} wide><div className="sale-detail-spatial"><p>{selectedSpatialProject.notes||'Sin notas para este proyecto.'}</p><h3>Órdenes de trabajo · {selectedSpatialProject.work_orders.length}</h3>{selectedSpatialProject.work_orders.length?selectedSpatialProject.work_orders.map(order=><p key={order.id}><b>{order.folio||'Orden'}</b> · {order.status} · {order.scheduled_at?new Date(order.scheduled_at).toLocaleString('es-MX'):'Sin fecha'}</p>):<p>Este proyecto todavía no tiene órdenes asociadas.</p>}<h3>Actividad relacionada</h3><p>{sales.filter(sale=>sale.installation?.project_id===selectedSpatialProject.id).length} ventas · {expenses.filter(expense=>expense.project_id===selectedSpatialProject.id).length} gastos registrados</p></div></Modal>}</> : view === 'proyectos' && <ProjectsView items={projects} customers={customers} canWrite={can('installations:write')} token={accessToken || ''} onRefresh={refresh} announce={announce} />}
        {view === 'instalaciones' && isSpatialWorkspace ? <SpatialAgendaView items={installations.map(item => ({ id:item.id, folio:item.folio, scheduled_at:item.scheduled_at, status:item.status, notes:item.notes, lead_installer:item.lead_installer, assigned_installers:item.assigned_installers, customer:item.customer?{name:item.customer.name,city:item.customer.city,address:item.customer.address}:undefined, project:item.project?{code:item.project.code,name:item.project.name}:undefined, materials:item.materials?.map(material=>({id:material.id,item_name:material.item_name,requested_quantity:material.requested_quantity,consumed_quantity:material.consumed_quantity,shortage_quantity:material.shortage_quantity})) }))} canWrite={can('installations:write')} onCreate={()=>setInstallationCreateOpen(true)} onStatusChange={updateWorkspaceInstallationStatus} /> : view === 'instalaciones' && <InstallationsView items={installations} projects={projects} customers={customers} team={team} canWrite={can('installations:write')} token={accessToken || ''} onRefresh={refresh} announce={announce} />}
        {view === 'inventario' && isSpatialWorkspace && inventorySection==='dashboard' ? <SpatialOperationsView items={inventory.map(item=>({id:item.id,code:item.barcode,name:item.name,category:item.category,subcategory:item.subcategory,unit:item.unit,quantity:item.quantity,available_quantity:item.available_quantity,minimum_quantity:item.minimum_quantity,unit_cost:item.unit_cost,active:true}))} movements={inventoryMovements.map(item=>({id:item.id,folio:(item as any).folio,item_name:item.item_name,signed_quantity:item.signed_quantity,unit:item.unit,movement_type:item.movement_type,created_at:item.created_at,created_by:item.created_by,reason:item.reason}))} packages={catalog?.packages||[]} promotions={catalog?.promotions||[]} canReadCosts={can('inventory:costs:read')||can('inventory:manage')} canManageInventory={can('inventory:manage')} canIssueInventory={can('inventory:issue')} canManageCatalog={can('quotes:write')} onInventoryAction={action=>{const section:Record<string,InventorySection>={product:'catalog',entry:'entries',exit:'exits',kardex:'kardex',reports:'reports',settings:'settings'};selectInventorySection(section[action]||'dashboard')}} onEditPackage={()=>navigateView('catalogo')} onEditPromotion={()=>navigateView('catalogo')} /> : view === 'inventario' && <InventoryModuleView spatial={isSpatialWorkspace} demoMode={isSpatialWorkspace} activeSection={inventorySection} onSectionChange={selectInventorySection} items={inventory} initialMovements={inventoryMovements} onItems={rows=>{const normalized=rows.map(item=>({...item,unit_cost:Number(item.unit_cost||0)}));setInventory(normalized);if(isSpatialWorkspace)syncWorkspaceInventoryToPwaDemo(normalized);}} onMovements={rows=>{const normalized=rows.map(item=>({...item,quantity:item.quantity,signed_quantity:item.signed_quantity,unit_cost:item.unit_cost??null}));setInventoryMovements(normalized);const movement=normalized[0];if(isSpatialWorkspace&&movement?.movement_type==='project_exit'&&movement.installation_id)recordWorkspaceInventoryExitInPwaDemo({...movement,installation_id:String(movement.installation_id)});}} suppliers={suppliers.map(({id,name,active})=>({id,name,active}))} installations={installations} canManage={can('inventory:manage')} canIssue={can('inventory:issue')} canReadCosts={can('inventory:costs:read') || can('inventory:manage')} canManageUsers={can('team:manage')} canReadSuppliers={can('suppliers:read')} canReadProjects={can('installations:read')} token={accessToken || ''} onRefresh={refresh} onNavigate={navigateView} announce={announce} />}
        {view === 'gastos' && <ExpensesView items={expenses} installations={installations} projects={projects} accounts={accounts} canWrite={can('expenses:write')} canCorrect={can('expenses:write') && !identity.roles.includes('instalador')} createOpen={expenseCreateOpen} setCreateOpen={setExpenseCreateOpen} onSubmit={createExpense} onReverse={reverseExpense} onDownloadReceipt={downloadExpenseReceipt} pendingReceipt={pendingExpenseReceipt} onRetryReceipt={()=>pendingExpenseReceipt&&void attachExpenseReceipt(pendingExpenseReceipt.expense,pendingExpenseReceipt.file)} spatial={isSpatialWorkspace} />}
        {view === 'cobranza' && (isSpatialWorkspace ? <SpatialReceivablesView items={receivables.map(item=>({id:item.id,customerId:item.customer_id,customerName:item.customer?.name||customers.find(customer=>customer.id===item.customer_id)?.name||'Cliente DEMO',dueDate:item.due_date.slice(0,10),amount:Number(item.amount),balance:Number(item.balance),installmentNumber:item.installment_number,status:item.status,paymentMethod:item.payment_method}))} customers={customers.map(customer=>({id:customer.id,name:customer.name,city:customer.city,phone:customer.phone}))} canWrite={can('receivables:write')} onMovements={()=>navigateView('cuentas')} onDetails={id=>setSelectedCustomer(customers.find(customer=>customer.id===id)||null)} onRegisterPayment={setWorkspacePaymentReceivable} onPrepareReminder={(receivable,message,details)=>setActivities(rows=>[{id:`demo-activity-${crypto.randomUUID()}`,kind:'Recordatorio DEMO preparado',note:`${receivable.customerName} · ${details.channel} · ${details.scheduledDate} · ${message}`,created_by:identity?.name||'Cobranza DEMO',created_at:new Date().toISOString()},...rows])} /> : <ReceivablesView items={receivables} customers={customers} quotes={quotes} accounts={accounts} canWrite={can('receivables:write')} token={accessToken || ''} onItems={setReceivables} onAccounts={setAccounts} announce={announce} />)}
        {view === 'cuentas' && (isSpatialWorkspace ? <SpatialCashAccountsView demoCards={demoCreditCards}><AccountsView accounts={accounts} selectedId={selectedAccountId} onSelect={setSelectedAccountId} movements={accountMovements} canManage={can('accounts:manage')} canWrite={can('accounts:write')} onCreateAccount={createAccount} onCreateMovement={createCashMovement} onTransfer={transferCash} onReverse={reverseCashMovement} /></SpatialCashAccountsView> : <AccountsView accounts={accounts} selectedId={selectedAccountId} onSelect={setSelectedAccountId} movements={accountMovements} canManage={can('accounts:manage')} canWrite={can('accounts:write')} onCreateAccount={createAccount} onCreateMovement={createCashMovement} onTransfer={transferCash} onReverse={reverseCashMovement} />)}
        {view === 'contabilidad' && (isSpatialWorkspace ? <SpatialAccountingView activeSection={accountingSection} onSectionChange={selectAccountingSection} periodLabel={cancunDate().slice(0,7)}><AccountingView activeSection={accountingSection} token={accessToken || ''} customers={customers} suppliers={suppliers} projects={projects} financialAccounts={accounts} canManage={can('accounts:manage')} canWrite={can('accounts:write')} announce={announce} demoMode={isSpatialWorkspace} /></SpatialAccountingView> : <AccountingView activeSection={accountingSection} token={accessToken || ''} customers={customers} suppliers={suppliers} projects={projects} financialAccounts={accounts} canManage={can('accounts:manage')} canWrite={can('accounts:write')} announce={announce} />)}
        {view === 'proveedores' && isSpatialWorkspace ? <><SpatialSuppliersView suppliers={suppliers.map(item=>({id:item.id,name:item.name,rfc:item.rfc,contact_name:item.contact_name,phone:item.phone,email:item.email,payment_terms:item.payment_terms,credit_days:item.credit_days,active:item.active,current_balance:Number(item.current_balance)}))} purchases={purchases.map(item=>({id:item.id,folio:item.folio,supplier_id:item.supplier_id,supplier_name:item.supplier?.name||suppliers.find(supplier=>supplier.id===item.supplier_id)?.name||'Proveedor',invoice_number:item.invoice_number,purchase_date:item.purchase_date,due_date:item.due_date,payment_terms:item.payment_terms,total:Number(item.total),paid_amount:Number(item.paid_amount),balance:Number(item.balance),status:item.status,can_reverse:item.can_reverse}))} loading={loading} canWrite={can('suppliers:manage')||can('purchases:write')} onCreateSupplier={()=>setSupplierCreateOpen(true)} onCreatePurchase={()=>navigateView('compras')} onOpenSupplier={item=>setSupplierDetail(item.id)} onOpenPurchase={()=>navigateView('compras')} onRegisterPayment={()=>navigateView('compras')} onCorrectPurchase={()=>navigateView('compras')} />{supplierCreateOpen&&<Modal title="Nuevo proveedor" subtitle="Se vinculará con su subcuenta en el balance general." onClose={()=>setSupplierCreateOpen(false)}><form className="form-grid" onSubmit={async event=>{if(await createSupplier(event))setSupplierCreateOpen(false)}}><Field className="span-two" label="Razón social / nombre" name="name" required/><Field label="RFC" name="rfc"/><Field label="Persona de contacto" name="contact_name"/><Field label="Teléfono" name="phone" type="tel"/><Field label="Correo" name="email" type="email"/><label className="field"><span>Condiciones habituales</span><select name="payment_terms"><option value="cash">Contado</option><option value="credit">Crédito</option></select></label><Field label="Días de crédito" name="credit_days" type="number" min="0" max="365" defaultValue={0}/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setSupplierCreateOpen(false)}>Cancelar</button><button className="button button-primary">Guardar proveedor</button></div></form></Modal>}{supplierDetail&&(()=>{const supplier=suppliers.find(item=>item.id===supplierDetail);return supplier?<Modal title={supplier.name} subtitle={`${supplier.rfc||'RFC pendiente'} · ${supplier.payment_terms==='credit'?`Crédito ${supplier.credit_days} días`:'Contado'}`} onClose={()=>setSupplierDetail('')}><div className="sale-detail-spatial"><p>{supplier.contact_name||'Sin contacto'} · {supplier.phone||'Sin teléfono'} · {supplier.email||'Sin correo'}</p><div><small>SALDO POR PAGAR</small><strong>{money(Number(supplier.current_balance))}</strong></div><h3>Compras recientes</h3>{purchases.filter(item=>item.supplier_id===supplier.id).slice(0,8).map(item=><p key={item.id}>{item.folio} · {money(Number(item.balance))} pendiente · {item.status}</p>)}</div></Modal>:null})()}</> : view === 'proveedores' && <SuppliersView items={suppliers} canWrite={can('suppliers:manage')} onSubmit={createSupplier} />}
        {view === 'compras' && <PurchasesView items={purchases} suppliers={suppliers} inventory={inventory} accounts={accounts} canWrite={can('purchases:write')} token={accessToken || ''} onItems={setPurchases} onSuppliers={setSuppliers} onAccounts={setAccounts} onInventory={rows=>{setInventory(rows);if(isSpatialWorkspace)syncWorkspaceInventoryToPwaDemo(rows);}} announce={announce} spatial={isSpatialWorkspace} />}
        {view === 'reportes' && (isSpatialWorkspace ? <SpatialReportsView activeSection={reportSection} onSectionChange={setReportSection} periodLabel={cancunDate().slice(0,7)}>{reportSection==='operational'?<OperationsReportView token={accessToken || ''} />:<ProfitabilityView token={accessToken || ''} installations={installations} projects={projects} canManageAdjustments={can('accounts:manage')} />}</SpatialReportsView> : <><OperationsReportView token={accessToken || ''} /><ProfitabilityView token={accessToken || ''} installations={installations} projects={projects} canManageAdjustments={can('accounts:manage')} /></>)}
        {view === 'catalogo' && <CatalogView catalog={catalog} receivables={receivables} customers={customers} onSave={savePackage} onSavePromotion={saveQuotePromotion} spatial={isSpatialWorkspace} canEdit={can('quotes:write')} />}
        {(view === 'equipo'||view==='integraciones'||view==='historial'||view==='revisiones') && isSpatialWorkspace ? <SpatialAdminView initialSection={view==='equipo'?'team':view==='integraciones'?'files':view==='historial'?'history':'review'} canManageTeam={can('team:manage')} canManageFiles={can('team:manage')} canReviewHistory={can('history_cards:review')} onSectionChange={section=>navigateView(({team:'equipo',files:'integraciones',history:'historial',review:'revisiones'} as Record<SpatialAdminSection,View>)[section])} slots={{team:<TeamView members={team} roleDefinitions={roleDefinitions} loading={teamLoading} error={teamError} name={teamName} email={teamEmail} password={teamPassword} role={teamRole} busy={teamBusy} onName={setTeamName} onEmail={setTeamEmail} onPassword={setTeamPassword} onRole={setTeamRole} onSubmit={createMember} onUpdateRole={updateMemberRole} />,files:<DriveFilesView token={accessToken||''}/>,history:<HistoryCardsView token={accessToken||''} announce={announce}/>,review:<StoryCardReviewView token={accessToken||''} canCreate={can('team:manage')}/>}} /> : <>
          {view === 'equipo' && <TeamView members={team} roleDefinitions={roleDefinitions} loading={teamLoading} error={teamError} name={teamName} email={teamEmail} password={teamPassword} role={teamRole} busy={teamBusy} onName={setTeamName} onEmail={setTeamEmail} onPassword={setTeamPassword} onRole={setTeamRole} onSubmit={createMember} onUpdateRole={updateMemberRole} />}
          {view === 'integraciones' && <DriveFilesView token={accessToken || ''} />}
          {view === 'historial' && <HistoryCardsView token={accessToken || ''} announce={announce} />}
          {view === 'revisiones' && <StoryCardReviewView token={accessToken || ''} canCreate={can('team:manage')} />}
        </>}

        <footer className="page-foot"><span>Arco Energy · CRM</span><span>La información se actualiza desde el espacio de trabajo de Arco Energy.</span></footer>
      </div>
    </main>
    </div>
    </SpatialWorkspace>

    {workspacePaymentReceivable && isSpatialWorkspace && <Modal title="Registrar abono" subtitle={`Cobranza DEMO · ${workspacePaymentReceivable.customerName} · cuota ${workspacePaymentReceivable.installmentNumber}`} onClose={() => setWorkspacePaymentReceivable(null)}><form className="form-grid" onSubmit={recordWorkspacePayment}><div className="quote-total span-two"><div><small>SALDO ANTES DEL ABONO · DEMO</small><strong>{money(workspacePaymentReceivable.balance)}</strong><span>Vence {new Date(`${workspacePaymentReceivable.dueDate}T12:00:00`).toLocaleDateString('es-MX')}</span></div></div><Field label="Importe recibido" name="amount" type="number" min="0.01" max={workspacePaymentReceivable.balance} step="0.01" defaultValue={workspacePaymentReceivable.balance} required/><label className="field"><span>Cuenta receptora DEMO</span><select name="account_id" required defaultValue={accounts[0]?.id || ''}><option value="">Seleccionar cuenta</option>{accounts.map(account=><option key={account.id} value={account.id}>{account.name} · {money(Number(account.current_balance))}</option>)}</select></label><Field label="Referencia (opcional)" name="reference" placeholder="Folio DEMO / nota"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={() => setWorkspacePaymentReceivable(null)}>Cancelar</button><button className="button button-primary" disabled={!accounts.length}>Registrar abono DEMO</button></div>{!accounts.length&&<p className="inline-disclaimer span-two">Agrega una cuenta de prueba antes de registrar el abono.</p>}</form></Modal>}

    {!agentOpen && !isSpatialWorkspace && <button className="agent-launcher" onClick={() => setAgentOpen(true)} aria-label="Abrir ArcoEnergy - AI" title="Abrir ArcoEnergy - AI"><span className="agent-launcher-icon" aria-hidden="true">✦</span><span className="agent-launcher-label">ArcoEnergy - AI</span><span className="agent-launcher-arrow" aria-hidden="true">↗</span></button>}

    {themeOpen && <Modal title="Tema y apariencia" subtitle="Personaliza los colores y la tipografía del CRM. El tema se guarda en este navegador." onClose={() => setThemeOpen(false)} wide><div className="theme-settings">
      <section className="theme-section"><div className="theme-section-title"><b>Paletas Material</b><small>Elige una base y después ajusta sus colores.</small></div><div className="theme-palette-grid">{themePalettes.map(palette=><button type="button" key={palette.name} className="theme-palette-option" aria-pressed={theme.name===palette.name} onClick={()=>updateTheme(palette)}><span className="theme-swatch"><i style={{background:palette.primary}}/><i style={{background:palette.primarySoft}}/><i style={{background:palette.canvas}}/><i style={{background:palette.ink}}/></span>{palette.name}</button>)}</div></section>
      <section className="theme-section"><div className="theme-section-title"><b>Paleta personalizada</b><small>Estos colores se aplican a la navegación, superficies, texto y estados principales.</small></div><div className="theme-controls">{([['primary','Color principal'],['primaryHover','Color al pasar el cursor'],['primarySoft','Fondo de acento'],['canvas','Fondo de página'],['surface','Superficie de tarjetas'],['ink','Texto principal'],['muted','Texto secundario'],['border','Bordes']] as const).map(([key,label])=><label className="theme-control" key={key}>{label}<input type="color" value={theme[key]} onChange={event=>updateTheme({[key]:event.target.value, name:'Personalizado'} as Partial<ThemeSettings>)}/></label>)}</div></section>
      <section className="theme-section"><div className="theme-section-title"><b>Tipografía</b><small>El tamaño se escala de forma uniforme en toda la interfaz.</small></div><div className="theme-controls"><label className="theme-control">Fuente de texto<select value={theme.bodyFont} onChange={event=>updateTheme({bodyFont:event.target.value})}>{['Roboto','Inter','DM Sans','Manrope','Arial'].map(font=><option key={font}>{font}</option>)}</select></label><label className="theme-control">Fuente de encabezados<select value={theme.headingFont} onChange={event=>updateTheme({headingFont:event.target.value})}>{['Roboto','Inter','Manrope','DM Sans','Arial'].map(font=><option key={font}>{font}</option>)}</select></label><label className="theme-control theme-scale-control"><span>Tamaño global <b className="theme-scale-value">{Math.round(theme.scale*100)}%</b></span><input type="range" min="85" max="120" step="5" value={Math.round(theme.scale*100)} onChange={event=>updateTheme({scale:Number(event.target.value)/100})}/></label></div></section>
      <div className="theme-preview"><div><strong>Vista previa de texto</strong><small>Tipografía, contraste y escala aplicada a los módulos.</small></div><button type="button">Acción principal</button></div>
      <div className="modal-actions"><button type="button" className="button button-outline" onClick={resetTheme}>Restablecer tema</button><button type="button" className="button button-primary" onClick={()=>setThemeOpen(false)}>Listo</button></div>
    </div></Modal>}
    {customerOpen && <Modal title="Agregar cliente" subtitle="Guarda los datos de contacto y ubicación del prospecto." onClose={() => setCustomerOpen(false)}><form className="form-grid" onSubmit={createCustomer}><Field label="Nombre completo" name="name" required placeholder="Ej. Andrea García"/><Field label="Teléfono / WhatsApp" name="phone" placeholder="833 000 0000"/><Field label="Correo" name="email" type="email" placeholder="nombre@empresa.com"/><Field label="Ciudad" name="city" required placeholder="Tampico"/><Field label="Domicilio de instalación" name="address" className="span-two" placeholder="Calle, colonia y referencias"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={() => setCustomerOpen(false)}>Cancelar</button><button className="button button-primary">Guardar cliente</button></div></form></Modal>}
    {installationCreateOpen && <SpatialInstallationCreateDialog customers={customers} projects={projects} team={team} onCreate={createWorkspaceInstallation} onClose={()=>setInstallationCreateOpen(false)} announce={announce}/>}
    {quoteOpen && <QuoteComposer packages={catalog?.packages.filter(item => item.enabled) || []} customers={customers} initialPanelCount={quoteInitialPanelCount} initialCustomerId={quoteInitialCustomerId} onClose={() => { setQuoteOpen(false); setQuoteInitialPanelCount(null); setQuoteInitialCustomerId(''); }} onSubmit={createQuote} onNewCustomer={() => { setQuoteOpen(false); setQuoteInitialPanelCount(null); setQuoteInitialCustomerId(''); setCustomerOpen(true); }} />}
    {pendingQuoteShare && <Modal title={`Compartir cotización ${pendingQuoteShare.quote.folio}`} subtitle={isSpatialWorkspace ? 'Revisa el mensaje preparado de demostración.' : 'Elige cómo enviar el PDF al cliente.'} onClose={() => { setPendingQuoteShare(null); setQuoteShareError(''); }}><div className="quote-share-dialog"><p><b>{pendingQuoteShare.quote.customer?.name || 'Cliente'}</b> · {pendingQuoteShare.quote.customer?.phone || 'WhatsApp permite elegir conversación'}</p>{isSpatialWorkspace ? <><p>Este mensaje queda como una propuesta de seguimiento DEMO. No se abre WhatsApp ni se comparte un archivo real.</p><blockquote>{pendingQuoteShare.message}</blockquote><button type="button" className="button button-primary" onClick={() => void sharePreparedQuote()}>Marcar mensaje preparado</button><button type="button" className="button button-outline" onClick={() => { setPendingQuoteShare(null); setQuoteShareError(''); }}>Volver a la cotización</button></> : <><p>El PDF foliado ya está preparado. Selecciona WhatsApp en el menú de compartir o descarga el archivo y adjúntalo en la conversación abierta.</p>{supportsPdfFileShare(pendingQuoteShare.file) && <button type="button" className="button button-primary" onClick={() => void sharePreparedQuote()}>Compartir PDF…</button>}<a className="button button-outline" href={`https://wa.me/${pendingQuoteShare.quote.customer?.phone?.replace(/\D/g, '') || ''}?text=${encodeURIComponent(pendingQuoteShare.message)}`} target="_blank" rel="noopener noreferrer" onClick={() => downloadPdfFile(pendingQuoteShare.file)}>Descargar PDF y abrir WhatsApp ↗</a>{quoteShareError && <p className="cfdi-warning" role="status">{quoteShareError}</p>}<small>El botón de WhatsApp descarga el PDF y abre el chat con el mensaje preparado; adjunta el archivo descargado antes de enviarlo.</small></>}</div></Modal>}
    {selectedCustomer && <CustomerDrawer customer={selectedCustomer} quotes={quotes.filter(item => item.customer_id === selectedCustomer.id)} followups={followups.filter(item => item.customer_id === selectedCustomer.id)} activities={activities} canWrite={can('customers:write')} canAssign={can('team:manage')} team={team.filter(member => member.permissions.includes('customers:write'))} currentEmail={identity?.email || ''} onClose={() => setSelectedCustomer(null)} onAddActivity={addActivity} onSchedule={scheduleFollowup} onDownload={downloadQuote} />}
    {notice && <div className={`toast toast-${notice.type}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.type === 'success' ? '✓' : notice.type === 'error' ? '!' : 'ⓘ'} &nbsp;{notice.text}</div>}
    {printQuote && <div className="print-layer"><div className="print-document"><header><b>arco<span>energy</span></b><span>{printQuote.folio}</span></header><h1>Propuesta de sistema solar</h1><p>Cliente: {printQuote.customer?.name || 'Cliente'}</p><p>Instalación: {printQuote.installation_address}, {printQuote.installation_city}</p><div className="print-summary"><b>{printQuote.panel_count} paneles {printQuote.panel_brand} · {printQuote.panel_watts} W</b><span>Inversor: {printQuote.inverter}</span><span>Forma de pago: {printQuote.payment_method}</span><strong>Inversión estimada: {money(printQuote.total)}</strong></div>{!printQuote.pricing_approved && <p className="print-disclaimer">Paquete pendiente de aprobación comercial.</p>}<button className="button button-primary no-print" onClick={() => window.print()}>Imprimir / Guardar como PDF</button><button className="text-button no-print" onClick={() => setPrintQuote(null)}>Cerrar</button></div></div>}
  </div>;
}

function headingDescription(view: View) { return ({ inicio: '', agenda: 'Seguimientos, instalaciones y pagos próximos.', clientes: 'Consulta prospectos, contactos y actividad comercial.', cotizaciones: 'Prepara, descarga y comparte propuestas con folio.', ventas: 'Registra ventas aceptadas, entradas de dinero y órdenes de trabajo.', seguimientos: 'Da continuidad a las conversaciones y registra cada contacto.', proyectos: 'Agrupa órdenes, gastos y costos bajo un código único de proyecto.', instalaciones: 'Asigna y consulta órdenes de trabajo.', inventario: 'Administra materiales, entradas y existencias.', gastos: 'Registra gastos operativos y directos por fecha y proyecto.', cobranza: 'Administra saldos, abonos recibidos y recordatorios a clientes.', cuentas: 'Consulta saldos y registra movimientos de caja y bancos.', contabilidad: 'Consulta el balance, resultados y flujo de efectivo desde las pólizas.', proveedores: 'Administra proveedores y sus condiciones de pago.', compras: 'Registra entradas de material, facturas y saldos por pagar.', reportes: 'Consulta ventas, consumo de materiales y gastos por periodo o proyecto.', catalogo: 'Administra paquetes, inversores, precios y formas de pago.', equipo: 'Usuarios y privilegios para cada área.', integraciones: 'Archivos de administración y respaldos guardados en el Drive privado.', historial: 'Conserva relatos, fuentes y versiones de cada user story card.', revisiones: 'Verifica criterios con stakeholders y conserva observaciones por iteración.' })[view] || ''; }

function DashboardView({ sales, quotes, receivables, installations }: { sales: Sale[]; quotes: Quote[]; receivables: Receivable[]; installations: Installation[] }) {
  const now = new Date();
  const thisMonth = sales.filter(item => { const date = new Date(item.created_at); return date.getFullYear() === now.getFullYear() && date.getMonth() === now.getMonth(); });
  const openQuotes = quotes.filter(item => item.status === 'draft' || item.status === 'sent');
  const outstanding = receivables.reduce((sum, item) => sum + Number(item.balance || 0), 0);
  const activeInstallations = installations.filter(item => !['completed','terminated','cancelled'].includes(item.status.toLowerCase()));
  const metrics = [
    { label: 'Ventas este mes', value: money(thisMonth.reduce((sum,item)=>sum+Number(item.total||0),0)), detail: `${thisMonth.length} operaciones`, icon: '$', tone: 'mint' },
    { label: 'Cotizaciones abiertas', value: String(openQuotes.length), detail: `${money(openQuotes.reduce((sum,item)=>sum+Number(item.total||0),0))} en propuestas`, icon: '▤', tone: 'blue' },
    { label: 'Saldo por cobrar', value: money(outstanding), detail: `${receivables.filter(item=>Number(item.balance)>0).length} cuotas pendientes`, icon: '◷', tone: 'amber' },
    { label: 'Instalaciones activas', value: String(activeInstallations.length), detail: 'Órdenes en operación', icon: '⌂', tone: 'green' },
  ];
  return <section className="sp-dashboard-summary" aria-label="Resumen operativo de Arco Energy">{metrics.map(metric=><article className={`sp-dashboard-metric ${metric.tone}`} key={metric.label}><span className="sp-dashboard-icon">{metric.icon}</span><small>{metric.label}</small><strong>{metric.value}</strong><span>{metric.detail}</span></article>)}</section>;
}

function CustomersView({ customers, accountBalances, search, onSearch, canReadBalances, onSelect }: { customers: Customer[]; accountBalances: CustomerAccountBalance[]; search: string; onSearch: (s: string) => void; canReadBalances: boolean; onSelect: (c: Customer) => void }) {
  const balanceByCustomer = new Map(accountBalances.map(row => [row.customer_id, Number(row.balance)]));
  const totalReceivable = [...balanceByCustomer.values()].reduce((sum, balance) => sum + balance, 0);
  const customersWithBalance = accountBalances.length;
  const orderedCustomers = [...customers].sort((a, b) => (balanceByCustomer.get(b.id) || 0) - (balanceByCustomer.get(a.id) || 0) || a.name.localeCompare(b.name, 'es'));
  return <section className="surface-card table-surface customer-directory"><div className="table-toolbar"><div><span className="eyebrow">CARTERA COMERCIAL</span><h2>{customers.length} contactos</h2><p className="muted-copy">{canReadBalances?`${customersWithBalance} clientes con subcuenta por cobrar · ${money(totalReceivable)} en el balance general.`:'Abre una ficha para ver propuestas, actividad y próximos seguimientos.'}</p></div><div className="toolbar-actions"><input className="search-input" value={search} onChange={event => onSearch(event.target.value)} placeholder="Buscar por nombre, ciudad o contacto" aria-label="Buscar clientes"/></div></div>{orderedCustomers.length ? <div className="customer-card-grid">{orderedCustomers.map(item=>{const hasAccount=balanceByCustomer.has(item.id);const balance=balanceByCustomer.get(item.id)||0;return <button type="button" className="customer-card" key={item.id} onClick={()=>onSelect(item)}><span className="customer-card-top"><i className="customer-card-avatar">{initials(item.name)}</i><span className="status-chip status-draft">{labelCustomerStatus(item.status)}</span></span><b className="customer-card-name">{item.name}</b><span className="customer-card-location">⌖ {item.city || 'Ubicación pendiente'}</span><span className="customer-card-contact">{item.phone || 'Teléfono pendiente'}</span><span className="customer-card-contact customer-card-email">{item.email || 'Correo pendiente'}</span>{canReadBalances&&hasAccount&&<span className={`customer-card-receivable ${balance>0?'has-balance':''}`}><small>SUBCUENTA EN BALANCE GENERAL</small><b>{money(balance)}</b></span>}<span className="customer-card-footer"><span>{item.source === 'public_web' ? 'Web pública' : 'Equipo Arco Energy'}</span><b>Ver ficha ↗</b></span></button>;})}</div> : <EmptyState title="No encontramos contactos" body="Cambia la búsqueda o agrega un nuevo prospecto." />}</section>;
}

function QuotesView({ quotes, onCreate, onDownload, onShare, shareBusyId, onMarkSent, onAccept, canWrite }: { quotes: Quote[]; packages: Package[]; promotions: QuotePromotion[]; onCreate: (panelCount?: number) => void; onDownload: (q: Quote) => void; onShare: (q: Quote) => void; shareBusyId: string; onMarkSent: (q: Quote) => void; onAccept: (q: Quote) => void; canWrite: boolean }) {
  return <section className="quotes-workspace">
    <section className="surface-card table-surface"><div className="table-toolbar"><div><h2>{quotes.length} cotizaciones</h2></div>{canWrite && <button className="button button-primary" onClick={() => onCreate()}>＋ Nueva cotización</button>}</div>{quotes.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>FOLIO / CLIENTE</th><th>SISTEMA</th><th>INSTALACIÓN</th><th>INVERSIÓN</th><th>ESTADO</th><th>ACCIONES</th></tr></thead><tbody>{quotes.map(item => <tr key={item.id}><td><b>{item.folio}</b><small className="sub-cell">{item.customer?.name || 'Cliente'}</small></td><td>{item.panel_count} paneles · {((item.panel_count * item.panel_watts) / 1000).toFixed(1)} kWp<small className="sub-cell">{item.inverter}</small></td><td>{item.installation_city || item.customer?.city || '—'}<small className="sub-cell">{item.installation_address || item.customer?.address || 'Domicilio pendiente'}</small></td><td><b>{money(item.total)}</b>{!item.pricing_approved && <small className="price-review-note">Paquete pendiente de aprobación</small>}</td><td><span className={`status-chip status-${item.status}`}>{labelStatus(item.status)}</span></td><td><div className="row-actions"><button title="Descargar PDF" onClick={() => onDownload(item)}>PDF</button><button title="Preparar y compartir PDF por WhatsApp" disabled={shareBusyId===item.id} onClick={() => onShare(item)}>{shareBusyId===item.id?'Preparando…':'WhatsApp'}</button>{item.status === 'draft' && canWrite && <button title="Marcar como enviada" onClick={() => onMarkSent(item)}>Marcar enviada</button>}{item.status === 'sent' && canWrite && <button title="Registrar que el cliente aceptó" onClick={() => onAccept(item)}>Registrar aceptación</button>}</div></td></tr>)}</tbody></table></div> : <EmptyState title="Crea tu primera cotización" body="Elige un cliente y un paquete de paneles para generar el PDF foliado." action={canWrite ? 'Nueva cotización' : undefined} onClick={() => onCreate()}/>}</section>
  </section>;
}

function AgenticQuoteBuilder({ packages, promotions, canWrite, onCreate }: { packages: Package[]; promotions: QuotePromotion[]; canWrite: boolean; onCreate: (panelCount?: number) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [dragging, setDragging] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzed, setAnalyzed] = useState(false);
  const [fileError, setFileError] = useState('');
  const available = useMemo(() => promotions.filter(item => item.enabled).sort((a, b) => a.panel_count - b.panel_count), [promotions]);
  const [panelCount, setPanelCount] = useState(() => available.find(item => item.panel_count >= 8)?.panel_count || available[0]?.panel_count || 8);
  useEffect(() => { if (available.length && !available.some(item => item.panel_count === panelCount)) setPanelCount(available.find(item => item.panel_count >= 8)?.panel_count || available[0].panel_count); }, [available, panelCount]);
  const proposal = available.find(item => item.panel_count === panelCount);
  const systemPackage = packages.find(item => item.enabled && item.panel_count === panelCount);
  function chooseFile(candidate?: File) {
    if (!candidate) return;
    if (candidate.type !== 'application/pdf' && !candidate.name.toLowerCase().endsWith('.pdf')) { setFileError('El recibo debe estar en formato PDF.'); return; }
    if (candidate.size > 15 * 1024 * 1024) { setFileError('El archivo supera el límite de 15 MB.'); return; }
    setFile(candidate); setFileError(''); setAnalyzed(false);
  }
  function runPreview() {
    if (!file) return;
    setAnalyzing(true);
    window.setTimeout(() => { setAnalyzing(false); setAnalyzed(true); }, 850);
  }
  return <div className="agentic-quote-shell">
    <div className="agentic-quote-grid">
      <section className="agentic-upload-panel">
        <label className={`bill-dropzone ${dragging ? 'is-dragging' : ''} ${file ? 'has-file' : ''}`} onDragOver={event => { event.preventDefault(); setDragging(true); }} onDragLeave={() => setDragging(false)} onDrop={event => { event.preventDefault(); setDragging(false); chooseFile(event.dataTransfer.files?.[0]); }}>
          <input type="file" accept="application/pdf,.pdf" onChange={event => chooseFile(event.target.files?.[0])}/>
          {file ? <><span className="bill-file-icon">PDF</span><strong>{file.name}</strong><small>{(file.size / 1024 / 1024).toFixed(2)} MB</small><span className="bill-change-link">Cambiar archivo</span></> : <><span className="bill-upload-icon">↑</span><strong>Arrastra el recibo de luz</strong><small>o selecciónalo · PDF</small></>}
        </label>
        {fileError && <p className="agentic-file-error" role="alert">{fileError}</p>}
        <button className="button button-primary agentic-analyze-button" disabled={!file || analyzing || !canWrite} onClick={runPreview}>{analyzing ? <><span className="agentic-spinner"/> Generando…</> : analyzed ? '↻ Regenerar propuesta' : '✦ Generar propuesta'}</button>
      </section>

      <section className={`agentic-proposal-panel ${analyzed ? 'is-ready' : ''}`} aria-live="polite">
        {analyzed ? <>
          <div className="proposal-topline"><span className="proposal-ready"><i/> Propuesta</span><button className="proposal-reset" onClick={() => { setAnalyzed(false); setFile(null); }}>Limpiar</button></div>
          <div className="proposal-headline"><h3>Sistema residencial</h3><span className="proposal-spark">✦</span></div>
          <div className="proposal-system-card"><div className="proposal-system-visual"><span>☀</span><small>ARCO<br/>ENERGY</small></div><div><strong>{panelCount} paneles · {systemPackage ? `${systemPackage.system_kw.toFixed(2)} kWp` : 'paquete pendiente'}</strong><small>{systemPackage ? `${systemPackage.panel_brand} · ${systemPackage.panel_watts} W · ${systemPackage.default_inverter}` : 'Configura este tamaño en el catálogo'}</small></div></div>
          <div className="proposal-metrics"><article><small>Generación</small><strong>{proposal ? `${proposal.generation_estimate_bimonthly.toLocaleString('es-MX')} kWh` : 'Pendiente'}</strong></article><article><small>Ahorro bimestral</small><strong>{proposal ? money(proposal.bimonthly_savings_estimate) : 'Pendiente'}</strong></article></div>
          <div className="proposal-config"><div className="proposal-config-head"><b>Paneles</b><select aria-label="Cantidad de paneles" value={panelCount} onChange={event => setPanelCount(Number(event.target.value))}>{available.map(item => <option key={item.id} value={item.panel_count}>{item.panel_count}</option>)}</select></div>{proposal ? <div className="proposal-payment-options"><article><span>Financiamiento</span><b>{money(proposal.monthly_payment_mxn)}<small> / mes</small></b><small>{proposal.term_months} meses · enganche {proposal.down_payment_percent}%</small></article><article><span>Contado</span><b>{money(proposal.cash_price_mxn)}</b><small>{proposal.cash_discount_percent}% de descuento</small></article></div> : <div className="agentic-no-promotion">Sin promoción activa</div>}</div>
          <button className="button button-primary proposal-continue" disabled={!canWrite || !proposal || !systemPackage} onClick={() => onCreate(panelCount)}>Usar propuesta <span>→</span></button>
        </> : <div className="proposal-empty"><div className="proposal-orbit"><span>✦</span><i/><b/></div><h3>Propuesta</h3></div>}
      </section>
    </div>
  </div>;
}

function FollowupsView({ items, onComplete, onCustomer, pushActive, onTogglePush, pushSupported }: { items: FollowUp[]; onComplete: (f: FollowUp) => void; onCustomer: (c: Customer) => void; pushActive: boolean; onTogglePush: () => void; pushSupported: boolean }) {
  const today = cancunDate();
  return <section className="surface-card table-surface"><div className="table-toolbar"><div><span className="eyebrow">BITÁCORA COMERCIAL</span><h2>{items.length} próximos contactos</h2><small className="sub-cell">Activa Web Push para recibir recordatorios aunque el CRM esté cerrado.</small></div>{pushSupported && <button className="button button-outline" onClick={onTogglePush}>{pushActive ? 'Desactivar avisos push' : 'Activar avisos push'}</button>}</div>{items.length ? <div className="data-table-wrap"><table className="data-table"><thead><tr><th>FECHA</th><th>CLIENTE</th><th>NOTA DE SEGUIMIENTO</th><th>RESPONSABLE</th><th>ESTADO</th><th/></tr></thead><tbody>{items.map(item => <tr key={item.id}><td>{new Date(`${item.due_date}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</td><td><button className="link-button" onClick={() => item.customer && onCustomer(item.customer)}>{item.customer?.name || 'Cliente'}</button><small className="sub-cell">{item.customer?.city}</small></td><td>{item.note || 'Retomar conversación'}</td><td>{item.assigned_to || 'Responsable pendiente'}</td><td><span className={`status-chip ${item.due_date <= today ? 'status-overdue' : 'status-sent'}`}>{item.due_date < today ? 'Vencido' : item.due_date === today ? 'Hoy' : 'Programado'}</span></td><td><button className="button button-small button-outline" onClick={() => onComplete(item)}>Completar</button></td></tr>)}</tbody></table></div> : <EmptyState title="No tienes seguimientos pendientes" body="Desde una ficha de cliente puedes programar una fecha y agregar una nota de bitácora."/>}</section>;
}

const expenseCategories = ['Nómina', 'Combustible', 'Impuestos', 'Intereses', 'Préstamos', 'Mantenimiento', 'Servicios', 'Viáticos', 'Materiales', 'Otro'];
function ExpensesView({ items, installations, projects, accounts, canWrite, canCorrect, createOpen, setCreateOpen, onSubmit, onReverse, onDownloadReceipt, pendingReceipt, onRetryReceipt, spatial=false }: { items: ProjectExpense[]; installations: Installation[]; projects: Project[]; accounts: FinancialAccount[]; canWrite: boolean; canCorrect: boolean; createOpen: boolean; setCreateOpen: (open: boolean) => void; onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<boolean>; onReverse: (expense: ProjectExpense, reason: string) => void; onDownloadReceipt: (expense: ProjectExpense) => void; pendingReceipt:{expense:ProjectExpense;file:File}|null; onRetryReceipt:()=>void; spatial?:boolean }) {
  const [correction,setCorrection]=useState<ProjectExpense|null>(null),[selectedAccount,setSelectedAccount]=useState(''),[selectedProject,setSelectedProject]=useState<Project|null>(null);
  const today=cancunDate();
  const weekStart=(()=>{const date=new Date(`${today}T00:00:00Z`);const mondayOffset=(date.getUTCDay()+6)%7;date.setUTCDate(date.getUTCDate()-mondayOffset);return date.toISOString().slice(0,10)})();
  const visible=items.slice().sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on));
  const linkedProjectId=(expense:ProjectExpense)=>expense.project_id||installations.find(row=>row.id===expense.installation_id)?.project_id||null;
  const matchesProject=(expense:ProjectExpense,project:Project)=>{
    const id=linkedProjectId(expense);
    return id? id===project.id : Boolean(expense.project_code&&expense.project_code===project.code)||expense.project_customer===project.name;
  };
  const summarize=(rows:ProjectExpense[])=>{
    const inRange=rows.filter(row=>row.occurred_on<=today);
    const total=(selected:ProjectExpense[])=>selected.reduce((sum,row)=>sum+Number(row.amount||0),0);
    const count=(selected:ProjectExpense[])=>selected.filter(row=>Number(row.amount)>0).length;
    const day=inRange.filter(row=>row.occurred_on===today),week=inRange.filter(row=>row.occurred_on>=weekStart),month=inRange.filter(row=>row.occurred_on.startsWith(today.slice(0,7)));
    return { today:{amount:total(day),count:count(day)}, week:{amount:total(week),count:count(week)}, month:{amount:total(month),count:count(month)}, all:{amount:total(inRange),count:count(inRange),corrections:inRange.filter(row=>Number(row.amount)<0).length} };
  };
  const projectCards=projects.map(project=>({project,rows:items.filter(item=>matchesProject(item,project))})).filter(card=>card.rows.length>0).map(card=>({...card,totals:summarize(card.rows)})).sort((a,b)=>b.totals.all.amount-a.totals.all.amount);
  const accountedProjectRows=new Set(projects.flatMap(project=>items.filter(item=>matchesProject(item,project)).map(item=>item.id)));
  const unlistedRows=items.filter(item=>!accountedProjectRows.has(item.id)&&(item.project_id||item.project_code));
  const unlistedByCode=Array.from(new Map(unlistedRows.map(item=>[item.project_code||item.project_id||item.id,item])).entries()).map(([key,first])=>({project:{id:`unlisted-${key}`,code:first.project_code||'Proyecto',name:first.project_customer||'Proyecto',customer_id:'',notes:'',created_at:'',work_orders:[],status:'active' as const},rows:unlistedRows.filter(item=>(item.project_code||item.project_id||item.id)===key)}));
  const allProjectCards=[...projectCards,...unlistedByCode.map(card=>({...card,totals:summarize(card.rows)}))].sort((a,b)=>b.totals.all.amount-a.totals.all.amount);
  const selectedRows=selectedProject?(allProjectCards.find(card=>card.project.id===selectedProject.id)?.rows||items.filter(item=>matchesProject(item,selectedProject))).slice().sort((a,b)=>b.occurred_on.localeCompare(a.occurred_on)):[];
  async function submit(event:FormEvent<HTMLFormElement>){if(await onSubmit(event)){setCreateOpen(false);setSelectedAccount('')}}
  function correct(event:FormEvent<HTMLFormElement>){event.preventDefault();if(!correction)return;onReverse(correction,String(new FormData(event.currentTarget).get('reason')||'').trim());setCorrection(null)}
  function expenseRow(item:ProjectExpense,context:'table'|'modal'='table'){
    return <tr key={`${context}-${item.id}`} className={Number(item.amount)<0?'project-expense-correction-row':''}><td><span className="project-expense-date">{new Date(`${item.occurred_on}T12:00:00`).toLocaleDateString('es-MX',{day:'2-digit',month:'short',year:'numeric'})}</span></td><td><b className="project-expense-category">{item.category}</b><small className="sub-cell">{item.expense_type==='fixed'?'Fijo':item.expense_type==='variable'?'Variable':'Sin clasificar'} · {item.description}</small>{item.receipt_url&&<small className="sub-cell"><a href={item.receipt_url} target="_blank" rel="noreferrer">Ver comprobante ↗</a></small>}{item.receipt_drive_available&&<small className="sub-cell"><button className="text-action" onClick={()=>onDownloadReceipt(item)}>Descargar de Drive</button></small>}</td><td><b>{item.project_customer||'Gasto operativo'}</b><small className="sub-cell">{item.project_code?`${item.project_code} · `:''}{item.project_city||'Sin ciudad'}</small></td><td>{item.created_by||'—'}</td><td><span className="project-expense-account">{item.account_name||'Sin cuenta vinculada'}</span></td><td className="project-expense-amount-cell"><b className={Number(item.amount)<0?'negative':''}>{money(Number(item.amount))}</b>{Number(item.amount)<0&&<small className="sub-cell">Corrección</small>}</td>{canCorrect&&<td>{item.can_reverse&&<button className="row-action" onClick={()=>setCorrection(item)}>Corregir</button>}</td>}</tr>;
  }
  if (spatial) return <div className="project-expenses-module spatial-expenses-host"><SpatialExpensesView items={items.map(item=>({id:item.id,occurredOn:item.occurred_on,projectName:item.project_customer||'Gasto operativo',projectCode:item.project_code,category:item.category,expenseType:item.expense_type,description:item.description,amount:Number(item.amount),accountName:item.account_name,responsible:item.created_by,receiptAvailable:Boolean(item.receipt_available||item.receipt_drive_available||item.receipt_url),canCorrect:Boolean(item.can_reverse)}))} canWrite={canWrite} canCorrect={canCorrect} onCreate={()=>setCreateOpen(true)} onViewReceipt={item=>{const expense=items.find(row=>row.id===item.id);if(expense)void onDownloadReceipt(expense);}} onCorrect={item=>{const expense=items.find(row=>row.id===item.id);if(expense)setCorrection(expense);}} />
    {pendingReceipt&&<section className="surface-card project-expense-pending spatial-pending-receipt"><div><b>{pendingReceipt.expense.description}</b><small>{pendingReceipt.file.name} espera confirmación de Drive.</small></div><button className="button button-outline" onClick={onRetryReceipt}>Reintentar archivo</button></section>}
    {correction&&<Modal title="Corregir gasto" subtitle="Se conservará el movimiento original y se agregará una reversa vinculada." onClose={()=>setCorrection(null)}><form className="form-grid" onSubmit={correct}><p className="muted-copy span-two">{correction.category} · {correction.description} · {money(Number(correction.amount))}</p><label className="field span-two"><span>Motivo de la corrección</span><textarea name="reason" minLength={5} maxLength={120} required placeholder="Describe qué dato o movimiento se corrige…"/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCorrection(null)}>Cancelar</button><button className="button button-primary">Registrar corrección</button></div></form></Modal>}
    {createOpen&&<Modal title="Registrar gasto" subtitle="La salida de dinero y la póliza contable se registran en la cuenta seleccionada." onClose={()=>setCreateOpen(false)} wide><form className="form-grid" onSubmit={submit}><Field label="Fecha" name="occurred_on" type="date" defaultValue={cancunDate()} required/><label className="field"><span>Categoría contable</span><select name="category" defaultValue="Otro" required>{expenseCategories.map(category=><option key={category}>{category}</option>)}</select></label><label className="field"><span>Tipo de gasto</span><select name="expense_type" defaultValue="" required><option value="" disabled>Selecciona fijo o variable</option><option value="fixed">Fijo</option><option value="variable">Variable</option></select></label><Field className="span-two" label="Descripción" name="description" required placeholder="Concepto y detalle"/><Field label="Importe (MXN)" name="amount" type="number" min="0.01" step="0.01" required/><label className="field"><span>Proyecto (opcional)</span><select name="project_id" defaultValue=""><option value="">Gasto operativo general</option>{projects.map(x=><option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></label><label className="field"><span>Orden de trabajo (opcional)</span><select name="installation_id" defaultValue=""><option value="">Sin orden específica</option>{installations.map(x=><option key={x.id} value={x.id}>{x.project?.code||x.folio||'OT'} · {x.customer?.name||'Proyecto'}</option>)}</select></label><div className="field span-two"><span>Cuenta que pagó · cargo a caja o banco</span><input type="hidden" name="account_id" value={selectedAccount}/><AccountPicker accounts={accounts} value={selectedAccount} onChange={setSelectedAccount}/>{!accounts.length&&<small>Registra primero una cuenta en Caja / bancos.</small>}</div><Field className="span-two" label="Enlace al comprobante (opcional)" name="receipt_url" type="url" placeholder="https://…"/><label className="field span-two"><span>Archivo para Drive (PDF, JPG, PNG o WebP; máximo 12 MB)</span><input type="file" name="receipt_file" accept="application/pdf,image/jpeg,image/png,image/webp"/></label><div className="impact-note span-two"><b>Se registrará automáticamente</b><span>Debe: gasto clasificado · Haber: cuenta de efectivo o banco elegida.</span><span>El movimiento se enlaza al proyecto para consultar su costo.</span></div><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCreateOpen(false)}>Cancelar</button><button className="button button-primary" disabled={!accounts.length||!selectedAccount}>Registrar gasto</button></div></form></Modal>}
    {correction&&<Modal title="Corregir gasto" subtitle="Se conservará el movimiento original y se agregarán reversas contables y de caja." onClose={()=>setCorrection(null)}><form className="form-grid" onSubmit={correct}><p className="muted-copy span-two">{correction.category} · {correction.description} · {money(Number(correction.amount))}</p><label className="field span-two"><span>Motivo de la corrección</span><textarea name="reason" minLength={5} maxLength={120} required/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCorrection(null)}>Cancelar</button><button className="button button-primary">Registrar corrección</button></div></form></Modal>}
  </div>;
  return <div className="project-expenses-module">
    {pendingReceipt&&<section className="surface-card project-expense-pending"><div><b>{pendingReceipt.expense.description}</b><small>{pendingReceipt.file.name} espera confirmación de Drive.</small></div><button className="button button-outline" onClick={onRetryReceipt}>Reintentar archivo</button></section>}
    <section className="surface-card table-surface project-expense-table-card"><div className="data-table-wrap"><table className="data-table project-expense-table"><thead><tr><th>FECHA</th><th>CATEGORÍA / DESCRIPCIÓN</th><th>PROYECTO</th><th>RESPONSABLE</th><th>CUENTA DE SALIDA</th><th>IMPORTE</th>{canCorrect&&<th>ACCIONES</th>}</tr></thead><tbody>{visible.map(item=>expenseRow(item))}</tbody></table>{!visible.length&&<EmptyState title="Sin gastos registrados" body="Registra un gasto para comenzar el historial de actividad."/>}</div></section>
    <section className="project-expense-activity" aria-label="Actividad de gastos por proyecto">
      {allProjectCards.length?allProjectCards.map(({project,rows,totals})=><button type="button" key={project.id} className="project-expense-card" onClick={()=>setSelectedProject(project)}>
        <span className="project-expense-card-top"><span className="project-expense-code">{project.code||'PROYECTO'}</span><span className="project-expense-open">Abrir detalle <i>↗</i></span></span>
        <strong className="project-expense-project-name">{project.name}</strong>
        <span className="project-expense-project-subtitle">{rows[0]?.project_customer||rows[0]?.project_city||'Seguimiento de costos del proyecto'}</span>
        <span className="project-expense-total"><small>GASTO NETO ACUMULADO</small><b>{money(totals.all.amount)}</b><span>{totals.all.count} gastos{totals.all.corrections?` · ${totals.all.corrections} correcciones`:''}</span></span>
        <span className="project-expense-periods"><span><small>HOY</small><b>{money(totals.today.amount)}</b><i>{totals.today.count} gastos</i></span><span><small>SEMANA</small><b>{money(totals.week.amount)}</b><i>{totals.week.count} gastos</i></span><span><small>MES</small><b>{money(totals.month.amount)}</b><i>{totals.month.count} gastos</i></span><span><small>TOTAL</small><b>{money(totals.all.amount)}</b><i>{totals.all.count} gastos</i></span></span>
      </button>):<div className="project-expense-empty"><span>✦</span><b>Aún no hay gastos ligados a proyectos</b><small>Al registrar un gasto y asignarle un proyecto, su actividad aparecerá aquí.</small></div>}
    </section>
    {selectedProject&&<Modal title={selectedProject.name} subtitle={`${selectedProject.code||'Proyecto'} · ${selectedRows.length} movimientos · Total ${money(selectedRows.reduce((sum,item)=>sum+Number(item.amount||0),0))}`} onClose={()=>setSelectedProject(null)} wide><div className="project-expense-modal-content"><div className="project-expense-modal-summary">{(()=>{const totals=summarize(selectedRows);return <><div><small>HOY</small><b>{money(totals.today.amount)}</b><span>{totals.today.count} gastos</span></div><div><small>ESTA SEMANA</small><b>{money(totals.week.amount)}</b><span>{totals.week.count} gastos</span></div><div><small>ESTE MES</small><b>{money(totals.month.amount)}</b><span>{totals.month.count} gastos</span></div><div><small>ACUMULADO</small><b>{money(totals.all.amount)}</b><span>{totals.all.count} gastos</span></div></>})()}</div><div className="data-table-wrap project-expense-modal-table-wrap"><table className="data-table project-expense-table"><thead><tr><th>FECHA</th><th>CATEGORÍA / DESCRIPCIÓN</th><th>PROYECTO</th><th>RESPONSABLE</th><th>CUENTA DE SALIDA</th><th>IMPORTE</th>{canCorrect&&<th>ACCIONES</th>}</tr></thead><tbody>{selectedRows.map(item=>expenseRow(item,'modal'))}</tbody></table>{!selectedRows.length&&<EmptyState title="Sin gastos para este proyecto" body="No hay movimientos registrados para mostrar."/>}</div></div></Modal>}
    {createOpen&&<Modal title="Registrar gasto" subtitle="La salida de dinero y la póliza contable se registran en la cuenta seleccionada." onClose={()=>setCreateOpen(false)} wide><form className="form-grid" onSubmit={submit}><Field label="Fecha" name="occurred_on" type="date" defaultValue={cancunDate()} required/><label className="field"><span>Categoría contable</span><select name="category" defaultValue="Otro" required>{expenseCategories.map(category=><option key={category}>{category}</option>)}</select></label><label className="field"><span>Tipo de gasto</span><select name="expense_type" defaultValue="" required><option value="" disabled>Selecciona fijo o variable</option><option value="fixed">Fijo</option><option value="variable">Variable</option></select></label><Field className="span-two" label="Descripción" name="description" required placeholder="Concepto y detalle"/><Field label="Importe (MXN)" name="amount" type="number" min="0.01" step="0.01" required/><label className="field"><span>Proyecto (opcional)</span><select name="project_id" defaultValue=""><option value="">Gasto operativo general</option>{projects.map(x=><option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></label><label className="field"><span>Orden de trabajo (opcional)</span><select name="installation_id" defaultValue=""><option value="">Sin orden específica</option>{installations.map(x=><option key={x.id} value={x.id}>{x.project?.code||x.folio||'OT'} · {x.customer?.name||'Proyecto'}</option>)}</select></label><div className="field span-two"><span>Cuenta que pagó · cargo a caja o banco</span><input type="hidden" name="account_id" value={selectedAccount}/><AccountPicker accounts={accounts} value={selectedAccount} onChange={setSelectedAccount}/>{!accounts.length&&<small>Registra primero una cuenta en Caja / bancos.</small>}</div><Field className="span-two" label="Enlace al comprobante (opcional)" name="receipt_url" type="url" placeholder="https://…"/><label className="field span-two"><span>Archivo para Drive (PDF, JPG, PNG o WebP; máximo 12 MB)</span><input type="file" name="receipt_file" accept="application/pdf,image/jpeg,image/png,image/webp"/></label><div className="impact-note span-two"><b>Se registrará automáticamente</b><span>Debe: gasto clasificado · Haber: cuenta de efectivo o banco elegida.</span><span>El movimiento se enlaza al proyecto para consultar su costo.</span></div><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCreateOpen(false)}>Cancelar</button><button className="button button-primary" disabled={!accounts.length||!selectedAccount}>Registrar gasto</button></div></form></Modal>}
    {correction&&<Modal title="Corregir gasto" subtitle="Se conservará el movimiento original y se agregarán reversas contables y de caja." onClose={()=>setCorrection(null)}><form className="form-grid" onSubmit={correct}><p className="muted-copy span-two">{correction.category} · {correction.description} · {money(Number(correction.amount))}</p><label className="field span-two"><span>Motivo de la corrección</span><textarea name="reason" minLength={5} maxLength={120} required/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCorrection(null)}>Cancelar</button><button className="button button-primary">Registrar corrección</button></div></form></Modal>}
  </div>;
}

function AccountsView({ accounts, selectedId, onSelect, movements, canManage, canWrite, onCreateAccount, onCreateMovement, onTransfer, onReverse }: { accounts: FinancialAccount[]; selectedId: string; onSelect: (id: string) => void; movements: CashMovement[]; canManage: boolean; canWrite: boolean; onCreateAccount: (event: FormEvent<HTMLFormElement>) => void; onCreateMovement: (event: FormEvent<HTMLFormElement>) => void; onTransfer: (event: FormEvent<HTMLFormElement>) => void; onReverse: (movement: CashMovement, reason: string) => void }) {
  const selected = accounts.find(account => account.id === selectedId);
  const today = cancunDate();
  const [correctionMovement, setCorrectionMovement] = useState<CashMovement | null>(null);
  function submitCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!correctionMovement) return;
    const data = new FormData(event.currentTarget);
    onReverse(correctionMovement, String(data.get('reason') || '').trim());
    setCorrectionMovement(null);
  }
  return <div className="dashboard-grid"><section className="surface-card table-surface"><div className="table-toolbar"><div><span className="eyebrow">EFECTIVO DISPONIBLE</span><h2>{accounts.length} cuentas activas</h2></div></div>{accounts.length ? <div className="dashboard-grid">{accounts.map(account=><button key={account.id} className={`metric-card ${selectedId===account.id?'selected':''}`} onClick={()=>onSelect(account.id)}><small>{account.account_type==='cash'?'CAJA':'CUENTA DE DÉBITO'}</small><b>{account.name}</b><strong>{money(Number(account.current_balance))}</strong><span>Saldo inicial {money(Number(account.opening_balance))}</span></button>)}</div> : <EmptyState title="Aún no hay cuentas registradas" body="Agrega las cajas y cuentas bancarias reales para comenzar su control."/>}{canManage&&<form className="team-form" onSubmit={onCreateAccount}><h3>Registrar cuenta</h3><Field label="Nombre" name="name" required placeholder="Caja principal / Banco…"/><label className="field"><span>Tipo</span><select name="account_type"><option value="cash">Efectivo</option><option value="bank">Débito / Banco</option></select></label><Field label="Saldo inicial (MXN)" name="opening_balance" type="number" min="0" step="0.01" defaultValue={0} required/><Field label="Fecha del saldo inicial" name="opening_balance_date" type="date" defaultValue={today} required/><button className="button button-primary">Guardar cuenta</button></form>}</section><section className="surface-card table-surface"><div className="table-toolbar"><div><span className="eyebrow">MOVIMIENTOS DE CUENTA</span><h2>{selected?.name || 'Selecciona una cuenta'}</h2></div>{selected&&<strong>{money(Number(selected.current_balance))}</strong>}</div>{selected&&canWrite&&<form className="team-form" onSubmit={onCreateMovement}><h3>Registrar entrada o salida</h3><label className="field"><span>Movimiento</span><select name="direction"><option value="in">Entrada de dinero</option><option value="out">Salida de dinero</option></select></label><Field label="Fecha" name="occurred_on" type="date" defaultValue={today} required/><Field label="Importe (MXN)" name="amount" type="number" min="0.01" step="0.01" required/><Field label="Categoría" name="category" required placeholder="Cobranza, gasto, ajuste…"/><Field className="span-two" label="Detalle" name="description" required placeholder="Motivo y referencia del movimiento"/><button className="button button-primary">Registrar movimiento</button></form>}{selected&&canWrite&&accounts.filter(account=>account.id!==selectedId).length>0&&<form className="team-form" onSubmit={onTransfer}><h3>Transferir entre cuentas</h3><label className="field"><span>Cuenta de destino</span><select name="destination_account_id" required defaultValue=""><option value="" disabled>Selecciona una cuenta</option>{accounts.filter(account=>account.id!==selectedId).map(account=><option key={account.id} value={account.id}>{account.name}</option>)}</select></label><Field label="Fecha" name="occurred_on" type="date" defaultValue={today} required/><Field label="Importe (MXN)" name="amount" type="number" min="0.01" step="0.01" required/><Field className="span-two" label="Detalle" name="description" required placeholder="Motivo y referencia de la transferencia"/><button className="button button-primary">Transferir desde {selected.name}</button></form>}{selected&&<div className="data-table-wrap"><table className="data-table"><thead><tr><th>FECHA</th><th>MOVIMIENTO</th><th>DETALLE</th><th>RESPONSABLE</th><th>IMPORTE</th><th/></tr></thead><tbody>{movements.map(item=>{const reversed=movements.some(row=>row.reversal_of_id===item.id);return <tr key={item.id}><td>{new Date(`${item.occurred_on}T12:00:00`).toLocaleDateString('es-MX')}</td><td><span className={`status-chip ${item.direction==='in'?'status-approved':'status-overdue'}`}>{item.direction==='in'?'Entrada':'Salida'}</span></td><td><b>{item.category}</b><small className="sub-cell">{item.description}{item.reversal_of_id&&' · Reversa'}</small></td><td>{item.created_by}</td><td>{item.direction==='in'?'+':'−'}{money(Number(item.amount))}</td><td>{canWrite&&!reversed&&(item.source_type==='manual'||item.source_type==='transfer')&&<button className="button button-small button-outline" onClick={()=>setCorrectionMovement(item)}>Corregir</button>}</td></tr>;})}</tbody></table>{!movements.length&&<EmptyState title="Sin movimientos de cuenta" body="El saldo inicial y cada entrada o salida se conservan para consulta."/>}</div>}</section>{correctionMovement&&<Modal title={correctionMovement.source_type==='transfer'?'Corregir transferencia':'Corregir movimiento de cuenta'} subtitle={`${correctionMovement.category} · ${money(Number(correctionMovement.amount))}`} onClose={()=>setCorrectionMovement(null)}><form className="form-grid" onSubmit={submitCorrection}><p className="muted-copy span-two">Se agregará una reversa enlazada al original{correctionMovement.source_type==='transfer'?' y a su contrapartida en la otra cuenta':''}. El movimiento original no se borra.</p><label className="field span-two"><span>Motivo de la corrección</span><textarea name="reason" minLength={5} maxLength={120} required placeholder="Describe qué dato o movimiento se corrige…"/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCorrectionMovement(null)}>Cancelar</button><button className="button button-primary">Registrar corrección</button></div></form></Modal>}</div>;
}

function SuppliersView({ items, canWrite, onSubmit }: { items: Supplier[]; canWrite: boolean; onSubmit: (event: FormEvent<HTMLFormElement>) => Promise<boolean> }) {
  const [search, setSearch] = useState(''); const [createOpen, setCreateOpen] = useState(false);
  const rows = items.filter(item => `${item.name} ${item.rfc} ${item.phone} ${item.email}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()));
  const totalPayable = items.reduce((sum,item)=>sum+Number(item.current_balance||0),0);
  async function submit(event: FormEvent<HTMLFormElement>) { if (await onSubmit(event)) setCreateOpen(false); }
  return <section className="surface-card table-surface suppliers-directory"><div className="table-toolbar"><div><span className="eyebrow">CATÁLOGO DE COMPRAS</span><h2>{items.length} proveedores</h2><p className="muted-copy">Cada proveedor se vincula con su subcuenta en Pasivo corriente · Proveedores.</p></div>{canWrite&&<button className="button button-primary" onClick={()=>setCreateOpen(true)}>＋ Nuevo proveedor</button>}</div><div className="supplier-summary-row"><article><small>PROVEEDORES ACTIVOS</small><b>{items.filter(item=>item.active).length}</b></article><article><small>SALDO POR PAGAR</small><b>{money(totalPayable)}</b></article><label className="supplier-search"><span>Buscar</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="Nombre, RFC, teléfono o correo"/></label></div><div className="data-table-wrap supplier-table-wrap"><table className="data-table supplier-table"><thead><tr><th>PROVEEDOR</th><th>RFC</th><th>CONTACTO</th><th>CONDICIÓN DE PAGO</th><th>SALDO POR PAGAR</th><th>ESTADO</th></tr></thead><tbody>{rows.map(item=><tr key={item.id}><td><b>{item.name}</b><small className="sub-cell">Cuenta contable vinculada</small></td><td>{item.rfc||'—'}</td><td>{item.contact_name||'—'}<small className="sub-cell">{[item.phone,item.email].filter(Boolean).join(' · ')||'Sin datos de contacto'}</small></td><td>{item.payment_terms==='credit'?`Crédito · ${item.credit_days} días`:'Contado'}</td><td><b>{money(Number(item.current_balance))}</b></td><td><span className={`status-chip ${item.active?'status-approved':'status-overdue'}`}>{item.active?'Activo':'Inactivo'}</span></td></tr>)}</tbody></table>{!rows.length&&<EmptyState title={items.length?'Sin resultados':'Sin proveedores registrados'} body={items.length?'Prueba con otro nombre, RFC o dato de contacto.':'Agrega proveedores para usarlos en compras y consultarlos en el balance general.'}/>}</div><p className="muted-copy supplier-footnote">El saldo por pagar se calcula con las compras y pagos vinculados. Las pólizas de cada subcuenta se consultan desde Contabilidad.</p>{createOpen&&<Modal title="Nuevo proveedor" subtitle="Se agregará también una subcuenta bajo Pasivo corriente · Proveedores." onClose={()=>setCreateOpen(false)}><form className="form-grid" onSubmit={event=>void submit(event)}><Field className="span-two" label="Razón social / nombre" name="name" required/><Field label="RFC" name="rfc"/><Field label="Persona de contacto" name="contact_name"/><Field label="Teléfono" name="phone" type="tel"/><Field label="Correo" name="email" type="email"/><label className="field"><span>Condiciones habituales</span><select name="payment_terms"><option value="cash">Contado</option><option value="credit">Crédito</option></select></label><Field label="Días de crédito" name="credit_days" type="number" min="0" max="365" defaultValue={0}/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCreateOpen(false)}>Cancelar</button><button className="button button-primary">Guardar proveedor</button></div></form></Modal>}</section>;
}

function PurchasesView({ items, suppliers, inventory, accounts, canWrite, token, onItems, onSuppliers, onAccounts, onInventory, announce, spatial = false }: { items: Purchase[]; suppliers: Supplier[]; inventory: InventoryItem[]; accounts: FinancialAccount[]; canWrite: boolean; token: string; onItems: (rows: Purchase[]) => void; onSuppliers: (rows: Supplier[]) => void; onAccounts: (rows: FinancialAccount[]) => void; onInventory: (rows: InventoryItem[]) => void; announce: (message: string, type?: Notice['type']) => void; spatial?: boolean }) {
  const today = cancunDate();
  const [lines, setLines] = useState([{ item_id: '', quantity: '1', unit_cost: '' }]);
  const [purchaseDetails, setPurchaseDetails] = useState<Purchase | null>(null);
  const [paymentPurchase, setPaymentPurchase] = useState<Purchase | null>(null);
  const [purchaseToCorrect, setPurchaseToCorrect] = useState<Purchase | null>(null);
  const [correctionPayment, setCorrectionPayment] = useState<{ purchase: Purchase; payment: NonNullable<Purchase['payments']>[number] } | null>(null);
  const [terms, setTerms] = useState<'cash' | 'credit'>('cash');
  const [supplierId, setSupplierId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [dueDateManuallyEdited, setDueDateManuallyEdited] = useState(false);
  const [initialPayment, setInitialPayment] = useState('0');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [purchaseDate, setPurchaseDate] = useState(today);
  const [cfdiProposal, setCfdiProposal] = useState<CfdiProposal|null>(null);
  const [invoiceTextProposal, setInvoiceTextProposal] = useState<InvoiceTextProposal|null>(null);
  const [declaredInvoiceTotal, setDeclaredInvoiceTotal] = useState<number|null>(null);
  const [cfdiBusy, setCfdiBusy] = useState(false);
  const [cfdiError, setCfdiError] = useState('');
  const [invoiceFile, setInvoiceFile] = useState<File|null>(null);
  const [invoiceDownloadId, setInvoiceDownloadId] = useState('');
  const [newMaterialLine, setNewMaterialLine] = useState<number | null>(null);
  const [spatialCreateOpen, setSpatialCreateOpen] = useState(false);
  const supplier = suppliers.find(item => item.id === supplierId);
  useEffect(() => {
    if (terms !== 'credit' || !supplier?.credit_days) {
      setDueDate('');
      return;
    }
    if (!dueDateManuallyEdited) setDueDate(addCalendarDaysToIsoDate(purchaseDate, supplier.credit_days));
  }, [purchaseDate, supplier?.credit_days, terms, dueDateManuallyEdited]);
  const total = lines.reduce((sum, line) => sum + Number(line.quantity || 0) * Number(line.unit_cost || 0), 0);
  const materialSummary = lines.filter(line => line.item_id).map(line => {
    const item = inventory.find(row => row.id === line.item_id);
    return `${item?.name || 'Artículo'} +${line.quantity} ${item?.unit || ''}`.trim();
  }).join(' · ');
  const normalizedCode = (value:string) => value.trim().toLocaleUpperCase();
  const cfdiSupplierMatches = !cfdiProposal || normalizedCode(supplier?.rfc||'') === normalizedCode(cfdiProposal.supplier_rfc);
  const cfdiLinesMapped = !cfdiProposal || lines.every(line => Boolean(line.item_id));
  const cfdiTotalMatches = !cfdiProposal || Math.abs(Math.round(total*100)-Math.round(Number(cfdiProposal.declared_total)*100)) <= 1;
  const canSubmitPurchase = !cfdiProposal || (cfdiSupplierMatches && cfdiLinesMapped && cfdiTotalMatches);

  async function reload() {
    const [purchaseRows, supplierRows, accountRows, inventoryRows] = await Promise.all([
      request<Purchase[]>('/purchases', token), request<Supplier[]>('/suppliers', token),
      request<FinancialAccount[]>('/accounts', token), request<InventoryItem[]>('/inventory', token),
    ]);
    onItems(purchaseRows); onSuppliers(supplierRows); onAccounts(accountRows); onInventory(inventoryRows);
  }

  async function submitPurchase(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    if (spatial) {
      const supplier=suppliers.find(row=>row.id===supplierId);const selectedAccount=accounts.find(row=>row.id===String(data.get('payment_account_id')||''));
      if(!supplier){announce('Selecciona un proveedor DEMO.','error');return;}
      const purchaseLines=lines.map(line=>{const item=inventory.find(row=>row.id===line.item_id);return{id:`demo-purchase-line-${crypto.randomUUID()}`,item_name:item?.name||'Artículo DEMO',quantity:Number(line.quantity),unit_cost:Number(line.unit_cost),line_total:Number(line.quantity)*Number(line.unit_cost)}});
      const purchaseTotal=purchaseLines.reduce((sum,line)=>sum+line.line_total,0);const paid=Number(data.get('initial_payment')||0);const purchase:Purchase={id:`demo-purchase-${crypto.randomUUID()}`,folio:`DEMO-CMP-${String(items.length+1).padStart(3,'0')}`,supplier_id:supplier.id,supplier:{id:supplier.id,name:supplier.name},invoice_number:String(data.get('invoice_number')||'').trim()||'Sin factura DEMO',invoice_available:false,payment_terms:terms,purchase_date:String(data.get('purchase_date')||today),due_date:String(data.get('due_date')||'')||null,total:purchaseTotal,paid_amount:paid,balance:Math.max(0,purchaseTotal-paid),status:paid>=purchaseTotal?'paid':paid?'partial':'pending',can_reverse:false,lines:purchaseLines};
      onItems([purchase,...items]);onInventory(inventory.map(item=>{const received=purchaseLines.filter(line=>line.item_name===item.name).reduce((sum,line)=>sum+line.quantity,0);return received?{...item,quantity:item.quantity+received,available_quantity:Number(item.available_quantity??item.quantity)+received}:item}));if(selectedAccount&&paid){onAccounts(accounts.map(account=>account.id===selectedAccount.id?{...account,current_balance:account.current_balance-paid,movement_count:account.movement_count+1}:account));}onSuppliers(suppliers.map(row=>row.id===supplier.id?{...row,current_balance:Number(row.current_balance||0)+purchase.balance}:row));form.reset();setLines([{item_id:'',quantity:'1',unit_cost:''}]);setSpatialCreateOpen(false);setSupplierId('');setTerms('cash');setDueDate('');setDueDateManuallyEdited(false);setInitialPayment('0');setInvoiceNumber('');setPurchaseDate(today);setCfdiProposal(null);setInvoiceTextProposal(null);setDeclaredInvoiceTotal(null);setCfdiError('');setInvoiceFile(null);announce(`Compra ${purchase.folio} simulada; inventario y saldo del proveedor actualizados en DEMO.`);return;
    }
    try {
      const purchase = await request<Purchase>('/purchases', token, { method: 'POST', body: JSON.stringify({
        supplier_id: supplierId, invoice_number: String(data.get('invoice_number') || '').trim(), payment_terms: terms,
        purchase_date: String(data.get('purchase_date')), due_date: String(data.get('due_date') || '') || null,
        lines: lines.map(line => ({ item_id: line.item_id, quantity: Number(line.quantity), unit_cost: Number(line.unit_cost) })),
        initial_payment: Number(data.get('initial_payment') || 0), payment_account_id: String(data.get('payment_account_id') || '') || null,
        payment_reference: String(data.get('payment_reference') || '').trim(),
      }) });
      let invoiceArchiveNotice = '';
      if (invoiceFile) {
        try {
          const typeByExtension: Record<string, string> = { xml: 'application/xml', pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' };
          const contentType = invoiceFile.type || typeByExtension[invoiceFile.name.toLowerCase().split('.').pop() || ''] || 'application/octet-stream';
          const response = await fetch(`/api/v1/purchases/${purchase.id}/invoice-file`, {
            method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType, 'X-Document-Name': encodeURIComponent(invoiceFile.name) }, body: invoiceFile,
          });
          if (!response.ok) {
            const detail = await response.json().catch(() => ({}));
            invoiceArchiveNotice = response.status === 503 || response.status === 502
              ? ' Compra registrada; la factura no quedó archivada en Drive.'
              : ` Compra registrada; no se pudo archivar la factura: ${detail.detail || 'revisa el documento'}.`;
          }
        } catch {
          invoiceArchiveNotice = ' Compra registrada; no se pudo confirmar el archivo de la factura en Drive.';
        }
      }
      onItems([purchase, ...items]); form.reset(); setLines([{ item_id: '', quantity: '1', unit_cost: '' }]); setSpatialCreateOpen(false);
      setSupplierId(''); setTerms('cash'); setDueDate(''); setDueDateManuallyEdited(false); setInitialPayment('0'); setInvoiceNumber(''); setPurchaseDate(today); setCfdiProposal(null); setInvoiceTextProposal(null); setDeclaredInvoiceTotal(null); setCfdiError(''); setInvoiceFile(null);
      const [, supplierRows, accountRows, inventoryRows] = await Promise.all([
        request<Purchase[]>('/purchases', token).then(onItems), request<Supplier[]>('/suppliers', token),
        request<FinancialAccount[]>('/accounts', token), request<InventoryItem[]>('/inventory', token),
      ]);
      onSuppliers(supplierRows); onAccounts(accountRows); onInventory(inventoryRows);
      announce(`Compra ${purchase.folio} registrada; el almacén y el saldo del proveedor se actualizaron.${invoiceArchiveNotice}`, invoiceArchiveNotice ? 'info' : 'success');
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo registrar la compra.', 'error'); }
  }

  async function createPurchaseCatalogItem(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(newMaterialLine===null) return;
    const form=event.currentTarget; const values=new FormData(form);
    if(spatial){const item:InventoryItem={id:`demo-stock-${crypto.randomUUID()}`,name:String(values.get('name')||'Artículo DEMO'),category:String(values.get('category')||'Inventario'),subcategory:String(values.get('subcategory')||''),brand:String(values.get('brand')||''),model:String(values.get('model')||''),supplier_id:supplierId||null,barcode:String(values.get('barcode')||'')||null,unit:String(values.get('unit')||'pieza'),quantity:0,available_quantity:0,minimum_quantity:1,unit_cost:0};onInventory([...inventory,item]);setLines(rows=>rows.map((line,index)=>index===newMaterialLine?{...line,item_id:item.id,unit_cost:''}:line));setNewMaterialLine(null);announce('Artículo DEMO listo para agregar a esta compra.');return;}
    try {
      const created=await request<InventoryItem>('/purchases/catalog-items',token,{method:'POST',body:JSON.stringify({name:String(values.get('name')||''),category:String(values.get('category')||''),subcategory:String(values.get('subcategory')||''),brand:String(values.get('brand')||''),model:String(values.get('model')||''),supplier_id:supplierId||null,barcode:String(values.get('barcode')||'')||null,unit:String(values.get('unit')||'pieza')})});
      const refreshed=await request<InventoryItem[]>('/inventory',token);
      onInventory(refreshed);
      setLines(rows=>rows.map((line,index)=>index===newMaterialLine?{...line,item_id:created.id,unit_cost:''}:line));
      setNewMaterialLine(null); announce('Artículo creado sin existencias iniciales. Captura la cantidad y el costo en esta compra.');
    } catch(error) { announce(error instanceof Error?error.message:'No se pudo crear el artículo.','error'); }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!paymentPurchase) return;
    const form = event.currentTarget; const data = new FormData(form);
    if(spatial){const amount=Number(data.get('amount'));const accountId=String(data.get('account_id')||'');const account=accounts.find(row=>row.id===accountId);if(!account||amount<=0||amount>paymentPurchase.balance){announce('Revisa cuenta y monto del pago DEMO.','error');return;}const updated={...paymentPurchase,paid_amount:paymentPurchase.paid_amount+amount,balance:Math.max(0,paymentPurchase.balance-amount),status:paymentPurchase.balance-amount<=0?'paid':'partial'};onItems(items.map(item=>item.id===updated.id?updated:item));onAccounts(accounts.map(row=>row.id===account.id?{...row,current_balance:row.current_balance-amount,movement_count:row.movement_count+1}:row));onSuppliers(suppliers.map(row=>row.id===paymentPurchase.supplier_id?{...row,current_balance:Math.max(0,row.current_balance-amount)}:row));setPaymentPurchase(null);announce('Pago de compra simulado en DEMO.');return;}
    try {
      const updated = await request<Purchase>(`/purchases/${paymentPurchase.id}/payments`, token, { method: 'POST', body: JSON.stringify({ amount: Number(data.get('amount')), account_id: String(data.get('account_id')), paid_on: String(data.get('paid_on')), reference: String(data.get('reference') || '') }) });
      onItems(items.map(item => item.id === updated.id ? updated : item)); setPaymentPurchase(null); await reload(); announce(`Pago aplicado a ${updated.folio}; caja y saldo de proveedor actualizados.`);
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo registrar el pago.', 'error'); }
  }

  async function submitPaymentCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!correctionPayment) return;
    const form = event.currentTarget; const reason = String(new FormData(form).get('reason') || '').trim();
    if(spatial){setCorrectionPayment(null);announce(`Corrección DEMO preparada para ${correctionPayment.purchase.folio}: ${reason||'sin motivo'}.`);return;}
    try {
      await request<Purchase>(`/purchases/${correctionPayment.purchase.id}/payments/${correctionPayment.payment.id}/reverse`, token, { method: 'POST', body: JSON.stringify({ reason }) });
      setCorrectionPayment(null); await reload(); announce('Corrección registrada; el pago original se conserva en el historial y caja/proveedor se actualizaron.');
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo corregir el pago.', 'error'); }
  }

  async function submitPurchaseCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!purchaseToCorrect) return;
    const form = event.currentTarget; const reason = String(new FormData(form).get('reason') || '').trim();
    if(spatial){const corrected={...purchaseToCorrect,status:'cancelled',balance:0,can_reverse:false,correction:{reason:reason||'Corrección DEMO'}};setPurchaseToCorrect(null);onItems(items.map(item=>item.id===corrected.id?corrected:item));announce(`Compra ${corrected.folio} marcada corregida en DEMO.`);return;}
    try {
      const corrected = await request<Purchase>(`/purchases/${purchaseToCorrect.id}/reverse`, token, { method: 'POST', body: JSON.stringify({ reason }) });
      setPurchaseToCorrect(null); onItems(items.map(item => item.id === corrected.id ? corrected : item));
      await reload(); announce(`Compra ${corrected.folio} corregida; la entrada de almacén y el saldo del proveedor quedaron compensados.`);
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo corregir la compra.', 'error'); }
  }

  async function importCfdi(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if(spatial){setInvoiceFile(file);setCfdiError('La lectura automática de factura está fuera de esta prueba. Captura proveedor y artículos manualmente; el archivo no se sube ni se procesa.');setCfdiBusy(false);return;}
    setCfdiError(''); setInvoiceTextProposal(null); setDeclaredInvoiceTotal(null); setInvoiceFile(null); setCfdiBusy(true);
    try {
      if (!file.name.toLowerCase().endsWith('.xml')) throw new Error('Selecciona el XML CFDI de la factura.');
      if (file.size > 2 * 1024 * 1024) throw new Error('El archivo XML debe ser menor a 2 MiB.');
      const xml = await file.text();
      const proposal = await request<CfdiProposal>('/purchases/parse-cfdi', token, { method:'POST', body:JSON.stringify({xml}) });
      const importedLines = proposal.concepts.map(concept => {
        const identifier = normalizedCode(concept.identifier);
        const exactMatches = inventory.filter(item => identifier && [item.barcode, item.model].some(code => normalizedCode(code||'') === identifier));
        const match = exactMatches.length === 1 ? exactMatches[0] : undefined;
        return { item_id:match?.id||'', quantity:String(concept.quantity), unit_cost:String(concept.unit_cost_before_global_adjustments) };
      });
      const supplierMatches = suppliers.filter(item => item.active && normalizedCode(item.rfc) === normalizedCode(proposal.supplier_rfc));
      const matchedSupplier = supplierMatches.length === 1 ? supplierMatches[0] : undefined;
      setCfdiProposal(proposal); setInvoiceFile(file); setLines(importedLines); setInvoiceNumber(proposal.invoice_reference); setPurchaseDate(proposal.purchase_date);
      if (matchedSupplier) { setSupplierId(matchedSupplier.id); setTerms(matchedSupplier.payment_terms); setInitialPayment(matchedSupplier.payment_terms === 'cash' ? String(importedLines.reduce((sum,line)=>sum+Number(line.quantity)*Number(line.unit_cost),0)) : '0'); }
      else if (supplierMatches.length > 1) setCfdiError('Hay varios proveedores activos con ese RFC; selecciona el proveedor correcto y valida el registro duplicado.');
      announce(`CFDI leído. Revisa proveedor, artículos, importes y cuenta antes de registrar la compra. ${importedLines.filter(line=>line.item_id).length} de ${importedLines.length} artículos identificados.`);
    } catch(error) { setCfdiProposal(null); setCfdiError(error instanceof Error?error.message:'No se pudo leer el XML CFDI.'); }
    finally { setCfdiBusy(false); }
  }

  function chooseInvoiceDocument(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) { setInvoiceFile(null); setCfdiProposal(null); setInvoiceTextProposal(null); setDeclaredInvoiceTotal(null); setCfdiError(''); return; }
    setInvoiceFile(null); setCfdiProposal(null); setInvoiceTextProposal(null); setDeclaredInvoiceTotal(null); setCfdiError('');
    const extension = file.name.toLowerCase().split('.').pop() || '';
    if (extension === 'xml') { void importCfdi(event); return; }
    const allowed = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'].includes(file.type)
      || ['pdf', 'jpg', 'jpeg', 'png', 'webp'].includes(extension);
    if (!allowed) { setCfdiError('Adjunta un XML CFDI, PDF, JPG, PNG o WebP.'); event.target.value = ''; return; }
    if (file.size > 12 * 1024 * 1024) { setCfdiError('PDF y fotografías deben pesar 12 MB o menos.'); event.target.value = ''; return; }
    setCfdiError(''); setCfdiProposal(null); setInvoiceTextProposal(null); setDeclaredInvoiceTotal(null); setInvoiceFile(file);
  }

  async function readInvoiceDocument() {
    if (!invoiceFile) return;
    if(spatial){setCfdiError('La lectura de PDF/foto con IA está fuera del prototipo de usabilidad.');return;}
    setCfdiBusy(true); setCfdiError(''); setInvoiceTextProposal(null); setDeclaredInvoiceTotal(null);
    try {
      const extension = invoiceFile.name.toLowerCase().split('.').pop() || '';
      const contentType = invoiceFile.type || ({ pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp' } as Record<string, string>)[extension];
      if (!contentType) throw new Error('No se pudo identificar el tipo de factura.');
      const response = await fetch(`${apiBase}/purchases/read-invoice-document`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': contentType, 'X-Document-Name': invoiceFile.name },
        body: invoiceFile,
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.detail || 'No se pudo leer el documento.');
      const proposal = payload as InvoiceTextProposal;
      setInvoiceTextProposal(proposal);
      announce(proposal.extraction_method === 'ocr' ? 'OCR listo para revisión; valida manualmente cada dato.' : 'Texto de factura listo para revisión.');
    } catch (error) {
      setCfdiError(error instanceof Error ? error.message : 'No se pudo leer el documento.');
    } finally { setCfdiBusy(false); }
  }

  function applyInvoiceSuggestion(field:InvoiceSuggestionField, suggestion:InvoiceFieldSuggestion) {
    if(field==='invoice_reference') setInvoiceNumber(suggestion.value);
    if(field==='purchase_date') setPurchaseDate(suggestion.value);
    if(field==='declared_total') setDeclaredInvoiceTotal(Number(suggestion.value));
    if(field==='supplier_rfc') {
      const matches=suppliers.filter(row=>row.active&&normalizedCode(row.rfc)===normalizedCode(suggestion.value));
      if(matches.length===1) { const selected=matches[0]; setSupplierId(selected.id); setTerms(selected.payment_terms); setInitialPayment(selected.payment_terms==='cash'?String(total):'0'); }
      else announce(matches.length?'RFC coincide con varios proveedores; selecciona el correcto.':'No hay proveedor activo con ese RFC; selecciónalo manualmente.','info');
    }
    announce('Dato candidato aplicado al formulario. Verifícalo contra la factura antes de registrar.');
  }

  async function downloadInvoice(purchase: Purchase) {
    if(spatial){announce(purchase.invoice_filename?`Factura DEMO: ${purchase.invoice_filename}.`:'Esta compra no tiene una factura de demostración adjunta.','info');return;}
    setInvoiceDownloadId(purchase.id);
    try {
      const response = await fetch(`/api/v1/purchases/${purchase.id}/invoice-file`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) throw new Error('No se pudo descargar la factura de Drive.');
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement('a'); anchor.href = url; anchor.download = purchase.invoice_filename || 'factura'; anchor.click(); URL.revokeObjectURL(url);
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo descargar la factura.', 'error'); }
    finally { setInvoiceDownloadId(''); }
  }

  return <>
    {spatial && <SpatialPurchasesView items={items} canWrite={canWrite} onCreate={()=>setSpatialCreateOpen(true)} onDetails={item=>setPurchaseDetails(items.find(row=>row.id===item.id)||null)} onPay={item=>setPaymentPurchase(items.find(row=>row.id===item.id)||null)} onReverse={item=>setPurchaseToCorrect(items.find(row=>row.id===item.id)||null)} onInvoice={item=>{const row=items.find(value=>value.id===item.id);if(row)void downloadInvoice(row)}} />}
    {canWrite && (!spatial || spatialCreateOpen) && <section className="surface-card table-surface purchase-entry"><div className="section-title"><div><span className="eyebrow">ENTRADA DE ALMACÉN + CUENTAS POR PAGAR</span><h2>Registrar compra de materiales</h2></div>{spatial&&<button type="button" className="button button-outline" onClick={()=>setSpatialCreateOpen(false)}>Cerrar</button>}</div>
      <form className="form-grid" onSubmit={submitPurchase}>
        <div className="cfdi-import span-two"><label className="field"><span>Factura fuente · XML CFDI, PDF o foto</span><input type="file" accept=".xml,.pdf,application/xml,text/xml,application/pdf,image/jpeg,image/png,image/webp" onChange={chooseInvoiceDocument} disabled={cfdiBusy}/></label><small>El XML CFDI puede precargar conceptos. PDF y fotos muestran candidatos de RFC, folio, fecha y total: aplícalos uno por uno solo después de verificarlos. Artículos, cantidades e importes se capturan y revisan manualmente; nada se registra hasta confirmar la compra.</small>{invoiceFile&&<small>Archivo adjunto a esta compra: {invoiceFile.name}</small>}{invoiceFile&&!cfdiProposal&&<button type="button" className="button button-small button-outline" onClick={()=>void readInvoiceDocument()} disabled={cfdiBusy}>{cfdiBusy?'Leyendo factura…':'Leer PDF o foto'}</button>}{cfdiBusy&&<p role="status">Procesando factura en memoria…</p>}{cfdiError&&<p className="error-message" role="alert">{cfdiError}</p>}{invoiceTextProposal&&<div className="cfdi-review"><div><b>{invoiceTextProposal.extraction_method==='ocr'?'Candidatos detectados por OCR':'Candidatos extraídos del PDF'} · revisión manual</b><button type="button" className="text-button" onClick={()=>void navigator.clipboard.writeText(invoiceTextProposal.extracted_text).then(()=>announce('Texto copiado para la captura.')).catch(()=>announce('El navegador no permitió copiar el texto.','error'))}>Copiar texto</button></div><p>El archivo se leyó en memoria y no se guardó desde esta acción. La lectura no crea compras ni altera inventario. Aplica cada sugerencia tras compararla con la factura.</p>{([['supplier_rfc','RFC'],['invoice_reference','Folio / UUID'],['purchase_date','Fecha'],['declared_total','Total declarado']] as Array<[InvoiceSuggestionField,string]>).map(([field,label])=><div className="invoice-suggestion-group" key={field}><b>{label}</b>{invoiceTextProposal.suggestions[field].length?invoiceTextProposal.suggestions[field].map((suggestion,index)=><button type="button" className="invoice-suggestion" key={`${suggestion.value}-${index}`} title={suggestion.source} onClick={()=>applyInvoiceSuggestion(field,suggestion)}><span>{suggestion.value}</span><small>{suggestion.source}</small><strong>Aplicar</strong></button>):<small>No detectado</small>}</div>)}{declaredInvoiceTotal!==null&&<p className="cfdi-warning">Total declarado aplicado como referencia: {money(declaredInvoiceTotal)}. La suma de artículos capturados es {money(total)}; revisa impuestos, descuentos y fletes con el criterio contable antes de registrar.</p>}<details><summary>Ver texto completo extraído</summary><pre className="invoice-ocr-preview">{invoiceTextProposal.extracted_text}</pre></details></div>}{cfdiProposal&&<div className="cfdi-review"><div><b>CFDI leído · revisión requerida</b><button type="button" className="text-button" onClick={()=>{setCfdiProposal(null);setCfdiError('');}}>Quitar precarga</button></div><p>{cfdiProposal.supplier_name||'Proveedor sin nombre'} · RFC {cfdiProposal.supplier_rfc} · {cfdiProposal.invoice_reference} · {cfdiProposal.purchase_date}</p><p>Subtotal declarado {money(Number(cfdiProposal.declared_subtotal))} · Descuento global {money(Number(cfdiProposal.global_discount))} · Total factura {money(Number(cfdiProposal.declared_total))}</p><p>{lines.filter(line=>line.item_id).length}/{lines.length} conceptos relacionados a artículos. Importe de compra revisado: {money(total)}.</p>{(!cfdiSupplierMatches||!cfdiLinesMapped||!cfdiTotalMatches)&&<p className="cfdi-warning">No se puede registrar esta precarga hasta relacionar cada artículo, seleccionar el proveedor con RFC coincidente y hacer coincidir el total. Impuestos, descuentos globales y fletes no se distribuyen automáticamente; ajusta los costos con la regla del contador o quita la precarga para capturarla manualmente.</p>}{cfdiProposal.requires_accounting_review&&<p className="cfdi-warning">El total incluye diferencia contra el subtotal neto de conceptos. Revisa tratamiento de impuestos/ajustes antes de confirmar.</p>}</div>}</div>
        <label className="field span-two"><span>Proveedor</span><select value={supplierId} onChange={event => { const value = event.target.value; setSupplierId(value); setDueDateManuallyEdited(false); const selected = suppliers.find(row => row.id === value); setTerms(selected?.payment_terms || 'cash'); setInitialPayment(selected?.payment_terms === 'cash' ? String(total) : '0'); }} required><option value="">Selecciona proveedor</option>{suppliers.filter(item => item.active).map(item => <option key={item.id} value={item.id}>{item.name} · {item.payment_terms === 'credit' ? `Crédito ${item.credit_days} días` : 'Contado'}</option>)}</select>{!suppliers.length && <small className="muted-copy">Registra primero un proveedor en el apartado Proveedores.</small>}</label>
        <Field label="Factura / referencia" name="invoice_number" value={invoiceNumber} onChange={setInvoiceNumber} placeholder="Folio de factura"/><Field label="Fecha de compra" name="purchase_date" type="date" value={purchaseDate} onChange={value => { setPurchaseDate(value); setDueDateManuallyEdited(false); }} required/>
        <label className="field"><span>Forma acordada</span><select value={terms} onChange={event => { const value = event.target.value as 'cash' | 'credit'; setTerms(value); setDueDateManuallyEdited(false); setInitialPayment(value === 'cash' ? String(total) : '0'); }}><option value="cash">Contado</option><option value="credit" disabled={!supplier?.credit_days}>Crédito</option></select></label>
        {terms === 'credit' && <Field label="Fecha límite de pago" name="due_date" type="date" value={dueDate} onChange={value => { setDueDate(value); setDueDateManuallyEdited(true); }} min={purchaseDate}/>}
        <div className="span-two purchase-lines"><div className="panel-head"><div><h3>Material recibido</h3><p>Los precios quedan guardados en cada movimiento del kardex.</p></div><button type="button" className="button button-outline" onClick={() => setLines(rows => [...rows, { item_id: '', quantity: '1', unit_cost: '' }])}>＋ Agregar artículo</button></div>
          {lines.map((line, index) => <div className="purchase-line" key={index}><label className="field"><span>Artículo</span><select value={line.item_id} onChange={event => { const selectedItem = inventory.find(row => row.id === event.target.value); setLines(rows => rows.map((row, i) => i === index ? { ...row, item_id: event.target.value, unit_cost: row.unit_cost || String(selectedItem?.unit_cost || '') } : row)); }} required><option value="">Selecciona material</option>{inventory.map(item => <option key={item.id} value={item.id}>{item.name} · stock {item.quantity} {item.unit}</option>)}</select><button type="button" className="text-button" onClick={()=>setNewMaterialLine(index)}>＋ Dar de alta un artículo faltante</button></label><Field label="Cantidad" type="number" min="0.01" step="0.01" value={line.quantity} onChange={value => setLines(rows => rows.map((row, i) => i === index ? { ...row, quantity: value } : row))} required/><Field label="Costo unitario MXN" type="number" min="0.01" step="0.01" value={line.unit_cost} onChange={value => setLines(rows => rows.map((row, i) => i === index ? { ...row, unit_cost: value } : row))} required/>{lines.length > 1 && <button type="button" className="icon-button" aria-label="Quitar artículo" onClick={() => setLines(rows => rows.filter((_, i) => i !== index))}>×</button>}</div>)}
        </div>
        <div className="quote-total span-two"><div><small>TOTAL DE COMPRA</small><strong>{money(total)}</strong><span>{lines.length} renglones de material</span></div></div>
        <Field label={terms === 'cash' ? 'Importe pagado' : 'Anticipo (opcional)'} name="initial_payment" type="number" min="0" step="0.01" value={terms === 'cash' ? String(total) : initialPayment} onChange={setInitialPayment} required/>
        <label className="field"><span>Cuenta de pago</span><select name="payment_account_id" required={terms === 'cash' || Number(initialPayment) > 0}><option value="">Selecciona una cuenta</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name} · {money(Number(account.current_balance))}</option>)}</select></label>
        <Field label="Referencia del pago" name="payment_reference" placeholder="Transferencia, recibo…"/>
        <div className="impact-note span-two" role="note"><b>Impacto al confirmar esta compra</b><span>Almacén: {materialSummary || 'los artículos y cantidades seleccionados aumentarán las existencias'}.</span><span>Proveedor: la cuenta por pagar recibe el saldo de {money(Math.max(0, total - (terms === 'cash' ? total : Number(initialPayment || 0))))}.</span><span>Caja/banco: disminuye {money(terms === 'cash' ? total : Number(initialPayment || 0))} por el pago inicial registrado.</span><small>El saldo mostrado refleja total y anticipo capturados; impuestos, descuentos globales y fletes no se distribuyen automáticamente.</small></div>
        <div className="modal-actions span-two"><button className="button button-primary" disabled={!supplier || !inventory.length || !accounts.length || !canSubmitPurchase}>Registrar compra</button></div>
      </form>
    </section>}
    {!spatial && <section className="surface-card table-surface"><div className="table-toolbar"><div><span className="eyebrow">COMPRAS REGISTRADAS</span><h2>{items.length} compras · {money(items.reduce((sum, item) => sum + Number(item.balance), 0))} por pagar</h2></div></div>
      <div className="data-table-wrap"><table className="data-table"><thead><tr><th>FOLIO / PROVEEDOR</th><th>FACTURA / MATERIALES</th><th>FECHAS</th><th>TOTAL</th><th>PAGADO / HISTORIAL</th><th>SALDO</th><th>ESTADO</th><th/></tr></thead><tbody>{items.map(item => <tr key={item.id}><td><b>{item.folio}</b><small className="sub-cell">{item.supplier?.name || 'Proveedor'}</small></td><td>{item.invoice_number || 'Sin factura'}{item.invoice_available&&<button type="button" className="text-button" disabled={invoiceDownloadId===item.id} onClick={()=>void downloadInvoice(item)}>{invoiceDownloadId===item.id?'Descargando factura…':`Descargar ${item.invoice_filename||'factura'}`}</button>}<small className="sub-cell">{item.lines.map(line => `${line.item_name} × ${line.quantity}`).join(' · ')}</small></td><td>{new Date(`${item.purchase_date}T12:00:00`).toLocaleDateString('es-MX')}<small className="sub-cell">{item.due_date ? `Vence ${new Date(`${item.due_date}T12:00:00`).toLocaleDateString('es-MX')}` : 'Contado'}</small></td><td><b>{money(Number(item.total))}</b></td><td>{money(Number(item.paid_amount))}<div className="payment-history">{(item.payments||[]).map(payment=><div key={payment.id}><span>{new Date(`${payment.paid_on}T12:00:00`).toLocaleDateString('es-MX')} · {money(Number(payment.amount))}{payment.is_reversal?' · Corrección':''}{payment.reference?` · ${payment.reference}`:''}</span>{canWrite&&payment.can_reverse&&<button type="button" className="text-button" onClick={()=>setCorrectionPayment({purchase:item,payment})}>Corregir</button>}</div>)}</div></td><td><b>{money(Number(item.balance))}</b></td><td><span className={`status-chip ${item.status === 'paid' ? 'status-approved' : 'status-overdue'}`}>{item.status === 'corrected' ? 'Corregida' : item.status === 'paid' ? 'Pagada' : item.status === 'partially_paid' ? 'Pago parcial' : 'Pendiente'}</span></td><td>{canWrite&&<div className="row-actions">{item.can_reverse&&<button className="button button-small button-outline" onClick={()=>setPurchaseToCorrect(item)}>Corregir compra</button>}{Number(item.balance)>0&&<button className="button button-small button-outline" onClick={()=>setPaymentPurchase(item)}>Registrar pago</button>}</div>}{item.correction&&<small className="sub-cell">Corregida · {item.correction.reason}</small>}</td></tr>)}</tbody></table>{!items.length && <EmptyState title="Sin compras registradas" body="Al registrar una compra, sus renglones aumentan existencias y el saldo se vincula al proveedor."/>}</div>
    </section>}
    {purchaseDetails && <Modal title={purchaseDetails.folio} subtitle={`${purchaseDetails.supplier?.name || 'Proveedor'} · ${purchaseDetails.payment_terms==='credit'?'Crédito':'Contado'}`} onClose={()=>setPurchaseDetails(null)}><div className="sale-detail-spatial"><div><small>TOTAL DE COMPRA</small><strong>{money(Number(purchaseDetails.total))}</strong></div><p><b>Factura:</b> {purchaseDetails.invoice_number||'Sin factura vinculada'}</p><p><b>Fecha:</b> {new Date(`${purchaseDetails.purchase_date}T12:00:00`).toLocaleDateString('es-MX')} · <b>Vence:</b> {purchaseDetails.due_date?new Date(`${purchaseDetails.due_date}T12:00:00`).toLocaleDateString('es-MX'):'No aplica'}</p><p><b>Estado:</b> {purchaseDetails.correction?'Corregida':purchaseDetails.status} · <b>Saldo:</b> {money(Number(purchaseDetails.balance))}</p><h3>Materiales</h3>{purchaseDetails.lines.map(line=><p key={line.id}>{line.item_name} × {line.quantity} · {money(Number(line.line_total))}</p>)}<h3>Pagos registrados</h3>{purchaseDetails.payments?.length?purchaseDetails.payments.map(payment=><p key={payment.id}>{new Date(`${payment.paid_on}T12:00:00`).toLocaleDateString('es-MX')} · {money(Number(payment.amount))}{payment.reference?` · ${payment.reference}`:''}{payment.is_reversal?' · Corrección':''}</p>):<p>Sin pagos registrados.</p>}</div></Modal>}
    {paymentPurchase && <Modal title={`Pago a ${paymentPurchase.supplier?.name || 'proveedor'}`} subtitle={`Saldo pendiente: ${money(Number(paymentPurchase.balance))}`} onClose={() => setPaymentPurchase(null)}><form className="form-grid" onSubmit={submitPayment}><Field label="Importe" name="amount" type="number" min="0.01" max={Number(paymentPurchase.balance)} step="0.01" required/><Field label="Fecha de pago" name="paid_on" type="date" defaultValue={today} required/><label className="field span-two"><span>Cuenta de salida</span><select name="account_id" required><option value="">Selecciona caja o banco</option>{accounts.map(account => <option key={account.id} value={account.id}>{account.name} · {money(Number(account.current_balance))}</option>)}</select></label><div className="impact-note span-two" role="note"><b>Impacto al aplicar el pago</b><span>Caja/banco: disminuye el importe registrado en la cuenta seleccionada.</span><span>Proveedor: el saldo pendiente de {money(Number(paymentPurchase.balance))} baja por el mismo importe.</span><small>El pago queda ligado a la compra y al movimiento de caja para conservar su historial.</small></div><Field className="span-two" label="Referencia" name="reference" placeholder="Transferencia, recibo…"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={() => setPaymentPurchase(null)}>Cancelar</button><button className="button button-primary">Guardar pago</button></div></form></Modal>}
    {purchaseToCorrect && <Modal title={`Corregir compra ${purchaseToCorrect.folio}`} subtitle={`${purchaseToCorrect.supplier?.name || 'Proveedor'} · ${money(Number(purchaseToCorrect.total))}`} onClose={() => setPurchaseToCorrect(null)}><form className="form-grid" onSubmit={submitPurchaseCorrection}><p className="muted-copy span-two">La compra y la factura permanecerán en el historial. La corrección agregará una salida de almacén enlazada y compensará el saldo del proveedor. Primero deben corregirse sus pagos y el material no debe tener movimientos posteriores.</p><label className="field span-two"><span>Motivo de la corrección</span><textarea name="reason" minLength={5} maxLength={120} required placeholder="Explica por qué debe corregirse esta compra…"/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={() => setPurchaseToCorrect(null)}>Cancelar</button><button className="button button-primary">Corregir compra</button></div></form></Modal>}
    {newMaterialLine!==null && <Modal title="Alta rápida de material" subtitle="El artículo inicia sin existencias. La compra registrará su primera entrada al confirmar." onClose={()=>setNewMaterialLine(null)}><form className="form-grid" onSubmit={createPurchaseCatalogItem}><Field className="span-two" label="Nombre del material" name="name" required minLength={2} placeholder="Ej. Protector de corriente directa"/><Field label="Categoría" name="category" placeholder="Protección"/><Field label="Subcategoría" name="subcategory" placeholder="Corriente directa"/><Field label="Marca" name="brand"/><Field label="Modelo" name="model"/><Field label="Unidad" name="unit" defaultValue="pieza" required/><Field className="span-two" label="Código QR / barras (opcional)" name="barcode" maxLength={120}/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setNewMaterialLine(null)}>Cancelar</button><button className="button button-primary">Crear y usar en compra</button></div></form></Modal>}
    {correctionPayment && <Modal title="Corregir pago a proveedor" subtitle={`${correctionPayment.purchase.folio} · ${money(Number(correctionPayment.payment.amount))}`} onClose={() => setCorrectionPayment(null)}><form className="form-grid" onSubmit={submitPaymentCorrection}><p className="muted-copy span-two">Se agregará una reversa enlazada al movimiento de caja y al pago original. El registro original no se borra.</p><label className="field span-two"><span>Motivo de la corrección</span><textarea name="reason" minLength={5} maxLength={120} required placeholder="Explica qué dato o movimiento se corrige…"/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={() => setCorrectionPayment(null)}>Cancelar</button><button className="button button-primary">Registrar corrección</button></div></form></Modal>}
  </>;
}

function SalesView({ items, quotes, inventory, installers, accounts, canWrite, token, onItems, onAccounts, onInventory, onRefresh, announce, hideHistory = false, createSignal = 0, correctionRequest }: { items: Sale[]; quotes: Quote[]; inventory: InventoryItem[]; installers: Installer[]; accounts: FinancialAccount[]; canWrite: boolean; token: string; onItems: (rows: Sale[]) => void; onAccounts: (rows: FinancialAccount[]) => void; onInventory: (rows: InventoryItem[]) => void; onRefresh: () => Promise<void>; announce: (message: string, type?: Notice['type']) => void; hideHistory?: boolean; createSignal?: number; correctionRequest?: { sale: Sale; nonce: number } | null }) {
  const acceptedQuotes = quotes.filter(quote => quote.status === 'accepted' && quote.pricing_approved && !items.some(sale => sale.quote_id === quote.id));
  const [quoteId, setQuoteId] = useState('');
  const [saleType, setSaleType] = useState<'cash' | 'credit'>('cash');
  const [materials, setMaterials] = useState([{ item_id: '', quantity: '1' }]);
  const [saleToReverse, setSaleToReverse] = useState<Sale | null>(null);
  const [createOpen,setCreateOpen]=useState(false),[wizardStep,setWizardStep]=useState(0),[paymentChoice,setPaymentChoice]=useState<'cash'|'bank'|'credit'|''>(''),[accountId,setAccountId]=useState('');
  useEffect(() => { if (createSignal > 0) { setCreateOpen(true); setWizardStep(0); setQuoteId(''); setPaymentChoice(''); setAccountId(''); } }, [createSignal]);
  useEffect(() => { if (correctionRequest) setSaleToReverse(correctionRequest.sale); }, [correctionRequest?.nonce]);
  const selectedQuote = acceptedQuotes.find(quote => quote.id === quoteId) || acceptedQuotes[0];
  const plan24Pending = selectedQuote?.payment_method === 'Plan 24';

  async function submitSale(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    if (!selectedQuote) return;
    try {
      const assignedInstallers = data.getAll('assigned_installers').map(String);
      const created = await request<Sale>('/sales', token, { method: 'POST', body: JSON.stringify({
        quote_id: selectedQuote.id,
        sale_type: saleType,
        account_id: saleType === 'cash' ? String(data.get('account_id') || '') || null : null,
        due_date: saleType === 'credit' ? String(data.get('due_date') || '') || null : null,
        installment_count: saleType === 'credit' ? Number(data.get('installment_count') || 1) : 1,
        installment_frequency: saleType === 'credit' ? String(data.get('installment_frequency') || 'monthly') : 'monthly',
        scheduled_at: String(data.get('scheduled_at') || '') ? new Date(String(data.get('scheduled_at'))).toISOString() : null,
        lead_installer: assignedInstallers[0] || '',
        assigned_installers: assignedInstallers,
        notes: String(data.get('notes') || '').trim(),
        materials: materials.map(line => ({ item_id: line.item_id, quantity: Number(line.quantity) })),
      }) });
      onItems([created, ...items]);
      const [accountRows, inventoryRows, saleRows] = await Promise.all([
        request<FinancialAccount[]>('/accounts', token), request<InventoryItem[]>('/inventory', token), request<Sale[]>('/sales', token),
      ]);
      onAccounts(accountRows); onInventory(inventoryRows); onItems(saleRows); await onRefresh();
      setMaterials([{ item_id: '', quantity: '1' }]); setQuoteId(''); setCreateOpen(false); setWizardStep(0); setPaymentChoice(''); setAccountId('');
      announce(`Venta ${created.folio} y orden ${created.installation?.folio || ''} registradas; caja/cartera y existencias se actualizaron.`);
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo registrar la venta y orden.', 'error'); }
  }

  async function submitSaleCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!saleToReverse) return;
    const reason = String(new FormData(event.currentTarget).get('reason') || '').trim();
    try {
      await request<Sale>(`/sales/${saleToReverse.id}/reverse`, token, { method: 'POST', body: JSON.stringify({ reason }) });
      const [accountRows, inventoryRows, saleRows] = await Promise.all([
        request<FinancialAccount[]>('/accounts', token), request<InventoryItem[]>('/inventory', token), request<Sale[]>('/sales', token),
      ]);
      onAccounts(accountRows); onInventory(inventoryRows); onItems(saleRows); await onRefresh();
      setSaleToReverse(null);
      announce(saleToReverse.sale_type === 'credit'
        ? `Venta ${saleToReverse.folio} corregida; se cancelaron las cuotas sin cobranza neta y se liberó la reserva de la orden.`
        : `Venta ${saleToReverse.folio} corregida; se restauró caja y se liberó la reserva de la orden.`);
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo corregir la venta.', 'error'); }
  }

  const eligibleAccounts=accounts.filter(x=>paymentChoice==='cash'?x.account_type==='cash':paymentChoice==='bank'?x.account_type==='bank':false);
  function startSale(){setCreateOpen(true);setWizardStep(0);setQuoteId('');setPaymentChoice('');setAccountId('');}
  return <>
    {!hideHistory && <section className="surface-card table-surface sales-module"><div className="sales-module-toolbar"><h2 className="sales-module-title">Ventas</h2>{canWrite&&<button className="button button-primary sales-create-button" onClick={startSale}>＋ Registrar venta</button>}</div>
      {items.length?<div className="data-table-wrap sales-table-wrap"><table className="data-table sales-table"><thead><tr><th>FOLIO / CLIENTE</th><th>TIPO</th><th>PROYECTO / ORDEN</th><th>CUADRILLA / FECHA</th><th>MATERIALES</th><th>TOTAL</th><th>COBRO</th><th>ACCIONES</th></tr></thead><tbody>{items.map(item=><tr key={item.id}><td><b>{item.folio}</b><small className="sub-cell">{item.customer?.name||'Cliente'} · {item.quote?.folio||'Sin cotización'}</small></td><td><span className={`status-chip ${item.correction?'status-overdue':item.sale_type==='cash'?'status-approved':'status-draft'}`}>{item.correction?'Corregida':item.sale_type==='cash'?'Contado':'Crédito'}</span></td><td>{item.installation?.project?.code||item.installation?.folio||'Orden pendiente'}</td><td>{item.installation?.lead_installer||'Cuadrilla pendiente'}<small className="sub-cell">{item.installation?.scheduled_at?new Date(item.installation.scheduled_at).toLocaleDateString('es-MX'):'Fecha pendiente'}</small></td><td>{item.materials.map(line=>`${line.item_name} × ${line.quantity}`).join(' · ')||'Sin materiales vinculados'}</td><td><b>{money(Number(item.total))}</b>{item.correction&&<small className="sub-cell">Ajuste · {money(Number(item.correction.amount))}</small>}</td><td>{item.sale_type==='credit'?`${item.installment_count||1} cuotas`:'Ingreso recibido'}</td><td>{canWrite&&item.can_reverse?<button className="row-action" onClick={()=>setSaleToReverse(item)}>Corregir</button>:item.correction?<span title={item.correction.reason}>Corregida</span>:'—'}</td></tr>)}</tbody></table></div>:<EmptyState title="Sin ventas registradas" body="Las propuestas aprobadas aparecen aquí para confirmar la operación y generar su orden de trabajo."/>}
    </section>}
    {createOpen&&<Modal title="Registrar venta" subtitle={`Paso ${wizardStep+1} de 4 · venta, contabilidad y orden de trabajo`} onClose={()=>setCreateOpen(false)} wide><div className="sale-wizard-progress">{[0,1,2,3].map(i=><span key={i} className={wizardStep>=i?'active':''}/>)}</div>
      {wizardStep===0&&<div className="form-grid"><label className="field span-two"><span>Cliente y cotización aprobada</span><select value={quoteId||selectedQuote?.id||''} onChange={e=>setQuoteId(e.target.value)} required><option value="">Selecciona cotización aceptada</option>{acceptedQuotes.map(q=><option key={q.id} value={q.id}>{q.customer?.name||'Cliente'} · {q.folio} · {q.panel_count} paneles</option>)}</select></label>{selectedQuote&&<div className="impact-note span-two"><b>{selectedQuote.customer?.name}</b><span>{selectedQuote.installation_city} · propuesta {selectedQuote.folio}</span></div>}{!acceptedQuotes.length&&<EmptyState title="No hay cotizaciones aprobadas" body="Marca una propuesta como aceptada y confirma sus precios para poder registrar la venta."/>}<div className="modal-actions span-two"><button className="button button-primary" disabled={!selectedQuote} onClick={()=>setWizardStep(1)}>Continuar</button></div></div>}
      {wizardStep===1&&<div className="sale-amount-slide"><span className="eyebrow">MONTO DE LA OPERACIÓN</span><h3>{selectedQuote?.customer?.name||'Cliente'}</h3><strong>{selectedQuote?money(Number(selectedQuote.total)):money(0)}</strong><p>Importe aprobado de la cotización {selectedQuote?.folio}. La venta conservará el monto original aprobado.</p><div className="modal-actions"><button className="button button-outline" onClick={()=>setWizardStep(0)}>Atrás</button><button className="button button-primary" onClick={()=>setWizardStep(2)}>Elegir cuenta</button></div></div>}
      {wizardStep===2&&<div><p className="muted-copy">Selecciona dónde se reflejará el cargo o saldo por cobrar.</p><div className="payment-method-grid">{([{id:'cash',icon:'💵',title:'Efectivo',detail:'Entrada a caja'},{id:'bank',icon:'🏦',title:'Bancos',detail:'Entrada a cuenta bancaria'},{id:'credit',icon:'👤',title:'Clientes por cobrar',detail:'Saldo y calendario de pagos'}] as const).map(x=><button type="button" key={x.id} className={`payment-method-tile ${paymentChoice===x.id?'selected':''}`} onClick={()=>{setPaymentChoice(x.id);setSaleType(x.id==='credit'?'credit':'cash');setAccountId('')}}><i>{x.icon}</i><b>{x.title}</b><small>{x.detail}</small></button>)}</div>{paymentChoice==='cash'||paymentChoice==='bank'?<div style={{marginTop:14}}><AccountPicker accounts={eligibleAccounts} value={accountId} onChange={setAccountId} accountType={paymentChoice==='cash'?'cash':'bank'} title="Cuenta que recibirá el pago"/>{!eligibleAccounts.length&&<small>Agrega una cuenta de tipo {paymentChoice==='cash'?'efectivo':'banco'} en Caja / bancos.</small>}</div>:null}{paymentChoice==='credit'&&<div className="impact-note" style={{marginTop:14}}><b>Se abrirá una cuenta por cobrar</b><span>La siguiente pantalla permitirá programar cuotas y su primer vencimiento.</span></div>}<div className="modal-actions"><button className="button button-outline" onClick={()=>setWizardStep(1)}>Atrás</button><button className="button button-primary" disabled={!paymentChoice||((paymentChoice==='cash'||paymentChoice==='bank')&&!accountId)} onClick={()=>setWizardStep(3)}>Continuar</button></div></div>}
      {wizardStep===3&&<form className="form-grid" onSubmit={submitSale}><input type="hidden" name="account_id" value={accountId}/>{saleType==='credit'&&<><Field label="Primer vencimiento" name="due_date" type="date" defaultValue={addCalendarDaysToIsoDate(cancunDate(),30)} required/><Field label="Número de cuotas" name="installment_count" type="number" min="1" max="60" defaultValue={1} required/><label className="field"><span>Frecuencia</span><select name="installment_frequency" defaultValue="monthly"><option value="weekly">Semanal</option><option value="biweekly">Quincenal</option><option value="monthly">Mensual</option></select></label></>}
      <label className="field span-two"><span>Cuadrilla instaladora</span><select name="assigned_installers" multiple required size={Math.min(5,Math.max(2,installers.length))}>{installers.map(x=><option key={x.email} value={x.email}>{x.name||x.email} · {x.email}</option>)}</select><small>La primera persona seleccionada será responsable de la orden.</small></label><Field label="Fecha de instalación" name="scheduled_at" type="datetime-local"/><div className="span-two purchase-lines"><div className="panel-head"><div><h3>Materiales requeridos</h3><p>Se validan contra inventario y quedan ligados a la orden.</p></div><button type="button" className="button button-outline" onClick={()=>setMaterials(rows=>[...rows,{item_id:'',quantity:'1'}])}>＋ Agregar</button></div>{materials.map((line,index)=><div className="purchase-line" key={index}><label className="field"><span>Material</span><select value={line.item_id} onChange={e=>setMaterials(rows=>rows.map((r,i)=>i===index?{...r,item_id:e.target.value}:r))} required><option value="">Selecciona material</option>{inventory.map(x=><option key={x.id} value={x.id}>{x.name} · {x.available_quantity??x.quantity} {x.unit}</option>)}</select></label><Field label="Cantidad" type="number" min="0.01" step="0.01" value={line.quantity} onChange={v=>setMaterials(rows=>rows.map((r,i)=>i===index?{...r,quantity:v}:r))} required/>{materials.length>1&&<button type="button" className="icon-button" onClick={()=>setMaterials(rows=>rows.filter((_,i)=>i!==index))}>×</button>}</div>)}</div><Field className="span-two" label="Notas para instalación" name="notes" placeholder="Alcance y observaciones"/><div className="impact-note span-two"><b>Impacto contable y operativo</b><span>{paymentChoice==='credit'?`Clientes por cobrar: ${money(Number(selectedQuote?.total||0))} en la cuenta del cliente.`:`${paymentChoice==='cash'?'Caja':'Bancos'}: ${money(Number(selectedQuote?.total||0))} en la cuenta seleccionada.`}</span><span>Se genera una orden de trabajo y se liga el costo de materiales al proyecto.</span></div><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setWizardStep(2)}>Atrás</button><button className="button button-primary" disabled={!installers.length||!inventory.length}>Confirmar venta y crear orden</button></div></form>}
    </Modal>}
    {saleToReverse&&<Modal title={`Corregir venta ${saleToReverse.folio}`} subtitle="La venta original se conserva; sus pólizas y caja se compensan." onClose={()=>setSaleToReverse(null)}><form className="form-grid" onSubmit={submitSaleCorrection}><p className="muted-copy span-two">{saleToReverse.customer?.name} · {money(Number(saleToReverse.total))}</p><label className="field span-two"><span>Motivo</span><textarea name="reason" required minLength={5} maxLength={120}/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setSaleToReverse(null)}>Cancelar</button><button className="button button-primary">Corregir venta</button></div></form></Modal>}
  </>;
}

function ReceivablesView({ items, customers, quotes, accounts, canWrite, token, onItems, onAccounts, announce, spatial = false }: { items: Receivable[]; customers: Customer[]; quotes: Quote[]; accounts: FinancialAccount[]; canWrite: boolean; token: string; onItems: (rows: Receivable[]) => void; onAccounts: (rows: FinancialAccount[]) => void; announce: (message: string, type?: Notice['type']) => void; spatial?: boolean }) {
  const today = cancunDate();
  const nextWeekDate = addCalendarDaysToIsoDate(today, 7);
  const [paymentReceivable, setPaymentReceivable] = useState<Receivable | null>(null);
  const [customerDetailsId, setCustomerDetailsId] = useState('');
  const [correctionPayment, setCorrectionPayment] = useState<{ receivable: Receivable; payment: NonNullable<Receivable['payments']>[number] } | null>(null);

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!paymentReceivable) return;
    const form = event.currentTarget; const data = new FormData(form);
    try {
      await request<Receivable>(`/receivables/${paymentReceivable.id}/payments`, token, { method: 'POST', body: JSON.stringify({ amount: Number(data.get('amount')), account_id: String(data.get('account_id')), paid_on: String(data.get('paid_on')), reference: String(data.get('reference') || '') }) });
      const [rows, accountRows] = await Promise.all([request<Receivable[]>('/receivables', token), request<FinancialAccount[]>('/accounts', token)]);
      onItems(rows); onAccounts(accountRows); setPaymentReceivable(null); announce('Cobranza guardada y entrada aplicada a caja o banco.');
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo aplicar el pago.', 'error'); }
  }

  async function submitPaymentCorrection(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!correctionPayment) return;
    const reason = String(new FormData(event.currentTarget).get('reason') || '').trim();
    try {
      await request<Receivable>(`/receivables/${correctionPayment.receivable.id}/payments/${correctionPayment.payment.id}/reverse`, token, { method: 'POST', body: JSON.stringify({ reason }) });
      const [rows, accountRows] = await Promise.all([request<Receivable[]>('/receivables', token), request<FinancialAccount[]>('/accounts', token)]);
      onItems(rows); onAccounts(accountRows); setCorrectionPayment(null);
      announce('Corrección registrada; el pago original se conserva en el historial y la cuenta por cobrar/caja se actualizaron.');
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo corregir el pago.', 'error'); }
  }

  function shareReminder(item: Receivable) {
    if (!item.customer?.phone) return;
    const digits = item.customer.phone.replace(/\D/g, '');
    const phone = digits.length === 10 ? `52${digits}` : digits;
    const dateLabel = new Date(`${item.due_date}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' });
    const overdueDays = item.due_date < today ? Math.floor((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${item.due_date}T00:00:00Z`)) / 86400000) : 0;
    const situation = item.due_date < today ? `está vencido desde el ${dateLabel} (${overdueDays} ${overdueDays === 1 ? 'día' : 'días'} de atraso)` : item.due_date === today ? 'vence el día de hoy' : item.due_date <= nextWeekDate ? `vence próximamente, el ${dateLabel}` : `tiene fecha de vencimiento el ${dateLabel}`;
    const method = item.payment_method ? ` Forma acordada: ${item.payment_method}.` : '';
    const message = `Hola ${item.customer.name}, te escribimos de Arco Energy para recordarte la cuota ${item.installment_number} por ${money(Number(item.balance))}, que ${situation}.${method} Si ya realizaste el pago, compártenos el comprobante. ¡Gracias!`;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(message)}`, '_blank', 'noopener,noreferrer');
  }

  return <>
    {spatial ? <SpatialReceivablesView items={items.map(item => ({ id:item.id, customerId:item.customer_id, customerName:item.customer?.name || customers.find(customer=>customer.id===item.customer_id)?.name || 'Cliente', dueDate:item.due_date.slice(0,10), amount:Number(item.amount), balance:Number(item.balance), installmentNumber:item.installment_number, status:item.status, paymentMethod:item.payment_method }))} customers={customers.map(customer=>({id:customer.id,name:customer.name,city:customer.city,phone:customer.phone}))} canWrite={canWrite} onMovements={setCustomerDetailsId} onDetails={setCustomerDetailsId} onRegisterPayment={(item:SpatialReceivableCard)=>{const original=items.find(row=>row.id===item.id);if(original)setPaymentReceivable(original);}} /> : <ReceivablesCalendar items={items} customers={customers} quotes={quotes} canWrite={canWrite} onPay={setPaymentReceivable} onReminder={shareReminder}/>}
    {customerDetailsId && <Modal title={`${items.find(item=>item.customer_id===customerDetailsId)?.customer?.name || customers.find(customer=>customer.id===customerDetailsId)?.name || 'Cliente'} · movimientos`} subtitle="Historial de cuotas, pagos recibidos y saldo abierto." onClose={()=>setCustomerDetailsId('')} wide><div className="receivable-ledger-list">{items.filter(item=>item.customer_id===customerDetailsId).sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.installment_number-b.installment_number).map(item=><article key={item.id}><header><b>Cuota {item.installment_number}</b><span>{item.status==='overdue'?'Vencida':item.status==='paid'?'Pagada':item.status==='partial'?'Abono parcial':'Pendiente'}</span></header><p>Vencimiento {new Date(`${item.due_date}T12:00:00`).toLocaleDateString('es-MX',{day:'numeric',month:'long',year:'numeric'})}</p><div><span>Importe <b>{money(Number(item.amount))}</b></span><span>Abonado <b>{money(Number(item.paid_amount))}</b></span><span>Saldo <b>{money(Number(item.balance))}</b></span></div>{item.payments?.length?item.payments.map(payment=><small key={payment.id}>Pago {new Date(`${payment.paid_on}T12:00:00`).toLocaleDateString('es-MX')} · {money(Number(payment.amount))} · {payment.account_name}{payment.is_reversal?' · Corrección':''}</small>):<small>Sin pagos registrados.</small>}</article>)}</div></Modal>}
    {paymentReceivable && <Modal title={`Registrar pago · ${paymentReceivable.customer?.name || 'Cliente'}`} subtitle={`Saldo pendiente: ${money(Number(paymentReceivable.balance))}`} onClose={() => setPaymentReceivable(null)}><form className="form-grid" onSubmit={submitPayment}><Field label="Importe recibido" name="amount" type="number" min="0.01" max={Number(paymentReceivable.balance)} step="0.01" required/><Field label="Fecha de pago" name="paid_on" type="date" defaultValue={today} required/><label className="field span-two"><span>Cuenta que recibió el pago</span><select name="account_id" required defaultValue=""><option value="">Selecciona caja o banco</option>{accounts.map(account=><option key={account.id} value={account.id}>{account.name} · {money(Number(account.current_balance))}</option>)}</select></label><div className="impact-note span-two" role="note"><b>Impacto al aplicar el pago</b><span>Caja/banco: aumenta el importe recibido en la cuenta seleccionada.</span><span>Cliente: el saldo por cobrar de {money(Number(paymentReceivable.balance))} baja por el mismo importe.</span><small>El pago queda ligado a la cuenta por cobrar y al movimiento de caja.</small></div><Field className="span-two" label="Referencia / comprobante (opcional)" name="reference" placeholder="Transferencia, recibo…"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={() => setPaymentReceivable(null)}>Cancelar</button><button className="button button-primary" disabled={!accounts.length}>Aplicar pago</button></div></form></Modal>}
    {correctionPayment && <Modal title="Corregir pago de cliente" subtitle={`${correctionPayment.receivable.customer?.name || 'Cliente'} · ${money(Number(correctionPayment.payment.amount))}`} onClose={() => setCorrectionPayment(null)}><form className="form-grid" onSubmit={submitPaymentCorrection}><p className="muted-copy span-two">Se agregarán movimientos enlazados para corregir caja y cuenta por cobrar. El pago original no se borra.</p><label className="field span-two"><span>Motivo de la corrección</span><textarea name="reason" minLength={5} maxLength={120} required placeholder="Explica qué dato o movimiento se corrige…"/></label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={() => setCorrectionPayment(null)}>Cancelar</button><button className="button button-primary">Registrar corrección</button></div></form></Modal>}
  </>;
}

function ReceivablesCalendar({ items, customers, quotes, canWrite, onPay, onReminder }: { items: Receivable[]; customers: Customer[]; quotes: Quote[]; canWrite: boolean; onPay: (item: Receivable) => void; onReminder: (item: Receivable) => void }) {
  const today=cancunDate();
  const [month, setMonth] = useState(cancunDate().slice(0,7));
  const [selected, setSelected] = useState('');
  const [customerId, setCustomerId] = useState('');
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year,monthNumber,0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year,monthNumber-1,1,12)).getUTCDay();
  const dayMap = new Map<string,Receivable[]>();
  items.filter(item=>Number(item.balance)>0).forEach(item=>dayMap.set(item.due_date,[...(dayMap.get(item.due_date)||[]),item]));
  const selectedRows = selected ? dayMap.get(selected)||[] : [];
  const pendingRows = items.filter(item=>Number(item.balance)>0);
  const cardRows = selected ? selectedRows : pendingRows;
  const customerGroups = new Map<string,Receivable[]>();
  cardRows.forEach(item=>customerGroups.set(item.customer_id,[...(customerGroups.get(item.customer_id)||[]),item]));
  const customerCards = Array.from(customerGroups.entries()).map(([customerId,rows])=>{
    const sorted=rows.slice().sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.installment_number-b.installment_number);
    const allOpen=items.filter(item=>item.customer_id===customerId&&Number(item.balance)>0);
    const monthPayment=allOpen.filter(row=>row.due_date.startsWith(today.slice(0,7))).reduce((sum,row)=>sum+Number(row.balance),0);
    return {customer:sorted[0]?.customer||customers.find(row=>row.id===customerId),rows:sorted,first:sorted[0],openBalance:allOpen.reduce((sum,row)=>sum+Number(row.balance),0),monthPayment};
  }).sort((a,b)=>a.first.due_date.localeCompare(b.first.due_date));
  const tomorrow=addCalendarDaysToIsoDate(today,1);
  const fortnightEnd=addCalendarDaysToIsoDate(today,15);
  const currentYear=Number(today.slice(0,4));
  const currentMonth=Number(today.slice(5,7));
  const monthEnd=`${today.slice(0,7)}-${String(new Date(Date.UTC(currentYear,currentMonth,0)).getUTCDate()).padStart(2,'0')}`;
  const currentFortnightEnd=fortnightEnd<monthEnd?fortnightEnd:monthEnd;
  const cardSections=[
    {key:'today',label:'Hoy',cards:customerCards.filter(card=>card.first.due_date===today)},
    {key:'tomorrow',label:'Mañana',cards:customerCards.filter(card=>card.first.due_date===tomorrow)},
    {key:'fortnight',label:'Esta quincena',cards:customerCards.filter(card=>card.first.due_date>tomorrow&&card.first.due_date<=currentFortnightEnd)},
    {key:'overdue',label:'Vencidos',cards:customerCards.filter(card=>card.first.due_date<today)},
    {key:'month',label:'Este mes',cards:customerCards.filter(card=>card.first.due_date>currentFortnightEnd&&card.first.due_date<=monthEnd)},
    {key:'later',label:'Después de este mes',cards:customerCards.filter(card=>card.first.due_date>monthEnd)},
  ].filter(section=>section.cards.length>0||['today','tomorrow','fortnight','month','overdue'].includes(section.key));
  const customerRows = customerId ? items.filter(item=>item.customer_id===customerId).sort((a,b)=>a.due_date.localeCompare(b.due_date)||a.installment_number-b.installment_number) : [];
  const customer = customerRows[0]?.customer;
  const customerEvents = customerRows.flatMap(item=>[
    {id:`due-${item.id}`,date:item.due_date,label:`Cuota ${item.installment_number} · ${item.status==='paid'?'Liquidada':'Por cobrar'}`,debit:Number(item.amount),credit:0},
    ...(item.payments||[]).map(payment=>({id:payment.id,date:payment.paid_on,label:`${payment.is_reversal?'Corrección de pago':'Pago recibido'} · ${payment.account_name}${payment.reference?` · ${payment.reference}`:''}`,debit:payment.is_reversal?Number(payment.amount):0,credit:payment.is_reversal?0:Number(payment.amount)})),
  ]).sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id));
  let customerRunningBalance=0;
  const customerLedger=customerEvents.map(event=>{customerRunningBalance+=event.debit-event.credit;return {...event,balance:customerRunningBalance};});
  function moveMonth(delta:number){const next=new Date(Date.UTC(year,monthNumber-1+delta,1,12));setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth()+1).padStart(2,'0')}`);setSelected('');}
  return <>
    <section className="receivables-customer-section"><div className="section-title"><div><span className="eyebrow">CARTERA POR COBRAR</span><h2>{selected?`Vencen el ${new Date(`${selected}T12:00:00`).toLocaleDateString('es-MX',{day:'numeric',month:'long'})}`:'Clientes con saldo pendiente'}</h2><p>{customerCards.length} clientes · {money(customerCards.reduce((sum,card)=>sum+card.openBalance,0))} por cobrar</p></div>{selected&&<button className="button button-outline" onClick={()=>setSelected('')}>Ver todos</button>}</div>{customerCards.length?<div className="receivables-groups">{cardSections.map(section=><section className={`receivables-group receivables-group-${section.key}`} key={section.key} aria-label={section.label}><h3>{section.label}</h3><div className="receivables-cards-scroll"><div className="receivables-customer-grid">{section.cards.map(({customer,first,openBalance,monthPayment})=>first&&<button type="button" className="receivable-customer-card" key={first.customer_id} disabled={!canWrite} onClick={()=>onPay(first)} aria-label={`Registrar pago de ${customer?.name||'cliente'}, ${money(monthPayment)} este mes, saldo pendiente ${money(openBalance)}`}><span className="receivable-card-date"><small>FECHA DE PAGO</small><b>{new Date(`${first.due_date}T12:00:00`).toLocaleDateString('es-MX',{weekday:'short',day:'numeric',month:'short',year:'numeric'})}</b></span><span className="receivable-card-name">{customer?.name||'Cliente'}</span><span className="receivable-card-amounts"><span><small>PAGA ESTE MES</small><b>{money(monthPayment)}</b></span><span><small>SALDO PENDIENTE</small><b>{money(openBalance)}</b></span></span></button>)}</div>{!section.cards.length&&<p className="receivables-group-empty">Sin pagos programados</p>}</div></section>)}</div>:<section className="surface-card receivables-empty"><EmptyState title={selected?'Sin cuotas para esta fecha':'No hay clientes con saldo pendiente'} body={selected?'Selecciona otro día o consulta todos los saldos abiertos.':'Las cuotas pendientes aparecerán aquí en tarjetas agrupadas por cliente.'}/></section>}</section>
    <section className="surface-card receivables-calendar-card"><div className="section-title"><div><span className="eyebrow">CALENDARIO DE COBRANZA</span><h2>Próximos pagos y saldos</h2></div><div className="receivables-calendar-controls"><button type="button" aria-label="Mes anterior" onClick={()=>moveMonth(-1)}>‹</button><b>{new Date(Date.UTC(year,monthNumber-1,15,12)).toLocaleDateString('es-MX',{month:'long',year:'numeric',timeZone:'UTC'})}</b><button type="button" aria-label="Mes siguiente" onClick={()=>moveMonth(1)}>›</button></div></div><div className="receivables-calendar-grid">{['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'].map(day=><b className="receivables-calendar-weekday" key={day}>{day}</b>)}{Array.from({length:firstWeekday},(_,index)=><span className="receivables-calendar-blank" key={`blank-${index}`}/>)}{Array.from({length:daysInMonth},(_,index)=>{const day=index+1;const iso=`${month}-${String(day).padStart(2,'0')}`;const rows=dayMap.get(iso)||[];const isToday=iso===today;const isTomorrow=iso===tomorrow;const isOverdue=iso<today&&rows.length>0;const previewNames=Array.from(new Set(rows.map(row=>row.customer?.name||customers.find(customerRow=>customerRow.id===row.customer_id)?.name||'Cliente')));return <button type="button" aria-current={isToday?'date':undefined} aria-label={`${day} ${new Date(`${iso}T12:00:00`).toLocaleDateString('es-MX',{month:'long'})}${isToday?' · Hoy':isTomorrow?' · Mañana':isOverdue?' · Vencido':''}${previewNames.length?` · ${previewNames.join(', ')}`:''}`} className={`receivables-calendar-day ${isToday?'today':''} ${isTomorrow?'tomorrow':''} ${isOverdue?'overdue':''} ${selected===iso?'selected':''} ${rows.length?'has-payments':''}`} key={iso} onClick={()=>setSelected(iso)}><span>{day}</span>{isToday&&<em className="receivables-calendar-today-label">Hoy</em>}{isTomorrow&&<em className="receivables-calendar-tomorrow-label">Mañana</em>}{isOverdue&&<em className="receivables-calendar-overdue-label">Vencido</em>}{rows.length>0&&<><small className="receivables-calendar-preview">{previewNames.slice(0,2).join(', ')}{previewNames.length>2?` +${previewNames.length-2} clientes`:''}</small><small className="receivables-calendar-amount">{money(rows.reduce((sum,row)=>sum+Number(row.balance),0))} · {rows.length} {rows.length===1?'cuota':'cuotas'}</small></>}</button>;})}</div></section>
    {customerId&&<div className="modal-scrim" onMouseDown={event=>{if(event.target===event.currentTarget)setCustomerId('');}}><section className="modal-card accounting-modal" role="dialog" aria-modal="true"><header className="modal-header"><div><span className="eyebrow">ESTADO DE CUENTA DEL CLIENTE</span><h2>{customer?.name||'Cliente'}</h2><p>Saldo pendiente · {money(customerRows.reduce((sum,row)=>sum+Number(row.balance),0))}</p></div><button className="drawer-close" onClick={()=>setCustomerId('')}>×</button></header><div className="data-table-wrap"><table className="data-table"><thead><tr><th>FECHA / CUOTA</th><th>MOVIMIENTO</th><th>CARGO</th><th>ABONO</th><th>SALDO</th></tr></thead><tbody>{customerLedger.map(row=><tr key={row.id}><td>{new Date(`${row.date}T12:00:00`).toLocaleDateString('es-MX')}</td><td>{row.label}</td><td>{money(row.debit)}</td><td>{money(row.credit)}</td><td>{money(row.balance)}</td></tr>)}</tbody></table>{!customerRows.length&&<p className="empty-inline">No hay movimientos registrados.</p>}</div></section></div>}
  </>;
}

function InventoryView({ items, movements, installations, installers, suppliers, canManage, canIssue, canReadCosts, token, onRefresh, onMovements, onInstallations, announce }: { items: InventoryItem[]; movements: InventoryMovement[]; installations: Installation[]; installers: Installer[]; suppliers: Supplier[]; canManage: boolean; canIssue: boolean; canReadCosts: boolean; token: string; onRefresh: () => Promise<void>; onMovements: (rows: InventoryMovement[]) => void; onInstallations: (rows: Installation[]) => void; announce: (message: string, type?: Notice['type']) => void }) {
  const lowStock = items.filter(item => item.minimum_quantity > 0 && (item.available_quantity ?? item.quantity) <= item.minimum_quantity);
  const [labelItem, setLabelItem] = useState<InventoryItem | null>(null);
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const labelCode = labelItem ? (labelItem.barcode || `AE-${labelItem.id}`) : '';
  const [movementItem, setMovementItem] = useState('');
  const [movementFrom, setMovementFrom] = useState('');
  const [movementTo, setMovementTo] = useState('');
  const [movementOffset, setMovementOffset] = useState(movements.length);
  const [hasMoreMovements, setHasMoreMovements] = useState(movements.length >= 500);
  const [loadingMovements, setLoadingMovements] = useState(false);
  const [exportingMovements, setExportingMovements] = useState(false);
  function movementQuery(offset: number) {
    const query = new URLSearchParams({ limit: '500', offset: String(offset) });
    if (movementItem) query.set('item_id', movementItem);
    if (movementFrom) query.set('from_date', movementFrom);
    if (movementTo) query.set('to_date', movementTo);
    return query;
  }
  async function filterMovements(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setLoadingMovements(true);
    try {
      const rows = await request<InventoryMovement[]>(`/inventory/movements?${movementQuery(0)}`, token);
      onMovements(rows); setMovementOffset(rows.length); setHasMoreMovements(rows.length === 500);
    }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo filtrar el kardex.', 'error'); }
    finally { setLoadingMovements(false); }
  }
  async function loadMoreMovements() {
    setLoadingMovements(true);
    try {
      const rows = await request<InventoryMovement[]>(`/inventory/movements?${movementQuery(movementOffset)}`, token);
      onMovements([...movements, ...rows]); setMovementOffset(current => current + rows.length); setHasMoreMovements(rows.length === 500);
    }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudieron cargar más movimientos.', 'error'); }
    finally { setLoadingMovements(false); }
  }
  async function refreshMovements() {
    setLoadingMovements(true);
    try {
      const rows = await request<InventoryMovement[]>(`/inventory/movements?${movementQuery(0)}`, token);
      onMovements(rows); setMovementOffset(rows.length); setHasMoreMovements(rows.length === 500);
    }
    catch(error) { announce(error instanceof Error ? error.message : 'No se pudo actualizar el kardex.', 'error'); }
    finally { setLoadingMovements(false); }
  }
  async function exportMovements() {
    setExportingMovements(true);
    try {
      const allRows: InventoryMovement[] = [];
      let offset = 0;
      while (true) {
        const page = await request<InventoryMovement[]>(`/inventory/movements?${movementQuery(offset)}`, token);
        allRows.push(...page);
        if (page.length < 500) break;
        offset += page.length;
      }
      if (!allRows.length) { announce('No hay movimientos para exportar.', 'info'); return; }
      const escapeCell = (value: string | number) => {
        let safe = String(value);
        if (typeof value === 'string' && /^[=+\-@\t\r]/.test(safe)) safe = `'${safe}`;
        return `"${safe.replace(/"/g, '""')}"`;
      };
      const headers = ['Fecha', 'Artículo', 'Movimiento', 'Cambio', 'Unidad', ...(canReadCosts ? ['Costo unitario'] : []), 'Referencia', 'Responsable'];
      const rows = allRows.map(row => [new Date(row.created_at).toLocaleString('es-MX'), row.item_name, row.movement_type, row.signed_quantity, row.unit, ...(canReadCosts ? [row.unit_cost ?? ''] : []), row.reason || '', row.created_by]);
      const csv = `\uFEFF${[headers, ...rows].map(row => row.map(escapeCell).join(';')).join('\r\n')}`;
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
      const link = document.createElement('a'); link.href = url; link.download = `kardex-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
      announce(`CSV listo: ${allRows.length} movimientos exportados.`);
    } catch(error) { announce(error instanceof Error ? error.message : 'No se pudo exportar el kardex.', 'error'); }
    finally { setExportingMovements(false); }
  }
  async function submit(event: FormEvent<HTMLFormElement>, path: string) {
    event.preventDefault(); const form=event.currentTarget; const data=new FormData(form);
    const payload=path.endsWith('/items') ? {name:String(data.get('name')),description:String(data.get('description')||''),category:String(data.get('category')||''),subcategory:String(data.get('subcategory')||''),brand:String(data.get('brand')||''),model:String(data.get('model')||''),supplier_id:String(data.get('supplier_id')||'')||null,barcode:String(data.get('barcode')||'')||null,unit:String(data.get('unit')),minimum_quantity:Number(data.get('minimum_quantity')||0),restock_responsible_email:String(data.get('restock_responsible_email')||''),initial_quantity:Number(data.get('initial_quantity')||0),unit_cost:Number(data.get('unit_cost')||0)} : {item_id:String(data.get('item_id')),quantity:Number(data.get('quantity')),unit_cost:Number(data.get('unit_cost')),reason:String(data.get('reason')||'entrada de almacén')};
    try { await request(path, token, {method:'POST',body:JSON.stringify(payload)}); await onRefresh(); const rows=await request<InventoryMovement[]>(`/inventory/movements?${movementQuery(0)}`,token); onMovements(rows); setMovementOffset(rows.length); setHasMoreMovements(rows.length===500); form.reset(); announce(path.endsWith('/items')?'Artículo creado.':'Entrada de almacén registrada.'); } catch(error) { announce(error instanceof Error?error.message:'No se pudo guardar.','error'); }
  }
  async function updateCatalogItem(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingItem) return;
    const data = new FormData(event.currentTarget);
    const payload = {
      name: String(data.get('name') || ''), description: String(data.get('description') || ''),
      category: String(data.get('category') || ''), subcategory: String(data.get('subcategory') || ''), brand: String(data.get('brand') || ''),
      model: String(data.get('model') || ''), supplier_id: String(data.get('supplier_id') || '') || null,
      barcode: String(data.get('barcode') || '') || null, unit: String(data.get('unit') || ''),
      minimum_quantity: Number(data.get('minimum_quantity') || 0), unit_cost: Number(data.get('unit_cost') || 0),
      restock_responsible_email: String(data.get('restock_responsible_email') || ''),
    };
    try {
      await request(`/inventory/items/${encodeURIComponent(editingItem.id)}`, token, { method: 'PUT', body: JSON.stringify(payload) });
      await onRefresh();
      setEditingItem(null);
      announce('Ficha del material actualizada. Las existencias se mantienen sin cambios.');
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo actualizar el material.', 'error'); }
  }
  async function reverseReceipt(row: InventoryMovement) {
    const reason = window.prompt(`Motivo para corregir la entrada de ${row.quantity} ${row.unit} de ${row.item_name}:`);
    if (!reason?.trim()) return;
    try {
      await request(`/inventory/movements/${encodeURIComponent(row.id)}/reverse`, token, { method: 'POST', body: JSON.stringify({ reason }) });
      await onRefresh();
      await refreshMovements();
      announce('Corrección append-only registrada y enlazada al movimiento original.');
    } catch (error) { announce(error instanceof Error ? error.message : 'No se pudo corregir la entrada.', 'error'); }
  }
  async function reloadAfterIssue() {
    await onRefresh();
    const [movementRows, orderRows] = await Promise.all([
      request<InventoryMovement[]>(`/inventory/movements?${movementQuery(0)}`, token),
      request<Installation[]>('/installations', token),
    ]);
    onMovements(movementRows); onInstallations(orderRows);
  }
  return <>{canIssue&&<InventoryIssueIntake installations={installations} movements={movements} token={token} onSaved={reloadAfterIssue} announce={announce}/>}<div className="dashboard-grid"><section className="surface-card table-surface"><div className="table-toolbar"><div><span className="eyebrow">ALMACÉN</span><h2>{items.length} artículos</h2></div><span className={`status-chip ${lowStock.length ? 'status-overdue' : 'status-approved'}`}>{lowStock.length ? `${lowStock.length} por reabastecer` : 'Existencias al día'}</span></div>{lowStock.length>0&&<div className="notice warning"><b>Stock bajo</b><span>{lowStock.map(item=>`${item.name}: ${item.available_quantity ?? item.quantity} disponibles ${item.unit} (mínimo ${item.minimum_quantity})`).join(' · ')}</span></div>}{canManage&&<div className="dashboard-grid"><form className="team-form" onSubmit={event=>void submit(event,'/inventory/items')}><h3>Nuevo artículo</h3><Field label="Nombre del material" name="name" required placeholder="Ej. Panel fotovoltaico"/><label className="field"><span>Descripción</span><textarea name="description" maxLength={1000} placeholder="Características y especificaciones"/></label><Field label="Categoría" name="category" placeholder="Módulos, estructura, inversores"/><Field label="Subcategoría" name="subcategory" placeholder="Paneles, protecciones, fijaciones"/><Field label="Marca" name="brand" placeholder="Fabricante"/><Field label="Modelo" name="model" placeholder="Clave de modelo"/><label className="field"><span>Proveedor habitual</span><select name="supplier_id"><option value="">Sin proveedor asignado</option>{suppliers.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><Field label="Código QR / barras" name="barcode" maxLength={120} placeholder="Escanea o captura el código"/><Field label="Unidad" name="unit" required defaultValue="pieza" placeholder="pieza, metro, par"/><Field label="Existencia inicial" name="initial_quantity" type="number" min="0" step="0.01" defaultValue={0}/><Field label="Mínimo de alerta" name="minimum_quantity" type="number" min="0" step="0.01" defaultValue={0}/><label className="field"><span>Responsable de reposición</span><select name="restock_responsible_email" defaultValue=""><option value="">Sin asignar</option>{installers.map(person=><option key={person.email} value={person.email}>{person.name} · {person.email}</option>)}</select><small>Recibirá un aviso push al bajar del mínimo, si activó notificaciones en la PWA.</small></label><Field label="Costo unitario (MXN)" name="unit_cost" type="number" min="0" step="0.01" defaultValue={0}/><button className="button button-primary">Agregar artículo</button></form><form className="team-form" onSubmit={event=>void submit(event,'/inventory/receive')}><h3>Entrada de almacén</h3><label className="field"><span>Artículo</span><select name="item_id" required><option value="">Selecciona material</option>{items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><Field label="Cantidad recibida" name="quantity" type="number" min="0.01" step="0.01" required/><Field label="Costo unitario (MXN)" name="unit_cost" type="number" min="0" step="0.01" required/><Field label="Referencia" name="reason" placeholder="Factura, proveedor o nota"/><button className="button button-primary">Registrar entrada</button></form></div>}<div className="data-table-wrap"><table className="data-table"><thead><tr><th>ARTÍCULO</th><th>EXISTENCIA</th><th>MÍNIMO</th>{canReadCosts&&<th>COSTO UNITARIO</th>}</tr></thead><tbody>{items.map(item=><tr key={item.id}><td>{item.name}<small className="sub-cell">{[item.category,item.subcategory,item.brand,item.model].filter(Boolean).join(" · ") || item.description || item.unit}</small>{item.supplier_id&&<small className="sub-cell">Proveedor: {suppliers.find(supplier=>supplier.id===item.supplier_id)?.name||"sin nombre"}</small>}{item.barcode&&<small className="sub-cell">Código: {item.barcode}</small>}{item.restock_responsible_email&&<small className="sub-cell">Reabasto: {item.restock_responsible_email}</small>}{canManage&&<div className="inventory-item-actions"><button type="button" className="text-action inventory-label-action" onClick={()=>setEditingItem(item)}>Editar ficha</button><button type="button" className="text-action inventory-label-action" onClick={()=>setLabelItem(item)}>Imprimir QR</button></div>}</td><td>{item.available_quantity ?? item.quantity} {item.unit}<small className="sub-cell">{item.reserved_quantity ? `${item.reserved_quantity} asignados a órdenes` : `${item.quantity} físicos`}</small></td><td>{item.minimum_quantity}</td>{canReadCosts&&<td>{money(item.unit_cost)}</td>}</tr>)}</tbody></table>{!items.length&&<EmptyState title="Almacén sin artículos" body="Crea el catálogo de materiales reales para empezar a registrar existencias."/>}</div></section><section className="surface-card table-surface"><div className="table-toolbar"><div><span className="eyebrow">KARDEX · {movements.length} MOVIMIENTOS CARGADOS</span><h2>Historial de almacén</h2></div><div className="heading-actions"><button className="button button-outline" disabled={loadingMovements} onClick={()=>void refreshMovements()}>{loadingMovements?'Actualizando…':'Actualizar'}</button><button className="button button-outline" disabled={exportingMovements} onClick={()=>void exportMovements()}>{exportingMovements?'Exportando todo…':'Descargar CSV completo'}</button></div></div><form className="kardex-filter" onSubmit={event=>void filterMovements(event)}><label>Artículo<select value={movementItem} onChange={event=>setMovementItem(event.target.value)}><option value="">Todos los artículos</option>{items.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Desde<input type="date" value={movementFrom} onChange={event=>setMovementFrom(event.target.value)}/></label><label>Hasta<input type="date" value={movementTo} onChange={event=>setMovementTo(event.target.value)}/></label><button className="button button-outline" disabled={loadingMovements}>{loadingMovements?'Consultando…':'Filtrar'}</button></form><div className="data-table-wrap"><table className="data-table"><thead><tr><th>FECHA</th><th>ARTÍCULO</th><th>MOVIMIENTO</th><th>CAMBIO</th>{canReadCosts&&<th>COSTO UNITARIO</th>}<th>REFERENCIA</th></tr></thead><tbody>{movements.map(row=><tr key={row.id}><td>{new Date(row.created_at).toLocaleString('es-MX')}</td><td>{row.item_name}<small className="sub-cell">{row.created_by}</small></td><td>{row.movement_type==='out'?'Salida':row.movement_type==='consumption'?'Consumo confirmado':row.movement_type==='consumption_return'?'Consumo corregido':row.movement_type==='waste'?'Merma':row.movement_type==='return'?'Devolución':row.movement_type==='damage'?'Merma por daño':row.movement_type==='receipt_reversal'?'Reversa de entrada':row.movement_type==='purchase_reversal'?'Reversa de compra':'Entrada'}</td><td>{row.signed_quantity>0?'+':''}{row.signed_quantity} {row.unit}</td>{canReadCosts&&<td>{row.unit_cost===null||row.unit_cost===undefined?'Sin dato':money(row.unit_cost)}</td>}<td>{row.reason||'—'}{row.related_movement_id&&<small className="sub-cell">Relacionado con {row.related_movement_id.slice(0,8)}</small>}{canManage&&row.correction_note&&<small className="sub-cell">{row.correction_note}</small>}{canManage&&row.can_reverse&&<button type="button" className="text-action inventory-label-action" onClick={()=>void reverseReceipt(row)}>Corregir entrada</button>}</td></tr>)}</tbody></table>{!movements.length&&<EmptyState title="Sin movimientos registrados" body="Las entradas y consumos aparecerán aquí con fecha, responsable y referencia."/>}</div>{hasMoreMovements&&<div className="table-pagination"><span>Mostrando {movements.length} movimientos; hay más por cargar.</span><button className="button button-outline" onClick={()=>void loadMoreMovements()} disabled={loadingMovements}>{loadingMovements?'Cargando…':'Cargar siguientes 500'}</button></div>}</section></div>{editingItem&&<Modal title="Editar material" subtitle="Corrige la ficha del catálogo; el saldo físico solo cambia mediante movimientos de almacén." onClose={()=>setEditingItem(null)} wide><form className="form-grid" onSubmit={event=>void updateCatalogItem(event)}><Field label="Nombre del material" name="name" required defaultValue={editingItem.name}/><Field label="Unidad" name="unit" required defaultValue={editingItem.unit}/><label className="field span-two"><span>Descripción</span><textarea name="description" maxLength={1000} defaultValue={editingItem.description||""}/></label><Field label="Categoría" name="category" defaultValue={editingItem.category||""}/><Field label="Subcategoría" name="subcategory" defaultValue={editingItem.subcategory||""}/><Field label="Marca" name="brand" defaultValue={editingItem.brand||""}/><Field label="Modelo" name="model" defaultValue={editingItem.model||""}/><label className="field"><span>Proveedor habitual</span><select name="supplier_id" defaultValue={editingItem.supplier_id||""}><option value="">Sin proveedor asignado</option>{suppliers.filter(item=>item.active).map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><Field label="Código QR / barras" name="barcode" maxLength={120} defaultValue={editingItem.barcode||""}/><Field label="Mínimo de alerta" name="minimum_quantity" type="number" min="0" step="0.01" defaultValue={editingItem.minimum_quantity}/><label className="field"><span>Responsable de reposición</span><select name="restock_responsible_email" defaultValue={editingItem.restock_responsible_email||""}><option value="">Sin asignar</option>{installers.map(person=><option key={person.email} value={person.email}>{person.name} · {person.email}</option>)}</select><small>Recibirá un aviso push al bajar del mínimo, si activó notificaciones en la PWA.</small></label><Field label="Costo unitario (MXN)" name="unit_cost" type="number" min="0" step="0.01" defaultValue={editingItem.unit_cost}/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setEditingItem(null)}>Cancelar</button><button className="button button-primary">Guardar cambios</button></div></form></Modal>}{labelItem&&<div className="inventory-label-overlay"><section className="inventory-label-card"><button className="inventory-label-close" onClick={()=>setLabelItem(null)} aria-label="Cerrar etiqueta">×</button><QRCodeSVG value={labelCode} size={220} level="M" includeMargin/><h2>{labelItem.name}</h2><p>{labelItem.category||labelItem.brand||"Artículo de ArcoEnergy"}</p><code>{labelCode}</code><div className="inventory-label-actions"><button className="button button-outline" onClick={()=>window.print()}>Imprimir etiqueta</button><button className="button button-primary" onClick={()=>setLabelItem(null)}>Cerrar</button></div></section></div>}</>;
}

function ProfitabilityView({ token, installations, projects, canManageAdjustments }: { token: string; installations:Installation[]; projects:Project[]; canManageAdjustments:boolean }) {
  const now = new Date();
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`);
  const [projectId, setProjectId] = useState('');
  const [report, setReport] = useState<ProfitabilityReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [refreshKey, setRefreshKey] = useState(0);
  const [adjustments, setAdjustments] = useState<ProfitabilityAdjustment[]>([]);
  const [adjustmentMessage, setAdjustmentMessage] = useState('');

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true); setError('');
    const query = new URLSearchParams({ month });
    if (projectId) query.set('project_id', projectId);
    request<ProfitabilityReport>(`/reports/profitability?${query}`, token)
      .then(result => { if (active) setReport(result); })
      .catch(reason => { if (active) setError(reason instanceof Error ? reason.message : 'No se pudo cargar el reporte.'); })
      .finally(() => { if (active) setLoading(false); });
    request<ProfitabilityAdjustment[]>(`/profitability-adjustments?${query}`, token)
      .then(result => { if (active) setAdjustments(result); })
      .catch(reason => { if (active) setAdjustmentMessage(reason instanceof Error ? reason.message : 'No se cargaron las devoluciones y bonificaciones.'); });
    return () => { active = false; };
  }, [token, month, projectId, refreshKey]);

  return <div className="dashboard-grid">
    <section className="surface-card table-surface">
      <div className="table-toolbar"><div><span className="eyebrow">RESULTADO OPERATIVO PRELIMINAR</span><h2>Por proyecto y mes</h2></div><button className="button button-outline" onClick={() => setRefreshKey(value => value + 1)} disabled={loading}>{loading ? 'Actualizando…' : 'Actualizar'}</button></div>
      <form className="kardex-filter" onSubmit={event => { event.preventDefault(); setRefreshKey(value => value + 1); }}><label>Periodo<input type="month" value={month} onChange={event => setMonth(event.target.value)} required/></label><label>Proyecto<select aria-label="Filtrar resultado por proyecto" value={projectId} onChange={event => setProjectId(event.target.value)}><option value="">Todos los proyectos</option>{projects.map(project=><option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}</select></label><button className="button button-primary" disabled={loading}>Consultar</button></form>
      {error && <p role="alert" className="error-message">{error}</p>}
      {report && <>
        <div className="notice warning"><b>Reporte preliminar</b><span>Ventas − costo de material consumido − gastos + devoluciones y bonificaciones capturadas. Los ajustes se conservan en una bitácora separada y no generan por sí solos movimientos de caja ni modifican ventas; no es un estado contable formal.</span></div>
        <p className="muted-copy">{report.basis} · {report.totals.missing_cost_movements ? `${report.totals.missing_cost_movements} consumos sin costo unitario` : 'Todos los consumos del periodo tienen costo unitario registrado.'}</p>
        <section className="stats"><article><small>VENTAS REGISTRADAS</small><strong>{money(report.totals.sales)}</strong><span>Fecha de registro de venta</span></article><article><small>COSTO DE MATERIAL CONSUMIDO</small><strong>{report.totals.materials_cost === null ? 'Sin costo completo' : money(report.totals.materials_cost)}</strong><span>Por fecha de confirmación</span></article><article><small>GASTOS CAPTURADOS</small><strong>{money(report.totals.expenses)}</strong><span>Fijos {money(report.totals.expenses_by_type.fixed)} · variables {money(report.totals.expenses_by_type.variable)} · fecha capturada</span></article><article><small>DEVOLUCIONES Y BONIFICACIONES (+)</small><strong>{money(report.totals.returns_and_bonifications)}</strong><span>Devoluciones {money(report.totals.adjustments_by_type.return)} · bonificaciones {money(report.totals.adjustments_by_type.bonification)}</span></article><article><small>RESULTADO PRELIMINAR</small><strong>{report.totals.preliminary_result === null ? 'Incompleto' : money(report.totals.preliminary_result)}</strong><span>Incluye ajustes registrados</span></article></section>
        <div className="data-table-wrap"><table className="data-table"><thead><tr><th>PROYECTO / ORDEN</th><th>CIUDAD</th><th>VENTAS</th><th>COSTO MATERIAL</th><th>GASTOS</th><th>DEV. / BONIF. (+)</th><th>RESULTADO PRELIMINAR</th></tr></thead><tbody>{report.rows.map(row => <tr key={row.project_id || row.installation_id || 'unassigned'}><td>{row.project}<small className="sub-cell">{row.project_code ? `${row.project_code} · ` : ''}{row.folio || 'Sin orden de trabajo'}</small></td><td>{row.city || '—'}</td><td>{money(row.sales)}</td><td>{row.materials_cost === null ? 'Costo pendiente' : money(row.materials_cost)}{row.missing_cost_movements > 0 && <small className="sub-cell">{row.missing_cost_movements} movimientos sin costo</small>}</td><td>{money(row.expenses)}<small className="sub-cell">Fijos {money(row.expenses_by_type.fixed)} · variables {money(row.expenses_by_type.variable)}{row.expenses_by_type.unclassified ? ` · sin clasificar ${money(row.expenses_by_type.unclassified)}` : ''}</small><small className="sub-cell">{Object.entries(row.expenses_by_category).map(([category, amount]) => `${category}: ${money(amount)}`).join(' · ')}</small></td><td>{money(row.returns_and_bonifications)}</td><td><b>{row.preliminary_result === null ? 'Incompleto' : money(row.preliminary_result)}</b></td></tr>)}</tbody></table>{report.rows.length === 0 && <EmptyState title="Sin movimientos en el periodo" body="El reporte aparecerá cuando haya ventas, consumo de materiales o gastos reales en el mes seleccionado."/>}</div>
        <section className="panel"><div className="panel-head"><div><h2>Devoluciones y bonificaciones</h2><p>Registro independiente para el resultado preliminar. No afecta caja ni cambia las ventas.</p></div></div>
          {canManageAdjustments && <form className="form-grid" onSubmit={async event => { event.preventDefault(); const form = new FormData(event.currentTarget); try { await request('/profitability-adjustments', token, {method:'POST', body:JSON.stringify({installation_id:String(form.get('installation_id')||'')||null, adjustment_type:String(form.get('adjustment_type')), description:String(form.get('description')), amount:Number(form.get('amount')), occurred_on:String(form.get('occurred_on'))})}); event.currentTarget.reset(); setRefreshKey(value=>value+1); setAdjustmentMessage('Ajuste registrado en la bitácora.'); } catch(reason) { setAdjustmentMessage(reason instanceof Error ? reason.message : 'No se pudo registrar el ajuste.'); } }}><label className="field"><span>Tipo</span><select name="adjustment_type"><option value="return">Devolución</option><option value="bonification">Bonificación</option></select></label><label className="field"><span>Proyecto / orden (opcional)</span><select name="installation_id"><option value="">Sin proyecto</option>{installations.map(item=><option key={item.id} value={item.id}>{item.folio || 'Orden'} · {item.customer?.name || 'Cliente'}</option>)}</select></label><label className="field"><span>Descripción</span><input name="description" minLength={3} maxLength={240} required /></label><label className="field"><span>Importe MXN</span><input name="amount" type="number" min="0.01" step="0.01" required /></label><label className="field"><span>Fecha</span><input name="occurred_on" type="date" defaultValue={cancunDate()} required /></label><div className="modal-actions"><button className="button button-primary">Registrar ajuste</button></div></form>}
          {adjustmentMessage && <p role="status">{adjustmentMessage}</p>}{adjustments.map(item=><div className="follow-row" key={item.id}><div className="follow-info"><b>{item.adjustment_type==='return'?'Devolución':'Bonificación'} · {item.project}</b><small>{item.folio || item.occurred_on} · {item.description}</small></div><strong>{money(item.amount)}</strong>{canManageAdjustments && item.can_reverse && <button className="row-action" onClick={async()=>{const reason=window.prompt('Motivo de la corrección (mínimo 5 caracteres):');if(!reason)return;try{await request(`/profitability-adjustments/${item.id}/reverse`,token,{method:'POST',body:JSON.stringify({reason})});setRefreshKey(value=>value+1);setAdjustmentMessage('Corrección registrada como un nuevo movimiento.')}catch(error){setAdjustmentMessage(error instanceof Error?error.message:'No se pudo corregir el ajuste.')}}}>Corregir</button>}</div>)}{adjustments.length===0&&<p className="muted-copy">Sin ajustes en este periodo.</p>}
        </section>
      </>}
    </section>
  </div>;
}

function DriveFilesView({ token }: { token: string }) {
  const [drive, setDrive] = useState<{ connected: boolean; status: string; folder_name?: string; business_snapshot_available?: boolean; business_snapshot_schedule?: { enabled: boolean; interval_hours: number; status: string; last_attempt_at?: string | null; last_success_at?: string | null; next_due_at?: string | null; last_filename?: string | null; last_error_code?: string | null } } | null>(null);
  const [files, setFiles] = useState<AdminFile[]>([]);
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [savedFile, setSavedFile] = useState<{ filename: string; record_count: number; bytes: number } | null>(null);
  const [preview, setPreview] = useState<AdminFile|null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [previewHtml, setPreviewHtml] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [result, rows] = await Promise.all([
        request<{ google_drive: typeof drive }>('/integrations', token),
        request<AdminFile[]>('/admin-files', token),
      ]);
      setDrive(result.google_drive);
      setFiles(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo consultar Drive / Files.');
    } finally { setLoading(false); }
  }, [token]);
  useEffect(() => { void load(); }, [load]);

  async function uploadFiles(event: ChangeEvent<HTMLInputElement>) {
    const selected = Array.from(event.target.files || []); event.target.value = '';
    if (!selected.length) return;
    setUploading(true); setError('');
    try {
      for (const file of selected) {
        if (!/\.(pdf|docx)$/i.test(file.name)) throw new Error(`${file.name}: solo se aceptan PDF o DOCX.`);
        if (file.size > 20 * 1024 * 1024) throw new Error(`${file.name}: supera el límite de 20 MB.`);
        const response = await fetch(`${apiBase}/admin-files`, { method: 'PUT', headers: { Authorization: `Bearer ${token}`, 'X-File-Name': encodeURIComponent(file.name), 'X-Content-Type': file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') }, body: file });
        if (!response.ok) { const body = await response.json().catch(()=>({})); throw new Error(body.detail || `No se pudo cargar ${file.name}.`); }
      }
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudieron cargar los archivos.'); }
    finally { setUploading(false); }
  }

  async function openFile(file: AdminFile) {
    setPreview(file); setPreviewUrl(''); setPreviewHtml(''); setPreviewBusy(true); setError('');
    try {
      const response = await fetch(`${apiBase}/admin-files/${file.id}/content`, { headers: { Authorization: `Bearer ${token}` } });
      if (!response.ok) { const body = await response.json().catch(()=>({})); throw new Error(body.detail || 'No se pudo abrir el archivo.'); }
      const blob = await response.blob();
      if (file.content_type === 'application/pdf') setPreviewUrl(URL.createObjectURL(blob));
      else {
        const { default: mammoth } = await import('mammoth');
        const converted = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
        setPreviewHtml(DOMPurify.sanitize(converted.value, { USE_PROFILES: { html: true } }));
      }
    } catch (err) { setError(err instanceof Error ? err.message : 'No se pudo abrir el archivo.'); setPreview(null); }
    finally { setPreviewBusy(false); }
  }

  function closePreview() { if (previewUrl) URL.revokeObjectURL(previewUrl); setPreviewUrl(''); setPreviewHtml(''); setPreview(null); }

  async function exportData() {
    setExporting(true);
    setError('');
    setSavedFile(null);
    try {
      const result = await request<{ saved: boolean; filename: string; record_count: number; bytes: number }>(
        '/integrations/google-drive/business-snapshot', token, { method: 'POST' },
      );
      setSavedFile(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el archivo en Drive.');
    } finally { setExporting(false); }
  }

  const connected = Boolean(drive?.connected);
  const connectionLabel = loading ? 'Consultando conexión…' : connected
    ? `Conectado${drive?.folder_name ? ` · ${drive.folder_name}` : ''}`
    : drive?.status === 'folder_not_configured' ? 'Pendiente: falta configurar la carpeta privada'
      : drive?.status === 'credentials_not_configured' ? 'Pendiente: faltan credenciales de servicio'
        : 'Sin conexión · revisa carpeta y permisos de Drive';

  return <div className="drive-files-layout">
    <div className="dashboard-grid">
      <section className="surface-card table-surface">
        <div className="section-title"><div><span className="eyebrow">ALMACENAMIENTO PRIVADO</span><h2>Google Drive</h2></div><div className="drive-actions"><span className={`status-chip ${connected ? 'status-approved' : 'status-overdue'}`}>{connected ? 'Conectado' : 'Pendiente'}</span><button className="button button-outline" onClick={() => void load()} disabled={loading}>{loading ? 'Consultando…' : 'Actualizar'}</button></div></div>
        <p className="muted-copy">{connectionLabel}</p>
        <div className="integration-data-list"><p><b>Respaldo automático:</b> {drive?.business_snapshot_schedule?.enabled ? `cada ${drive.business_snapshot_schedule.interval_hours} h. ` : 'Pendiente de configurar Drive. '}{drive?.business_snapshot_schedule?.last_success_at ? `Último respaldo correcto: ${new Date(drive.business_snapshot_schedule.last_success_at).toLocaleString('es-MX')}.` : 'Aún no hay un respaldo automático confirmado.'}{drive?.business_snapshot_schedule?.status === 'failed' && ' El último intento falló; el sistema reintentará automáticamente.'}</p><p><b>Exportación manual:</b> JSON descargable, máximo 64 MB; se genera al solicitarla y se guarda en la carpeta privada configurada.</p><p><b>Historial incluido:</b> clientes, cotizaciones, proyectos, órdenes, inventario, movimientos, compras, pagos, cuentas, gastos, ajustes, history cards y perfiles/roles del equipo.</p><p><b>Datos excluidos:</b> hashes de contraseña, tokens de sesión, credenciales y metadatos de integración, claves/endpoints push y recibos técnicos de sincronización offline.</p></div>
        <div className="notice warning"><b>Datos sensibles</b><span>La exportación contiene información de contacto y financiera. Mantén la carpeta de Drive compartida solo con personal autorizado.</span></div>
        {savedFile && <p className="notice success" role="status">Archivo guardado en Drive: <b>{savedFile.filename}</b> · {savedFile.record_count.toLocaleString('es-MX')} registros · {(savedFile.bytes / 1024 / 1024).toFixed(2)} MB.</p>}
        {error && <p className="error-message" role="alert">{error}</p>}
        <button className="button button-primary" onClick={() => void exportData()} disabled={!connected || exporting || loading}>{exporting ? 'Exportando datos…' : 'Guardar exportación en Drive'}</button>
        {!connected && <small className="muted-copy">Configura la carpeta privada y la cuenta de servicio desde Factory para habilitar la exportación.</small>}
      </section>
      <section className="surface-card table-surface drive-contact-note">
        <span className="eyebrow">CANALES DE CONTACTO</span><h2>WhatsApp</h2><p className="muted-copy">Disponible como click-to-chat. El equipo abre la conversación y adjunta los documentos; el sistema no envía mensajes automáticamente.</p>
        <hr/><span className="eyebrow">DOCUMENTACIÓN</span><h2>Contratos y firma electrónica</h2><p className="muted-copy">Pendiente de plantillas legales aprobadas, política de privacidad y selección de proveedor para firma y verificación.</p>
      </section>
    </div>
    <section className="surface-card table-surface drive-file-library"><div className="table-toolbar"><div><span className="eyebrow">BIBLIOTECA PRIVADA</span><h2>{files.length} archivos</h2><p className="muted-copy">PDF y Word guardados en Drive privado; visibles para administración.</p></div><label className={`button button-primary drive-upload ${!connected||uploading?'disabled':''}`}>{uploading?'Subiendo…':'＋ Agregar archivos'}<input type="file" accept="application/pdf,.docx" multiple disabled={!connected||uploading} onChange={event=>void uploadFiles(event)}/></label></div>{error&&<p className="error-message" role="alert">{error}</p>}<div className="drive-file-grid">{files.map(file=><button type="button" className="drive-file-card" key={file.id} onClick={()=>void openFile(file)}><span className={`drive-file-icon ${file.content_type==='application/pdf'?'pdf':'docx'}`}>{file.content_type==='application/pdf'?'PDF':'DOC'}</span><span className="drive-file-copy"><b>{file.filename}</b><small>{(file.byte_size/1024/1024).toFixed(2)} MB · {new Date(file.created_at).toLocaleDateString('es-MX')}</small></span><i>↗</i></button>)}{!files.length&&!loading&&<div className="drive-file-empty">{connected?<><b>Biblioteca lista para archivos</b><span>Agrega documentos PDF o Word desde aquí.</span></>:<><b>Drive requiere configuración</b><span>Conecta la carpeta privada para cargar y abrir documentos.</span></>}</div>}</div></section>
    {preview&&<div className="modal-scrim drive-preview-scrim" onMouseDown={event=>{if(event.target===event.currentTarget)closePreview();}}><section className="modal-card modal-wide drive-preview-modal" role="dialog" aria-modal="true"><header className="modal-header"><div><span className="eyebrow">VISTA PREVIA PRIVADA</span><h2>{preview.filename}</h2><p>Documento recuperado de Google Drive con tu sesión autorizada.</p></div><button className="drawer-close" onClick={closePreview} aria-label="Cerrar vista previa">×</button></header>{previewBusy?<div className="drive-preview-loading">Preparando vista previa…</div>:preview.content_type==='application/pdf'?<iframe className="drive-preview-pdf" src={previewUrl} title={`Vista previa de ${preview.filename}`}/>:<article className="drive-preview-docx" dangerouslySetInnerHTML={{__html:previewHtml}}/>}</section></div>}
  </div>;
}

function HistoryCardsView({ token, announce }: { token: string; announce: (message: string, type?: Notice['type']) => void }) {
  const [cards, setCards] = useState<Array<{ id:string; story_id:string; version:number; iteration:string; stakeholder:string; requested_by:string; source_literal:string; source_type:string; source_reference:string; source_artifact:{artifacts:Array<{artifact_type:string;reference:string;channel:string;location:string;sha256?:string|null}>}; source_language:string; source_attribution:string; source_occurred_at?:string|null; source_confidence:string; source_links:Array<{artifact_index:number;relation:string;location:string}>; normalized_story:string; acceptance_criteria:string[]; unresolved_questions:string[]; linked_cards:string[]; created_at:string }>>([]);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const load = async () => { try { setCards(await request<Array<{ id:string; story_id:string; version:number; iteration:string; stakeholder:string; requested_by:string; source_literal:string; source_type:string; source_reference:string; source_artifact:{artifacts:Array<{artifact_type:string;reference:string;channel:string;location:string;sha256?:string|null}>}; source_language:string; source_attribution:string; source_occurred_at?:string|null; source_confidence:string; source_links:Array<{artifact_index:number;relation:string;location:string}>; normalized_story:string; acceptance_criteria:string[]; unresolved_questions:string[]; linked_cards:string[]; created_at:string }>>('/history-cards', token)); setError(''); } catch(e) { setError(e instanceof Error?e.message:'No se pudieron cargar las tarjetas.'); } };
  useEffect(() => { void load(); }, [token]);
  const searchTerm = historySearch.trim().toLocaleLowerCase('es-MX');
  const visibleCards = cards.filter(card => !searchTerm || [card.story_id, card.iteration, card.stakeholder, card.requested_by, card.source_literal, card.normalized_story, ...(card.linked_cards || [])].join(' ').toLocaleLowerCase('es-MX').includes(searchTerm));
  async function append(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form=event.currentTarget; const fields=new FormData(form); const id=String(fields.get('story_id')).trim(); const versions=cards.filter(card=>card.story_id===id).map(card=>card.version); const payload={story_id:id,version:Math.max(0,...versions)+1,iteration:String(fields.get('iteration')),stakeholder:String(fields.get('stakeholder')),requested_by:String(fields.get('requested_by')||''),source_literal:String(fields.get('source_literal')),source_type:String(fields.get('source_type')),source_reference:String(fields.get('source_reference')),source_artifacts:[{artifact_type:String(fields.get('source_type')),reference:String(fields.get('source_reference')),channel:String(fields.get('source_channel')||fields.get('source_type')),location:String(fields.get('artifact_location')||''),sha256:String(fields.get('source_sha256')||'')||null}],source_links:[{artifact_index:0,relation:String(fields.get('source_relation')),location:String(fields.get('source_location')||'')}],source_language:String(fields.get('source_language')||'es'),source_attribution:String(fields.get('source_attribution')||fields.get('stakeholder')),source_occurred_at:String(fields.get('source_occurred_at')||'')||null,source_confidence:String(fields.get('source_confidence')),normalized_story:String(fields.get('normalized_story')),acceptance_criteria:String(fields.get('acceptance_criteria')).split('\n').map(x=>x.trim()).filter(Boolean),unresolved_questions:String(fields.get('unresolved_questions')).split('\n').map(x=>x.trim()).filter(Boolean),linked_cards:String(fields.get('linked_cards')).split(',').map(x=>x.trim()).filter(Boolean)}; try { await request('/history-cards',token,{method:'POST',body:JSON.stringify(payload)}); await load(); form.reset(); setAdding(false); announce(`Nueva versión guardada para ${id}.`); } catch(e) { announce(e instanceof Error?e.message:'No se pudo guardar la tarjeta.','error'); } }
  return <div className="dashboard-grid"><section className="surface-card table-surface"><div className="section-title"><div><span className="eyebrow">DISCOVERY · REGISTRO INMUTABLE</span><h2>History cards</h2></div><button className="button button-primary" onClick={()=>setAdding(true)}>＋ Agregar historycard</button></div><p className="muted-copy">El relato fuente se guarda literal. Las correcciones crean una nueva versión; las anteriores no se sobrescriben.</p>{adding&&<Modal title="Agregar historycard" subtitle="Registra una nueva versión con su fuente original." onClose={()=>setAdding(false)} wide><form className="team-form" onSubmit={append}><Field label="ID de la tarjeta" name="story_id" required placeholder="US-43"/><Field label="Iteración" name="iteration" required placeholder="Iteración 2 · 2026-11-06"/><Field label="Stakeholder / interlocutor" name="stakeholder" required/><Field label="Quién solicitó esta tarjeta" name="requested_by" placeholder="Josué Agundiz o Mario Groso; vacío si falta confirmar"/><label className="field"><span>Tipo de fuente</span><select name="source_type" required><option value="">Selecciona</option><option>WhatsApp</option><option>Documento</option><option>Audio transcrito</option><option>Imagen</option><option>Entrevista</option><option>Validación</option></select></label><label className="field span-two"><span>Relato literal (obligatorio)</span><textarea name="source_literal" required minLength={3}/></label><Field className="span-two" label="Referencia durable del artefacto" name="source_reference" required placeholder="Ruta privada, URL o ID autorizado"/><div className="form-grid span-two"><Field label="Canal de origen" name="source_channel" placeholder="WhatsApp, Word, correo"/><Field label="Ubicación exacta" name="artifact_location" placeholder="Mensaje, página o minuto"/><Field label="SHA-256 del artefacto (opcional)" name="source_sha256" maxLength={64}/><Field label="Idioma" name="source_language" required defaultValue="es"/><Field label="Atribución del relato" name="source_attribution" placeholder="Autor o transcriptor"/><Field label="Fecha/hora original si se conoce" name="source_occurred_at" placeholder="2026-11-07T15:20:00-06:00"/><label className="field"><span>Fidelidad del relato</span><select name="source_confidence" required defaultValue="needs_validation"><option value="verbatim">Cita literal revisada</option><option value="transcription">Transcripción de audio</option><option value="paraphrase">Paráfrasis identificada</option><option value="reconstruction">Reconstrucción</option><option value="needs_validation">Pendiente de validar</option></select></label><label className="field"><span>Relación con la fuente</span><select name="source_relation" required defaultValue="literal"><option value="literal">Cita literal</option><option value="transcription">Transcripción</option><option value="paraphrase">Paráfrasis</option><option value="inference">Inferencia del equipo</option><option value="validation">Validación explícita</option><option value="reconstruction">Reconstrucción</option></select></label><Field label="Ubicación del fragmento citado" name="source_location" placeholder="Mensaje 4, apartado 2, 00:35"/></div><label className="field span-two"><span>Historia normalizada</span><textarea name="normalized_story" required/></label><label className="field span-two"><span>Criterios (uno por línea)</span><textarea name="acceptance_criteria"/></label><label className="field span-two"><span>Preguntas abiertas (una por línea)</span><textarea name="unresolved_questions"/></label><Field className="span-two" label="Tarjetas relacionadas (separadas por coma)" name="linked_cards"/><button className="button button-primary">Guardar versión</button></form></Modal>}</section><section className="surface-card table-surface"><div className="section-title"><div><span className="eyebrow">HISTORIAL APPEND-ONLY</span><h2>{cards.length} versiones</h2></div><button className="button button-outline" onClick={()=>void load()}>Actualizar</button></div><label className="field"><span>Buscar tarjetas</span><input type="search" aria-label="Buscar tarjetas por ID, fuente, iteración o stakeholder" value={historySearch} onChange={event=>setHistorySearch(event.target.value)} placeholder="US-1, contador, WhatsApp…"/></label>{error&&<p role="alert" className="error-message">{error}</p>}{visibleCards.length?visibleCards.map(card=><article className="focus-row" key={card.id}><div><b>{card.story_id} · v{card.version}</b><small>{card.requested_by || 'Por identificar'} · {card.iteration} · {card.stakeholder} · {card.source_type}</small><p>{card.normalized_story}</p><details><summary>Ver relato original</summary><blockquote>{card.source_literal}</blockquote><small>{card.source_attribution} · {card.source_language} · Fidelidad: {card.source_confidence}{card.source_occurred_at ? ` · ${card.source_occurred_at}` : ""}</small><ul>{(card.source_artifact?.artifacts||[]).map((artifact,index)=><li key={`${artifact.reference}-${index}`}>{artifact.artifact_type} · {artifact.channel} · {artifact.reference}{artifact.location ? ` · ${artifact.location}` : ""}{artifact.sha256 ? ` · SHA-256 ${artifact.sha256}` : ""}</li>)}</ul><small>Relaciones con la fuente: {(card.source_links||[]).map(link=>`${link.relation}${link.location ? ` (${link.location})` : ""}`).join(" · ") || "Sin detalle"}</small><small>Tarjetas relacionadas: {(card.linked_cards||[]).join(" · ") || "Ninguna registrada"}</small></details></div></article>):!error&&cards.length>0?<EmptyState title="Sin coincidencias" body="Prueba con un ID, nombre de stakeholder, fuente o iteración diferente."/>:!error&&<EmptyState title="Sin tarjetas registradas en la base de datos" body="Las tarjetas y fuentes del discovery inicial siguen en docs/discovery/history-cards.md. Usa este formulario para registrar nuevas versiones."/>}</section></div>;
}

function ProjectsView({ items, customers, canWrite, token, onRefresh, announce }: { items:Project[]; customers:Customer[]; canWrite:boolean; token:string; onRefresh:()=>Promise<void>; announce:(message:string,type?:Notice['type'])=>void }) {
  const [createOpen,setCreateOpen]=useState(false),[search,setSearch]=useState('');
  async function create(event:FormEvent<HTMLFormElement>){event.preventDefault();const form=event.currentTarget;const values=new FormData(form);try{await request('/projects',token,{method:'POST',body:JSON.stringify({customer_id:String(values.get('customer_id')),name:String(values.get('name')),notes:String(values.get('notes')||'')})});form.reset();setCreateOpen(false);await onRefresh();announce('Proyecto creado con folio único.')}catch(error){announce(error instanceof Error?error.message:'No se pudo crear el proyecto.','error')}}
  const labels={planning:'Planeación',active:'En curso',completed:'Completado'} as const;
  const visible=items.filter(x=>`${x.code} ${x.name} ${x.customer?.name||''} ${x.customer?.city||''} ${x.notes}`.toLocaleLowerCase('es-MX').includes(search.toLocaleLowerCase('es-MX')));
  return <section className="surface-card table-surface"><div className="table-toolbar"><div><span className="eyebrow">CONTROL Y COSTEO POR PROYECTO</span><h2>{items.length} proyectos</h2><p className="muted-copy">Un folio reúne ventas, órdenes, gastos directos y resultado del proyecto.</p></div><div className="toolbar-actions"><input className="search-input" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar folio, cliente o ciudad" aria-label="Buscar proyectos"/>{canWrite&&<button className="button button-primary" onClick={()=>setCreateOpen(true)}>＋ Nuevo proyecto</button>}</div></div>{visible.length?<div className="projects-board">{visible.map(item=><article className="project-card" key={item.id}><div className="project-card-head"><span className="eyebrow">{item.code}</span><span className={`status-chip ${item.status==='completed'?'status-approved':item.status==='active'?'status-sent':'status-draft'}`}>{labels[item.status]}</span></div><h3>{item.name}</h3><p>{item.customer?.name||'Cliente'} · {item.customer?.city||'Ubicación pendiente'}</p>{item.notes&&<p>{item.notes}</p>}<div className="project-card-meta"><span>{item.work_orders.length} órdenes</span><span>Creado {new Date(item.created_at).toLocaleDateString('es-MX')}</span></div><div className="project-order-list">{item.work_orders.length?item.work_orders.slice(0,4).map(order=><small key={order.id}>{order.folio||'OT'} · {order.status} · {order.scheduled_at?new Date(order.scheduled_at).toLocaleDateString('es-MX'):'Sin fecha'}</small>):<small>Sin órdenes asociadas todavía</small>}</div></article>)}</div>:<EmptyState title="Sin proyectos para mostrar" body={search?'Ajusta la búsqueda o limpia el filtro.':'Crea un proyecto o registra una venta para asociar la primera orden.'}/>} {createOpen&&<Modal title="Nuevo proyecto" subtitle="El folio vinculará órdenes, costos y movimientos financieros." onClose={()=>setCreateOpen(false)}><form className="form-grid" onSubmit={create}><label className="field span-two"><span>Cliente</span><select name="customer_id" required defaultValue=""><option value="">Selecciona un cliente</option>{customers.map(x=><option key={x.id} value={x.id}>{x.name} · {x.city}</option>)}</select></label><Field className="span-two" label="Nombre del proyecto" name="name" required minLength={2} placeholder="Sistema solar · ubicación"/><Field className="span-two" label="Notas" name="notes" placeholder="Alcance y referencias"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCreateOpen(false)}>Cancelar</button><button className="button button-primary">Crear proyecto</button></div></form></Modal>}</section>;
}

function SpatialProjectCreateDialog({customers,demoMode,onCreate,onClose,announce}:{customers:Customer[];demoMode:boolean;onCreate:(customerId:string,name:string,notes:string)=>void;onClose:()=>void;announce:(message:string,type?:Notice['type'])=>void}){
  function create(event:FormEvent<HTMLFormElement>){event.preventDefault();const values=new FormData(event.currentTarget);const customerId=String(values.get('customer_id')||'');const name=String(values.get('name')||'').trim();const notes=String(values.get('notes')||'').trim();if(!customerId||!name){announce('Completa cliente y nombre del proyecto.','error');return;}if(demoMode)onCreate(customerId,name,notes);}
  return <Modal title="Nuevo proyecto" subtitle="El folio vinculará órdenes, costos y movimientos financieros." onClose={onClose}><form className="form-grid" onSubmit={create}><label className="field span-two"><span>Cliente</span><select name="customer_id" required defaultValue=""><option value="">Selecciona un cliente</option>{customers.map(customer=><option key={customer.id} value={customer.id}>{customer.name} · {customer.city}</option>)}</select></label><Field className="span-two" label="Nombre del proyecto" name="name" required minLength={2} placeholder="Sistema solar · ubicación"/><Field className="span-two" label="Notas" name="notes" placeholder="Alcance y referencias"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={onClose}>Cancelar</button><button className="button button-primary">Crear proyecto</button></div></form></Modal>;
}

function InstallationsView({ items, projects, customers, team, canWrite, token, onRefresh, announce }: { items: Installation[]; projects:Project[]; customers: Customer[]; team: TeamMember[]; canWrite: boolean; token: string; onRefresh: () => Promise<void>; announce: (message: string, type?: Notice['type']) => void }) {
  const [createOpen,setCreateOpen]=useState(false);
  const [showCompleted,setShowCompleted]=useState(false);
  async function create(event:FormEvent<HTMLFormElement>){event.preventDefault();const formElement=event.currentTarget;const form=new FormData(formElement);const date=String(form.get('scheduled_at')||'');const assigned=form.getAll('assigned_installers').map(String);const payload={customer_id:String(form.get('customer_id')||''),project_id:String(form.get('project_id')||'')||null,lead_installer:assigned[0]||'',assigned_installers:assigned,scheduled_at:date?new Date(date).toISOString():null,notes:String(form.get('notes')||'')};try{await request('/installations',token,{method:'POST',body:JSON.stringify(payload)});formElement.reset();setCreateOpen(false);await onRefresh();announce('Orden asignada al instalador.')}catch(error){announce(error instanceof Error?error.message:'No se pudo crear la orden.','error')}}
  async function changeStage(item:Installation,next:string){try{await request(`/installations/${item.id}/status`,token,{method:'PATCH',body:JSON.stringify({status:next})});await onRefresh();announce('La etapa de la instalación se actualizó.')}catch(error){announce(error instanceof Error?error.message:'No se pudo cambiar la etapa.','error')}}
  type InstallationStage='confirmed'|'progress'|'cfe'|'done';
  function status(item:Installation):InstallationStage{const value=item.status.toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');if(['closed','completed','complete','terminada','terminado'].includes(value)||(item as any).checklist?.some((x:any)=>x.task==='Cerrar proyecto'&&x.done))return'done';if(value.includes('cfe')||value.includes('tramite')||value.includes('utility'))return'cfe';if(['in_progress','active','installing','en progreso'].includes(value)||(item as any).checklist?.some((x:any)=>x.done&&!['Confirmar materiales','Asignar cuadrilla'].includes(x.task))||(item.materials||[]).some(x=>Number(x.consumed_quantity)>0))return'progress';return'confirmed'}
  const groups:Array<{key:Exclude<InstallationStage,'done'>;title:string;rows:Installation[]}>= [
    {key:'confirmed',title:'Confirmadas para instalar',rows:items.filter(x=>status(x)==='confirmed')},
    {key:'progress',title:'En progreso',rows:items.filter(x=>status(x)==='progress')},
    {key:'cfe',title:'En trámite con CFE',rows:items.filter(x=>status(x)==='cfe')},
  ];
  const completed=items.filter(item=>status(item)==='done');
  const renderInstallation=(item:Installation)=><article className="installation-card" key={item.id}><div className="project-card-head"><span className="eyebrow">{item.project?.code||item.folio||'Orden'}</span><span className={`status-chip installation-status-${status(item)}`}>{status(item)==='confirmed'?'Confirmada para instalar':status(item)==='progress'?'En progreso':status(item)==='cfe'?'En trámite con CFE':'Terminada'}</span></div><h4>{item.project?.name||item.customer?.name||'Instalación'}</h4><p>{item.customer?.name||'Cliente'} · {item.customer?.city||'Ubicación pendiente'}</p><p>{item.customer?.phone||'Sin teléfono'} · {item.customer?.email||'Sin correo'}</p><small>{item.scheduled_at?new Date(item.scheduled_at).toLocaleString('es-MX'):'Por programar'}</small><small>Cuadrilla: {(item.assigned_installers||[item.lead_installer]).filter(Boolean).join(', ')||'Sin asignar'} · {(item.confirmed_installers?.length||0)} confirmadas</small><div className="installation-card-materials">{item.materials?.length?item.materials.map(m=><small key={m.id}><b>{m.item_name}</b> · {m.consumed_quantity}/{m.requested_quantity} usados · {m.shortage_quantity>0?`faltan ${m.shortage_quantity}`:'stock cubierto'}</small>):<small>Sin materiales solicitados</small>}</div>{canWrite&&status(item)!=='done'&&<label className="installation-stage-control"><span>Cambiar etapa</span><select value="" onChange={event=>{if(event.target.value)void changeStage(item,event.target.value);}}><option value="">Selecciona…</option>{status(item)!=='progress'&&<option value="in_progress">En progreso</option>}{status(item)!=='cfe'&&<option value="cfe_in_progress">En trámite con CFE</option>}</select></label>}</article>;
  return <><div className="installation-board-toolbar"><div>{canWrite&&<button className="button button-primary" onClick={()=>setCreateOpen(true)}>＋ Asignar instalación</button>}</div><button className="button button-outline" onClick={()=>setShowCompleted(true)}>Ver todas <span className="installation-completed-count">{completed.length}</span></button></div><div className="installation-kanban">{groups.map(group=><section className={`installation-column installation-column--${group.key}`} key={group.key}><header className="installation-column-head"><h3>{group.title}</h3><span>{group.rows.length}</span></header><div className="installation-column-body">{group.rows.map(renderInstallation)}{!group.rows.length&&<p className="muted-copy">No hay órdenes en esta etapa.</p>}</div></section>)}</div>{showCompleted&&<Modal title="Instalaciones terminadas" subtitle={`${completed.length} instalaciones completadas`} onClose={()=>setShowCompleted(false)} wide><div className="installation-completed-list">{completed.length?completed.map(renderInstallation):<EmptyState title="Aún no hay instalaciones terminadas" body="Las órdenes completadas aparecerán aquí."/>}</div></Modal>}{createOpen&&<Modal title="Asignar instalación" subtitle="La orden aparecerá en el tablero de coordinación y en la PWA de la cuadrilla." onClose={()=>setCreateOpen(false)} wide><form className="form-grid" onSubmit={create}><label className="field"><span>Cliente</span><select name="customer_id" required defaultValue=""><option value="">Selecciona cliente</option>{customers.map(x=><option key={x.id} value={x.id}>{x.name} · {x.city}</option>)}</select></label><label className="field"><span>Proyecto existente (opcional)</span><select name="project_id" defaultValue=""><option value="">Crear proyecto automáticamente</option>{projects.map(x=><option key={x.id} value={x.id}>{x.code} · {x.name}</option>)}</select></label><label className="field span-two"><span>Cuadrilla instaladora</span><select name="assigned_installers" multiple required size={Math.min(5,Math.max(2,team.filter(x=>x.roles.includes('instalador')).length))}>{team.filter(x=>x.roles.includes('instalador')).map(x=><option key={x.id} value={x.email}>{x.name} · {x.email}</option>)}</select><small>Selecciona una o más cuentas; la primera será responsable.</small></label><Field label="Fecha y hora" name="scheduled_at" type="datetime-local"/><Field label="Instrucciones" name="notes" placeholder="Alcance y detalles"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setCreateOpen(false)}>Cancelar</button><button className="button button-primary">Asignar orden</button></div></form></Modal>}</>;
}

function SpatialInstallationCreateDialog({customers,projects,team,onCreate,onClose,announce}:{customers:Customer[];projects:Project[];team:TeamMember[];onCreate:(draft:{customer_id:string;project_id:string;assigned_installers:string[];scheduled_at:string;notes:string})=>void;onClose:()=>void;announce:(message:string,type?:Notice['type'])=>void}){
  const [busy,setBusy]=useState(false);
  function create(event:FormEvent<HTMLFormElement>){event.preventDefault();if(busy)return;setBusy(true);const form=new FormData(event.currentTarget);const assigned=form.getAll('assigned_installers').map(String);const date=String(form.get('scheduled_at')||'');onCreate({customer_id:String(form.get('customer_id')||''),project_id:String(form.get('project_id')||''),assigned_installers:assigned,scheduled_at:date?new Date(date).toISOString():'',notes:String(form.get('notes')||'')});setBusy(false);}
  const installers=team.filter(member=>member.roles.includes('instalador'));
  return <Modal title="Asignar instalación" subtitle="Asigna cliente, cuadrilla y fecha desde la agenda." onClose={onClose} wide><form className="form-grid" onSubmit={create}><label className="field"><span>Cliente</span><select name="customer_id" required defaultValue=""><option value="">Selecciona cliente</option>{customers.map(customer=><option key={customer.id} value={customer.id}>{customer.name} · {customer.city}</option>)}</select></label><label className="field"><span>Proyecto existente (opcional)</span><select name="project_id" defaultValue=""><option value="">Crear proyecto automáticamente</option>{projects.map(project=><option key={project.id} value={project.id}>{project.code} · {project.name}</option>)}</select></label><label className="field span-two"><span>Cuadrilla instaladora</span><select name="assigned_installers" multiple required size={Math.min(5,Math.max(2,installers.length))}>{installers.map(member=><option key={member.id} value={member.email}>{member.name} · {member.email}</option>)}</select><small>Selecciona una o más cuentas; la primera será responsable.</small></label><Field label="Fecha y hora" name="scheduled_at" type="datetime-local"/><Field label="Instrucciones" name="notes" placeholder="Alcance y detalles de la instalación"/><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={busy}>{busy?'Asignando…':'Asignar a la agenda'}</button></div></form></Modal>;
}

function CatalogCollectionOverview({ items, customers }: { items: Receivable[]; customers: Customer[] }) {
  const today = cancunDate();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [selected, setSelected] = useState('');
  const [year, monthNumber] = month.split('-').map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1, 12)).getUTCDay();
  const openRows = items.filter(item => Number(item.balance) > 0);
  const dayMap = new Map<string, Receivable[]>();
  openRows.forEach(item => dayMap.set(item.due_date, [...(dayMap.get(item.due_date) || []), item]));
  const nextWeek = addCalendarDaysToIsoDate(today, 7);
  const upcoming = openRows.filter(item => item.due_date >= today).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const previewRows = (selected ? dayMap.get(selected) || [] : upcoming).slice(0, 4);
  const overdueRows = openRows.filter(item => item.due_date < today);
  const weekRows = openRows.filter(item => item.due_date >= today && item.due_date <= nextWeek);
  function moveMonth(delta: number) {
    const next = new Date(Date.UTC(year, monthNumber - 1 + delta, 1, 12));
    setMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
    setSelected('');
  }
  return <section className="catalog-collection-overview" aria-label="Resumen del calendario de cobranza">
    <div className="catalog-mini-calendar">
      <div className="catalog-calendar-header"><div><span className="eyebrow">COBRANZA</span><h2>Calendario de pagos</h2></div><div className="catalog-calendar-controls"><button type="button" aria-label="Mes anterior" onClick={() => moveMonth(-1)}>‹</button><b>{new Date(Date.UTC(year, monthNumber - 1, 15, 12)).toLocaleDateString('es-MX', { month: 'short', year: 'numeric', timeZone: 'UTC' })}</b><button type="button" aria-label="Mes siguiente" onClick={() => moveMonth(1)}>›</button></div></div>
      <div className="catalog-calendar-grid">{['D', 'L', 'M', 'M', 'J', 'V', 'S'].map((day, index) => <b className="catalog-calendar-weekday" key={`${day}-${index}`}>{day}</b>)}{Array.from({ length: firstWeekday }, (_, index) => <span className="catalog-calendar-blank" key={`blank-${index}`} />)}{Array.from({ length: daysInMonth }, (_, index) => {
        const day = index + 1;
        const iso = `${month}-${String(day).padStart(2, '0')}`;
        const rows = dayMap.get(iso) || [];
        const total = rows.reduce((sum, row) => sum + Number(row.balance), 0);
        return <button type="button" key={iso} className={`catalog-calendar-day ${iso === today ? 'today' : ''} ${iso === selected ? 'selected' : ''} ${rows.length ? 'has-payments' : ''}`} aria-current={iso === today ? 'date' : undefined} aria-label={`${day}: ${rows.length} pagos por ${money(total)}`} onClick={() => setSelected(selected === iso ? '' : iso)}><span>{day}</span>{rows.length > 0 && <small>{money(total)}</small>}</button>;
      })}</div>
    </div>
    <aside className="catalog-collection-summary"><div className="catalog-summary-heading"><div><span className="eyebrow">RESUMEN</span><h2>{selected ? `Pagos · ${new Date(`${selected}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}` : 'Cobranza próxima'}</h2></div>{selected && <button type="button" className="catalog-summary-reset" onClick={() => setSelected('')}>Próximos</button>}</div>
      <div className="catalog-summary-metrics"><div><small>SALDO PENDIENTE</small><b>{money(openRows.reduce((sum, row) => sum + Number(row.balance), 0))}</b></div><div><small>VENCIDO</small><b>{money(overdueRows.reduce((sum, row) => sum + Number(row.balance), 0))}</b></div><div><small>PRÓXIMOS 7 DÍAS</small><b>{money(weekRows.reduce((sum, row) => sum + Number(row.balance), 0))}</b></div></div>
      <div className="catalog-summary-list">{previewRows.length ? previewRows.map(row => <div className="catalog-summary-row" key={row.id}><span className="catalog-summary-date">{new Date(`${row.due_date}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</span><span className="catalog-summary-customer"><b>{row.customer?.name || customers.find(customer => customer.id === row.customer_id)?.name || 'Cliente'}</b><small>Cuota {row.installment_number} · {row.payment_method || 'Forma pendiente'}</small></span><strong>{money(Number(row.balance))}</strong></div>) : <p className="catalog-summary-empty">{selected ? 'No hay pagos programados para esta fecha.' : 'No hay pagos próximos registrados.'}</p>}</div>
    </aside>
  </section>;
}

function CatalogView({ catalog, receivables, customers, onSave, onSavePromotion, spatial = false, canEdit = false }: { catalog: CatalogPayload | null; receivables: Receivable[]; customers: Customer[]; onSave: (event: FormEvent<HTMLFormElement>, item: Package) => Promise<boolean>; onSavePromotion: (event: FormEvent<HTMLFormElement>, panelCount: number) => Promise<boolean>; spatial?: boolean; canEdit?: boolean }) {
  const [editingPackage, setEditingPackage] = useState<Package | null>(null);
  const [editingPromotion, setEditingPromotion] = useState<QuotePromotion | null>(null);
  const [newPromotionCount, setNewPromotionCount] = useState(4);
  const items = catalog?.packages || [];
  const promotions = catalog?.promotions || [];
  const availableCounts = Array.from({length:17},(_,i)=>i+4);
  const missingPromotionCounts = availableCounts.filter(count=>!promotions.some(item=>item.panel_count===count));
  const currentNewPromotionCount = missingPromotionCounts.includes(newPromotionCount)?newPromotionCount:missingPromotionCounts[0];
  function emptyPackage(panelCount:number):Package { return {id:'',panel_count:panelCount,panel_brand:'',panel_watts:0,panel_unit_price:0,structure_name:'',structure_price:0,inverter_options:[],default_inverter:'',payment_methods:['Contado'],enabled:false,pricing_approved:false,price_mxn:0,system_kw:0}; }
  function editTechnical(panelCount:number) { setEditingPackage(items.find(item=>item.panel_count===panelCount)||emptyPackage(panelCount)); }
  function startPromotion(panelCount=currentNewPromotionCount) { if(panelCount===undefined||!missingPromotionCounts.includes(panelCount))return;setEditingPromotion({id:'',panel_count:panelCount,period_label:'Noviembre 2026',generation_estimate_bimonthly:0,list_price_mxn:0,down_payment_percent:50,term_months:6,bimonthly_savings_estimate:0,cash_discount_percent:5,enabled:true,initial_payment_mxn:0,financed_balance_mxn:0,monthly_payment_mxn:0,bimonthly_payment_mxn:0,bimonthly_payment_count:3,monthly_installments_total_mxn:0,investment_total_mxn:0,cash_price_mxn:0}); }
  return <>
    {spatial ? <SpatialCatalogView packages={items} promotions={promotions} loading={!catalog} canEdit={canEdit} onEditPackage={item=>editTechnical(item.panel_count)} onEditPromotion={item=>setEditingPromotion(item)} onAddPromotion={startPromotion} /> : <section className="quote-price-catalog">
      <div className="table-toolbar quote-price-toolbar"><h2>Promociones por cantidad de paneles</h2><div className="toolbar-actions quote-catalog-actions"><button className="button button-primary" onClick={()=>startPromotion()} disabled={!missingPromotionCounts.length}>＋ Agregar fila</button></div></div>
      <div className="data-table-wrap quote-pricing-table-wrap"><table className="data-table quote-pricing-table"><thead><tr><th>Paneles</th><th title="La unidad se transcribe tal como aparece en el PDF">Generación bimestral · kW*</th><th>Precio de lista</th><th>Enganche</th><th>Plazo</th><th>Pago inicial</th><th>Pago mensual</th><th>Pago bimestral</th><th>Ahorro bim. PDBT</th><th>Total mensualidades</th><th>Inversión total</th><th>Contado · 5% desc.</th><th>Estado</th><th>Acciones</th></tr></thead><tbody>{promotions.map(item=><tr key={item.panel_count}><td><b>{item.panel_count}</b></td><td>{Number(item.generation_estimate_bimonthly).toLocaleString('es-MX')}</td><td><b>{money(Number(item.list_price_mxn))}</b></td><td>{Number(item.down_payment_percent)}%</td><td>{item.term_months} meses</td><td>{money(Number(item.initial_payment_mxn))}</td><td>{money(Number(item.monthly_payment_mxn))}</td><td>{money(Number(item.bimonthly_payment_mxn))}<small className="sub-cell">{item.bimonthly_payment_count} pagos aprox.</small></td><td>{money(Number(item.bimonthly_savings_estimate))}</td><td>{money(Number(item.monthly_installments_total_mxn))}</td><td>{money(Number(item.investment_total_mxn))}</td><td><b>{money(Number(item.cash_price_mxn))}</b></td><td><span className={'status-chip '+(item.enabled?'status-approved':'status-draft')}>{item.enabled?'Visible':'Archivada'}</span></td><td><div className="quote-catalog-row-actions"><button className="button button-small button-outline" onClick={()=>setEditingPromotion(item)}>Editar</button><button className="quote-technical-link" onClick={()=>editTechnical(item.panel_count)}>{items.some(row=>row.panel_count===item.panel_count)?'Equipo técnico':'Configurar equipo'}</button></div></td></tr>)}</tbody></table>{!promotions.length&&<EmptyState title="No hay promociones registradas" body="Agrega las cantidades y condiciones de la tabla comercial."/>}</div>
    </section>}
    {editingPromotion&&<Modal title={editingPromotion.panel_count+' paneles · promoción'} subtitle="Modifica los valores de la fila. Los importes derivados se recalculan al guardar." onClose={()=>setEditingPromotion(null)} wide><form className="form-grid" onSubmit={async event=>{if(await onSavePromotion(event,editingPromotion.panel_count))setEditingPromotion(null);}}><Field className="span-two" label="Periodo / versión de la lista" name="period_label" required defaultValue={editingPromotion.period_label}/><Field label="Generación estimada bimestral (unidad original)" name="generation_estimate_bimonthly" type="number" min="0" step="0.01" required defaultValue={editingPromotion.generation_estimate_bimonthly}/><Field label="Precio de lista (MXN)" name="list_price_mxn" type="number" min="0.01" step="0.01" required defaultValue={editingPromotion.list_price_mxn}/><Field label="Enganche (%)" name="down_payment_percent" type="number" min="0.01" max="100" step="0.01" required defaultValue={editingPromotion.down_payment_percent}/><Field label="Plazo (meses)" name="term_months" type="number" min="1" max="60" step="1" required defaultValue={editingPromotion.term_months}/><Field label="Ahorro estimado bimestral PDBT (MXN)" name="bimonthly_savings_estimate" type="number" min="0" step="0.01" required defaultValue={editingPromotion.bimonthly_savings_estimate}/><Field label="Descuento de contado (%)" name="cash_discount_percent" type="number" min="0" max="100" step="0.01" required defaultValue={editingPromotion.cash_discount_percent}/><label className="check-confirm span-two"><input type="checkbox" name="enabled" defaultChecked={editingPromotion.enabled}/> Mostrar esta fila en el catálogo</label><p className="muted-copy span-two">Los pagos se redondean a centavos; la última parcialidad puede ajustarse para conservar el total financiado exacto.</p><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setEditingPromotion(null)}>Cancelar</button><button className="button button-primary">Guardar fila</button></div></form></Modal>}
    {editingPackage&&<Modal title={editingPackage.panel_count+' paneles · ficha técnica'} subtitle="Edita la composición técnica por separado de la lista comercial." onClose={()=>setEditingPackage(null)} wide><form className="form-grid" onSubmit={async event=>{if(await onSave(event,editingPackage))setEditingPackage(null);}}><Field label="Marca de panel" name="panel_brand" required defaultValue={editingPackage.panel_brand}/><Field label="Potencia por panel (W)" name="panel_watts" type="number" min="100" max="1000" required defaultValue={editingPackage.panel_watts}/><Field label="Precio por panel (MXN)" name="panel_unit_price" type="number" min="0" step="0.01" required defaultValue={editingPackage.panel_unit_price}/><Field label="Nombre de estructura" name="structure_name" required defaultValue={editingPackage.structure_name}/><Field label="Precio de estructura (MXN)" name="structure_price" type="number" min="0" step="0.01" required defaultValue={editingPackage.structure_price}/><label className="field span-two">Inversores disponibles <small>Un inversor por línea: Nombre | Precio MXN</small><textarea name="inverters" required defaultValue={editingPackage.inverter_options.map(item=>item.name+' | '+item.price_mxn).join(String.fromCharCode(10))}/></label><Field label="Inversor predeterminado" name="default_inverter" required defaultValue={editingPackage.default_inverter}/><div className="field"><span>Formas de pago</span><div className="check-list">{['Contado','Financiamiento','Plan 24'].map(method=><label key={method}><input type="checkbox" name="payment_method" value={method} defaultChecked={editingPackage.payment_methods.includes(method)}/>{method}</label>)}</div></div><label className="check-confirm span-two"><input type="checkbox" name="enabled" defaultChecked={editingPackage.enabled}/> Paquete disponible para nuevas cotizaciones</label><label className="approval-confirm span-two"><input type="checkbox" name="approved_prices" defaultChecked={editingPackage.pricing_approved}/> Confirmo que estos precios y equipos fueron revisados y aprobados por Arco Energy.</label><div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={()=>setEditingPackage(null)}>Cancelar</button><button className="button button-primary">Guardar paquete</button></div></form></Modal>}
  </>;
}

function TeamView({ members, roleDefinitions, loading, error, name, email, password, role, busy, onName, onEmail, onPassword, onRole, onSubmit, onUpdateRole }: { members: TeamMember[]; roleDefinitions: RoleDefinition[]; loading: boolean; error: string; name: string; email: string; password: string; role: string; busy: boolean; onName: (v: string) => void; onEmail: (v: string) => void; onPassword: (v: string) => void; onRole: (v: string) => void; onSubmit: (e: FormEvent<HTMLFormElement>) => void; onUpdateRole: (id: string, role: string) => void }) {
  return <><section className="surface-card team-surface"><div className="section-title"><div><span className="eyebrow">CUENTAS Y PERMISOS</span><h2>Personas en el equipo</h2></div><span className="status-chip status-approved">5 roles</span></div><p className="muted-copy">Los permisos se validan en la API además de controlar qué se muestra en cada pantalla.</p><form className="team-form" onSubmit={onSubmit}><Field label="Nombre" value={name} onChange={onName} required placeholder="Nombre completo"/><Field label="Correo" type="email" value={email} onChange={onEmail} required placeholder="persona@arcoenergy.mx"/><Field label="Contraseña inicial" type="password" value={password} onChange={onPassword} required minLength={12} placeholder="12 caracteres mínimo"/><label className="field"><span>Rol</span><select value={role} onChange={event => onRole(event.target.value)}>{roleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>{role === 'cliente' && <p className="muted-copy span-two">Primero registra al cliente en la cartera con este mismo correo. El acceso del portal se asocia a esa ficha y muestra solo sus propuestas, instalaciones y pagos.</p>}<button className="button button-primary" disabled={busy}>{busy ? 'Creando…' : '＋ Crear usuario'}</button></form>{error && <p className="error-message">{error}</p>}{loading && <p className="muted-copy">Cargando equipo y permisos…</p>}<div className="team-list">{members.map(member => <div className="team-row" key={member.id}><span className="avatar-soft">{initials(member.name)}</span><div><b>{member.name}</b><small>{member.email}</small></div><select aria-label={`Rol de ${member.name}`} value={member.roles[0] || ''} onChange={event => onUpdateRole(member.id, event.target.value)}>{roleOptions.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>)}</div></section><section className="surface-card role-matrix"><div className="section-title"><div><span className="eyebrow">MATRIZ DE ACCESO</span><h2>Qué puede hacer cada rol</h2></div></div><p className="muted-copy">Permisos configurados en la API. Son asignaciones predefinidas; el CRM no permite añadir permisos individuales.</p>{roleDefinitions.length ? <div className="role-matrix-grid">{roleDefinitions.map(definition => <article className="role-permission-card" key={definition.id}><h3>{definition.label}</h3><ul>{definition.permissions.map(permission => <li key={permission}>{permissionLabel[permission] || permission}</li>)}</ul></article>)}</div> : <p className="muted-copy">{loading ? 'Cargando matriz…' : 'No fue posible cargar la matriz de permisos.'}</p>}</section></>;
}

function QuoteComposer({ packages, customers, initialPanelCount, initialCustomerId, onClose, onSubmit, onNewCustomer }: { packages: Package[]; customers: Customer[]; initialPanelCount: number | null; initialCustomerId?: string; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void; onNewCustomer: () => void }) {
  const [count, setCount] = useState(initialPanelCount && packages.some(item => item.panel_count === initialPanelCount) ? initialPanelCount : packages.find(item => item.enabled)?.panel_count || 4);
  const [customerId, setCustomerId] = useState(initialCustomerId && customers.some(item => item.id === initialCustomerId) ? initialCustomerId : customers[0]?.id || '');
  const selected = packages.find(item => item.panel_count === count);
  const selectedCustomer = customers.find(item => item.id === customerId);
  const [inverter, setInverter] = useState('');
  useEffect(() => setInverter(selected?.default_inverter || ''), [selected]);
  if (!selected) return <Modal title="Catálogo pendiente" subtitle="No hay paquetes activos disponibles." onClose={onClose}><EmptyState title="Configura el catálogo" body="Un administrador debe habilitar paquetes antes de cotizar."/></Modal>;
  const price = selected.panel_unit_price * count + selected.structure_price + (selected.inverter_options.find(item => item.name === (inverter || selected.default_inverter))?.price_mxn || 0);
  return <Modal title="Nueva cotización" subtitle="Selecciona cliente, sistema y forma de pago." onClose={onClose} wide><form className="form-grid" onSubmit={onSubmit}><label className="field span-two"><span>Cliente</span><select name="customer_id" value={customerId} onChange={event => setCustomerId(event.target.value)} required><option value="">Selecciona un cliente</option>{customers.map(item => <option key={item.id} value={item.id}>{item.name} · {item.city}</option>)}</select>{!customers.length && <button type="button" className="text-button" onClick={onNewCustomer}>＋ Agregar cliente</button>}</label><label className="field"><span>Cantidad de paneles</span><select name="panel_count" value={count} onChange={event => setCount(Number(event.target.value))}>{packages.filter(item => item.enabled).map(item => <option key={item.panel_count} value={item.panel_count}>{item.panel_count} paneles · {item.system_kw.toFixed(1)} kWp</option>)}</select></label><label className="field"><span>Inversor</span><select name="inverter" value={inverter || selected.default_inverter} onChange={event => setInverter(event.target.value)}>{selected.inverter_options.map(item => <option key={item.name} value={item.name}>{item.name}</option>)}</select></label><label className="field"><span>Marca / potencia</span><div className="readonly-field">{selected.panel_brand} · {selected.panel_watts} W</div></label><label className="field"><span>Forma de pago</span><select name="payment_method">{selected.payment_methods.map(method => <option key={method}>{method}</option>)}</select></label><Field className="span-two" label="Domicilio de instalación" name="installation_address" defaultValue={selectedCustomer?.address || ''} placeholder="Calle, colonia y referencias"/><Field label="Ciudad" name="installation_city" defaultValue={selectedCustomer?.city || ''} required placeholder="Tampico"/><div className="quote-total span-two"><div><small>INVERSIÓN ESTIMADA {!selected.pricing_approved && <b>· PRECIO PENDIENTE DE APROBACIÓN</b>}</small><strong>{money(price)}</strong><span>{count} × {money(selected.panel_unit_price)} panel · {selected.structure_name} · {inverter}</span></div><span>{(count * selected.panel_watts / 1000).toFixed(2)} kWp</span></div>{!selected.pricing_approved && <div className="inline-disclaimer span-two">Completa la revisión y aprobación del paquete antes de emitir una propuesta comercial.</div>}<div className="modal-actions span-two"><button type="button" className="button button-outline" onClick={onClose}>Cancelar</button><button className="button button-primary" disabled={!selected.pricing_approved}>Guardar y descargar PDF</button></div></form></Modal>;
}


function CustomerDrawer({ customer, quotes, followups, activities, canWrite, canAssign, team, currentEmail, onClose, onAddActivity, onSchedule, onDownload }: { customer: Customer; quotes: Quote[]; followups: FollowUp[]; activities: Activity[]; canWrite: boolean; canAssign: boolean; team: TeamMember[]; currentEmail: string; onClose: () => void; onAddActivity: (event: FormEvent<HTMLFormElement>) => void; onSchedule: (event: FormEvent<HTMLFormElement>) => void; onDownload: (quote: Quote) => void }) {
  const [mode, setMode] = useState<'nota' | 'seguimiento'>('nota');
  const defaultDate = addLocalCalendarDays(new Date(), 3);
  const [followupDays, setFollowupDays] = useState('3');
  const [followupDate, setFollowupDate] = useState(defaultDate);
  function selectFollowup(value: string) { setFollowupDays(value); if (value !== 'custom') setFollowupDate(addLocalCalendarDays(new Date(), Number(value))); }
  return <div className="drawer-scrim" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><aside className="customer-drawer"><header><div><span className="eyebrow">FICHA DE CLIENTE</span><button className="drawer-close" onClick={onClose}>×</button></div><div className="drawer-profile"><span className="profile-avatar">{initials(customer.name)}</span><div><h2>{customer.name}</h2><small>{customer.city} · {labelCustomerStatus(customer.status)}</small></div></div><div className="contact-actions"><a href={customer.phone ? `tel:${customer.phone}` : undefined} aria-disabled={!customer.phone}>☎ Llamar</a><a className="wa-action" target="_blank" rel="noreferrer" href={customer.phone ? `https://wa.me/${customer.phone.replace(/\D/g, '')}` : undefined}>◉ WhatsApp</a></div><div className="contact-block"><b>Datos de contacto</b><span>{customer.phone || 'Teléfono pendiente'}</span><span>{customer.email || 'Correo pendiente'}</span><span>{customer.address || customer.city || 'Ubicación pendiente'}</span></div></header><div className="drawer-body"><section><div className="section-title"><div><span className="eyebrow">PROPUESTAS</span><h3>{quotes.length} cotizaciones</h3></div></div>{quotes.length ? quotes.map(item => <div className="drawer-quote" key={item.id}><div><b>{item.folio}</b><small>{item.panel_count} paneles · {item.status}</small></div><strong>{money(item.total)}</strong><button className="icon-button" onClick={() => onDownload(item)}>PDF</button></div>) : <p className="empty-inline">Sin cotizaciones todavía.</p>}</section><section><div className="section-title"><div><span className="eyebrow">PRÓXIMO CONTACTO</span><h3>{followups.length} seguimientos</h3></div></div>{followups.map(item => <div className="drawer-followup" key={item.id}><b>{new Date(`${item.due_date}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short' })}</b><span>{item.note}</span><small>Responsable: {item.assigned_to || 'pendiente'}</small></div>)}</section>{canWrite && <section className="note-box"><div className="note-tabs"><button className={mode === 'nota' ? 'active' : ''} onClick={() => setMode('nota')}>Agregar nota</button><button className={mode === 'seguimiento' ? 'active' : ''} onClick={() => setMode('seguimiento')}>Programar seguimiento</button></div>{mode === 'nota' ? <form onSubmit={onAddActivity}><textarea name="note" required maxLength={5000} placeholder="Escribe una nota para la bitácora…"/><button className="button button-primary">Guardar nota</button></form> : <form onSubmit={onSchedule}><label className="field"><span>Cuándo volver a contactar</span><select value={followupDays} onChange={event => selectFollowup(event.target.value)}><option value="3">En 3 días</option><option value="7">En 7 días</option><option value="15">En 15 días</option><option value="30">En 30 días</option><option value="custom">Elegir fecha</option></select></label><label className="field"><span>Fecha para contactar</span><input name="due_date" type="date" min={localDateInputValue()} value={followupDate} onChange={event => { setFollowupDate(event.target.value); setFollowupDays("custom"); }} required/></label><label className="field"><span>Motivo / comentario del cliente</span><textarea name="note" required placeholder="¿Qué comentó y qué hay que retomar?"/></label>{canAssign && <label className="field"><span>Persona responsable</span><select name="assigned_to" defaultValue={currentEmail.toLowerCase()} required><option value={currentEmail.toLowerCase()}>Yo · {currentEmail}</option>{team.filter(member => member.email.toLowerCase() !== currentEmail.toLowerCase()).map(member => <option key={member.id} value={member.email.toLowerCase()}>{member.name} · {member.email}</option>)}</select></label>}<button className="button button-primary">Programar contacto</button></form>}</section>}<section><div className="section-title"><div><span className="eyebrow">BITÁCORA</span><h3>Actividad reciente</h3></div></div>{activities.length ? activities.map(item => <div className="activity-row" key={item.id}><i/><div><b>{item.kind}</b><p>{item.note}</p><small>{item.created_by || 'Equipo'} · {new Date(item.created_at).toLocaleString('es-MX')}</small></div></div>) : <p className="empty-inline">Aún no hay actividad registrada.</p>}</section></div><footer className="drawer-foot">{`Origen: ${customer.source === 'public_web' ? 'Web pública' : 'Equipo Arco Energy'}`}</footer></aside></div>;
}

function EmptyState({ title, body, action, onClick }: { title: string; body: string; action?: string; onClick?: () => void }) { return <div className="empty-state"><span>✦</span><h3>{title}</h3><p>{body}</p>{action && onClick && <button className="button button-outline" onClick={onClick}>{action}</button>}</div>; }
function AccountPicker({ accounts, value, onChange, accountType, title='Cuenta que recibirá el pago' }: { accounts: FinancialAccount[]; value:string; onChange:(id:string)=>void; accountType?:'cash'|'bank'; title?:string }) {
  const [open,setOpen]=useState(false);
  const selected=accounts.find(x=>x.id===value);
  return <><button type="button" className={`account-picker-trigger ${selected?'has-account':''}`} onClick={()=>setOpen(true)} disabled={!accounts.length}><span className="account-picker-icon">{selected?.account_type==='cash'?'💵':selected?'🏦':'＋'}</span><span><b>{selected?.name||'Seleccionar cuenta'}</b><small>{selected?`${selected.account_type==='cash'?'Efectivo':'Banco'} · saldo ${money(Number(selected.current_balance))}`:'Elige la cuenta contable vinculada'}</small></span><i>›</i></button>{open&&<Modal title={title} subtitle="La operación afectará esta subcuenta de caja o bancos." onClose={()=>setOpen(false)}><div className="account-picker-options">{accounts.map(account=><button type="button" className={`account-picker-option ${value===account.id?'selected':''}`} key={account.id} onClick={()=>{onChange(account.id);setOpen(false)}}><span className="account-picker-icon">{account.account_type==='cash'?'💵':'🏦'}</span><span><b>{account.name}</b><small>{account.account_type==='cash'?'Efectivo':'Banco'} · saldo actual</small></span><strong>{money(Number(account.current_balance))}</strong></button>)}{!accounts.length&&<EmptyState title="Sin cuentas disponibles" body={`Registra una cuenta ${accountType==='cash'?'de efectivo':'bancaria'} en Caja / bancos para continuar.`}/>}</div></Modal>}</>;
}

function Modal({ title, subtitle, onClose, wide = false, children }: { title: string; subtitle: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  if (typeof window !== 'undefined' && window.location.pathname.startsWith('/workspace')) return <SpatialAgenticWorkbench title={title} context={subtitle} className={wide ? 'is-wide' : ''} onClose={onClose}
    agent={<div className="sp-demo-action-guide"><span aria-hidden="true">✦</span><b>Actividad en foco</b><p>Revisa el contexto y los datos sugeridos antes de continuar. El resultado de esta pantalla es una simulación DEMO.</p><ol><li>Completa o corrige la actividad.</li><li>Revisa su efecto antes de confirmar.</li><li>Regresa al Workspace con el siguiente paso.</li></ol><small>Agente DEMO · sin acciones externas</small></div>}
    activity={<div className="sp-demo-action-body">{children}</div>} />;
  return <div className="modal-scrim" onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}><section className={`modal-card ${wide ? 'modal-wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}><header className="modal-header"><div><span className="eyebrow">ARCO ENERGY</span><h2>{title}</h2><p>{subtitle}</p></div><button className="drawer-close" onClick={onClose} aria-label="Cerrar">×</button></header><div className="modal-body">{children}</div></section></div>;
}
function Field({ label, name, type = 'text', required = false, placeholder, defaultValue, value, onChange, className = '', min, max, step, minLength, maxLength, autoComplete }: { label: string; name?: string; type?: string; required?: boolean; placeholder?: string; defaultValue?: string | number; value?: string; onChange?: (value: string) => void; className?: string; min?: string | number; max?: string | number; step?: string | number; minLength?: number; maxLength?: number; autoComplete?: string }) { return <label className={`field ${className}`}><span>{label}</span><input name={name} type={type} autoComplete={autoComplete} required={required} placeholder={placeholder} defaultValue={value === undefined ? defaultValue : undefined} value={value} onChange={event => onChange?.(event.target.value)} min={min} max={max} step={step} minLength={minLength} maxLength={maxLength}/></label>; }
function labelStatus(status: string) { return ({ draft: 'Borrador', sent: 'Enviada', accepted: 'Aceptada', declined: 'No aceptada', overdue: 'Vencido' })[status] || status; }
function labelCustomerStatus(status: string) { return ({ lead: 'Prospecto', qualified: 'En conversación', followup: 'Seguimiento', customer: 'Cliente' })[status] || status; }
function LoginScreen() {
  const { login, loading, error } = useAuth();
  const [failure, setFailure] = useState('');
  const [email, setEmail] = useState(() => {
    try { return localStorage.getItem('arcoenergy-workspace-email') || import.meta.env.VITE_WORKSPACE_DEMO_EMAIL || ''; }
    catch { return import.meta.env.VITE_WORKSPACE_DEMO_EMAIL || ''; }
  });
  const [password, setPassword] = useState(() => import.meta.env.VITE_WORKSPACE_DEMO_PASSWORD || '');
  return <main className="workspace-login">
    <a className="workspace-login-brand" href="/" aria-label="ArcoEnergy, sitio principal">
      <span className="workspace-login-mark" aria-hidden="true"><i/><i/><i/></span>
      <span><b>ArcoEnergy</b><small>WORKSPACE OPERATIVO</small></span>
    </a>
    <section className="workspace-login-card" aria-labelledby="workspace-login-title">
      <div className="workspace-login-kicker"><i/> ACCESO DE EQUIPO</div>
      <h1 id="workspace-login-title">Workspace</h1>
      <p className="workspace-login-intro">Inicia sesión para continuar con la operación de ArcoEnergy.</p>
      <form autoComplete="on" onSubmit={async event => {
        event.preventDefault();
        const form = new FormData(event.currentTarget);
        const submittedEmail = String(form.get('email')).trim();
        setFailure('');
        try {
          await login(submittedEmail, String(form.get('password')), true);
          try { localStorage.setItem('arcoenergy-workspace-email', submittedEmail); } catch { /* The browser may block local storage. */ }
        } catch (err) { setFailure(err instanceof Error ? err.message : error || 'No se pudo iniciar sesión.'); }
      }}>
        <Field label="Correo electrónico" name="email" type="email" autoComplete="username" value={email} onChange={setEmail} required/>
        <Field label="Contraseña" name="password" type="password" autoComplete="current-password" value={password} onChange={setPassword} required/>
        <p className="workspace-login-session">Tu sesión se mantiene activa y se renueva automáticamente en este dispositivo.</p>
        {failure && <p className="workspace-login-error" role="alert">{failure}</p>}
        <button className="workspace-login-submit" disabled={loading}>{loading ? 'Abriendo workspace…' : 'Entrar al workspace'}<span aria-hidden="true">↗</span></button>
      </form>
      <footer className="workspace-login-footer"><span>¿Vas a trabajar desde campo?</span><a href="/app/login">Abrir acceso móvil <span aria-hidden="true">↗</span></a></footer>
    </section>
    <small className="workspace-login-caption">ARCOENERGY · OPERACIÓN SOLAR</small>
  </main>;
}
