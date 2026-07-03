import { formatMoney, formatPeriodLong } from "@/lib/format";
import { getTotalStatus } from "@/lib/analysis-status";
import { collapseOcrRepetitions, extractInvoiceRef } from "@/lib/text-utils";
import type { ExpenseCategory, ExpenseDocument, ExpenseItem } from "@/lib/types";

function capitalizeFirst(text: string): string {
  if (!text) return text;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function formatNameList(names: string[]): string {
  const unique = [...new Set(names.map((name) => name.trim()).filter(Boolean))];
  if (unique.length === 0) return "";
  if (unique.length === 1) return unique[0];
  if (unique.length === 2) return `${unique[0]} y ${unique[1]}`;
  return `${unique.slice(0, -1).join(", ")} y ${unique[unique.length - 1]}`;
}

// --- Nombres humanos para los rubros (evita mostrar las keys crudas de la DB) ---

const CATEGORY_LABELS: Record<string, string> = {
  sueldos: "Sueldos",
  seguridad: "Seguridad",
  limpieza: "Limpieza",
  mantenimiento: "Mantenimiento",
  servicios: "Servicios",
  administracion: "Administración",
  administración: "Administración",
  seguros: "Seguros",
  extraordinarias: "Extraordinarias",
  "fondo de reserva": "Fondo de reserva",
  otros: "Otros",
};

/** Nombre del rubro listo para mostrar en badges y títulos, ej. "Administración". */
export function humanizeCategoryName(name: string): string {
  const key = name.toLowerCase().trim();
  return CATEGORY_LABELS[key] ?? capitalizeFirst(key);
}

/** Misma humanización pero en minúscula, para usar dentro de una oración, ej. "el rubro administración". */
export function humanizeCategoryNameLower(name: string): string {
  const label = humanizeCategoryName(name);
  return label.charAt(0).toLowerCase() + label.slice(1);
}

function periodPhrase(period: string | null | undefined): string {
  return period ? `de ${formatPeriodLong(period)}` : "del período";
}

// --- Descripciones cortas y humanas para los gastos individuales ---

const LEAD_STOP_WORDS = new Set([
  "y", "o", "u", "e", "de", "del", "la", "el", "los", "las", "en", "para",
  "con", "por", "al", "a", "que", "sin", "su", "sus",
]);

function wordCore(word: string): string {
  return word.toLowerCase().replace(/[^\wáéíóúñ]/gi, "");
}

function looksLikeVendorLead(lead: string, wordCount: number): boolean {
  if (/\bS\.?\s?R\.?\s?L\.?\b|\bS\.?\s?A\.?\b|\bS\.?\s?H\.?\b/i.test(lead)) return true;
  if (wordCount >= 2) return true;
  return lead.length <= 12 && /[A-ZÁÉÍÓÚÑ]{2,}/.test(lead);
}

function splitVendorLead(text: string): { concept: string; vendor: string } | null {
  const words = text.split(/\s+/).filter(Boolean);
  let i = 0;

  while (i < Math.min(words.length, 4)) {
    const word = words[i];
    if (LEAD_STOP_WORDS.has(wordCore(word)) || !/^[A-ZÁÉÍÓÚÑ]/.test(word)) break;
    i++;
  }

  if (i === 0 || i >= words.length) return null;

  const lead = words.slice(0, i).join(" ");
  if (/[:;]$/.test(lead)) return null; // "ETIQUETA:" es un rótulo, no un proveedor

  const tail = words.slice(i);
  const tailCore = wordCore(tail[0]);
  if (!tailCore || LEAD_STOP_WORDS.has(tailCore)) return null;
  if (!looksLikeVendorLead(lead, i)) return null;

  return { concept: tail.join(" "), vendor: lead };
}

function truncateAtWord(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  const cut = text.slice(0, maxLen);
  const lastSpace = cut.lastIndexOf(" ");
  return (lastSpace > maxLen * 0.6 ? cut.slice(0, lastSpace) : cut).trimEnd() + "…";
}

type DescriptionRuleContext = {
  /** Texto original sin procesar: el OCR a veces repite frases y corta el
   * número de factura justo donde empieza la repetición, así que para
   * extraer referencias (factura, período) conviene mirar el texto crudo. */
  original: string;
  period: string | null | undefined;
};

// Reglas para casos frecuentes y conocidos donde el texto OCR es demasiado
// crudo como para limpiarlo de forma genérica: reformulamos el concepto a
// partir de señales reconocibles (proveedor, tipo de gasto, período, etc.).
const DESCRIPTION_RULES: Array<{
  test: (text: string) => boolean;
  build: (text: string, ctx: DescriptionRuleContext) => string;
}> = [
  {
    test: (text) => /vigilad|vigilanc/i.test(text) && /factura/i.test(text),
    build: (_text, { original }) => {
      const ref = extractInvoiceRef(original);
      return ref ? `Servicio de vigilancia - ${ref}` : "Servicio de vigilancia";
    },
  },
  {
    test: (text) => /calter/i.test(text) && /columna\s+cloacal/i.test(text),
    build: () => "Cambio de columna cloacal - CALTER SRL",
  },
  {
    test: (text) => /suterh/i.test(text) && /aporte\s+sindical/i.test(text),
    build: (_text, { period }) => `Aporte sindical SUTERH - ${capitalizeFirst(formatPeriodLong(period))}`,
  },
  {
    test: (text) => /limpieza/i.test(text) && /(carpeta|entablonad)/i.test(text),
    build: (_text, { original }) => {
      const ref = extractInvoiceRef(original);
      return ref ? `Limpieza de carpeta y entablonados - ${ref}` : "Limpieza de carpeta y entablonados";
    },
  },
  {
    test: (text) => /factura/i.test(text) && /servicio/i.test(text) && /per[ií]odo/i.test(text),
    build: (_text, { period }) => `Factura de servicios - ${capitalizeFirst(formatPeriodLong(period))}`,
  },
  {
    test: (text) => /ganancias/i.test(text),
    build: (_text, { period }) => `Impuesto / servicio período ${formatPeriodLong(period)}`,
  },
];

// Si el texto sigue mostrando señales de OCR roto (etiquetas en mayúsculas
// seguidas de ":", montos sin número, o varias palabras sueltas muy cortas
// seguidas) preferimos un mensaje honesto antes que mostrar ese ruido.
function looksLikeGarbledOcr(text: string): boolean {
  if (/\$\s*(?!\d)/.test(text)) return true;
  if (/\b[A-ZÁÉÍÓÚÑ]{3,}\s*:/.test(text)) return true;

  const words = text.split(/\s+/).filter(Boolean);
  let shortRun = 0;
  for (const word of words) {
    const core = wordCore(word);
    const isShortFragment = core.length > 0 && core.length <= 3 && !LEAD_STOP_WORDS.has(core);
    if (isShortFragment) {
      shortRun++;
      if (shortRun >= 3) return true;
    } else {
      shortRun = 0;
    }
  }

  return false;
}

/**
 * Reformula una descripción extraída por OCR en un concepto corto y humano.
 * Primero intenta reglas específicas para proveedores y conceptos conocidos;
 * si el texto sigue siendo muy crudo, usa un mensaje honesto en vez de mostrar
 * el OCR sin procesar (el texto completo queda disponible en "Ver texto original").
 */
export function buildShortDescription(
  description: string,
  period: string | null | undefined = null,
  maxLen = 64,
): string {
  const cleaned = collapseOcrRepetitions(description);
  const ctx: DescriptionRuleContext = { original: description, period };

  for (const rule of DESCRIPTION_RULES) {
    if (rule.test(cleaned)) return rule.build(cleaned, ctx);
  }

  const split = splitVendorLead(cleaned);
  if (split) {
    const concept = capitalizeFirst(truncateAtWord(split.concept, Math.max(maxLen - split.vendor.length - 3, 24)));
    return `${concept} - ${split.vendor}`;
  }

  if (looksLikeGarbledOcr(cleaned)) {
    return "Concepto detectado con baja claridad";
  }

  return capitalizeFirst(truncateAtWord(cleaned, maxLen));
}

// --- "Qué pasó este mes": insight humano a partir de los rubros y gastos ---

export function buildMonthInsight(categories: ExpenseCategory[], items: ExpenseItem[]): string | null {
  if (!categories.length) return null;

  const sorted = [...categories].sort((a, b) => b.amount - a.amount);
  const top = sorted.slice(0, Math.min(3, sorted.length));
  const totalIdentified = sorted.reduce((sum, category) => sum + category.amount, 0);
  const topShare =
    totalIdentified > 0
      ? Math.round((top.reduce((sum, category) => sum + category.amount, 0) / totalIdentified) * 100)
      : null;

  const topNames = formatNameList(top.map((category) => humanizeCategoryNameLower(category.name)));
  const shareClause =
    topShare !== null && topShare < 100
      ? `, que ${top.length > 1 ? "en conjunto representan" : "representa"} cerca del ${topShare}% de los gastos identificados`
      : "";
  const concentration =
    top.length > 1
      ? `Los gastos del mes se concentran principalmente en ${topNames}${shareClause}.`
      : `El gasto más importante identificado este mes corresponde a ${topNames}${shareClause}.`;

  const extraordinaryCategories = [
    ...new Set(
      items
        .filter((item) => item.is_extraordinary)
        .map((item) => humanizeCategoryNameLower(item.category))
        .filter(Boolean),
    ),
  ];

  const extraordinaryClause = extraordinaryCategories.length
    ? ` También aparecen gastos marcados como extraordinarios en ${formatNameList(extraordinaryCategories)}, que conviene revisar porque pueden explicar parte del monto del mes.`
    : "";

  return `${concentration}${extraordinaryClause}`;
}

// --- "Qué revisar primero": puntos priorizados y accionables ---

export type ReviewPriority = {
  severity: "high" | "medium" | "low";
  title: string;
  explanation: string;
  action: string;
};

export function buildReviewPriorities(
  document: ExpenseDocument,
  categories: ExpenseCategory[],
  items: ExpenseItem[],
): ReviewPriority[] {
  const candidates: ReviewPriority[] = [];
  const sorted = [...categories].sort((a, b) => b.amount - a.amount);
  const topCategory = sorted[0] ?? null;

  if (getTotalStatus(document) !== "ok") {
    candidates.push({
      severity: "high",
      title: "Total general no validado",
      explanation:
        "No pudimos confirmar con confianza el total general de gastos del PDF, así que no se puede calcular qué parte del período queda cubierta por los rubros identificados.",
      action: "Pedile a la administración que confirme el total general de gastos del período.",
    });
  }

  const extraordinaryByCategory = new Map<string, { amount: number; count: number; label: string }>();
  for (const item of items) {
    if (!item.is_extraordinary) continue;
    const key = item.category.toLowerCase().trim();
    if (!key) continue;
    const entry = extraordinaryByCategory.get(key) ?? { amount: 0, count: 0, label: item.category };
    entry.amount += item.amount;
    entry.count += 1;
    extraordinaryByCategory.set(key, entry);
  }
  const topExtraordinary = [...extraordinaryByCategory.values()].sort((a, b) => b.amount - a.amount)[0];
  if (topExtraordinary) {
    const extraordinaryLabel = humanizeCategoryNameLower(topExtraordinary.label);
    candidates.push({
      severity: "medium",
      title: `Gastos extraordinarios de ${extraordinaryLabel}`,
      explanation: `Se identificaron ${topExtraordinary.count} ${topExtraordinary.count === 1 ? "gasto marcado" : "gastos marcados"} como extraordinarios en ${extraordinaryLabel} por ${formatMoney(topExtraordinary.amount)} en total.`,
      action: `Consultá si esos trabajos de ${extraordinaryLabel} fueron informados o aprobados previamente por el consorcio.`,
    });
  }

  const lowConfidenceCategories = sorted.filter((category) => category.confidence < 0.8);
  if (lowConfidenceCategories.length) {
    candidates.push({
      severity: "medium",
      title: "Rubros con baja confianza de clasificación",
      explanation: `${capitalizeFirst(formatNameList(lowConfidenceCategories.map((c) => humanizeCategoryNameLower(c.name))))} se clasificaron con confianza baja o media, así que el monto exacto de cada uno podría variar al revisar el detalle original.`,
      action: "Contrastá esos rubros con la liquidación original antes de sacar conclusiones definitivas.",
    });
  }

  if (topCategory) {
    const topCategoryLabel = humanizeCategoryName(topCategory.name);
    candidates.push({
      severity: "low",
      title: `${topCategoryLabel} como rubro más alto`,
      explanation: `${topCategoryLabel} es el rubro con mayor monto identificado este mes, con ${formatMoney(topCategory.amount)}.`,
      action: `Si te parece elevado respecto a otros meses, pedí el detalle de ${humanizeCategoryNameLower(topCategory.name)} a la administración.`,
    });
  }

  if ((document.analysis_discarded_duplicate_count ?? 0) > 0) {
    candidates.push({
      severity: "low",
      title: "Descripciones genéricas o repetidas por OCR",
      explanation:
        "Algunas líneas del PDF aparecen incompletas, repetidas o muy genéricas, probablemente por la calidad del documento original al convertirlo a texto.",
      action: "Si necesitás precisión total en algún concepto, confirmalo contra la liquidación original o pedí el detalle a la administración.",
    });
  }

  if (
    document.total_amount_is_comparable &&
    (document.total_category_discrepancy_percentage ?? 0) > 15
  ) {
    candidates.push({
      severity: "medium",
      title: "Diferencia entre el total y los rubros identificados",
      explanation: `Hay una diferencia de ${formatMoney(document.total_category_discrepancy_amount)} entre el total general y la suma de los rubros que pudimos clasificar.`,
      action: "Pedí el desglose completo para entender a qué corresponde esa diferencia.",
    });
  }

  const order: Record<ReviewPriority["severity"], number> = { high: 0, medium: 1, low: 2 };
  return candidates.sort((a, b) => order[a.severity] - order[b.severity]).slice(0, 5);
}

// --- Preguntas sugeridas para la administración (cuando la IA no propuso ninguna) ---

export function buildSuggestedQuestions(
  document: ExpenseDocument,
  categories: ExpenseCategory[],
  items: ExpenseItem[],
  aiQuestions: string[],
): string[] {
  if (aiQuestions.length) return aiQuestions;

  const questions: string[] = [];
  const sorted = [...categories].sort((a, b) => b.amount - a.amount);

  if (getTotalStatus(document) !== "ok") {
    questions.push(`¿Podrían indicar cuál es el total general de gastos ${periodPhrase(document.period)}?`);
  }

  const topCategory = sorted[0];
  if (topCategory) {
    questions.push(
      `¿Podrían detallar qué incluye el rubro ${humanizeCategoryNameLower(topCategory.name)} por ${formatMoney(topCategory.amount)}?`,
    );
  }

  const extraordinaryByCategory = new Map<string, { amount: number; label: string }>();
  for (const item of items) {
    if (!item.is_extraordinary) continue;
    const key = item.category.toLowerCase().trim();
    if (!key) continue;
    const entry = extraordinaryByCategory.get(key) ?? { amount: 0, label: item.category };
    entry.amount += item.amount;
    extraordinaryByCategory.set(key, entry);
  }
  const topExtraordinary = [...extraordinaryByCategory.values()].sort((a, b) => b.amount - a.amount)[0];
  if (topExtraordinary) {
    questions.push(
      `¿Qué conceptos de ${humanizeCategoryNameLower(topExtraordinary.label)} corresponden a gastos extraordinarios?`,
    );
  }

  const itemWithInvoice = [...items]
    .sort((a, b) => b.amount - a.amount)
    .map((item) => ({ item, ref: extractInvoiceRef(item.description) }))
    .find((entry): entry is { item: ExpenseItem; ref: string } => entry.ref !== null);
  if (itemWithInvoice) {
    questions.push(
      `¿Podrían enviar el detalle de la ${itemWithInvoice.ref.toLowerCase()} de ${humanizeCategoryNameLower(itemWithInvoice.item.category)} por ${formatMoney(itemWithInvoice.item.amount)}?`,
    );
  }

  return questions.slice(0, 5);
}

// --- Mensaje listo para copiar a la administración ---

export function buildAdminMessage(document: ExpenseDocument, questions: string[]): string {
  const intro = `Hola, estuve revisando la liquidación de expensas ${periodPhrase(document.period)} y quería consultar algunos puntos:`;
  const list = questions.map((question, index) => `${index + 1}. ${question}`).join("\n");
  return `${intro}\n\n${list}\n\nDesde ya, muchas gracias.`;
}
