import { formatMoney, formatPeriod, formatPeriodLong } from "@/lib/format";
import type { ExpenseDocument } from "@/lib/types";

export type AnalysisStatus = "confiable" | "parcial" | "no_confiable";
export type TotalStatus = "ok" | "not_found" | "rejected" | "ambiguous";

// Documentos antiguos pueden tener total_amount_is_comparable=true con
// total_general_expenses_amount=null (datos previos a validaciones más estrictas).
// Tratamos esa combinación como "no validado" para nunca mostrar un total
// "confiable" sin un monto detectado.
function hasValidatedTotal(doc: ExpenseDocument): boolean {
  return doc.total_amount_is_comparable && (doc.total_general_expenses_amount ?? 0) > 0;
}

export function getAnalysisStatus(doc: ExpenseDocument): AnalysisStatus {
  if (hasValidatedTotal(doc) && (doc.analysis_coverage_percentage ?? 0) >= 80) {
    return "confiable";
  }
  if ((doc.analysis_accepted_item_count ?? 0) >= 5 && (doc.detected_category_total ?? 0) > 0) {
    return "parcial";
  }
  return "no_confiable";
}

export function getTotalStatus(doc: ExpenseDocument): TotalStatus {
  if (hasValidatedTotal(doc)) return "ok";
  if (doc.total_comparison_status === "not_detected") return "not_found";
  if (doc.total_comparison_status === "ambiguous") return "ambiguous";
  return "rejected";
}

type StatusConfig = {
  badge: string;
  tone: "good" | "warn" | "bad";
  heroTitle: string;
  heroDescription: (doc: ExpenseDocument) => string;
};

export const ANALYSIS_STATUS_CONFIG: Record<AnalysisStatus, StatusConfig> = {
  confiable: {
    badge: "Análisis confiable",
    tone: "good",
    heroTitle: "Todo en orden",
    heroDescription: (doc) => {
      const period = doc.period ? ` de ${formatPeriod(doc.period)}` : "";
      const coverage = doc.analysis_coverage_percentage
        ? ` Se clasificó el ${Math.round(doc.analysis_coverage_percentage)}% del total.`
        : "";
      return `Se validó el total general de gastos${period} (${formatMoney(doc.total_general_expenses_amount)}).${coverage}`;
    },
  },
  parcial: {
    badge: "Análisis parcial",
    tone: "warn",
    heroTitle: "Análisis parcial útil",
    heroDescription: (doc) =>
      `Se identificaron ${formatMoney(doc.detected_category_total)} en gastos clasificados para ${formatPeriodLong(doc.period)}. No se pudo validar el total general del PDF, por eso no calculamos cobertura. Aun así, el análisis sirve para entender los rubros principales y detectar puntos para revisar.`,
  },
  no_confiable: {
    badge: "Análisis incompleto",
    tone: "bad",
    heroTitle: "Pocos datos detectados",
    heroDescription: () =>
      "No se pudieron extraer suficientes rubros ni validar el total general. Conviene revisar el PDF original o volver a intentar el análisis.",
  },
};
