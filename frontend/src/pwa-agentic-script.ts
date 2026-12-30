export type AdminExpenseDetails = {
  amount: string;
  category: string;
  description: string;
};

export type AdminExpenseTurn = {
  details: AdminExpenseDetails;
  reply: string;
  readyToReview: boolean;
  applyRequested: boolean;
};

const EXPENSE_CATEGORIES = [
  {
    category: "Viáticos · alimentación",
    pattern: /alimentaci[oó]n|comida|desayuno|almuerzo|cena/i,
  },
  {
    category: "Viáticos · transporte",
    pattern: /taxi|uber|traslado|transporte|caseta|peaje/i,
  },
  { category: "Combustible", pattern: /gasolina|combustible|di[eé]sel/i },
  {
    category: "Materiales menores",
    pattern: /material|tornillo|cable|herramienta|refacci[oó]n/i,
  },
];

const parseAmount = (text: string): string => {
  const match = text.match(
    /(?:\$\s*)?(\d[\d,]*(?:\.\d{1,2})?)(?:\s*(?:mxn|pesos?))?/i,
  );
  if (!match) return "";
  return match[1].replace(/,/g, "");
};

const parseCategory = (text: string, fallback = "Otro"): string =>
  EXPENSE_CATEGORIES.find(({ pattern }) => pattern.test(text))?.category ||
  fallback;

const cleanDescription = (text: string, category: string): string => {
  let clean = text
    .replace(/(?:\$\s*)?\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:mxn|pesos?))?/gi, " ")
    .replace(
      /^\s*(?:(?:necesito|quiero)\s+)?(?:registrar|registra|registremos|capturar|captura|agregar|agrega)\s+/i,
      "",
    )
    .replace(/^\s*(?:un\s+)?gasto\s+(?:de\s+)?/i, "")
    .replace(/^\s*(?:son|fueron|fue)\s+/i, "")
    .replace(/\s+y\s+(?:pon|agrega|anota)\s+/i, " · ")
    .replace(/\b(?:monto|mxn|pesos?)\b/gi, " ")
    .replace(/\b(?:gasolina|combustible|di[eé]sel)\b/gi, " ")
    .replace(/\bde\s+para\b/gi, "para")
    .replace(/\bde\s+(?=instalaci[oó]n\b)/gi, "")
    .replace(/\bla\s+instalaci[oó]n\b/gi, "instalación")
    .replace(/[\s,.;:]+/g, " ")
    .trim();
  if (/^por\s+/.test(clean)) clean = clean.replace(/^por\s+/i, "");
  const prefix = category === "Combustible" ? "Combustible" : category;
  return clean ? `${prefix} para ${clean.replace(/^para\s+/i, "")}` : prefix;
};

const hasAmount = (details: AdminExpenseDetails) =>
  Number.isFinite(Number(details.amount)) && Number(details.amount) > 0;
const hasDescription = (details: AdminExpenseDetails) =>
  details.description.trim().length > 2;
const ready = (details: AdminExpenseDetails) =>
  hasAmount(details) && hasDescription(details);

export function formatAdminExpenseSummary(
  details: AdminExpenseDetails,
): string {
  const amount = hasAmount(details)
    ? new Intl.NumberFormat("es-MX", {
        style: "currency",
        currency: "MXN",
        maximumFractionDigits: 2,
      }).format(Number(details.amount))
    : "monto pendiente";
  return `${amount} · ${details.category || "categoría pendiente"} · ${details.description.trim() || "descripción pendiente"}`;
}

export function startAdminExpenseConversation(text: string): AdminExpenseTurn {
  const details: AdminExpenseDetails = {
    amount: parseAmount(text),
    category: parseCategory(text),
    description: cleanDescription(text, parseCategory(text)),
  };
  const readyToReview = ready(details);
  const reply = !hasAmount(details)
    ? "Claro. ¿Cuál fue el monto en MXN? Lo prepararé ligado al proyecto seleccionado."
    : !hasDescription(details)
      ? `Tengo ${formatAdminExpenseSummary(details)}. ¿Qué descripción breve agrego?`
      : `Entendí: ${formatAdminExpenseSummary(details)}. Si quieres, agrega o corrige algún dato; todavía no se ha aplicado ningún cambio.`;

  return { details, reply, readyToReview, applyRequested: false };
}

export function isAdminExpenseApplyRequest(text: string): boolean {
  return /\b(aplica|aplicar|registra|registrar|guarda|guardar|confirma|confirmar|s[ií],? (?:aplica|registra|guarda|confirma)|hazlo)\b/i.test(
    text.trim(),
  );
}

export function continueAdminExpenseConversation(
  current: AdminExpenseDetails,
  text: string,
): AdminExpenseTurn {
  const amount = parseAmount(text);
  const category = parseCategory(text, current.category || "Otro");
  const description = cleanDescription(
    text,
    parseCategory(text, current.category || "Otro"),
  );
  const applyRequested = isAdminExpenseApplyRequest(text);
  const details: AdminExpenseDetails = {
    amount: amount || current.amount,
    category,
    description:
      description && !/^(?:s[ií]|ok|va|listo|de acuerdo)$/i.test(description)
        ? description
        : current.description,
  };
  const readyToReview = ready(details);

  if (applyRequested && readyToReview) {
    return {
      details,
      readyToReview,
      applyRequested: true,
      reply: `Quedó listo: ${formatAdminExpenseSummary(details)}. Revisa la propuesta y confirma para aplicarla únicamente en esta sesión local.`,
    };
  }

  const reply = !hasAmount(details)
    ? "Me falta el monto del gasto. ¿Cuánto fue en MXN?"
    : !hasDescription(details)
      ? `Anoté ${formatAdminExpenseSummary(details)}. ¿Qué descripción le ponemos?`
      : `Actualicé el borrador: ${formatAdminExpenseSummary(details)}. Puedes seguir editándolo; el cambio se aplica solo cuando confirmes la propuesta local.`;

  return { details, reply, readyToReview, applyRequested: false };
}
