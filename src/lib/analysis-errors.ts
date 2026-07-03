export const OPENAI_QUOTA_ERROR_MESSAGE =
  "OpenAI rechazó el análisis por falta de cuota o facturación. Revisá el plan, créditos o límite de uso de tu cuenta de OpenAI y después reintentá el análisis.";

export const OPENROUTER_QUOTA_ERROR_MESSAGE =
  "OpenRouter rechazó el análisis por falta de créditos, límite de uso o permisos del modelo. Revisá tu API key, créditos y modelo seleccionado en OpenRouter y después reintentá el análisis.";

export const AI_TIMEOUT_USER_MESSAGE =
  "El análisis tardó demasiado. Probá con un PDF más liviano o reintentá en unos minutos.";

export function getAnalysisFailureMessage(error: unknown) {
  if (isOpenRouterQuotaError(error)) {
    return OPENROUTER_QUOTA_ERROR_MESSAGE;
  }

  if (isOpenAIQuotaError(error)) {
    return OPENAI_QUOTA_ERROR_MESSAGE;
  }

  if (error instanceof Error) {
    return error.message;
  }

  return "No se pudo analizar el PDF.";
}

export function formatStoredAnalysisErrorMessage(message: string | null) {
  if (!message) {
    return "No se pudo validar el JSON de la IA. El texto extraído quedó guardado para revisión.";
  }

  if (looksLikeOpenAIQuotaMessage(message)) {
    return OPENAI_QUOTA_ERROR_MESSAGE;
  }

  if (looksLikeOpenRouterQuotaMessage(message)) {
    return OPENROUTER_QUOTA_ERROR_MESSAGE;
  }

  return message;
}

function isOpenAIQuotaError(error: unknown) {
  const candidate = error as {
    code?: unknown;
    message?: unknown;
    status?: unknown;
  };

  return (
    candidate?.status === 429 ||
    candidate?.code === "insufficient_quota" ||
    candidate?.code === "rate_limit_exceeded" ||
    (typeof candidate?.message === "string" && looksLikeOpenAIQuotaMessage(candidate.message))
  );
}

function looksLikeOpenAIQuotaMessage(message: string) {
  const lowerMessage = message.toLowerCase();

  return (
    lowerMessage.includes("exceeded your current quota") ||
    lowerMessage.includes("insufficient_quota") ||
    lowerMessage.includes("rate_limit_exceeded") ||
    lowerMessage.includes("billing details")
  );
}

function isOpenRouterQuotaError(error: unknown) {
  const candidate = error as {
    code?: unknown;
    message?: unknown;
    status?: unknown;
  };

  return (
    candidate?.status === 402 ||
    candidate?.status === 429 ||
    candidate?.code === "insufficient_credits" ||
    (typeof candidate?.message === "string" && looksLikeOpenRouterQuotaMessage(candidate.message))
  );
}

function looksLikeOpenRouterQuotaMessage(message: string) {
  const lowerMessage = message.toLowerCase();

  return (
    lowerMessage.includes("openrouter") &&
    (lowerMessage.includes("credit") ||
      lowerMessage.includes("quota") ||
      lowerMessage.includes("rate limit") ||
      lowerMessage.includes("insufficient"))
  );
}
