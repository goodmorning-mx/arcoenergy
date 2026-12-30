import type { AuthValue } from "./persistent-auth";

export type PwaAgentConfirmation = {
  tool: string;
  arguments: Record<string, unknown>;
  summary?: string;
  details?: string[];
  intent_id: string;
  confirmation_token: string;
  idempotency_key: string;
  expires_at?: string;
};

export type PwaAgentChatResult =
  | {
      kind: "content";
      conversationId: string;
      content: string;
    }
  | {
      kind: "confirmation";
      conversationId: string;
      confirmation: PwaAgentConfirmation;
    };

/** Send a conversational turn to the authenticated GM Agent endpoint. */
export async function sendPwaAgentChat(
  auth: AuthValue,
  conversationId: string | null,
  prompt: string,
): Promise<PwaAgentChatResult> {
  if (!auth.accessToken) {
    throw new Error("Inicia sesión para continuar la conversación con GM Agent.");
  }

  const normalizedPrompt = prompt.trim();
  if (!normalizedPrompt) {
    throw new Error("Escribe un mensaje para continuar la conversación.");
  }

  let response: Response;
  try {
    response = await fetch("/api/v1/agent/chat", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        prompt: normalizedPrompt,
        conversation_id: conversationId,
      }),
    });
  } catch {
    throw new Error("No pudimos conectar con GM Agent. Revisa tu conexión e inténtalo de nuevo.");
  }

  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    throw new Error(readResponseError(response.status, payload));
  }

  const result = parseResult(payload);
  if (!result) {
    throw new Error("GM Agent devolvió una respuesta incompleta. Inténtalo de nuevo.");
  }
  return result;
}

/** Confirm the exact arguments returned for a pending GM Agent action. */
export async function confirmPwaAgentChat(
  auth: AuthValue,
  conversationId: string,
  confirmation: PwaAgentConfirmation,
): Promise<string> {
  if (!auth.accessToken) {
    throw new Error("Inicia sesión para confirmar esta acción.");
  }
  let response: Response;
  try {
    response = await fetch("/api/v1/agent/chat", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${auth.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ conversation_id: conversationId, confirmation }),
    });
  } catch {
    throw new Error("No pudimos confirmar la acción. Revisa la conexión e inténtalo de nuevo.");
  }
  const payload: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(readResponseError(response.status, payload));
  if (!isRecord(payload) || typeof payload.content !== "string") {
    throw new Error("GM Agent no confirmó el resultado de la acción.");
  }
  return payload.content;
}

function parseResult(value: unknown): PwaAgentChatResult | null {
  if (!isRecord(value) || typeof value.conversationId !== "string" || !value.conversationId) {
    return null;
  }

  if (typeof value.content === "string") {
    return {
      kind: "content",
      conversationId: value.conversationId,
      content: value.content,
    };
  }

  const confirmation = parseConfirmation(value.confirmation);
  if (!confirmation) return null;
  return {
    kind: "confirmation",
    conversationId: value.conversationId,
    confirmation,
  };
}

function parseConfirmation(value: unknown): PwaAgentConfirmation | null {
  if (
    !isRecord(value) ||
    typeof value.tool !== "string" ||
    !isRecord(value.arguments) ||
    typeof value.intent_id !== "string" ||
    typeof value.confirmation_token !== "string" ||
    typeof value.idempotency_key !== "string"
  ) {
    return null;
  }

  return {
    tool: value.tool,
    arguments: value.arguments,
    intent_id: value.intent_id,
    confirmation_token: value.confirmation_token,
    idempotency_key: value.idempotency_key,
    ...(typeof value.summary === "string" ? { summary: value.summary } : {}),
    ...(Array.isArray(value.details) && value.details.every((item) => typeof item === "string")
      ? { details: value.details }
      : {}),
    ...(typeof value.expires_at === "string" ? { expires_at: value.expires_at } : {}),
  };
}

function readResponseError(status: number, payload: unknown): string {
  const detail = isRecord(payload) && typeof payload.detail === "string"
    ? payload.detail
    : "";
  if (detail) return detail;
  if (status === 401) return "Tu sesión venció. Inicia sesión de nuevo.";
  if (status === 403) return "Tu cuenta no tiene permiso para usar este agente.";
  if (status === 422) return "Revisa tu mensaje e inténtalo de nuevo.";
  if (status === 503) return "GM Agent no está configurado en este entorno.";
  return "GM Agent no pudo responder en este momento. Inténtalo de nuevo.";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
