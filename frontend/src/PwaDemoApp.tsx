import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import PwaDemoWorkbench, {
  type PwaWorkbenchMessage,
  type PwaWorkbenchState,
} from "./PwaDemoWorkbench";
import PwaAgenticConversation from "./PwaAgenticConversation";
import PwaDemoTopNavigation, { type PwaTopNavigationItem } from "./PwaDemoTopNavigation";
import PwaDemoConversationDrawer from "./PwaDemoConversationDrawer";
import PwaWorkflowRunner, { type PwaWorkflowValues } from "./PwaWorkflowRunner";
import PwaWorkflowProposal from "./PwaWorkflowProposal";
import PwaWorkflowLogin from "./PwaWorkflowLogin";
import {
  getPwaActivityModule,
  getPwaHomeActivities,
  getPwaHomeSuggestions,
  getPwaWorkflow,
  PWA_ACTIVITY_MODULE_IDS,
  subscribeToPwaActivities,
  syncPwaModuleActivities,
  type PwaHomeActivity,
  type PwaActivityModuleId,
} from "./pwa-activity-catalog";
import {
  draftPwaAgentWorkflow,
  savePwaAgentWorkflow,
} from "./pwa-agent-workflow";
import { confirmPwaAgentChat, sendPwaAgentChat, type PwaAgentConfirmation } from "./pwa-agent-chat";
import { resolveWorkflowOutputValue, type WorkflowDefinition } from "./pwa-workflows";
import {
  getPwaWorkflowProgress,
  removePwaWorkflowProgress,
  savePwaWorkflowProgress,
  subscribeToPwaWorkflowProgress,
} from "./pwa-workflow-progress";
import { useOptionalAuth } from "./persistent-auth";
import PwaAgenticWelcome from "./PwaAgenticWelcome";
import PwaAdminHome from "./PwaAdminHome";
import PwaAdminBusinessModules from "./PwaAdminBusinessModules";
import PwaSalesModule from "./PwaSalesModule";
import PwaAgendaModule from "./PwaAgendaModule";
import PwaModuleActivities from "./PwaModuleActivities";
import { canOpenPwaModule, type PwaModuleId } from "./pwa-permissions";
import {
  continueAdminExpenseConversation,
  formatAdminExpenseSummary,
  startAdminExpenseConversation,
} from "./pwa-agentic-script";
import {
  DEMO_ROLES,
  addPwaDemoCustomer,
  applyPwaDemoWorkflow,
  applyPwaDemoOperation,
  resetPwaDemoStore,
  setPwaDemoProfile,
  updatePwaDemoSyncState,
  usePwaDemoStore,
  type DemoDocument,
  type DemoRole,
  type PwaDemoOperationInput,
} from "./pwa-demo-store";
import "./pwa-demo.css";

type View = PwaModuleId;
type PwaTheme = "field-dark" | "solar-light";
const PWA_THEME_STORAGE_KEY = "arcoenergy-pwa-theme";
const getPwaTheme = (): PwaTheme => {
  if (typeof window === "undefined") return "field-dark";
  return window.localStorage.getItem(PWA_THEME_STORAGE_KEY) === "solar-light"
    ? "solar-light"
    : "field-dark";
};
const activityModuleForView: Partial<Record<View, PwaActivityModuleId>> = {
  ventas: "ventas",
  agenda: "agenda",
  cotizador: "ventas",
  cobranza: "cobranza",
  clientes: "clientes",
  proveedores: "proveedores",
  obras: "obras",
  stock: "stock",
  gastos: "gastos",
};

function inferActivityModule(
  prompt: string,
  currentView: View,
): PwaActivityModuleId | null {
  const normalized = prompt.toLocaleLowerCase();
  if (/proveedor/.test(normalized)) return "proveedores";
  if (/cobr|cobro|pago|abono/.test(normalized)) return "cobranza";
  if (/gasto|combustible|vi[aá]tico|factura|comprobante/.test(normalized)) return "gastos";
  if (/stock|material|inventario|herramienta/.test(normalized)) return "stock";
  if (/instal|obra|visita|campo|checklist/.test(normalized)) return "obras";
  if (/cotiz|venta|propuesta|precio|paneles|inversor/.test(normalized)) return "ventas";
  if (/cliente/.test(normalized)) return "clientes";
  return activityModuleForView[currentView] || null;
}

const requestsWorkflowDesign = (prompt: string) =>
  /\b(crea|crear|diseña|diseñar|agrega|agregar|añade|añadir|arma|armar|define|definir)\b/i.test(prompt) &&
  /\b(actividad(?:es)?|workflow(?:s)?|flujo(?:s)?|proceso(?:s)?|formulario(?:s)?)\b/i.test(prompt);

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
type FlowKind = "installation" | "expense" | "quote" | "chat";
type DemoDraft = {
  id: string;
  kind: FlowKind;
  entityId?: string;
  returnView?: View;
  state: PwaWorkbenchState;
  messages: PwaWorkbenchMessage[];
  confirmation?: PwaAgentConfirmation;
  composer: string;
  checklist: Record<string, boolean>;
  action: "checklist" | "consumption" | "return";
  materialId: string;
  quantity: string;
  returnCondition: "usable" | "damaged";
  amount: string;
  category: string;
  description: string;
  receiptName: string;
  customerId: string;
  panelCount: number;
  inverter: string;
  paymentMethod: "Contado" | "Crédito";
  updatedAt?: string;
  attachments?: string[];
};

type NestedWorkflowContext = {
  workflowId: string;
  parentWorkflowId: string;
  parentSlideIndex: number;
  parentValues: PwaWorkflowValues;
};

const DRAFTS_KEY = "arcoenergy-pwa-demo-drafts-v1";
const money = (amount: number) =>
  new Intl.NumberFormat("es-MX", {
    style: "currency",
    currency: "MXN",
    maximumFractionDigits: 0,
  }).format(amount);
const dateLabel = (value: string) =>
  new Intl.DateTimeFormat("es-MX", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
const cleanSampleText = (value: string) =>
  value
    .replace(/\bDEMO[- ]?/gi, "")
    .replace(/\s+/g, " ")
    .trim();
const displayDocumentValue = (value: string | number | boolean) =>
  typeof value === "boolean" ? (value ? "Sí" : "No") : String(value);
const downloadGeneratedDocument = (document: DemoDocument) => {
  const lines = [
    document.title,
    "ArcoEnergy · Documento de actividad",
    new Date(document.createdAt).toLocaleString("es-MX"),
    "",
    ...Object.entries(document.values).map(([key, value]) =>
      `${document.fieldLabels?.[key] || key}: ${displayDocumentValue(value)}`,
    ),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const anchor = window.document.createElement("a");
  anchor.href = url;
  anchor.download = `${document.title.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "documento"}.txt`;
  anchor.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
};
const displayFolio = cleanSampleText;
const makeId = (prefix: string) =>
  `${prefix}-${globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`}`;
const message = (
  role: PwaWorkbenchMessage["role"],
  text: string,
): PwaWorkbenchMessage => ({
  id: makeId("message"),
  role,
  text,
  time: new Intl.DateTimeFormat("es-MX", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date()),
});

function loadDrafts(): Record<string, DemoDraft> {
  try {
    const saved = JSON.parse(localStorage.getItem(DRAFTS_KEY) || "{}") as Record<
      string,
      DemoDraft
    >;
    return { ...makeDemoConversationSeeds(), ...saved };
  } catch {
    return makeDemoConversationSeeds();
  }
}

function initialDraft(kind: FlowKind, entityId?: string): DemoDraft {
  const id = makeId(`demo-${kind}`);
  return {
    id,
    kind,
    entityId,
    state: "ready",
    composer: "",
    messages: [
      message(
        "agent",
        kind === "quote"
          ? "Puedo ayudarte a preparar una propuesta. Primero elige al cliente y revisamos el sistema que necesita."
          : kind === "expense"
            ? "Revisemos el gasto de campo, el proyecto y el comprobante opcional antes de guardarlo en esta historia local."
            : kind === "installation"
              ? "Puedo revisar el avance, los materiales y el siguiente paso de esta instalación contigo."
              : "Cuéntame qué necesitas resolver. Podemos convertirlo en una actividad cuando tengamos claro el siguiente paso.",
      ),
    ],
    checklist: {},
    action: "checklist",
    materialId: "",
    quantity: "",
    returnCondition: "usable",
    amount: "",
    category: "Viáticos",
    description: "",
    receiptName: "",
    customerId: "",
    panelCount: 8,
    inverter: "Inversor residencial 5 kW",
    paymentMethod: "Contado",
    updatedAt: new Date().toISOString(),
  };
}

function makeDemoConversationSeeds(): Record<string, DemoDraft> {
  const samples = [
    {
      id: "demo-chat-quote-summary",
      prompt: "¿Qué incluye la propuesta para Paola Méndez?",
      reply: "La propuesta DEMO considera 8 paneles, un inversor residencial de 5 kW y montaje. Puedes abrir Cotizador AI para revisar el paquete y las formas de pago.",
    },
    {
      id: "demo-chat-customer-followup",
      prompt: "¿Cuándo conviene volver a escribirle a Ernesto Castillo?",
      reply: "La nota de seguimiento DEMO sugiere contactarlo en 7 días. Revisa la bitácora de Ventas antes de enviar un nuevo mensaje.",
    },
    {
      id: "demo-chat-installation-readiness",
      prompt: "¿Qué revisamos antes de la instalación en Tampico?",
      reply: "Confirma la fecha en Agenda, revisa la lista de materiales en Inventario y valida que la cuadrilla tenga la información del cliente.",
    },
    {
      id: "demo-chat-project-expenses",
      prompt: "¿Cómo registramos los viáticos del proyecto?",
      reply: "Captura el gasto como operación, relaciónalo con el proyecto y agrega la referencia del comprobante para que quede en su historial.",
    },
  ];

  return Object.fromEntries(samples.map((sample, index) => {
    const draft = initialDraft("chat");
    const updatedAt = new Date(Date.now() - index * 60 * 60 * 1000).toISOString();
    return [sample.id, {
      ...draft,
      id: sample.id,
      state: "completed",
      messages: [
        message("person", sample.prompt),
        message("agent", sample.reply),
      ],
      updatedAt,
    } satisfies DemoDraft];
  }));
}

export default function PwaDemoApp() {
  const auth = useOptionalAuth();
  const catalogScope = auth?.identity?.organization_id || "demo";
  const store = usePwaDemoStore();
  const requestedDemoProfile = new URLSearchParams(window.location.search).get(
    "profile",
  );
  const [theme, setTheme] = useState<PwaTheme>(getPwaTheme);
  const [view, setView] = useState<View>("hoy");
  const [activeDraft, setActiveDraft] = useState<DemoDraft | null>(null);
  const [homeComposer, setHomeComposer] = useState("");
  const [composerMenuOpen, setComposerMenuOpen] = useState(false);
  const attachmentInput = useRef<HTMLInputElement>(null);
  const [homeAttachment, setHomeAttachment] = useState<File | null>(null);
  const [homeImmersive, setHomeImmersive] = useState(false);
  const [chatHistoryOpen, setChatHistoryOpen] = useState(false);
  const [chatHistoryQuery, setChatHistoryQuery] = useState("");
  const [activeWorkflow, setActiveWorkflow] = useState<WorkflowDefinition | null>(null);
  const [nestedWorkflowContext, setNestedWorkflowContext] = useState<NestedWorkflowContext | null>(null);
  const [workflowInitialValues, setWorkflowInitialValues] = useState<PwaWorkflowValues>({});
  const [workflowProposal, setWorkflowProposal] = useState<{
    moduleId: PwaActivityModuleId;
    activity: WorkflowDefinition;
  } | null>(null);
  const [workflowProposalSaving, setWorkflowProposalSaving] = useState(false);
  const [workflowProposalError, setWorkflowProposalError] = useState("");
  const [workflowDesigning, setWorkflowDesigning] = useState(false);
  const [agentChatBusy, setAgentChatBusy] = useState(false);
  const agentChatBusyRef = useRef(false);
  const [workflowLoginRequest, setWorkflowLoginRequest] = useState<{
    moduleId: PwaActivityModuleId;
    prompt: string;
    draft?: DemoDraft;
  } | null>(null);
  const [workflowLoginError, setWorkflowLoginError] = useState("");
  const [workflowLoginSubmitting, setWorkflowLoginSubmitting] = useState(false);
  const [homeActivities, setHomeActivities] = useState<PwaHomeActivity[]>(() => getPwaHomeActivities(catalogScope));
  const [workflowProgress, setWorkflowProgress] = useState(() => getPwaWorkflowProgress(catalogScope));
  const [drafts, setDrafts] = useState<Record<string, DemoDraft>>(loadDrafts);
  const [browserOnline, setBrowserOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [demoOffline, setDemoOffline] = useState(false);
  const online = browserOnline && !demoOffline;
  const [syncNotice, setSyncNotice] = useState("");
  const [conflictId, setConflictId] = useState("");
  const [demoState, setDemoState] = useState<
    "normal" | "loading" | "error" | "empty"
  >("normal");
  const [notice, setNotice] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [pullDistance, setPullDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const pullStart = useRef<{ x: number; y: number } | null>(null);
  const pullDistanceRef = useRef(0);
  const refreshingRef = useRef(false);
  const canPullToRefresh = !homeImmersive && !activeDraft && !activeWorkflow &&
    !nestedWorkflowContext && !workflowProposal && !workflowProposalSaving &&
    !workflowDesigning && !workflowLoginRequest && !workflowLoginSubmitting &&
    !chatHistoryOpen && !showReset;

  const toggleTheme = () => {
    const nextTheme: PwaTheme = theme === "field-dark" ? "solar-light" : "field-dark";
    window.localStorage.setItem(PWA_THEME_STORAGE_KEY, nextTheme);
    setTheme(nextTheme);
  };

  useEffect(() => {
    const onTouchStart = (event: TouchEvent) => {
      if (!canPullToRefresh || refreshingRef.current || event.touches.length !== 1) return;
      const target = event.target;
      if (target instanceof Element && target.closest(
        "button, input, textarea, select, [role='dialog'], [data-no-pull-refresh], .pwa-demo-chat-history-list",
      )) return;
      if (window.scrollY > 1 || document.documentElement.scrollTop > 1) return;
      const touch = event.touches[0];
      pullStart.current = { x: touch.clientX, y: touch.clientY };
      pullDistanceRef.current = 0;
    };
    const onTouchMove = (event: TouchEvent) => {
      const start = pullStart.current;
      if (!start || !canPullToRefresh || refreshingRef.current || event.touches.length !== 1) return;
      const touch = event.touches[0];
      const deltaY = touch.clientY - start.y;
      const deltaX = touch.clientX - start.x;
      if (deltaY <= 0 || deltaY <= Math.abs(deltaX) * 1.15) return;
      if (window.scrollY > 1 || document.documentElement.scrollTop > 1) return;
      if (deltaY > 8) event.preventDefault();
      const distance = Math.min(70, deltaY * 0.72);
      pullDistanceRef.current = distance;
      setPullDistance(distance);
    };
    const resetPull = () => {
      pullStart.current = null;
      pullDistanceRef.current = 0;
      if (!refreshingRef.current) setPullDistance(0);
    };
    const onTouchEnd = () => {
      if (pullDistanceRef.current >= 59) {
        refreshingRef.current = true;
        setRefreshing(true);
        setPullDistance(64);
        window.setTimeout(() => window.location.reload(), 420);
      } else {
        resetPull();
      }
      pullStart.current = null;
    };
    document.addEventListener("touchstart", onTouchStart, { passive: true });
    document.addEventListener("touchmove", onTouchMove, { passive: false });
    document.addEventListener("touchend", onTouchEnd, { passive: true });
    document.addEventListener("touchcancel", resetPull, { passive: true });
    return () => {
      document.removeEventListener("touchstart", onTouchStart);
      document.removeEventListener("touchmove", onTouchMove);
      document.removeEventListener("touchend", onTouchEnd);
      document.removeEventListener("touchcancel", resetPull);
    };
  }, [canPullToRefresh]);

  const isWorkflowAccessible = (workflowId: string) => {
    const moduleId = PWA_ACTIVITY_MODULE_IDS.find((candidate) =>
      getPwaActivityModule(candidate, catalogScope).activities.some(
        (workflow) => workflow.id === workflowId,
      ),
    );
    return !moduleId || canOpenPwaModule(store.profile, moduleId);
  };
  const accessibleWorkflowProgress = workflowProgress.filter((pending) =>
    isWorkflowAccessible(pending.workflowId),
  );

  const handleRunnerProgress = useCallback((slideIndex: number, values: PwaWorkflowValues, fileNeedsReselection: boolean) => {
    if (!activeWorkflow) return;
    setWorkflowProgress(savePwaWorkflowProgress(activeWorkflow, slideIndex, values, catalogScope, fileNeedsReselection));
  }, [activeWorkflow, catalogScope]);

  const startWorkflowSubprocess = (workflowId: string, parentSlideIndex: number, parentValues: PwaWorkflowValues) => {
    if (!activeWorkflow || !isWorkflowAccessible(workflowId)) {
      setNotice("Tu perfil no tiene acceso a este proceso.");
      return;
    }
    try {
      const parent = activeWorkflow;
      const child = getPwaWorkflow(workflowId, catalogScope);
      removePwaWorkflowProgress(child.id, catalogScope);
      setWorkflowProgress(savePwaWorkflowProgress(parent, parentSlideIndex, parentValues, catalogScope, false));
      setNestedWorkflowContext({
        workflowId: child.id,
        parentWorkflowId: parent.id,
        parentSlideIndex,
        parentValues,
      });
      setWorkflowInitialValues({});
      setActiveWorkflow(child);
    } catch {
      setNotice("No se pudo abrir el proceso de alta de cliente.");
    }
  };

  const openWorkflow = (workflowId: string) => {
    if (!isWorkflowAccessible(workflowId)) {
      setNotice("Tu perfil no tiene acceso a esta actividad.");
      return;
    }
    try {
      setWorkflowInitialValues({});
      setActiveWorkflow(getPwaWorkflow(workflowId, catalogScope));
    } catch {
      setNotice("Esta actividad ya no está disponible en el módulo.");
    }
  };

  const resumeWorkflow = (workflowId: string) => openWorkflow(workflowId);

  const activeWorkflowProgress = activeWorkflow
    ? workflowProgress.find((item) => item.workflowId === activeWorkflow.id)
    : undefined;

  useEffect(() => {
    const refresh = () => setHomeActivities(getPwaHomeActivities(catalogScope));
    refresh();
    return subscribeToPwaActivities(refresh, catalogScope);
  }, [catalogScope]);

  useEffect(() => {
    const refresh = () => setWorkflowProgress(getPwaWorkflowProgress(catalogScope));
    refresh();
    return subscribeToPwaWorkflowProgress(catalogScope, refresh);
  }, [catalogScope]);

  useEffect(() => {
    if (
      !auth?.accessToken ||
      !auth.identity?.permissions.includes("customers:read")
    ) return;
    const controller = new AbortController();
    void Promise.all(PWA_ACTIVITY_MODULE_IDS.map(async (moduleId) => {
      const response = await fetch(
        `/api/v1/agent/workflows?moduleId=${encodeURIComponent(moduleId)}`,
        { headers: { Authorization: `Bearer ${auth.accessToken}` }, signal: controller.signal },
      );
      if (!response.ok) throw new Error("No se pudo sincronizar el catálogo de actividades.");
      const payload: unknown = await response.json();
      if (!isRecord(payload) || payload.moduleId !== moduleId || !Array.isArray(payload.activities)) {
        throw new Error("El catálogo de actividades devolvió una definición inválida.");
      }
      syncPwaModuleActivities(moduleId, payload.activities, catalogScope);
    })).then(() => {
      setHomeActivities(getPwaHomeActivities(catalogScope));
    }).catch((error) => {
      if (error instanceof DOMException && error.name === "AbortError") return;
      setNotice("No se pudo sincronizar el catálogo de GM Agent; siguen disponibles las actividades guardadas en este dispositivo.");
    });
    return () => controller.abort();
  }, [auth?.accessToken, auth?.identity?.organization_id, catalogScope]);

  useEffect(() => {
    if (
      requestedDemoProfile &&
      DEMO_ROLES.includes(requestedDemoProfile as DemoRole) &&
      requestedDemoProfile !== store.profile
    ) {
      setPwaDemoProfile(requestedDemoProfile as DemoRole);
    }
  }, [requestedDemoProfile, store.profile]);

  useEffect(() => {
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(drafts));
    } catch {
      setNotice(
        "No se pudo guardar el borrador en este dispositivo. Mantén esta vista abierta para conservarlo.",
      );
    }
  }, [drafts]);

  useEffect(() => {
    const updateConnection = () => setBrowserOnline(navigator.onLine);
    window.addEventListener("online", updateConnection);
    window.addEventListener("offline", updateConnection);
    return () => {
      window.removeEventListener("online", updateConnection);
      window.removeEventListener("offline", updateConnection);
    };
  }, []);

  useEffect(() => {
    if (!online) return;
    const pending = store.operations
      .filter((item) => item.status === "pending" || item.status === "local")
      .map((item) => item.id);
    if (!pending.length) return;
    const timer = window.setTimeout(() => {
      for (const operationId of pending)
        updatePwaDemoSyncState(operationId, "synced");
      setSyncNotice(
        "La cola cambió a sincronizada en el historial local de esta aplicación. No hubo conexión externa.",
      );
    }, 650);
    return () => window.clearTimeout(timer);
  }, [online, store.operations]);

  const isSales = store.profile === "ventas";
  const selectedInstall = activeDraft?.entityId
    ? store.installations.find((item) => item.id === activeDraft.entityId)
    : undefined;
  const selectedCustomer = selectedInstall
    ? store.customers.find((item) => item.id === selectedInstall.customerId)
    : undefined;
  const project = selectedInstall
    ? store.projects.find((item) => item.id === selectedInstall.projectId)
    : undefined;
  const quoteCustomer = store.customers.find(
    (item) => item.id === activeDraft?.customerId,
  );
  const draftMaterial = activeDraft?.materialId
    ? store.materials.find((item) => item.id === activeDraft.materialId)
    : undefined;
  const draftQuantity = Number(activeDraft?.quantity) || 0;
  const draftStockAfter =
    activeDraft?.action === "consumption"
      ? Math.max(0, (draftMaterial?.availableQuantity || 0) - draftQuantity)
      : activeDraft?.action === "return" &&
          activeDraft.returnCondition === "usable"
        ? (draftMaterial?.availableQuantity || 0) + draftQuantity
        : draftMaterial?.availableQuantity || 0;
  const panelPrice = activeDraft?.panelCount
    ? activeDraft.panelCount * 5550
    : 0;
  const inverterPrice = activeDraft?.inverter.includes("8 kW") ? 13500 : 9500;
  const quoteTotal = panelPrice + inverterPrice + 12000;
  const pendingOperations = store.operations.filter(
    (item) => item.status === "pending" || item.status === "local",
  );
  const conflicted = store.operations.filter(
    (item) => item.status === "conflict",
  );
  const visibleInstallations =
    store.profile === "instalador"
      ? store.installations.filter(
          (item) => item.assignedTo === "Instalador DEMO",
        )
      : store.installations;
  const visibleProjectIds = visibleInstallations.map((item) => item.projectId);
  const visibleActivities =
    store.profile === "instalador"
      ? store.activities.filter((item) =>
          visibleProjectIds.includes(item.projectId),
        )
      : store.activities;
  const openWork = visibleInstallations
    .filter((item) => item.status !== "complete")
    .sort((left, right) => {
      const hasShortage = (installation: typeof left) =>
        installation.materials.some(
          (line) =>
            (store.materials.find((material) => material.id === line.materialId)
              ?.availableQuantity ?? 0) < line.requiredQuantity,
        );
      return (
        Number(hasShortage(right)) - Number(hasShortage(left)) ||
        Date.parse(left.scheduledAt) - Date.parse(right.scheduledAt)
      );
    });
  const installationsWithShortage = openWork.filter((installation) =>
    installation.materials.some((line) => {
      const material = store.materials.find(
        (item) => item.id === line.materialId,
      );
      return !material || material.availableQuantity < line.requiredQuantity;
    }),
  ).length;

  const saveDraft = (next: DemoDraft) => {
    const updated = { ...next, updatedAt: new Date().toISOString() };
    setActiveDraft(updated);
    setDrafts((current) => ({ ...current, [updated.id]: updated }));
  };
  const openQuoteAssistant = () => {
    if (store.profile === "instalador") {
      setView("mas");
      setNotice(
        "El Cotizador AI está disponible para Ventas y Coordinación. Elige un perfil para continuar.",
      );
      return;
    }
    setHomeComposer("");
    openFlow("quote");
  };
  const openFlow = (kind: FlowKind, entityId?: string) => {
    const returnView = view;
    const previous = Object.values(drafts).find(
      (item) =>
        item.kind === kind &&
        item.entityId === entityId &&
        item.state !== "completed" &&
        item.state !== "cancelled",
    );
    const draft = { ...(previous || initialDraft(kind, entityId)), returnView };
    if (kind === "quote" && !draft.customerId && store.customers[0])
      draft.customerId = store.customers[0].id;
    if (kind === "installation" && entityId && !draft.materialId)
      draft.materialId =
        store.installations.find((item) => item.id === entityId)?.materials[0]
          ?.materialId || "";
    setView("hoy");
    setHomeImmersive(true);
    saveDraft(draft);
  };
  const designWorkflowFromConversation = async (
    prompt: string,
    currentDraft?: DemoDraft,
  ) => {
    const moduleId = inferActivityModule(prompt, view);
    if (!moduleId) {
      setNotice("Indica el módulo donde quieres guardar la nueva actividad.");
      return;
    }
    if (!canOpenPwaModule(store.profile, moduleId)) {
      setNotice("Tu perfil no tiene acceso al módulo elegido para esta actividad.");
      return;
    }
    if (!auth) {
      setNotice("Para diseñar una actividad con GM Agent, abre la versión autenticada de desarrollo.");
      return;
    }

    if (auth.loading || !auth.accessToken) {
      setWorkflowLoginError("");
      setWorkflowLoginRequest({ moduleId, prompt, draft: currentDraft });
      return;
    }

    await runWorkflowDesign(moduleId, prompt, currentDraft, auth);
  };

  const runWorkflowDesign = async (
    moduleId: PwaActivityModuleId,
    prompt: string,
    currentDraft: DemoDraft | undefined,
    authenticated: NonNullable<typeof auth>,
  ) => {

    const draft = currentDraft || initialDraft("chat");
    const preparing: DemoDraft = {
      ...draft,
      kind: "chat",
      state: "preparing",
      composer: "",
      messages: [
        ...draft.messages,
        message("person", prompt),
        message("agent", `Voy a diseñar una actividad para ${moduleId}. Te mostraré sus pasos y el resultado antes de guardarla.`),
      ],
    };
    setHomeComposer("");
    setHomeImmersive(true);
    setWorkflowProposal(null);
    setWorkflowProposalError("");
    saveDraft(preparing);
    setWorkflowDesigning(true);
    try {
      const activity = await draftPwaAgentWorkflow(authenticated, moduleId, prompt);
      const ready: DemoDraft = {
        ...preparing,
        state: "proposal",
        messages: [
          ...preparing.messages,
          message("agent", `Preparé “${activity.title}” con ${activity.slides.length} pasos. Revisa el flujo y su resultado antes de confirmar.`),
        ],
      };
      saveDraft(ready);
      setWorkflowProposal({ moduleId, activity });
    } catch (error) {
      const reason = error instanceof Error
        ? error.message
        : "GM Agent no pudo preparar la actividad. Inténtalo de nuevo.";
      saveDraft({
        ...preparing,
        state: "error",
        messages: [...preparing.messages, message("agent", reason)],
      });
    } finally {
      setWorkflowDesigning(false);
    }
  };

  useEffect(() => {
    if (!workflowLoginRequest || auth?.loading || !auth?.accessToken) return;
    const request = workflowLoginRequest;
    setWorkflowLoginRequest(null);
    void runWorkflowDesign(request.moduleId, request.prompt, request.draft, auth);
  }, [workflowLoginRequest, auth?.loading, auth?.accessToken]);

  const submitWorkflowLogin = async (email: string, password: string) => {
    if (!auth) return;
    setWorkflowLoginSubmitting(true);
    setWorkflowLoginError("");
    try {
      await auth.login(email, password, true);
    } catch (error) {
      setWorkflowLoginError(error instanceof Error ? error.message : "No se pudo iniciar sesión.");
    } finally {
      setWorkflowLoginSubmitting(false);
    }
  };

  const cancelWorkflowLogin = () => {
    setWorkflowLoginRequest(null);
    setWorkflowLoginError("");
    setNotice("No se inició sesión. No se creó ni guardó ninguna actividad.");
  };

  const sendAuthenticatedAgentTurn = async (
    draft: DemoDraft,
    prompt: string,
    promptAlreadyInDraft = false,
  ) => {
    if (!auth?.accessToken || agentChatBusyRef.current) return;
    agentChatBusyRef.current = true;
    setAgentChatBusy(true);
    const waiting: DemoDraft = {
      ...draft,
      kind: "chat",
      state: "asking",
      composer: "",
      confirmation: undefined,
      messages: [
        ...draft.messages,
        ...(!promptAlreadyInDraft ? [message("person", prompt)] : []),
        message("agent", "GM Agent está pensando…"),
      ],
    };
    saveDraft(waiting);

    try {
      const result = await sendPwaAgentChat(auth, draft.id, prompt);
      const responseText = result.kind === "content"
        ? result.content
        : [
            result.confirmation.summary || "GM Agent propone una acción y solicita tu confirmación.",
            ...(result.confirmation.details || []),
            "No se ejecutó ningún cambio. La acción requiere una confirmación explícita.",
          ].join("\n\n");
      const completed: DemoDraft = {
        ...waiting,
        confirmation: result.kind === "confirmation" ? result.confirmation : undefined,
        messages: [
          ...waiting.messages.slice(0, -1),
          message("agent", responseText),
        ],
      };
      setDrafts((current) => ({ ...current, [completed.id]: completed }));
      setActiveDraft((current) => current?.id === completed.id ? completed : current);
    } catch (error) {
      const reason = error instanceof Error
        ? error.message
        : "GM Agent no pudo responder en este momento.";
      const failed: DemoDraft = {
        ...waiting,
        state: "error",
        messages: [
          ...waiting.messages.slice(0, -1),
          message("agent", `${reason}\nNo se ejecutó ningún cambio.`),
        ],
      };
      setDrafts((current) => ({ ...current, [failed.id]: failed }));
      setActiveDraft((current) => current?.id === failed.id ? failed : current);
    } finally {
      agentChatBusyRef.current = false;
      setAgentChatBusy(false);
    }
  };

  const confirmAgentAction = async () => {
    if (!auth || !activeDraft || agentChatBusyRef.current) return;
    const draft = activeDraft;
    const confirmation = draft.confirmation;
    if (!confirmation) return;
    agentChatBusyRef.current = true;
    setAgentChatBusy(true);
    const waiting: DemoDraft = {
      ...draft,
      state: "preparing",
      messages: [...draft.messages, message("agent", "Confirmando la acción…")],
    };
    saveDraft(waiting);
    try {
      const result = await confirmPwaAgentChat(auth, draft.id, confirmation);
      saveDraft({
        ...waiting,
        state: "completed",
        confirmation: undefined,
        messages: [...waiting.messages.slice(0, -1), message("agent", result)],
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : "No se pudo confirmar la acción.";
      saveDraft({
        ...waiting,
        state: "error",
        messages: [...waiting.messages.slice(0, -1), message("agent", `${reason}\nNo se confirmó ningún cambio.`)],
      });
    } finally {
      agentChatBusyRef.current = false;
      setAgentChatBusy(false);
    }
  };

  const editAgentAction = (arguments_: Record<string, unknown>) => {
    if (!activeDraft) return;
    if (activeDraft.confirmation?.tool === "arcoenergy.create_customer") {
      const values = Object.fromEntries(Object.entries(arguments_).filter(([, value]) =>
        value === null || typeof value === "string" || typeof value === "number" || typeof value === "boolean",
      )) as PwaWorkflowValues;
      setWorkflowInitialValues(values);
      setActiveWorkflow(getPwaWorkflow("register-customer", catalogScope));
      return;
    }
    const values = Object.entries(arguments_).map(([key, value]) => `${key}: ${String(value ?? "")}`).join("; ");
    const prompt = `Actualiza la propuesta pendiente con estos datos: ${values}`;
    void sendAuthenticatedAgentTurn(activeDraft, prompt);
  };

  const confirmWorkflowProposal = async () => {
    if (!workflowProposal || !auth) return;
    setWorkflowProposalSaving(true);
    setWorkflowProposalError("");
    try {
      const saved = await savePwaAgentWorkflow(
        auth,
        workflowProposal.moduleId,
        workflowProposal.activity,
      );
      setHomeActivities((current) =>
        current.some((activity) => activity.id === saved.activity.id)
          ? current
          : [...current, saved.activity as PwaHomeActivity],
      );
      setWorkflowProposal(null);
      setView(workflowProposal.moduleId);
      setHomeImmersive(false);
      setActiveWorkflow(saved.activity);
      if (!saved.localCatalogUpdated) {
        setNotice("La actividad quedó guardada en la organización. Se actualizará en este dispositivo al sincronizar el catálogo.");
      }
    } catch (error) {
      setWorkflowProposalError(
        error instanceof Error
          ? error.message
          : "No se pudo guardar la actividad. Revisa e inténtalo otra vez.",
      );
    } finally {
      setWorkflowProposalSaving(false);
    }
  };

  const cancelWorkflowProposal = () => {
    setWorkflowProposal(null);
    setWorkflowProposalError("");
    if (activeDraft?.kind === "chat") {
      saveDraft({
        ...activeDraft,
        state: "ready",
        messages: [
          ...activeDraft.messages,
          message("agent", "Descarté la propuesta. No se guardó ninguna actividad."),
        ],
      });
    }
  };

  const startAgentFlow = (prompt = homeComposer) => {
    const normalized = prompt.trim();
    if (requestsWorkflowDesign(normalized)) {
      void designWorkflowFromConversation(normalized);
      return;
    }
    const lower = normalized.toLocaleLowerCase();
    const kind: FlowKind = /cotiz|propuesta|precio|paneles/.test(lower)
      ? "quote"
      : /gasto|vi[aá]tico|combustible|comprobante|ticket/.test(lower)
        ? "expense"
        : /instal|obra|material|checklist|avance|campo/.test(lower)
          ? "installation"
          : "chat";
    if (kind === "quote" && store.profile === "instalador") {
      setHomeImmersive(false);
      setView("mas");
      setNotice(
        "El Cotizador AI está disponible para Ventas y Coordinación. Elige un perfil para continuar.",
      );
      return;
    }
    if (kind === "quote") {
      setHomeComposer("");
      openFlow("quote");
      return;
    }
    const entityId =
      store.installations.find((item) => item.status !== "complete")?.id ||
      store.installations[0]?.id;
    const selectedInstallation = store.installations.find(
      (item) => item.id === entityId,
    );
    const selectedProject = store.projects.find(
      (item) => item.id === selectedInstallation?.projectId,
    );
    const draft = initialDraft(
      kind,
      kind === "chat" ? undefined : entityId,
    );
    const expenseTurn =
      kind === "expense" ? startAdminExpenseConversation(normalized) : null;
    const useAuthenticatedChat = kind === "chat" && Boolean(auth?.accessToken);
    if (kind === "installation" && entityId && !draft.materialId)
      draft.materialId = selectedInstallation?.materials[0]?.materialId || "";
    const agentReply =
      kind === "expense"
        ? `Abrí el gasto ligado a ${selectedProject?.name || "tu instalación activa"}. ${expenseTurn?.reply || "Completa los datos y te muestro el resumen antes de guardarlo."}`
        : kind === "installation"
          ? "Abrí la instalación más próxima. Podemos revisar materiales, marcar avances o registrar una devolución."
          : "Estoy aquí. Cuéntame un poco más y te ayudo a ordenar los siguientes pasos.";
    const started = {
      ...draft,
      state: expenseTurn?.readyToReview
        ? ("ready" as const)
        : ("asking" as const),
      composer: "",
      amount: expenseTurn?.details.amount || draft.amount,
      category: expenseTurn?.details.category || draft.category,
      description: expenseTurn?.details.description || draft.description,
      attachments: homeAttachment
        ? [...(draft.attachments || []), homeAttachment.name]
        : draft.attachments || [],
      messages: [
        ...(normalized ? [] : draft.messages),
        ...(normalized ? [message("person", normalized)] : []),
        ...(homeAttachment
          ? [message("person", `Archivo adjunto: ${homeAttachment.name}`)]
          : []),
        ...(!useAuthenticatedChat ? [message("agent", agentReply)] : []),
      ],
    };
    setHomeComposer("");
    setHomeAttachment(null);
    setHomeImmersive(true);
    saveDraft(started);
    if (useAuthenticatedChat && normalized) {
      void sendAuthenticatedAgentTurn(started, normalized, true);
    }
  };
  const selectAgentPrompt = (prompt: string) => {
    const normalized = prompt.trim();
    if (!normalized) return;
    setHomeComposer(normalized);
    setHomeImmersive(true);
  };
  const closeFlow = () => {
    const returnView = activeDraft?.returnView || "hoy";
    setActiveDraft(null);
    setView(returnView);
    setHomeComposer("");
    setHomeAttachment(null);
    setComposerMenuOpen(false);
    setHomeImmersive(false);
  };
  const changeProfile = (profile: DemoRole) => {
    setPwaDemoProfile(profile);
    if (!canOpenPwaModule(profile, view)) setView("hoy");
  };
  const cancelFlow = () => {
    if (!activeDraft) return;
    const next = {
      ...activeDraft,
      state: "cancelled" as const,
      messages: [
        ...activeDraft.messages,
        message(
          "system",
          "La propuesta se canceló. No se cambió la historia local.",
        ),
      ],
    };
    saveDraft(next);
  };
  const editFlow = () => {
    if (!activeDraft) return;
    saveDraft({
      ...activeDraft,
      state: "ready",
      messages: [
        ...activeDraft.messages,
        message(
          "system",
          "La propuesta vuelve a edición. Puedes cambiar los datos antes de confirmar.",
        ),
      ],
    });
  };

  const setSyncForOperation = (id: string, offline: boolean) => {
    updatePwaDemoSyncState(id, "pending");
    if (offline) {
      setSyncNotice("Guardado en este dispositivo · Pendiente de sincronizar.");
      return;
    }
    setSyncNotice(
      "Guardado en este dispositivo · actualización local en curso.",
    );
  };

  const commitOperations = (inputs: PwaDemoOperationInput[]) => {
    for (const input of inputs) {
      applyPwaDemoOperation(input);
      setSyncForOperation(input.operationId, !online);
    }
  };
  const completeWorkflow = (workflow: WorkflowDefinition, values: PwaWorkflowValues) => {
    const mappedOutput = Object.fromEntries(
      Object.entries(workflow.output.fields).flatMap(([key, source]) => {
        const value = resolveWorkflowOutputValue(source, values, workflow.output.fields);
        return value === undefined || value === null
          ? []
          : [[key, value] as const];
      }),
    );
    if (workflow.output.kind === "quote") {
      const customerId = String(mappedOutput.customerId || "");
      const panelCount = Number(mappedOutput.panelCount);
      const inverter = String(mappedOutput.inverter || "");
      const paymentMethod = String(mappedOutput.paymentMethod || "") as "Contado" | "Crédito";
      const total = Number(mappedOutput.total);
      if (
        !store.customers.some((customer) => customer.id === customerId) ||
        !Number.isFinite(panelCount) || panelCount <= 0 ||
        !inverter || !["Contado", "Crédito"].includes(paymentMethod) ||
        !Number.isFinite(total) || total < 0
      ) {
        throw new Error("El resultado de cotización no contiene los datos necesarios para guardarla.");
      }
      const operationId = makeId("quote");
      applyPwaDemoOperation({ operationId, kind: "quote", customerId, panelCount, inverter, paymentMethod, total, actor: `${store.profile} DEMO` });
      setSyncForOperation(operationId, !online);
      return;
    }
    if (workflow.output.kind === "document" || workflow.output.kind === "activity") {
      applyPwaDemoWorkflow(workflow.id, values);
      const normalizedValues = Object.fromEntries(
        Object.entries(mappedOutput).filter(([, value]) =>
          typeof value === "string" || typeof value === "number" || typeof value === "boolean",
        ),
      ) as Record<string, string | number | boolean>;
      if (Object.keys(normalizedValues).length === 0) {
        throw new Error("El resultado no contiene datos para guardar.");
      }
      const customerIdValue = normalizedValues.customerId;
      const customerName = String(normalizedValues.customerName || "");
      const customerId = store.customers.find(
        (customer) => customer.id === customerIdValue || customer.name.toLocaleLowerCase() === customerName.toLocaleLowerCase(),
      )?.id;
      const fieldLabels = Object.fromEntries(
        Object.entries(workflow.output.fields).map(([key, source]) => [
          key,
          workflow.slides.flatMap((slide) => slide.fields).find((field) => field.id === source)?.label ||
            (key === "total" ? "Importe total" : key.replace(/([A-Z])/g, " $1").replace(/^./, (first) => first.toLocaleUpperCase())),
        ]),
      );
      const operationId = makeId("document");
      applyPwaDemoOperation({
        operationId,
        kind: "document",
        workflowId: workflow.id,
        templateId: workflow.output.templateId,
        outputKind: workflow.output.kind,
        title: workflow.output.title,
        values: normalizedValues,
        fieldLabels,
        customerId,
        actor: `${store.profile} DEMO`,
      });
      setSyncForOperation(operationId, !online);
      return;
    }
    throw new Error("Este tipo de resultado aún no tiene una acción configurada.");
  };

  const confirmFlow = () => {
    if (!activeDraft) return;
    const draft = activeDraft;
    const inputs: PwaDemoOperationInput[] = [];
    const actor = `${store.profile} DEMO`;
    if (draft.kind === "installation" && selectedInstall) {
      for (const [checklistId, done] of Object.entries(draft.checklist)) {
        const original = selectedInstall.checklist.find(
          (item) => item.id === checklistId,
        );
        if (original && original.done !== done)
          inputs.push({
            operationId: `${draft.id}-check-${checklistId}`,
            kind: "checklist",
            installationId: selectedInstall.id,
            checklistId,
            done,
            actor,
          });
      }
      const quantity = Number(draft.quantity);
      if (draft.action === "consumption" && quantity > 0)
        inputs.push({
          operationId: `${draft.id}-consume`,
          kind: "consumption",
          installationId: selectedInstall.id,
          materialId: draft.materialId,
          quantity,
          actor,
        });
      if (draft.action === "return" && quantity > 0)
        inputs.push({
          operationId: `${draft.id}-return`,
          kind: "return",
          installationId: selectedInstall.id,
          materialId: draft.materialId,
          quantity,
          condition: draft.returnCondition,
          actor,
        });
      if (!inputs.length) {
        setNotice(
          "Marca un paso o registra material antes de preparar el resultado.",
        );
        setActiveDraft({ ...draft, state: "asking" });
        return;
      }
    } else if (draft.kind === "expense" && selectedInstall) {
      const amount = Number(draft.amount);
      if (!(amount > 0) || !draft.description.trim()) {
        setNotice("Completa monto y descripción para revisar el gasto.");
        setActiveDraft({ ...draft, state: "asking" });
        return;
      }
      inputs.push({
        operationId: `${draft.id}-expense`,
        kind: "expense",
        installationId: selectedInstall.id,
        amount,
        category: draft.category,
        description: draft.description.trim(),
        receiptName: draft.receiptName || undefined,
        actor,
      });
    } else if (draft.kind === "quote") {
      if (!draft.customerId || !draft.inverter) {
        setNotice("Selecciona cliente e inversor para preparar la propuesta.");
        setActiveDraft({ ...draft, state: "asking" });
        return;
      }
      inputs.push({
        operationId: `${draft.id}-quote`,
        kind: "quote",
        customerId: draft.customerId,
        panelCount: draft.panelCount,
        inverter: draft.inverter,
        paymentMethod: draft.paymentMethod,
        total: quoteTotal,
        actor,
      });
    }
    commitOperations(inputs);
    saveDraft({
      ...draft,
      state: "completed",
      messages: [
        ...draft.messages,
        message(
          "system",
          "Resultado guardado en esta sesión local. La operación no salió de este dispositivo ni se envió a un servicio externo.",
        ),
      ],
    });
    setNotice(
      "Resultado guardado. Al volver, la actividad y el historial muestran el cambio.",
    );
  };

  const prepareFlow = () => {
    if (!activeDraft) return;
    if (
      activeDraft.kind === "expense" &&
      (!(Number(activeDraft.amount) > 0) || !activeDraft.description.trim())
    ) {
      saveDraft({ ...activeDraft, state: "asking" });
      setNotice(
        "Falta monto o descripción. La captura permanece guardada en este dispositivo.",
      );
      return;
    }
    if (
      activeDraft.kind === "installation" &&
      selectedInstall &&
      !Object.entries(activeDraft.checklist).some(
        ([id, done]) =>
          selectedInstall.checklist.find((item) => item.id === id)?.done !==
          done,
      ) &&
      Number(activeDraft.quantity) <= 0
    ) {
      saveDraft({ ...activeDraft, state: "asking" });
      setNotice(
        "Marca un paso del checklist o captura una cantidad para continuar.",
      );
      return;
    }
    if (
      activeDraft.kind === "installation" &&
      activeDraft.action !== "checklist"
    ) {
      const material = store.materials.find(
        (item) => item.id === activeDraft.materialId,
      );
      const quantity = Number(activeDraft.quantity) || 0;
      const remaining = selectedInstall?.materials.find(
        (item) => item.materialId === activeDraft.materialId,
      );
      const availableToReturn = Math.max(
        0,
        (remaining?.consumedQuantity || 0) - (remaining?.returnedQuantity || 0),
      );
      if (
        !material ||
        quantity <= 0 ||
        (activeDraft.action === "consumption" &&
          quantity > material.availableQuantity) ||
        (activeDraft.action === "return" && quantity > availableToReturn)
      ) {
        saveDraft({ ...activeDraft, state: "blocked" });
        setNotice(
          activeDraft.action === "consumption"
            ? "La cantidad supera la disponibilidad. Corrige la captura para seguir."
            : "La devolución supera el consumo registrado para esta orden. Corrige la cantidad para seguir.",
        );
        return;
      }
    }
    const preparing = {
      ...activeDraft,
      state: "preparing" as const,
      messages: [
        ...activeDraft.messages,
        message(
          "agent",
          "Estoy preparando el resumen de esta actividad para que lo revises antes de confirmar.",
        ),
      ],
    };
    saveDraft(preparing);
    window.setTimeout(() => {
      const proposal = {
        ...preparing,
        state: "proposal" as const,
        updatedAt: new Date().toISOString(),
        messages: [
          ...preparing.messages,
          message(
            "agent",
            proposalText(preparing, selectedInstall, quoteTotal),
          ),
        ],
      };
      setDrafts((current) => ({ ...current, [proposal.id]: proposal }));
      setActiveDraft((current) =>
        current?.id === proposal.id ? proposal : current,
      );
    }, 480);
  };

  const sendMessage = () => {
    if (!activeDraft?.composer.trim()) return;
    const text = activeDraft.composer.trim();
    if (activeDraft.kind === "chat" && requestsWorkflowDesign(text)) {
      void designWorkflowFromConversation(text, activeDraft);
      return;
    }
    if (activeDraft.kind === "chat" && auth?.accessToken) {
      void sendAuthenticatedAgentTurn(activeDraft, text);
      return;
    }
    if (activeDraft.kind === "expense") {
      const turn = continueAdminExpenseConversation(
        {
          amount: activeDraft.amount,
          category: activeDraft.category,
          description: activeDraft.description,
        },
        text,
      );
      const details = turn.applyRequested
        ? {
            amount: activeDraft.amount,
            category: activeDraft.category,
            description: activeDraft.description,
          }
        : turn.details;
      saveDraft({
        ...activeDraft,
        amount: details.amount,
        category: details.category,
        description: details.description,
        composer: "",
        state: turn.readyToReview ? "ready" : "asking",
        messages: [
          ...activeDraft.messages,
          message("person", text),
          message(
            "agent",
            turn.applyRequested
              ? `Listo para revisar: ${formatAdminExpenseSummary(details)}. Revisa la propuesta y confirma para aplicarla únicamente en esta sesión local.`
              : turn.reply,
          ),
        ],
      });
      return;
    }
    const response = activeDraft.kind === "chat"
      ? "Ya tengo el contexto de esta conversación. Podemos seguir afinando la solicitud o convertirla en una actividad guiada."
      : text.toLocaleLowerCase().includes("falt")
      ? "Veo material por debajo del mínimo. Puedo dejar una alerta de coordinación; no estoy enviando una notificación real."
      : activeDraft.kind === "quote"
        ? "Revisa el cliente, la cantidad de paneles, el inversor y el importe en los detalles de la propuesta."
        : "Tomé la instrucción como contexto para esta actividad. Revisa los detalles antes de confirmar.";
    saveDraft({
      ...activeDraft,
      composer: "",
      state: activeDraft.state === "ready" ? "asking" : activeDraft.state,
      messages: [
        ...activeDraft.messages,
        message("person", text),
        message("agent", response),
      ],
    });
  };

  const simulateConflict = () => {
    const latest = store.operations[store.operations.length - 1];
    if (!latest) {
      setNotice(
        "Primero registra un consumo o gasto para crear un caso de conflicto recuperable.",
      );
      return;
    }
    updatePwaDemoSyncState(latest.id, "conflict");
    setConflictId(latest.id);
    setSyncNotice("Revisar conflicto · Se conserva tu captura local .");
  };

  const retryPending = () => {
    if (!online) {
      setNotice("Activa la conexión simulada para reintentar la cola.");
      return;
    }
    for (const operation of store.operations.filter(
      (item) => item.status === "pending" || item.status === "local",
    )) {
      updatePwaDemoSyncState(operation.id, "synced");
    }
    setSyncNotice(
      "Pendientes resueltos en el historial local. No hubo conexión externa.",
    );
  };

  const notifyCoordination = (installationId: string) => {
    const operationId = makeId("shortage-demo");
    applyPwaDemoOperation({
      operationId,
      kind: "checklist",
      installationId,
      checklistId: "materials",
      done: false,
      actor: "Instalador DEMO",
    });
    setSyncForOperation(operationId, !online);
    setNotice(
      "Faltante pendiente para coordinación. No se envió un aviso externo.",
    );
  };

  const handleComposer = (value: string) => {
    if (activeDraft) saveDraft({ ...activeDraft, composer: value });
  };
  const patchDraft = (patch: Partial<DemoDraft>) => {
    if (activeDraft) saveDraft({ ...activeDraft, ...patch });
  };
  const storageSummary = `${pendingOperations.length} pendientes · ${conflicted.length} por revisar`;
  const quoteDrafts = Object.values(drafts).filter(
    (item) =>
      item.kind === "quote" &&
      item.state !== "cancelled" &&
      item.state !== "completed",
  );
  const chatHistoryDrafts = Object.values(drafts).sort(
    (left, right) =>
      (Date.parse(right.updatedAt || "") || 0) -
      (Date.parse(left.updatedAt || "") || 0),
  );
  const chatTitle = (draft: DemoDraft) =>
    cleanSampleText(
      draft.messages.find((item) => item.role === "person")?.text ||
        (draft.kind === "quote"
          ? "Cotizador AI"
          : draft.kind === "expense"
            ? "Registro de gasto"
            : draft.kind === "installation"
              ? "Instalación"
              : "Nueva conversación"),
    ).slice(0, 64);
  const chatSubtitle = (draft: DemoDraft) => {
    const latest =
      draft.messages[draft.messages.length - 1]?.text || "Borrador guardado";
    return cleanSampleText(latest).slice(0, 88);
  };
  const visibleChats = chatHistoryDrafts.filter((draft) =>
    `${chatTitle(draft)} ${chatSubtitle(draft)}`
      .toLocaleLowerCase()
      .includes(chatHistoryQuery.trim().toLocaleLowerCase()),
  );
  const closeChatHistory = () => {
    setChatHistoryOpen(false);
    setChatHistoryQuery("");
    if (!activeDraft) {
      setHomeImmersive(false);
      setHomeComposer("");
      setHomeAttachment(null);
    }
  };
  const logoutFromDrawer = async () => {
    closeChatHistory();
    if (auth) await auth.logout();
    window.location.replace(import.meta.env.DEV ? "/app/?auth=app" : "/app/");
  };
  const resumeChat = (draft: DemoDraft) => {
    setView("hoy");
    setHomeComposer("");
    setHomeImmersive(true);
    setChatHistoryOpen(false);
    setChatHistoryQuery("");
    setActiveDraft(draft);
  };
  const startNewChat = () => {
    const draft = initialDraft("chat");
    setHomeComposer("");
    setHomeImmersive(true);
    setChatHistoryOpen(false);
    setChatHistoryQuery("");
    setView("hoy");
    saveDraft(draft);
  };

  const stateContent = (children: ReactNode) => {
    if (demoState === "loading")
      return (
        <div className="pwa-demo-state-card">
          <span className="pwa-demo-spinner" aria-hidden="true" />
          <strong>Cargando actividad…</strong>
          <p>
            Tu información se mantiene en este dispositivo mientras carga la
            vista.
          </p>
          <button
            className="pwa-demo-button"
            onClick={() => {
              setDemoState("normal");
              setView("hoy");
            }}
          >
            Volver a Hoy
          </button>
        </div>
      );
    if (demoState === "error")
      return (
        <div className="pwa-demo-state-card" role="alert">
          <span aria-hidden="true">⚠</span>
          <strong>No se pudo abrir esta vista</strong>
          <p>
            El borrador local permanece guardado. Puedes reintentar sin perder
            la captura.
          </p>
          <button
            className="pwa-demo-button"
            onClick={() => setDemoState("normal")}
          >
            Reintentar
          </button>
        </div>
      );
    if (demoState === "empty")
      return (
        <div className="pwa-demo-state-card">
          <span aria-hidden="true">⌂</span>
          <strong>Sin actividades en esta vista</strong>
          <p>Vuelve a Home o inicia una actividad desde el agente.</p>
          <button
            className="pwa-demo-button"
            onClick={() => {
              setDemoState("normal");
              setView("hoy");
            }}
          >
            Ir a Hoy
          </button>
        </div>
      );
    return children;
  };

  const moduleItems: PwaTopNavigationItem[] = [
    { id: "hoy", label: "Home", icon: "⌂" },
    { id: "agenda", label: "Agenda", icon: "◷" },
    { id: "ventas", label: "Ventas" },
    { id: "cobranza", label: "Cobranza" },
    { id: "clientes", label: "Clientes" },
    { id: "proveedores", label: "Proveedores" },
    { id: "obras", label: "Operación" },
    { id: "stock", label: "Inventario" },
    { id: "gastos", label: "Gastos" },
  ];
  const demoProfileLabels: Record<DemoRole, string> = {
    admin: "Admin · Dueño",
    contador: "Contador",
    instalador: "Instalador",
    ventas: "Ventas",
    coordinacion: "Coordinación",
  };

  const title =
    view === "hoy"
      ? "Home"
      : view === "cobranza"
        ? "Cobranza"
        : view === "agenda"
          ? "Agenda"
        : view === "clientes"
          ? "Clientes"
          : view === "proveedores"
            ? "Proveedores"
          : view === "ventas"
            ? "Ventas"
            : view === "marketing"
              ? "Marketing"
              : view === "obras"
                ? "Operación"
                : view === "cotizador"
                  ? "Cotizador"
                  : view === "stock"
                    ? "Inventario"
                    : view === "gastos"
                      ? "Gastos"
                      : view === "historial"
                        ? "Actividad"
                        : "Más";
  const currentActivityModuleId = activityModuleForView[view];
  const currentModuleActivities = currentActivityModuleId
    ? getPwaActivityModule(currentActivityModuleId, catalogScope).activities
    : [];
  const primaryModuleWorkflow = currentModuleActivities[0];
  const workbenchSuggestions = currentActivityModuleId
    ? getPwaActivityModule(currentActivityModuleId, catalogScope).suggestions
    : getPwaHomeSuggestions();

  return (
    <div
      data-pwa-theme={theme}
      className={`pwa-demo-app${view !== "hoy" ? " is-module-view" : ""}${homeImmersive ? " is-agent-immersive" : ""}`}
    >
      <PwaDemoTopNavigation
        view={view}
        items={moduleItems.filter((item) => canOpenPwaModule(store.profile, item.id))}
        immersive={homeImmersive}
        theme={theme}
        onToggleTheme={toggleTheme}
        conversationTitle={activeDraft ? chatTitle(activeDraft) : homeImmersive ? title : undefined}
        onOpenHistory={() => {
          setChatHistoryQuery("");
          setChatHistoryOpen(true);
        }}
        onSelectModule={(id) => {
          setView(id);
          setComposerMenuOpen(false);
          setHomeImmersive(false);
        }}
        onCloseImmersive={() => {
          if (activeDraft) closeFlow();
          else {
            setHomeComposer("");
            setHomeAttachment(null);
            setComposerMenuOpen(false);
            setHomeImmersive(false);
          }
          if (document.activeElement instanceof HTMLElement)
            document.activeElement.blur();
        }}
      />
      {(pullDistance > 0 || refreshing) && (
        <div
          className={`pwa-demo-pull-indicator${refreshing ? " is-refreshing" : ""}`}
          role="status"
          aria-live="polite"
          style={{
            "--pull-distance": `${pullDistance}px`,
            "--pull-progress": Math.min(1, pullDistance / 64),
          } as CSSProperties}
        >
          <span aria-hidden="true">↻</span>
          {refreshing ? "Actualizando" : pullDistance >= 59 ? "Suelta para actualizar" : "Desliza para actualizar"}
        </div>
      )}

      <main className="pwa-demo-main" id="pwa-demo-main">
        {view !== "hoy" && (
          <header className="pwa-demo-module-heading">
            <h1>{title}</h1>
            <button
              className="pwa-demo-module-close"
              type="button"
              aria-label="Cerrar módulo y volver a Home"
              onClick={() => {
                setView("hoy");
                setHomeImmersive(false);
              }}
            >
              <span aria-hidden="true">×</span>
            </button>
          </header>
        )}

        {currentActivityModuleId && view !== "ventas" && primaryModuleWorkflow && (
          <button
            className="pwa-demo-module-primary-action"
            type="button"
            onClick={() => openWorkflow(primaryModuleWorkflow.id)}
          >
            <span className="pwa-demo-module-primary-icon" aria-hidden="true">+</span>
            <span className="pwa-demo-module-primary-copy">
              <strong>{primaryModuleWorkflow.home?.label || primaryModuleWorkflow.title}</strong>
            </span>
          </button>
        )}

        {notice && (
          <div className="pwa-demo-toast" role="status">
            <span aria-hidden="true">ⓘ</span>
            {notice}
            <button
              type="button"
              aria-label="Cerrar aviso"
              onClick={() => setNotice("")}
            >
              ×
            </button>
          </div>
        )}
        {syncNotice && (
          <div className="pwa-demo-sync-note" role="status">
            <span aria-hidden="true">↻</span>
            {syncNotice}
            <button
              type="button"
              aria-label="Cerrar aviso de sincronización"
              onClick={() => setSyncNotice("")}
            >
              ×
            </button>
          </div>
        )}

        {view === "hoy" && store.profile === "admin" && (
          <PwaAdminHome
            state={store}
            onOpenQuotes={() => setView("cotizador")}
            onOpenOperations={() => setView("obras")}
            onOpenInstallation={(id) => openFlow("installation", id)}
            onOpenExpenses={() => setView("gastos")}
            onOpenActivity={() => setView("historial")}
            activities={homeActivities}
            pendingWorkflows={accessibleWorkflowProgress}
            suggestions={getPwaHomeSuggestions()}
            onStartActivity={openWorkflow}
            onResumeWorkflow={resumeWorkflow}
            onSelectPrompt={selectAgentPrompt}
          />
        )}

        {view === "hoy" && store.profile !== "admin" && (
          <section
            className="pwa-demo-home-dashboard"
            aria-label="Resumen de hoy"
          >
            <div className="pwa-demo-home-welcome">
              <h1>Buen día</h1>
              <p>Tu espacio de trabajo está listo.</p>
            </div>
            <div className="pwa-demo-home-indicators">
              <article>
                <strong>{openWork.length}</strong>
                <span>Instalaciones</span>
              </article>
              <article>
                <strong>{installationsWithShortage}</strong>
                <span>Órdenes con faltante</span>
              </article>
              <article>
                <strong>{pendingOperations.length}</strong>
                <span>Pendientes</span>
              </article>
            </div>
            <PwaAgenticWelcome
              suggestions={getPwaHomeSuggestions()}
              onSelectPrompt={selectAgentPrompt}
            />
            {accessibleWorkflowProgress.length > 0 && (
              <section className="pwa-admin-home-pending" aria-labelledby="pwa-demo-home-pending-title">
                <div className="pwa-admin-home-section-heading">
                  <div><h2 id="pwa-demo-home-pending-title">Actividades pendientes</h2></div>
                  <span className="pwa-admin-home-count" aria-label={`${accessibleWorkflowProgress.length} actividades pendientes`}>{accessibleWorkflowProgress.length}</span>
                </div>
                <div className="pwa-admin-home-action-list">
                  {accessibleWorkflowProgress.map((pending) => (
                    <button className="pwa-admin-home-action" type="button" key={pending.workflowId} onClick={() => resumeWorkflow(pending.workflowId)}>
                      <span className="pwa-admin-home-action-icon" aria-hidden="true">↗</span>
                      <span className="pwa-admin-home-action-copy">
                        <strong>Continuar {pending.workflowTitle}</strong>
                        <small>Paso {pending.slideIndex + 1} de {pending.slideCount}</small>
                      </span>
                      <span className="pwa-admin-home-action-arrow" aria-hidden="true">›</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
            <button
              className="pwa-demo-home-quote-preview"
              type="button"
              onClick={openQuoteAssistant}
            >
              <span className="pwa-demo-home-quote-mark" aria-hidden="true">
                ✦
              </span>
              <span>
                <strong>Cotizador AI</strong>
                <small>
                  {store.profile === "instalador"
                    ? "Disponible en los perfiles de Ventas y Coordinación"
                    : `${store.quotes.length} propuestas · inicia una nueva con el agente`}
                </small>
              </span>
              <span className="pwa-demo-home-quote-arrow" aria-hidden="true">
                ↗
              </span>
            </button>
            {openWork.slice(0, 1).map((installation) => {
              const customer = store.customers.find(
                (item) => item.id === installation.customerId,
              );
              return (
                <article
                  className="pwa-demo-home-installation"
                  key={installation.id}
                >
                  <div className="pwa-demo-home-installation-copy">
                    <strong>{customer?.name || "Instalación asignada"}</strong>
                    <span>
                      {customer?.city || "Ubicación pendiente"} ·{" "}
                      {dateLabel(installation.scheduledAt)}
                    </span>
                    <small>{installation.systemSummary}</small>
                  </div>
                  <button
                    type="button"
                    onClick={() => openFlow("installation", installation.id)}
                  >
                    Abrir instalación <span aria-hidden="true">→</span>
                  </button>
                </article>
              );
            })}
          </section>
        )}

        {view === "ventas" && (
          <PwaSalesModule
            state={store}
            onRegisterSale={() => openWorkflow("register-sale")}
          />
        )}

        {view === "agenda" && (
          <PwaAgendaModule
            events={store.agendaEvents}
            customers={store.customers}
            projects={store.projects}
          />
        )}

        {(view === "cobranza" ||
          view === "clientes" ||
          view === "proveedores") && (
          <PwaAdminBusinessModules
            state={store}
            kind={view}
            onOpenExpenses={() => setView("gastos")}
          />
        )}

        {view === "marketing" && store.profile === "instalador" && (
          <section className="pwa-demo-marketing-view">
            <div className="pwa-demo-marketing-intro">
              <h2>Este espacio requiere otro perfil</h2>
            </div>
            <button
              className="pwa-demo-button"
              type="button"
              onClick={() => setView("mas")}
            >
              Cambiar perfil
            </button>
          </section>
        )}

        {view === "marketing" && store.profile !== "instalador" && (
          <section className="pwa-demo-marketing-view">
            <div className="pwa-demo-marketing-metrics">
              <article>
                <strong>{store.customers.length}</strong>
                <span>Clientes</span>
              </article>
              <article>
                <strong>
                  {
                    store.quotes.filter((quote) => quote.status !== "cancelled")
                      .length
                  }
                </strong>
                <span>Propuestas activas</span>
              </article>
              <article>
                <strong>
                  {money(
                    store.quotes.reduce(
                      (total, quote) => total + quote.total,
                      0,
                    ),
                  )}
                </strong>
                <span>Valor cotizado</span>
              </article>
            </div>
            <div className="pwa-demo-marketing-actions">
              <button
                className="pwa-demo-button"
                type="button"
                onClick={() => openFlow("quote")}
              >
                Preparar cotización
              </button>
              <button
                className="pwa-demo-text-button"
                type="button"
                onClick={() => setView("cotizador")}
              >
                Ver propuestas
              </button>
            </div>
            <div className="pwa-demo-marketing-customers">
              {store.customers.map((customer) => {
                const customerQuotes = store.quotes.filter(
                  (quote) => quote.customerId === customer.id,
                );
                return (
                  <article key={customer.id}>
                    <span className="pwa-demo-marketing-avatar">
                      {customer.name
                        .split(" ")
                        .map((part) => part[0])
                        .slice(0, 2)
                        .join("")}
                    </span>
                    <div>
                      <strong>{customer.name}</strong>
                      <small>
                        {customer.city} ·{" "}
                        {customerQuotes.length
                          ? `${customerQuotes.length} propuesta(s)`
                          : "Sin propuestas recientes"}
                      </small>
                    </div>
                    <span aria-hidden="true">↗</span>
                  </article>
                );
              })}
            </div>
          </section>
        )}

        {view === "obras" &&
          stateContent(
            <section className="pwa-demo-list-view">
              {visibleInstallations.map((installation) => {
                const customer = store.customers.find(
                  (item) => item.id === installation.customerId,
                );
                const shortage = installation.materials.some(
                  (line) =>
                    (store.materials.find((item) => item.id === line.materialId)
                      ?.availableQuantity || 0) < line.requiredQuantity,
                );
                return (
                  <article className="pwa-demo-list-card" key={installation.id}>
                    <div>
                      <span className="pwa-demo-list-icon" aria-hidden="true">
                        ⌂
                      </span>
                      <span>
                        <strong>
                          {customer?.name} <small></small>
                        </strong>
                        <p>
                          {displayFolio(installation.folio)} ·{" "}
                          {customer?.address}
                        </p>
                        <p>
                          {dateLabel(installation.scheduledAt)} ·{" "}
                          {installation.systemSummary}
                        </p>
                        <p>
                          {
                            installation.checklist.filter((item) => item.done)
                              .length
                          }
                          /{installation.checklist.length} pasos ·{" "}
                          {installation.progress !== undefined && `${installation.progress}% avance · `}
                          {shortage
                            ? "Material insuficiente"
                            : "Materiales por revisar"}
                        </p>
                      </span>
                    </div>
                    <button
                      className="pwa-demo-button"
                      onClick={() => openFlow("installation", installation.id)}
                    >
                      Revisar trabajo
                    </button>
                  </article>
                );
              })}
            </section>,
          )}

        {view === "cotizador" &&
          stateContent(
            <section className="pwa-demo-list-view">
              {store.quotes.map((quote) => (
                <article className="pwa-demo-quote-row" key={quote.id}>
                  <span className="pwa-demo-quote-mark" aria-hidden="true">
                    ◇
                  </span>
                  <div>
                    <strong>
                      {quote.customerName} · {quote.city}
                    </strong>
                    <small>
                      {quote.panelCount} paneles · {quote.inverter} ·{" "}
                      {quote.status === "ready" ? "Lista " : "Borrador "}
                    </small>
                  </div>
                  <b>{money(quote.total)}</b>
                </article>
              ))}
              {quoteDrafts.map((draft) => (
                <article className="pwa-demo-quote-row" key={draft.id}>
                  <span className="pwa-demo-quote-mark" aria-hidden="true">
                    ◌
                  </span>
                  <div>
                    <strong>
                      Borrador ·{" "}
                      {store.customers.find(
                        (item) => item.id === draft.customerId,
                      )?.name || "Cliente"}
                    </strong>
                    <small>Captura local guardada · puedes retomarla</small>
                  </div>
                  <button onClick={() => setActiveDraft(draft)}>Retomar</button>
                </article>
              ))}
            </section>,
          )}

        {view === "stock" &&
          stateContent(
            <section className="pwa-demo-list-view">
              {store.materials.map((material) => (
                <article className="pwa-demo-material-row" key={material.id}>
                  <span className="pwa-demo-material-icon" aria-hidden="true">
                    ▦
                  </span>
                  <div>
                    <strong>{material.name}</strong>
                    <small>
                      {" "}
                      · {material.reservedQuantity} reservados · mínimo{" "}
                      {material.minimumQuantity}
                    </small>
                  </div>
                  <b
                    className={
                      material.availableQuantity <= material.minimumQuantity
                        ? "is-low"
                        : ""
                    }
                  >
                    {material.availableQuantity} {material.unit}
                  </b>
                  <button
                    className="pwa-demo-row-action"
                    onClick={() =>
                      openFlow("installation", store.installations[0]?.id)
                    }
                  >
                    Registrar consumo
                  </button>
                </article>
              ))}
            </section>,
          )}

        {view === "gastos" &&
          stateContent(
            <section className="pwa-demo-list-view">
              {store.expenses.filter(
                (expense) =>
                  store.profile !== "instalador" ||
                  store.installations.some(
                    (item) =>
                      item.id === expense.installationId &&
                      item.assignedTo === "Instalador DEMO",
                  ),
              ).length ? (
                store.expenses
                  .filter(
                    (expense) =>
                      store.profile !== "instalador" ||
                      store.installations.some(
                        (item) =>
                          item.id === expense.installationId &&
                          item.assignedTo === "Instalador DEMO",
                      ),
                  )
                  .map((expense) => (
                    <article className="pwa-demo-quote-row" key={expense.id}>
                      <span className="pwa-demo-quote-mark" aria-hidden="true">
                        $
                      </span>
                      <div>
                        <strong>
                          {expense.category} · {expense.description}
                        </strong>
                        <small>
                          {
                            store.projects.find(
                              (item) => item.id === expense.projectId,
                            )?.name
                          }{" "}
                          · {expense.syncState.toLocaleUpperCase()} ·{" "}
                        </small>
                      </div>
                      <b>{money(expense.amount)}</b>
                    </article>
                  ))
              ) : (
                <div className="pwa-demo-empty-state">
                  <span aria-hidden="true">＋</span>
                  <h3>Aún no hay gastos </h3>
                  <p>Usa Registrar gasto para iniciar la captura por campos.</p>
                </div>
              )}
            </section>,
          )}

        {view === "historial" &&
          stateContent(
            <section className="pwa-demo-list-view">
              {(store.documents || []).length > 0 && (
                <section className="pwa-demo-generated-documents" aria-label="Documentos generados">
                  <div className="pwa-demo-documents-heading">
                    <h2>Documentos generados</h2>
                    <span>{store.documents?.length || 0}</span>
                  </div>
                  {(store.documents || []).map((document) => (
                    <article className="pwa-demo-generated-document" key={document.id}>
                      <div className="pwa-demo-generated-document-heading">
                        <span aria-hidden="true">▤</span>
                        <div>
                          <strong>{document.title}</strong>
                          <small>{dateLabel(document.createdAt)} · guardado en este dispositivo</small>
                        </div>
                      </div>
                      <dl>
                        {Object.entries(document.values).map(([key, value]) => (
                          <div key={key}>
                            <dt>{document.fieldLabels?.[key] || key}</dt>
                            <dd>{displayDocumentValue(value)}</dd>
                          </div>
                        ))}
                      </dl>
                      <button className="pwa-demo-button" type="button" onClick={() => downloadGeneratedDocument(document)}>
                        Descargar documento
                      </button>
                    </article>
                  ))}
                </section>
              )}
              {visibleActivities.map((activity) => (
                <article className="pwa-demo-history-row" key={activity.id}>
                  <span aria-hidden="true">
                    {activity.kind === "expense"
                      ? "$"
                      : activity.kind === "quote"
                        ? "◇"
                        : activity.kind === "document"
                          ? "▤"
                          : "↻"}
                  </span>
                  <div>
                    <strong>{activity.title}</strong>
                    <p>{cleanSampleText(activity.summary)}</p>
                    <small>
                      {cleanSampleText(activity.actor)} ·{" "}
                      {dateLabel(activity.createdAt)} ·{" "}
                      {activity.syncState.toLocaleUpperCase()} ·{" "}
                    </small>
                  </div>
                </article>
              ))}
            </section>,
          )}

        {view === "mas" && (
          <section className="pwa-demo-list-view">
            <div className="pwa-demo-environment-controls">
              <label className="pwa-demo-field">
                Perfil de trabajo
                <select
                  value={store.profile}
                  onChange={(event) =>
                    changeProfile(event.target.value as DemoRole)
                  }
                >
                  <option value="instalador">Instalador</option>
                  <option value="ventas">Ventas</option>
                  <option value="coordinacion">Coordinación</option>
                  <option value="admin">Admin · Dueño</option>
                  <option value="contador">Contador</option>
                </select>
              </label>
              <div>
                <strong>
                  {online ? "En línea" : "Guardado en este dispositivo"}
                </strong>
                <small>
                  {storageSummary} · La actividad vive localmente en esta
                  aplicación.
                </small>
                <button
                  type="button"
                  onClick={() => setDemoOffline((value) => !value)}
                >
                  {online ? "Simular sin conexión" : "Recuperar conexión"}
                </button>
              </div>
              {pendingOperations.length > 0 && (
                <button
                  className="pwa-demo-text-button"
                  type="button"
                  onClick={retryPending}
                >
                  Reintentar pendientes
                </button>
              )}
              <button
                className="pwa-demo-text-button"
                type="button"
                onClick={() => setShowReset(true)}
              >
                Reiniciar datos locales
              </button>
            </div>
            <div className="pwa-demo-more-grid">
              <button onClick={() => setView("stock")}>
                <span aria-hidden="true">▦</span>
                <strong>Stock</strong>
                <small>Artículos y faltantes</small>
              </button>
              {store.profile !== "ventas" && (
                <button onClick={() => setView("gastos")}>
                  <span aria-hidden="true">$</span>
                  <strong>Gastos</strong>
                  <small>Capturas ligadas al proyecto</small>
                </button>
              )}
              <button onClick={() => setView("historial")}>
                <span aria-hidden="true">↻</span>
                <strong>Historial</strong>
                <small>Actividad y resultados</small>
              </button>
            </div>
            <section className="pwa-demo-test-controls">
              <h3>Estados para usability testing</h3>
              <p>Estos controles afectan solo la vista local de prueba.</p>
              <div>
                <button
                  onClick={() => {
                    setDemoState("loading");
                    setView("hoy");
                  }}
                >
                  Simular carga
                </button>
                <button
                  onClick={() => {
                    setDemoState("error");
                    setView("hoy");
                  }}
                >
                  Simular error
                </button>
                <button
                  onClick={() => {
                    setDemoState("empty");
                    setView("hoy");
                  }}
                >
                  Simular vacío
                </button>
                <button
                  onClick={() => {
                    setDemoState("normal");
                    setView("hoy");
                  }}
                >
                  Vista normal
                </button>
              </div>
              <div className="pwa-demo-test-controls-row">
                <button onClick={simulateConflict}>
                  Simular conflicto recuperable
                </button>
                <button onClick={retryPending}>Reintentar cola </button>
              </div>
            </section>
            {conflictId && (
              <section className="pwa-demo-conflict-panel" role="alert">
                <span className="pwa-demo-kicker">REVISIÓN LOCAL</span>
                <h3>Hay dos versiones de esta captura</h3>
                <div>
                  <p>
                    <strong>Tu dispositivo</strong>
                    <br />
                    {store.activities.find(
                      (item) => item.operationId === conflictId,
                    )?.summary || "Captura local conservada"}
                  </p>
                  <p>
                    <strong>Otra pestaña simulada</strong>
                    <br />
                    La actividad sigue pendiente de revisión en este prototipo.
                    No se consultó un servidor.
                  </p>
                </div>
                <button
                  className="pwa-demo-button"
                  onClick={() => {
                    updatePwaDemoSyncState(
                      conflictId,
                      online ? "synced" : "pending",
                    );
                    setConflictId("");
                    setSyncNotice(
                      online
                        ? "Conservaste la captura local en el historial local."
                        : "Conservaste la captura local; sigue pendiente de sincronizar.",
                    );
                  }}
                >
                  Conservar captura local
                </button>
                <button
                  className="pwa-demo-text-button"
                  onClick={() => setConflictId("")}
                >
                  Revisar después
                </button>
              </section>
            )}
          </section>
        )}
        {currentActivityModuleId && view !== "ventas" && (
          <PwaModuleActivities
            moduleTitle={title}
            activities={currentModuleActivities.slice(1)}
            pendingWorkflows={accessibleWorkflowProgress}
            onRun={openWorkflow}
          />
        )}
      </main>

      <section
        className="pwa-demo-home-agent"
        aria-label="Agente de actividades"
      >
        {homeAttachment && !activeDraft && (
          <div className="pwa-demo-home-attachment" role="status">
            <span aria-hidden="true">▤</span>
            <strong>{homeAttachment.name}</strong>
            <small>Archivo local</small>
            <button
              type="button"
              aria-label="Quitar archivo adjunto"
              onClick={() => setHomeAttachment(null)}
            >
              ×
            </button>
          </div>
        )}
        <form
          className="pwa-demo-home-composer"
          onSubmit={(event) => {
            event.preventDefault();
            if (activeDraft && homeImmersive) sendMessage();
            else startAgentFlow();
          }}
        >
          <div className="pwa-demo-home-composer-actions">
            <button
              className="pwa-demo-home-attach"
              type="button"
              aria-label="Más opciones"
              aria-expanded={composerMenuOpen}
              onClick={() => setComposerMenuOpen((current) => !current)}
            >
              <span aria-hidden="true">＋</span>
            </button>
            {composerMenuOpen && (
              <div className="pwa-demo-home-composer-menu" role="menu">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setComposerMenuOpen(false);
                    attachmentInput.current?.click();
                  }}
                >
                  Adjuntar archivo
                </button>
              </div>
            )}
            <input
              ref={attachmentInput}
              className="pwa-demo-home-attach-input"
              type="file"
              aria-label="Adjuntar archivo"
              accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.csv,.txt"
              onChange={(event) => {
                const file = event.target.files?.[0] || null;
                if (activeDraft && homeImmersive && file) {
                  saveDraft({
                    ...activeDraft,
                    attachments: [...(activeDraft.attachments || []), file.name],
                    messages: [...activeDraft.messages, message("person", `Archivo adjunto: ${file.name}`)],
                  });
                } else {
                  setHomeAttachment(file);
                  if (file) setHomeImmersive(true);
                }
                event.currentTarget.value = "";
              }}
            />
          </div>
          <textarea
            value={activeDraft && homeImmersive ? activeDraft.composer : homeComposer}
            onFocus={() => setHomeImmersive(true)}
            onChange={(event) => {
              if (activeDraft && homeImmersive) handleComposer(event.target.value);
              else {
                setHomeComposer(event.target.value);
                setHomeImmersive(Boolean(event.target.value.trim()));
              }
            }}
            placeholder={activeDraft && homeImmersive
                ? "Escribe un mensaje…"
                : "Escribe una actividad…"}
            aria-label="Escribe al agente"
            rows={1}
          />
          <button
            type="submit"
            aria-label="Enviar al agente"
            disabled={workflowDesigning || agentChatBusy || !(activeDraft && homeImmersive ? activeDraft.composer.trim() : homeComposer.trim())}
          >
            <span aria-hidden="true">↑</span>
          </button>
        </form>
      </section>

      {homeImmersive ? (
        <PwaAgenticConversation
          key={activeDraft?.id || `new-${view}`}
          messages={activeDraft?.messages || []}
          suggestions={activeDraft ? [] : workbenchSuggestions}
          onSelectPrompt={selectAgentPrompt}
          confirmation={activeDraft?.confirmation}
          onConfirm={activeDraft?.confirmation ? confirmAgentAction : undefined}
          onEditConfirmation={activeDraft?.confirmation ? editAgentAction : undefined}
          confirming={agentChatBusy}
        />
      ) : activeDraft && (
        <PwaDemoWorkbench
          key={activeDraft.id}
          title={chatTitle(activeDraft)}
          contextLabel={activeDraft.kind === "chat"
            ? `Conversación general · ${store.profile} · historial local`
            : `${activeDraft.kind === "installation" ? "Actividad de instalación" : activeDraft.kind === "expense" ? "Actividad de gasto" : "Actividad de cotización"} · ${selectedCustomer?.name || quoteCustomer?.name || "Proyecto local"} · ${project?.name || quoteCustomer?.city || "Contexto local"} · ${store.profile}`}
          state={activeDraft.state}
          messages={activeDraft.messages}
          attachmentNames={activeDraft.attachments || []}
          composerValue={activeDraft.composer}
          onComposerChange={handleComposer}
          onSend={sendMessage}
          onClose={closeFlow}
          onCancel={cancelFlow}
          onEdit={editFlow}
          onConfirm={activeDraft.kind === "chat" ? undefined : confirmFlow}
          onOpenHistory={() => setChatHistoryOpen(true)}
          onPrimary={activeDraft.kind === "chat" ? undefined : prepareFlow}
          onRetry={activeDraft.kind === "chat" ? undefined : confirmFlow}
          conversationOnly={activeDraft.kind === "chat"}
          primaryActionLabel={
            activeDraft.state === "proposal"
              ? activeDraft.kind === "expense"
                ? "Confirmar gasto"
                : activeDraft.kind === "quote"
                  ? "Confirmar cotización"
                  : "Aplicar cambios"
              : activeDraft.state === "completed" ||
                  activeDraft.state === "cancelled"
                ? "Volver al contexto"
                : activeDraft.state === "preparing"
                  ? "Preparando…"
                  : activeDraft.kind === "quote"
                    ? "Preparar propuesta"
                    : activeDraft.kind === "expense"
                      ? "Revisar gasto"
                    : activeDraft.kind === "installation"
                      ? "Revisar cambios"
                      : "Enviar mensaje"
          }
          actionDisabled={activeDraft.state === "preparing"}
          proposalSummary={
            activeDraft.state === "proposal" ||
            activeDraft.state === "completed" ? (
              <div className="pwa-demo-proposal-summary">
                <span className="pwa-demo-kicker">RESUMEN DE PROPUESTA</span>
                {activeDraft.kind === "quote" ? (
                  <>
                    <strong>
                      {quoteCustomer?.name || "Cliente"} · {quoteCustomer?.city}{" "}
                      · {activeDraft.panelCount} paneles
                    </strong>
                    <span>
                      {activeDraft.inverter} · {activeDraft.paymentMethod}
                    </span>
                    <b>{money(quoteTotal)}</b>
                    <small>
                      Propuesta guardada en la historia local; todavía no se ha
                      compartido con el cliente.
                    </small>
                  </>
                ) : activeDraft.kind === "expense" ? (
                  <>
                    <strong>
                      {activeDraft.category} ·{" "}
                      {money(Number(activeDraft.amount) || 0)}
                    </strong>
                    <span>
                      {activeDraft.description || "Descripción pendiente"} ·{" "}
                      {project?.name}
                    </span>
                    <small>
                      Comprobante: {activeDraft.receiptName || "No adjunto"}
                    </small>
                  </>
                ) : (
                  <>
                    <strong>
                      {selectedInstall
                        ? displayFolio(selectedInstall.folio)
                        : ""}{" "}
                      · {selectedCustomer?.name}
                    </strong>
                    <span>
                      {Object.keys(activeDraft.checklist).length} pasos editados
                      ·{" "}
                      {activeDraft.action === "checklist"
                        ? "avance de checklist"
                        : `${activeDraft.action === "consumption" ? "consumo" : "devolución"} · ${activeDraft.quantity || 0} ${draftMaterial?.unit || "pzas"}`}
                    </span>
                    {activeDraft.action !== "checklist" && (
                      <small>
                        Stock : {draftMaterial?.availableQuantity ?? 0} →{" "}
                        {draftStockAfter} {draftMaterial?.unit || "pzas"}
                      </small>
                    )}
                  </>
                )}
              </div>
            ) : undefined
          }
          helperText={
            activeDraft.state === "ready"
              ? "Tus cambios se guardan como borrador en este dispositivo."
              : undefined
          }
          blockedMessage={
            activeDraft.state === "blocked"
              ? "Elige un material, revisa la cantidad y vuelve a los detalles de la actividad."
              : undefined
          }
        >
          {activeDraft.kind === "installation" && selectedInstall && (
            <div className="pwa-demo-form">
              <div className="pwa-demo-entity-summary">
                <span className="pwa-demo-entity-icon" aria-hidden="true">
                  ⌂
                </span>
                <div>
                  <span className="pwa-demo-kicker">ORDEN DE TRABAJO</span>
                  <strong>
                    {displayFolio(selectedInstall.folio)} ·{" "}
                    {selectedCustomer?.name}
                  </strong>
                  <small>
                    {selectedCustomer?.address} ·{" "}
                    {dateLabel(selectedInstall.scheduledAt)}
                  </small>
                  <small>
                    {selectedCustomer?.phone} · {selectedInstall.systemSummary}{" "}
                    · asignado a {cleanSampleText(selectedInstall.assignedTo)}
                  </small>
                </div>
              </div>
              <section
                className="pwa-demo-material-check"
                aria-label="Verificación de materiales"
              >
                <div>
                  <strong>Verificar materiales</strong>
                  <span>Material asignado a esta orden</span>
                </div>
                {selectedInstall.materials.map((line) => {
                  const material = store.materials.find(
                    (item) => item.id === line.materialId,
                  );
                  const enough = Boolean(
                    material &&
                      material.availableQuantity >= line.requiredQuantity,
                  );
                  return (
                    <div
                      className="pwa-demo-material-check-row"
                      key={line.materialId}
                    >
                      <span>
                        {material?.name || "Material "}
                        <small>
                          {line.requiredQuantity} requeridos ·{" "}
                          {material?.availableQuantity ?? 0}{" "}
                          {material?.unit || "pzas"} disponibles
                        </small>
                      </span>
                      <b className={enough ? "is-ready" : "is-short"}>
                        <span aria-hidden="true">{enough ? "✓" : "!"}</span>
                        {enough ? "Disponible" : "Faltante"}
                      </b>
                    </div>
                  );
                })}
                {selectedInstall.materials.some(
                  (line) =>
                    (store.materials.find((item) => item.id === line.materialId)
                      ?.availableQuantity ?? 0) < line.requiredQuantity,
                ) && (
                  <button
                    type="button"
                    onClick={() => notifyCoordination(selectedInstall.id)}
                  >
                    Dejar faltante para coordinación{" "}
                  </button>
                )}
              </section>
              <label className="pwa-demo-field">
                ¿Qué quieres actualizar?
                <select
                  value={activeDraft.action}
                  onChange={(event) =>
                    patchDraft({
                      action: event.target.value as DemoDraft["action"],
                    })
                  }
                >
                  <option value="checklist">Checklist de avance</option>
                  <option value="consumption">Registrar consumo</option>
                  <option value="return">Registrar devolución</option>
                </select>
              </label>
              {activeDraft.action === "checklist" ? (
                <fieldset className="pwa-demo-checklist">
                  <legend>Pasos de la instalación</legend>
                  {selectedInstall.checklist.map((item) => (
                    <label key={item.id}>
                      <input
                        type="checkbox"
                        checked={activeDraft.checklist[item.id] ?? item.done}
                        onChange={(event) =>
                          patchDraft({
                            checklist: {
                              ...activeDraft.checklist,
                              [item.id]: event.target.checked,
                            },
                          })
                        }
                      />
                      <span>
                        <strong>{item.label}</strong>
                        <small>
                          {item.done
                            ? `Marcado · ${cleanSampleText(item.updatedBy || "Equipo").replace(" DEMO", "")}${item.updatedAt ? ` · ${dateLabel(item.updatedAt)}` : ""}`
                            : "Pendiente"}
                        </small>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ) : (
                <>
                  <label className="pwa-demo-field">
                    Material
                    <select
                      value={activeDraft.materialId}
                      onChange={(event) =>
                        patchDraft({ materialId: event.target.value })
                      }
                    >
                      {selectedInstall.materials.map((line) => {
                        const material = store.materials.find(
                          (item) => item.id === line.materialId,
                        );
                        return (
                          <option key={line.materialId} value={line.materialId}>
                            {material?.name} · {material?.availableQuantity}{" "}
                            {material?.unit} disponibles
                          </option>
                        );
                      })}
                    </select>
                  </label>
                  <label className="pwa-demo-field">
                    Cantidad
                    <input
                      type="number"
                      min="0.01"
                      step="0.01"
                      inputMode="decimal"
                      value={activeDraft.quantity}
                      onChange={(event) =>
                        patchDraft({ quantity: event.target.value })
                      }
                      placeholder="0"
                    />
                  </label>
                  {activeDraft.action === "return" && (
                    <label className="pwa-demo-field">
                      Estado del sobrante
                      <select
                        value={activeDraft.returnCondition}
                        onChange={(event) =>
                          patchDraft({
                            returnCondition: event.target
                              .value as DemoDraft["returnCondition"],
                          })
                        }
                      >
                        <option value="usable">
                          Reutilizable · regresa al stock{" "}
                        </option>
                        <option value="damaged">
                          Dañado · queda como merma{" "}
                        </option>
                      </select>
                    </label>
                  )}
                  <div className="pwa-demo-inline-note">
                    <span aria-hidden="true">ⓘ</span>El consumo y la devolución
                    actualizan solo el inventario local de prueba. El movimiento
                    confirmado conserva su historial.
                  </div>
                </>
              )}
            </div>
          )}

          {activeDraft.kind === "expense" && selectedInstall && (
            <div className="pwa-demo-form">
              <div className="pwa-demo-entity-summary">
                <span className="pwa-demo-entity-icon" aria-hidden="true">
                  $
                </span>
                <div>
                  <span className="pwa-demo-kicker">GASTO DE CAMPO</span>
                  <strong>
                    {selectedCustomer?.name} · {project?.name}
                  </strong>
                  <small>
                    Responsable: {store.profile} ·{" "}
                    {dateLabel(new Date().toISOString())}
                  </small>
                </div>
              </div>
              <label className="pwa-demo-field">
                Tipo y subcategoría
                <select
                  value={activeDraft.category}
                  onChange={(event) =>
                    patchDraft({ category: event.target.value })
                  }
                >
                  <option>Viáticos · alimentación</option>
                  <option>Viáticos · transporte</option>
                  <option>Combustible</option>
                  <option>Materiales menores</option>
                  <option>Otro</option>
                </select>
              </label>
              <label className="pwa-demo-field">
                Monto (MXN)
                <input
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  value={activeDraft.amount}
                  onChange={(event) =>
                    patchDraft({ amount: event.target.value })
                  }
                  placeholder="0.00"
                />
              </label>
              <label className="pwa-demo-field">
                Descripción
                <textarea
                  rows={3}
                  value={activeDraft.description}
                  onChange={(event) =>
                    patchDraft({ description: event.target.value })
                  }
                  placeholder="¿Para qué fue el gasto?"
                />
              </label>
              <label className="pwa-demo-field">
                Referencia de comprobante{" "}
                <span className="pwa-demo-optional">
                  Opcional · no se carga a servicios
                </span>
                <input
                  value={activeDraft.receiptName}
                  onChange={(event) =>
                    patchDraft({ receiptName: event.target.value })
                  }
                  placeholder="Nombre de archivo o folio"
                />
              </label>
              <div className="pwa-demo-inline-note">
                <span aria-hidden="true">ⓘ</span>El gasto queda ligado al
                proyecto. No se genera factura, no se sube ningún archivo y no
                cambia una cuenta real.
              </div>
            </div>
          )}

          {activeDraft.kind === "quote" && (
            <div className="pwa-demo-form">
              <div className="pwa-demo-entity-summary">
                <span className="pwa-demo-entity-icon" aria-hidden="true">
                  ◇
                </span>
                <div>
                  <span className="pwa-demo-kicker">COTIZADOR MÓVIL</span>
                  <strong>Propuesta manual para revisar</strong>
                  <small>
                    Revisa los datos y ajusta el sistema antes de preparar la
                    propuesta.
                  </small>
                </div>
              </div>
              <label className="pwa-demo-field">
                Cliente{" "}
                <select
                  value={activeDraft.customerId}
                  onChange={(event) =>
                    patchDraft({ customerId: event.target.value })
                  }
                >
                  {store.customers.map((customer) => (
                    <option value={customer.id} key={customer.id}>
                      {customer.name} · {customer.city}
                    </option>
                  ))}
                </select>
              </label>
              <label className="pwa-demo-field">
                Cantidad de paneles
                <input
                  type="number"
                  min="4"
                  max="20"
                  step="1"
                  inputMode="numeric"
                  value={activeDraft.panelCount}
                  onChange={(event) =>
                    patchDraft({
                      panelCount: Math.min(
                        20,
                        Math.max(4, Number(event.target.value) || 4),
                      ),
                    })
                  }
                />
              </label>
              <label className="pwa-demo-field">
                Inversor{" "}
                <select
                  value={activeDraft.inverter}
                  onChange={(event) =>
                    patchDraft({ inverter: event.target.value })
                  }
                >
                  <option>Inversor residencial 5 kW</option>
                  <option>Inversor residencial 8 kW</option>
                </select>
              </label>
              <label className="pwa-demo-field">
                Forma de pago
                <select
                  value={activeDraft.paymentMethod}
                  onChange={(event) =>
                    patchDraft({
                      paymentMethod: event.target
                        .value as DemoDraft["paymentMethod"],
                    })
                  }
                >
                  <option>Contado</option>
                  <option>Crédito</option>
                </select>
              </label>
              <div className="pwa-demo-quote-total">
                <span>Importe estimado</span>
                <strong>{money(quoteTotal)}</strong>
                <small>
                  Estimación local · revisa el alcance antes de compartirla.
                </small>
              </div>
            </div>
          )}
        </PwaDemoWorkbench>
      )}

      {activeWorkflow && (
        <PwaWorkflowRunner
          key={activeWorkflow.id}
          workflow={activeWorkflow}
          initialValues={{
            ...(activeWorkflow.id === "quote" ? {
              customerId: store.customers[0]?.id || "",
              panelCount: 8,
              inverter: "Inversor residencial 5 kW",
              paymentMethod: "Contado",
            } : {}),
            ...(activeWorkflow.id === "register-customer" ? workflowInitialValues : {}),
            ...(activeWorkflowProgress?.values || {}),
          }}
          initialSlideIndex={activeWorkflowProgress?.slideIndex || 0}
          needsFileReselection={activeWorkflowProgress?.needsFileReselection || false}
          onProgressChange={handleRunnerProgress}
          onStartSubworkflow={startWorkflowSubprocess}
          isSubprocess={nestedWorkflowContext?.workflowId === activeWorkflow.id}
          fieldOptions={{
            customerId: store.customers.map(({ id, name, city }) => ({
              value: id,
              label: `${name} · ${city}`,
            })),
            projectId: store.projects.map(({ id, name, customerId }) => ({
              value: id,
              label: `${name} · ${store.customers.find((customer) => customer.id === customerId)?.name || "Cliente"}`,
            })),
            installationId: store.installations.map(({ id, folio, customerId, scheduledAt }) => ({
              value: id,
              label: `${folio} · ${store.customers.find((customer) => customer.id === customerId)?.name || "Cliente"} · ${dateLabel(scheduledAt)}`,
            })),
            materialId: store.materials.map(({ id, name, availableQuantity, unit }) => ({
              value: id,
              label: `${name} · ${availableQuantity} ${unit} disponibles`,
            })),
            receivableId: store.receivables.map((item) => ({
              value: item.id,
              label: `${store.customers.find((customer) => customer.id === item.customerId)?.name || "Cliente"} · saldo ${money(Math.max(0, item.amount - item.paidAmount))} · vence ${dateLabel(item.dueDate)}`,
            })),
          }}
          formatOutputValue={(key, value, values) => {
            if (key === "customerId") return value === "__new__" ? String(values.customerName || "Nuevo cliente") : store.customers.find((item) => item.id === value)?.name || "Selecciona un cliente";
            const source = activeWorkflow.output.fields[key];
            const field = activeWorkflow.slides.flatMap((slide) => slide.fields).find((item) => item.id === source);
            if (key === "total" || field?.type === "currency") return money(Number(value) || 0);
            if (field?.type === "date" && value) {
              const parsed = new Date(`${String(value)}T12:00:00`);
              return Number.isNaN(parsed.getTime()) ? String(value) : new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "long", year: "numeric" }).format(parsed);
            }
            return String(value ?? "Sin completar");
          }}
          onClose={() => {
            if (nestedWorkflowContext?.workflowId === activeWorkflow.id) {
              setWorkflowProgress(removePwaWorkflowProgress(activeWorkflow.id, catalogScope));
              setWorkflowInitialValues({});
              setActiveWorkflow(getPwaWorkflow(nestedWorkflowContext.parentWorkflowId, catalogScope));
              setNestedWorkflowContext(null);
              return;
            }
            setWorkflowProgress(removePwaWorkflowProgress(activeWorkflow.id, catalogScope));
            setWorkflowInitialValues({});
            setActiveWorkflow(null);
          }}
          onComplete={(values) => {
            if (nestedWorkflowContext?.workflowId === activeWorkflow.id) {
              const customer = addPwaDemoCustomer({
                name: String(values.name || ""),
                city: String(values.city || ""),
                phone: String(values.phone || ""),
                email: String(values.email || ""),
                address: String(values.address || ""),
              });
              completeWorkflow(activeWorkflow, values);
              const parent = getPwaWorkflow(nestedWorkflowContext.parentWorkflowId, catalogScope);
              const parentValues = { ...nestedWorkflowContext.parentValues, customerId: customer.id };
              removePwaWorkflowProgress(activeWorkflow.id, catalogScope);
              setWorkflowProgress(savePwaWorkflowProgress(parent, nestedWorkflowContext.parentSlideIndex, parentValues, catalogScope, false));
              setWorkflowInitialValues({});
              setActiveWorkflow(parent);
              setNestedWorkflowContext(null);
              return;
            }
            if (activeWorkflow.id === "register-customer") {
              addPwaDemoCustomer({
                name: String(values.name || ""),
                city: String(values.city || ""),
                phone: String(values.phone || ""),
                email: String(values.email || ""),
                address: String(values.address || ""),
              });
            }
            completeWorkflow(activeWorkflow, values);
            setWorkflowProgress(removePwaWorkflowProgress(activeWorkflow.id, catalogScope));
          }}
        />
      )}

      {workflowProposal && (
        <PwaWorkflowProposal
          moduleId={workflowProposal.moduleId}
          activity={workflowProposal.activity}
          saving={workflowProposalSaving}
          error={workflowProposalError}
          onConfirm={() => void confirmWorkflowProposal()}
          onCancel={cancelWorkflowProposal}
        />
      )}

      {workflowLoginRequest && auth && (
        <PwaWorkflowLogin
          busy={workflowLoginSubmitting || auth.loading}
          error={workflowLoginError}
          onSubmit={(email, password) => void submitWorkflowLogin(email, password)}
          onCancel={cancelWorkflowLogin}
        />
      )}

      {chatHistoryOpen && (
        <PwaDemoConversationDrawer
          query={chatHistoryQuery}
          items={visibleChats.map((draft) => ({
            id: draft.id,
            kind: draft.kind,
            state: draft.state,
            title: chatTitle(draft),
            subtitle: chatSubtitle(draft),
          }))}
          activeId={activeDraft?.id}
          profileName={auth?.identity?.name || demoProfileLabels[store.profile]}
          profileDetail={auth?.identity?.email || `${demoProfileLabels[store.profile]} · perfil DEMO`}
          onQueryChange={setChatHistoryQuery}
          onClose={closeChatHistory}
          onNew={startNewChat}
          onLogout={() => void logoutFromDrawer()}
          onSelect={(id) => {
            const draft = visibleChats.find((item) => item.id === id);
            if (draft) resumeChat(draft);
          }}
        />
      )}

      {showReset && (
        <div className="pwa-demo-confirm-backdrop" role="presentation">
          <section
            className="pwa-demo-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="pwa-demo-reset-title"
          >
            <span aria-hidden="true">↺</span>
            <h2 id="pwa-demo-reset-title">¿Reiniciar la historia ?</h2>
            <p>
              Se recuperarán los datos iniciales locales de prueba. Esta acción
              no toca cuentas ni servicios reales.
            </p>
            <div>
              <button
                className="pwa-demo-text-button"
                onClick={() => setShowReset(false)}
              >
                Cancelar
              </button>
              <button
                className="pwa-demo-button"
                onClick={() => {
                  resetPwaDemoStore();
                  setDrafts({});
                  setActiveDraft(null);
                  localStorage.removeItem(DRAFTS_KEY);
                  setDemoState("normal");
                  setConflictId("");
                  setSyncNotice("");
                  setNotice("Historia local reiniciada.");
                  setShowReset(false);
                }}
              >
                Reiniciar{" "}
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

function proposalText(
  draft: DemoDraft,
  installation:
    | ReturnType<typeof usePwaDemoStore>["installations"][number]
    | undefined,
  total: number,
): string {
  if (draft.kind === "quote")
    return `Propuesta para ${draft.panelCount} paneles y ${draft.inverter}. Importe estimado ${money(total)}. Revísala en los detalles antes de confirmar.`;
  if (draft.kind === "expense")
    return `Gasto por ${money(Number(draft.amount) || 0)} en ${draft.category}, ligado al proyecto de campo. Confirma solo después de revisar la descripción.`;
  const steps = Object.keys(draft.checklist).length;
  return `Trabajo ${displayFolio(installation?.folio || "")} listo para revisar: ${steps} paso(s) editado(s) y acción ${draft.action}. La propuesta todavía no cambia el inventario ni el historial.`;
}
