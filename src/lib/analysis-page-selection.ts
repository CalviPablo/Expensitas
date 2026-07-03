import type { ExtractedPdfPage } from "@/lib/types";

const RELEVANT_KEYWORDS = [
  "resumen",
  "liquidacion",
  "liquidación",
  "gastos",
  "detalle de gastos",
  "total",
  "vencimiento",
  "fondo de reserva",
  "extraordinaria",
  "expensas",
];

const CATEGORY_KEYWORDS = [
  "remuneraciones",
  "sueldos",
  "cargas sociales",
  "seguridad",
  "limpieza",
  "mantenimiento",
  "servicios",
  "administracion",
  "administración",
  "seguros",
  "fondo de reserva",
  "extraordinaria",
  "aysa",
  "edenor",
  "edesur",
  "metrogas",
  "abono",
  "factura",
  "proveedor",
];

const DEPRIORITIZE_KEYWORDS = [
  "cupon",
  "cupón",
  "talon",
  "talón",
  "codigo de pago",
  "código de pago",
  "aviso de pago",
  "texto legal",
  "terminos",
  "términos",
  "repetido",
];

const PROVIDER_KEYWORDS = [
  "srl",
  "sa",
  "s.a.",
  "factura",
  "abono",
  "servicio",
  "mantenimiento",
  "reparacion",
  "reparación",
  "honorarios",
  "banco",
  "edenor",
  "aysa",
  "metrogas",
  "suterh",
  "fateryh",
  "art",
];

export type SelectedAnalysisPage = ExtractedPdfPage & {
  currencyAmountCount: number;
  expenseLikeLineCount: number;
  couponLikeLineCount: number;
  summaryLineCount: number;
  score: number;
  reason: string;
  selectedText: string;
  selectedCharCount: number;
  selectedExpenseLikeLines: number;
  selectedCouponLikeLines: number;
  selectedSummaryLines: number;
};

export type AnalysisPageSelection = {
  analysisText: string;
  selectedPages: SelectedAnalysisPage[];
  skippedPages: Array<ExtractedPdfPage & { reason: string; score: number }>;
};

type ScoredPage = ExtractedPdfPage & {
  currencyAmountCount: number;
  expenseLikeLineCount: number;
  couponLikeLineCount: number;
  summaryLineCount: number;
  score: number;
  reason: string;
};

export function buildAnalysisTextFromPages(
  pages: ExtractedPdfPage[],
  maxChars: number,
): AnalysisPageSelection {
  if (!pages.length) {
    return { analysisText: "", selectedPages: [], skippedPages: [] };
  }

  const scoredPages = pages.map(scorePage);
  const orderedPages = orderPages(scoredPages);
  const selected: SelectedAnalysisPage[] = [];
  const skipped: Array<ExtractedPdfPage & { reason: string; score: number }> = [];
  let usedChars = 0;

  for (const page of orderedPages) {
    if (page.score <= -10) {
      skipped.push({ ...page, reason: `${page.reason}; depriorizada` });
      continue;
    }

    const remaining = maxChars - usedChars;
    if (remaining <= 120) {
      skipped.push({ ...page, reason: `${page.reason}; sin espacio para header` });
      continue;
    }

    const pageBudget = calculatePageBudgetForPage(page, scoredPages, maxChars);
    const compacted = compactPageText(page, Math.min(pageBudget, remaining));
    if (!compacted.text) {
      skipped.push({ ...page, reason: `${page.reason}; sin lineas relevantes` });
      continue;
    }

    selected.push({
      ...page,
      selectedText: compacted.text,
      selectedCharCount: compacted.text.length,
      selectedExpenseLikeLines: compacted.selectedExpenseLikeLines,
      selectedCouponLikeLines: compacted.selectedCouponLikeLines,
      selectedSummaryLines: compacted.selectedSummaryLines,
    });
    usedChars += compacted.text.length + 2;
  }

  const selectedNumbers = new Set(selected.map((page) => page.pageNumber));
  const skippedPages = [
    ...skipped,
    ...scoredPages
      .filter(
        (page) =>
          !selectedNumbers.has(page.pageNumber) &&
          !skipped.some((skippedPage) => skippedPage.pageNumber === page.pageNumber),
      )
      .map((page) => ({ ...page, reason: `${page.reason}; no seleccionada` })),
  ];
  const analysisText = selected
    .sort((a, b) => a.pageNumber - b.pageNumber)
    .map((page) => page.selectedText)
    .join("\n\n")
    .slice(0, maxChars);

  return {
    analysisText,
    selectedPages: selected.sort((a, b) => a.pageNumber - b.pageNumber),
    skippedPages,
  };
}

function orderPages(scoredPages: ScoredPage[]) {
  const rest = scoredPages
    .sort((a, b) => b.score - a.score || a.pageNumber - b.pageNumber);

  return rest;
}

function calculatePageBudgetForPage(page: ScoredPage, scoredPages: ScoredPage[], maxChars: number) {
  const relevantPageCount = Math.max(
    1,
    scoredPages.filter((page) => page.pageNumber === 1 || page.score > 0).length,
  );
  const baseBudget = Math.floor(maxChars / relevantPageCount);

  if (page.expenseLikeLineCount >= 80) {
    return Math.max(9000, Math.min(18000, baseBudget * 3));
  }

  if (page.expenseLikeLineCount >= 30) {
    return Math.max(7000, Math.min(15000, baseBudget * 2));
  }

  if (page.couponLikeLineCount > page.expenseLikeLineCount && page.summaryLineCount > 0) {
    return Math.max(1200, Math.min(3000, baseBudget));
  }

  return Math.max(2500, Math.min(12000, baseBudget));
}

function compactPageText(page: ScoredPage, budget: number) {
  const lines = splitPageLines(page.text);
  const selectedLineIndexes = new Set<number>();

  lines.slice(0, 18).forEach((line, index) => {
    if (isExpenseLikeLine(line) || (isRelevantLine(line) && !isCouponLikeLine(line))) {
      addWithContext(selectedLineIndexes, index, lines.length);
    }
  });

  lines.forEach((line, index) => {
    if (isExpenseLikeLine(line)) {
      addWithContext(selectedLineIndexes, index, lines.length);
      return;
    }

    if (hasCategoryKeyword(line) || (hasLargeAmount(line) && !isCouponLikeLine(line))) {
      addWithContext(selectedLineIndexes, index, lines.length);
    }
  });

  if (!selectedLineIndexes.size) {
    lines
      .filter((line) => !isCouponLikeLine(line))
      .slice(0, 20)
      .forEach((_, index) => selectedLineIndexes.add(index));
  }

  const bodyLines = Array.from(selectedLineIndexes)
    .sort((a, b) => a - b)
    .map((index) => lines[index]);
  const selectedExpenseLikeLines = bodyLines.filter(isExpenseLikeLine).length;
  const selectedCouponLikeLines = bodyLines.filter(isCouponLikeLine).length;
  const selectedSummaryLines = bodyLines.filter(isSummaryLine).length;
  const header = `[PAGE ${page.pageNumber} selected lines, original chars ${page.charCount}, selected chars PLACEHOLDER]`;
  const maxBodyChars = Math.max(0, budget - header.length - 1);
  const body = trimLinesToBudget(bodyLines, maxBodyChars);
  const selectedChars = body.length;

  if (!body.trim()) {
    return {
      text: "",
      selectedExpenseLikeLines: 0,
      selectedCouponLikeLines: 0,
      selectedSummaryLines: 0,
    };
  }

  return {
    text: `[PAGE ${page.pageNumber} selected lines, original chars ${page.charCount}, selected chars ${selectedChars}]\n${body}`,
    selectedExpenseLikeLines,
    selectedCouponLikeLines,
    selectedSummaryLines,
  };
}

function splitPageLines(text: string) {
  return text
    .split(/\n|(?<=\d,\d{2})\s+(?=\S)/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .flatMap(splitLongLine);
}

function splitLongLine(line: string) {
  const maxLineLength = 320;
  if (line.length <= maxLineLength) {
    return [line];
  }

  const chunks: string[] = [];
  for (let index = 0; index < line.length; index += maxLineLength) {
    chunks.push(line.slice(index, index + maxLineLength).trim());
  }

  return chunks.filter(Boolean);
}

function addWithContext(selectedLineIndexes: Set<number>, index: number, lineCount: number) {
  for (let offset = -1; offset <= 1; offset += 1) {
    const candidate = index + offset;
    if (candidate >= 0 && candidate < lineCount) {
      selectedLineIndexes.add(candidate);
    }
  }
}

function trimLinesToBudget(lines: string[], budget: number) {
  const selected: string[] = [];
  let usedChars = 0;

  for (const line of lines) {
    const nextCost = line.length + 1;
    if (usedChars + nextCost > budget) {
      const remaining = budget - usedChars;
      if (remaining > 80) {
        selected.push(line.slice(0, remaining - 1));
      }
      break;
    }

    selected.push(line);
    usedChars += nextCost;
  }

  return selected.join("\n");
}

function isRelevantLine(line: string) {
  return hasRelevantKeyword(line) || hasCurrencyAmount(line);
}

function hasRelevantKeyword(line: string) {
  const lowerLine = line.toLowerCase();
  return RELEVANT_KEYWORDS.some((keyword) => lowerLine.includes(keyword.toLowerCase()));
}

function hasCategoryKeyword(line: string) {
  const lowerLine = line.toLowerCase();
  return CATEGORY_KEYWORDS.some((keyword) => lowerLine.includes(keyword.toLowerCase()));
}

function isExpenseLikeLine(line: string) {
  const lowerLine = line.toLowerCase();
  const hasDescription = /[a-záéíóúñ]{4,}/i.test(line);
  const hasAmount = hasCurrencyAmount(line);
  const hasProvider = PROVIDER_KEYWORDS.some((keyword) => lowerLine.includes(keyword));
  const hasUppercaseDescription = /[A-ZÁÉÍÓÚÑ]{4,}(?:\s+[A-ZÁÉÍÓÚÑ0-9]{2,})+/.test(line);
  const hasConceptAndAmount =
    hasAmount && /[A-ZÁÉÍÓÚÑa-záéíóúñ][A-ZÁÉÍÓÚÑa-záéíóúñ0-9 .,/():-]{8,}/.test(line);

  return hasAmount && hasDescription && (hasProvider || hasUppercaseDescription || hasConceptAndAmount);
}

function isCouponLikeLine(line: string) {
  return /cupon|cupón|talon|talón|vto|vencimiento|codigo de pago|código de pago|total al|saldo a pagar|importe final|pagar antes/i.test(
    line,
  );
}

function isSummaryLine(line: string) {
  return /resumen|liquidacion|liquidación|total general|total gastos|total expensas|periodo|consorcio/i.test(
    line,
  );
}

function hasCurrencyAmount(line: string) {
  return /\$?\s*\d{1,3}(?:[.\s]\d{3})+(?:,\d{2})?|\$?\s*\d+(?:,\d{2})/.test(line);
}

function hasLargeAmount(line: string) {
  return extractAmounts(line).some((amount) => amount >= 100000);
}

function scorePage(page: ExtractedPdfPage): ScoredPage {
  const lowerText = page.text.toLowerCase();
  const keywordMatches = RELEVANT_KEYWORDS.filter((keyword) =>
    lowerText.includes(keyword.toLowerCase()),
  );
  const deprioritizedMatches = DEPRIORITIZE_KEYWORDS.filter((keyword) =>
    lowerText.includes(keyword.toLowerCase()),
  );
  const currencyAmountCount = countCurrencyAmounts(page.text);
  const lines = splitPageLines(page.text);
  const expenseLikeLineCount = lines.filter(isExpenseLikeLine).length;
  const couponLikeLineCount = lines.filter(isCouponLikeLine).length;
  const summaryLineCount = lines.filter(isSummaryLine).length;
  const repeatedFooterPenalty = looksLikeRepeatedFooter(page.text) ? 15 : 0;
  const firstPagePenalty = page.pageNumber === 1 && couponLikeLineCount > expenseLikeLineCount ? 25 : 0;
  const score =
    expenseLikeLineCount * 7 +
    keywordMatches.length * 8 +
    Math.min(currencyAmountCount, 25) * 2 -
    couponLikeLineCount * 8 -
    deprioritizedMatches.length * 18 -
    repeatedFooterPenalty -
    firstPagePenalty;

  const reasons = [
    page.pageNumber === 1 ? "primera pagina" : null,
    keywordMatches.length ? `keywords: ${keywordMatches.join(", ")}` : null,
    currencyAmountCount ? `${currencyAmountCount} montos` : null,
    expenseLikeLineCount ? `${expenseLikeLineCount} lineas de gasto` : null,
    couponLikeLineCount ? `${couponLikeLineCount} lineas de cupon/pago` : null,
    summaryLineCount ? `${summaryLineCount} lineas de resumen` : null,
    deprioritizedMatches.length ? `penalizada: ${deprioritizedMatches.join(", ")}` : null,
    repeatedFooterPenalty ? "posible footer/repeticion" : null,
  ].filter(Boolean);

  return {
    ...page,
    currencyAmountCount,
    expenseLikeLineCount,
    couponLikeLineCount,
    summaryLineCount,
    score,
    reason: reasons.join("; ") || "sin senales relevantes",
  };
}

function countCurrencyAmounts(text: string) {
  return extractAmounts(text).length;
}

function extractAmounts(text: string) {
  const matches = text.match(/\$?\s*\d{1,3}(?:[.\s]\d{3})+(?:,\d{2})?|\$?\s*\d+(?:,\d{2})/g);
  if (!matches) {
    return [];
  }

  return matches
    .map((match) =>
      Number(match.replace(/\$/g, "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".")),
    )
    .filter((amount) => Number.isFinite(amount));
}

function looksLikeRepeatedFooter(text: string) {
  const compact = text.replace(/\s+/g, " ").trim();
  return compact.length < 400 && /administraci[oó]n|pagina|page|consorcio/i.test(compact);
}
