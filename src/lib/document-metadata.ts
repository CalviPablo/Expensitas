import type { ExpenseAnalysis, ExpenseAlert } from "@/lib/types";
import type { ExtractedPdfPage } from "@/lib/types";
import {
  extractTotalCandidates,
  extractTotalCandidatesFromPages,
  type TotalCandidate,
} from "@/lib/total-candidates";

const monthMap: Record<string, string> = {
  enero: "01",
  febrero: "02",
  marzo: "03",
  abril: "04",
  mayo: "05",
  junio: "06",
  julio: "07",
  agosto: "08",
  septiembre: "09",
  octubre: "10",
  noviembre: "11",
  diciembre: "12",
};

export function applyDeterministicMetadata(
  analysis: ExpenseAnalysis,
  rawText: string,
  pages: ExtractedPdfPage[] | null = null,
): ExpenseAnalysis {
  const metadata = extractDocumentMetadata(rawText, pages);
  const totalGeneralExpensesAmount =
    analysis.total_general_expenses_amount || metadata.totalGeneralExpensesAmount;
  const totalUnitPaymentAmount = analysis.total_unit_payment_amount || metadata.totalUnitPaymentAmount;
  const totalPaymentCouponAmount =
    analysis.total_payment_coupon_amount || metadata.totalPaymentCouponAmount;

  return {
    ...analysis,
    period: metadata.period || analysis.period,
    building_name: metadata.buildingName || analysis.building_name,
    unit: metadata.unit || null,
    total_amount: totalGeneralExpensesAmount,
    total_general_expenses_amount: totalGeneralExpensesAmount,
    total_unit_payment_amount: totalUnitPaymentAmount,
    total_payment_coupon_amount: totalPaymentCouponAmount,
    total_detected_confidence:
      analysis.total_detected_confidence || metadata.totalDetectedConfidence,
    total_comparison_status: totalGeneralExpensesAmount
      ? "comparable"
      : totalUnitPaymentAmount
        ? "unit_payment"
        : totalPaymentCouponAmount
          ? "payment_coupon"
          : analysis.total_comparison_status,
    alerts: normalizeAlerts(analysis.alerts, {
      hasOfficialTotal: Boolean(totalGeneralExpensesAmount),
      likelyPartialExtraction: isLikelyPartialExtraction(analysis, totalGeneralExpensesAmount),
    }),
  };
}

function extractDocumentMetadata(rawText: string, pages: ExtractedPdfPage[] | null) {
  const totalCandidates = pages?.length
    ? extractTotalCandidatesFromPages(pages)
    : extractTotalCandidates(rawText);
  const selectedGeneralCandidate =
    totalCandidates.find((candidate) => candidate.is_selected) || null;
  const unitCandidate = findBestCandidateByType(totalCandidates, "unit_payment_total");
  const couponCandidate = findBestCandidateByType(totalCandidates, "coupon_total");

  return {
    period: extractPeriod(rawText),
    buildingName: extractBuildingName(rawText),
    unit: extractUnit(rawText),
    totalGeneralExpensesAmount: selectedGeneralCandidate?.amount || null,
    totalUnitPaymentAmount: unitCandidate?.amount || null,
    totalPaymentCouponAmount: couponCandidate?.amount || null,
    totalDetectedConfidence: selectedGeneralCandidate?.confidence || null,
  };
}

function findBestCandidateByType(
  candidates: TotalCandidate[],
  type: TotalCandidate["type"],
) {
  return (
    candidates
      .filter((candidate) => candidate.type === type)
      .sort((a, b) => b.rank_score - a.rank_score)[0] || null
  );
}

function extractPeriod(rawText: string) {
  const liquidationMatch = rawText.match(
    /Liquidaci[oó]n del mes:\s*([A-ZÁÉÍÓÚÑ]+)-(\d{4})/i,
  );

  if (liquidationMatch) {
    const month = monthMap[liquidationMatch[1].toLowerCase()];
    return month ? `${liquidationMatch[2]}-${month}` : null;
  }

  const isoMatch = rawText.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])\b/);
  return isoMatch ? `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}` : null;
}

function extractBuildingName(rawText: string) {
  const consorcioBlockMatch = rawText.match(/IVA Resp\.Inscripto\s*\n([A-ZÁÉÍÓÚÑ0-9 .º°/-]+\d{2,})/i);
  if (consorcioBlockMatch) {
    return cleanName(consorcioBlockMatch[1]);
  }

  const accountMatch = rawText.match(
    /CAR[ÁA]TULA\s*:\s*CONSORCIO DE PROPIETARIOS DEL EDIFICIO CALLE\s+([A-ZÁÉÍÓÚÑ0-9 .º°/-]+)/i,
  );
  if (accountMatch) {
    return cleanName(accountMatch[1]);
  }

  const directMatch = rawText.match(/CONSORCIO DE PROPIETARIOS[\s\S]{0,160}\n([A-ZÁÉÍÓÚÑ0-9 .º°/-]+\d{2,})/);
  if (!directMatch || /\b(ENERO|FEBRERO|MARZO|ABRIL|MAYO|JUNIO|JULIO|AGOSTO|SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE)-\d{4}\b/i.test(directMatch[1])) {
    return null;
  }

  return cleanName(directMatch[1]);
}

function extractUnit(rawText: string) {
  const explicitUnitMatch = rawText.match(
    /Unidad\s+Piso\/Dpto\.ID Unidad\s*\n([^\n]+)\n([^\n]+)\n([^\n]+)/i,
  );

  if (!explicitUnitMatch) {
    return null;
  }

  const candidate = [explicitUnitMatch[1], explicitUnitMatch[2], explicitUnitMatch[3]]
    .map((line) => line.trim())
    .find((line) => line && !/ADMINISTRACION|Concepto|Descarga/i.test(line));

  return candidate || null;
}

// Deprecated extractor kept out of the selection path; candidate ranking is the source of truth.
function legacyExtractPaymentTotal(rawText: string) {
  const totalMatch = rawText.match(/Total al 1[º°]?\s*Vto\.:.*?\$\s*([\d.\s]+,\d{2})/i);
  return totalMatch ? parseSpanishAmount(totalMatch[1]) : null;
}

function parseSpanishAmount(value: string) {
  const normalized = value.replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

void legacyExtractPaymentTotal;

function cleanName(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function normalizeAlerts(
  alerts: ExpenseAlert[],
  context: { hasOfficialTotal: boolean; likelyPartialExtraction: boolean },
) {
  return alerts.map((alert) => {
    if (
      context.hasOfficialTotal &&
      context.likelyPartialExtraction &&
      /discrepancia|no coincide|suma/i.test(`${alert.title} ${alert.explanation}`)
    ) {
      return {
        severity: "medium" as const,
        title: "Extraccion parcial de rubros",
        explanation:
          "El total oficial del comprobante fue detectado, pero el detalle de rubros puede estar incompleto porque el PDF es largo o el modelo proceso solo una parte del texto.",
      };
    }

    return alert;
  });
}

function isLikelyPartialExtraction(analysis: ExpenseAnalysis, totalAmount: number | null) {
  if (!totalAmount || !analysis.categories.length) {
    return false;
  }

  const categoryTotal = analysis.categories.reduce((sum, category) => sum + category.amount, 0);
  return categoryTotal > 0 && categoryTotal < totalAmount * 0.75;
}
