import type { ExpenseAnalysis } from "@/lib/types";
import type { TotalCandidate } from "@/lib/total-candidates";

export const DISCREPANCY_ALERT_THRESHOLD_PERCENTAGE = 15;
export const POSSIBLE_TOTAL_EXTRACTION_ERROR_THRESHOLD_PERCENTAGE = 30;
export const PARTIAL_ANALYSIS_COVERAGE_THRESHOLD_PERCENTAGE = 80;
export const MINOR_CATEGORY_DIFFERENCE_THRESHOLD_PERCENTAGE = 1;
export const MAX_TOTAL_OVER_ITEMS_RATIO = 2.5;
const MINOR_CATEGORY_DIFFERENCE_MIN_AMOUNT = 1;

export function applyConsistencyValidation(
  analysis: ExpenseAnalysis,
  selectedTotalCandidate: TotalCandidate | null = null,
) {
  const originalCategories = analysis.categories;
  const categories = buildCategoriesFromItems(analysis);
  const reconciledAnalysis = { ...analysis, categories };
  const totalValidation = validateComparableTotal(reconciledAnalysis, categories, selectedTotalCandidate);
  const consistency = totalValidation.isComparable
    ? calculateConsistencyMetrics(reconciledAnalysis)
    : calculateNonComparableMetrics(categories);
  const minorParsingAlerts = findMinorCategoryDifferences(originalCategories, categories);

  if (!totalValidation.isComparable) {
    return {
      analysis: {
        ...reconciledAnalysis,
        total_amount: null,
        total_general_expenses_amount: null,
        total_detected_confidence: null,
        total_comparison_status: totalValidation.statusCode,
        summary: removeReliableTotalFromSummary(reconciledAnalysis.summary),
        alerts: [
          ...reconciledAnalysis.alerts,
          ...minorParsingAlerts,
          ...findStructuredTotalWarnings(reconciledAnalysis),
          {
            severity: "high" as const,
            title: totalValidation.title,
            explanation: totalValidation.warning,
          },
        ],
      },
      ...consistency,
      totalAmountIsComparable: false,
      totalAmountWarning: totalValidation.warning,
    };
  }

  if (
    consistency.discrepancyPercentage !== null &&
    consistency.discrepancyPercentage > POSSIBLE_TOTAL_EXTRACTION_ERROR_THRESHOLD_PERCENTAGE
  ) {
    const warning =
      "Total general no confiable: difiere mas de 30% de la suma de gastos clasificados.";

    return {
      analysis: {
        ...reconciledAnalysis,
        total_amount: null,
        total_general_expenses_amount: null,
        total_detected_confidence: null,
        total_comparison_status: "not_comparable" as const,
        summary: removeReliableTotalFromSummary(reconciledAnalysis.summary),
        alerts: [
          ...reconciledAnalysis.alerts,
          ...minorParsingAlerts,
          ...findStructuredTotalWarnings(reconciledAnalysis),
          {
            severity: "high" as const,
            title: "Total general no confiable",
            explanation: warning,
          },
        ],
      },
      ...calculateNonComparableMetrics(categories),
      totalAmountIsComparable: false,
      totalAmountWarning: warning,
    };
  }

  if (
    consistency.discrepancyPercentage === null ||
    consistency.discrepancyPercentage <= DISCREPANCY_ALERT_THRESHOLD_PERCENTAGE
  ) {
    return {
      analysis: {
        ...reconciledAnalysis,
        alerts: [
          ...reconciledAnalysis.alerts,
          ...minorParsingAlerts,
          ...findStructuredTotalWarnings(reconciledAnalysis),
        ],
      },
      ...consistency,
      totalAmountIsComparable: true,
      totalAmountWarning: null,
    };
  }

  return {
    analysis: {
      ...reconciledAnalysis,
      alerts: [
        ...reconciledAnalysis.alerts,
        ...minorParsingAlerts,
        ...findStructuredTotalWarnings(reconciledAnalysis),
        ...(consistency.discrepancyPercentage >
        POSSIBLE_TOTAL_EXTRACTION_ERROR_THRESHOLD_PERCENTAGE
          ? [
              {
                severity: "high" as const,
                title: "Posible error en extraccion del total",
                explanation:
                  "El total seleccionado difiere mas de 30% de la suma de rubros clasificados. Puede haberse elegido un total de unidad, cupon de pago, vencimiento o una linea de total no comparable.",
              },
            ]
          : []),
        {
          severity: "high" as const,
          title: "El analisis no explica todo el total informado",
          explanation: buildCoverageAlertMessage(consistency.coveragePercentage),
        },
      ],
    },
    ...consistency,
    totalAmountIsComparable: true,
    totalAmountWarning: null,
  };
}

function buildCategoriesFromItems(analysis: ExpenseAnalysis) {
  const categoryMap = new Map<string, { amount: number; confidenceTotal: number; count: number }>();

  for (const item of analysis.items) {
    const categoryName = normalizeCategoryName(item.category);
    const current = categoryMap.get(categoryName) || { amount: 0, confidenceTotal: 0, count: 0 };

    categoryMap.set(categoryName, {
      amount: current.amount + item.amount,
      confidenceTotal: current.confidenceTotal + item.confidence,
      count: current.count + 1,
    });
  }

  return Array.from(categoryMap.entries()).map(([name, category]) => ({
    name,
    amount: Number(category.amount.toFixed(2)),
    confidence: Number((category.confidenceTotal / category.count).toFixed(3)),
  }));
}

function calculateConsistencyMetrics(analysis: ExpenseAnalysis) {
  const comparableTotal = analysis.total_general_expenses_amount;

  if (!comparableTotal || comparableTotal <= 0 || !analysis.categories.length) {
    return {
      categoryTotal: null,
      discrepancyAmount: null,
      discrepancyPercentage: null,
      coveragePercentage: null,
    };
  }

  const categoryTotal = analysis.categories.reduce((sum, category) => sum + category.amount, 0);
  if (categoryTotal <= 0) {
    return {
      categoryTotal: null,
      discrepancyAmount: null,
      discrepancyPercentage: null,
      coveragePercentage: null,
    };
  }

  const discrepancyAmount = Number(Math.abs(comparableTotal - categoryTotal).toFixed(2));

  return {
    categoryTotal: Number(categoryTotal.toFixed(2)),
    discrepancyAmount,
    discrepancyPercentage: Number(((discrepancyAmount / comparableTotal) * 100).toFixed(2)),
    coveragePercentage: Number(((categoryTotal / comparableTotal) * 100).toFixed(2)),
  };
}

function calculateNonComparableMetrics(categories: ExpenseAnalysis["categories"]) {
  const categoryTotal = categories.reduce((sum, category) => sum + category.amount, 0);

  return {
    categoryTotal: categoryTotal > 0 ? Number(categoryTotal.toFixed(2)) : null,
    discrepancyAmount: null,
    discrepancyPercentage: null,
    coveragePercentage: null,
  };
}

function validateComparableTotal(
  analysis: ExpenseAnalysis,
  categories: ExpenseAnalysis["categories"],
  selectedTotalCandidate: TotalCandidate | null,
):
  | { isComparable: true; warning: null; title: null; statusCode: "comparable" }
  | { isComparable: false; warning: string; title: string; statusCode: "not_detected" | "not_comparable" } {
  if (!analysis.total_general_expenses_amount || analysis.total_general_expenses_amount <= 0) {
    if (analysis.total_unit_payment_amount || analysis.total_payment_coupon_amount) {
      return {
        isComparable: false,
        statusCode: "not_detected",
        title: "Total general no detectado",
        warning:
          "No se pudo detectar con confianza el total general de gastos. Se encontraron totales de unidad o cupon de pago, pero no se usan para calcular cobertura contra rubros generales.",
      };
    }

    return {
      isComparable: false,
      statusCode: "not_detected",
      title: "Total general no detectado",
      warning: "No se pudo detectar con confianza el total general de gastos.",
    };
  }

  const totalAmount = analysis.total_general_expenses_amount;
  const categoryTotal = categories.reduce((sum, category) => sum + category.amount, 0);
  const matchingItem = analysis.items.find((item) => amountsAreClose(item.amount, totalAmount));

  if (selectedTotalCandidate && selectedTotalCandidate.type !== "total_general_expenses") {
    return {
      isComparable: false,
      statusCode: "not_comparable",
      title: "Candidato de total descartado",
      warning: `No se pudo detectar con confianza el total general comparable. Se identificaron rubros por ${formatAmount(
        categoryTotal,
      )}, pero el total seleccionado automaticamente (${formatAmount(
        totalAmount,
      )}) parece corresponder a ${selectedTotalCandidate.label.toLowerCase()}, no al total general de gastos.`,
    };
  }

  if (matchingItem && !isClearlyComparableTotal(selectedTotalCandidate)) {
    return {
      isComparable: false,
      statusCode: "not_comparable",
      title: "Candidato de total descartado",
      warning: `No se pudo detectar con confianza el total general comparable. Se identificaron rubros por ${formatAmount(
        categoryTotal,
      )}, pero el total seleccionado automaticamente (${formatAmount(
        totalAmount,
      )}) tambien aparece como item clasificado (${matchingItem.description}).`,
    };
  }

  if (categoryTotal > 0 && totalAmount > categoryTotal * MAX_TOTAL_OVER_ITEMS_RATIO) {
    return {
      isComparable: false,
      statusCode: "not_comparable",
      title: "Candidato de total descartado",
      warning: `Se identificaron gastos por ${formatAmount(categoryTotal)}, pero no se pudo detectar con confianza el total general de gastos. Se descartó un candidato de ${formatAmount(totalAmount)} por ser ${Math.round(totalAmount / categoryTotal)}x mayor que la suma de rubros identificados (posible total de sección de detalle, no de resumen general).`,
    };
  }

  if (
    categoryTotal > 0 &&
    categoryTotal > totalAmount * 1.3 &&
    analysis.total_comparison_status !== "unit_payment"
  ) {
    return {
      isComparable: false,
      statusCode: "not_comparable",
      title: "Total detectado incompatible",
      warning:
        "El total detectado parece incorrecto o no comparable con los rubros identificados. No se pudo calcular la cobertura.",
    };
  }

  return { isComparable: true, warning: null, title: null, statusCode: "comparable" };
}

function isClearlyComparableTotal(candidate: TotalCandidate | null) {
  return candidate?.type === "total_general_expenses";
}

function amountsAreClose(left: number, right: number) {
  return Math.abs(left - right) <= Math.max(1, right * 0.001);
}

function findMinorCategoryDifferences(
  originalCategories: ExpenseAnalysis["categories"],
  reconciledCategories: ExpenseAnalysis["categories"],
) {
  const reconciledByName = new Map(
    reconciledCategories.map((category) => [category.name.toLowerCase(), category]),
  );

  return originalCategories.flatMap((category) => {
    const reconciled = reconciledByName.get(normalizeCategoryName(category.name).toLowerCase());
    if (!reconciled) {
      return [];
    }

    const difference = Math.abs(category.amount - reconciled.amount);
    if (difference < MINOR_CATEGORY_DIFFERENCE_MIN_AMOUNT) {
      return [];
    }

    const differencePercentage = category.amount > 0 ? (difference / category.amount) * 100 : 0;
    if (differencePercentage > MINOR_CATEGORY_DIFFERENCE_THRESHOLD_PERCENTAGE) {
      return [];
    }

    return [
      {
        severity: "low" as const,
        title: "Diferencia menor de extraccion",
        explanation: `El rubro ${category.name} tenia ${formatAmount(
          category.amount,
        )} en el resumen extraido, pero los items clasificados suman ${formatAmount(
          reconciled.amount,
        )}. La diferencia es de ${formatAmount(
          difference,
        )} y puede deberse a OCR o parsing.`,
      },
    ];
  });
}

function normalizeCategoryName(category: string) {
  const normalized = category.trim().toLowerCase();

  if (/destap|cloac|plomer|sios|motorgen|manten/.test(normalized)) {
    return "mantenimiento";
  }

  return normalized || "otros";
}

function buildCoverageAlertMessage(coveragePercentage: number | null) {
  if (coveragePercentage !== null && coveragePercentage > 100) {
    return `La suma de rubros identificados equivale al ${Math.round(
      coveragePercentage,
    )}% del total detectado. Puede haber montos duplicados, conceptos que no corresponden al total final o errores de extraccion. Verifica la liquidacion original antes de tomar decisiones.`;
  }

  return `La suma de rubros identificados cubre solo el ${Math.round(
    coveragePercentage || 0,
  )}% del total detectado. Puede haber conceptos no clasificados o errores de extraccion. Verifica la liquidacion original antes de tomar decisiones.`;
}

function findStructuredTotalWarnings(analysis: ExpenseAnalysis) {
  if (analysis.total_general_expenses_amount !== null) {
    return [];
  }

  if (!/\btotal\b/i.test(analysis.summary)) {
    return [];
  }

  return [
    {
      severity: "medium" as const,
      title: "Total mencionado sin estructura confiable",
      explanation:
        "El resumen menciona un total, pero la respuesta estructurada no incluyo un total general de gastos confiable. Revisar candidatos de total y la liquidacion original.",
    },
  ];
}

function formatAmount(amount: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function removeReliableTotalFromSummary(summary: string) {
  return summary.replace(
    /Total general detectado: .*$/i,
    "Total general no confiable.",
  );
}
