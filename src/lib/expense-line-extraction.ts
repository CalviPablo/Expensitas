import type { TotalCandidate } from "@/lib/total-candidates";
import type { ExtractedPdfPage } from "@/lib/types";

const AMOUNT_PATTERN =
  /\$\s*\d{1,3}(?:[.\s]\d{3})+(?:,\d{2})?|\$\s*\d+(?:,\d{2})?|\b\d{1,3}(?:\.\d{3})+,\d{2}\b|\b\d+,\d{2}\b/;
const AMOUNT_PATTERN_GLOBAL =
  /\$\s*\d{1,3}(?:[.\s]\d{3})+(?:,\d{2})?|\$\s*\d+(?:,\d{2})?|\b\d{1,3}(?:\.\d{3})+,\d{2}\b|\b\d+,\d{2}\b/g;
const MAX_SINGLE_EXPENSE_AMOUNT = 30_000_000;
const MAX_AMOUNTS_PER_CANDIDATE_LINE = 4;

const EXCLUDED_LINE_PATTERN =
  /vencimiento|cupon|cupón|total\s+al\s+1|total\s+al\s+2|saldo\s+anterior|deuda\s+unidad|pago\s+facil|pago\s+fácil|rapipago|cbu|transferencia|codigo\s+de\s+pago|código\s+de\s+pago|barcode|qr/i;

const PREFERRED_EXPENSE_PATTERN =
  /factura|abono|servicio|mantenimiento|reparacion|reparación|limpieza|seguridad|sueldo|cargas\s+sociales|honorarios|seguro|edenor|aysa|metrogas/i;

export type CandidateExpenseLine = {
  candidate_id: string;
  page_number: number | null;
  line_number: number;
  description: string;
  original_line: string;
  normalized_amount: number;
  amount: number;
  original_text: string;
  nearby_description: string;
  preferred: boolean;
  score: number;
};

export type CandidateExpenseLineExtraction = {
  rawAmountLineCount: number;
  candidates: CandidateExpenseLine[];
  filteredCandidateCount: number;
};

export function extractCandidateExpenseLines(
  rawText: string,
  pages: ExtractedPdfPage[] | null,
): CandidateExpenseLineExtraction {
  const sourcePages = pages?.length
    ? pages
    : [
        {
          pageNumber: 1,
          text: rawText,
          charCount: rawText.length,
          preview: rawText.slice(0, 500),
        },
      ];
  let rawAmountLineCount = 0;
  const candidates: CandidateExpenseLine[] = [];

  for (const page of sourcePages) {
    const lines = splitTextLines(page.text);

    lines.forEach((line, index) => {
      const amountMatches = extractAmountMatches(line);
      if (!amountMatches.length) {
        return;
      }

      rawAmountLineCount += 1;

      const nearbyDescription = buildNearbyDescription(lines, index);
      const extendedContext = buildContextWindow(lines, index, 6);
      const descriptionSource = findBestExpenseDescription(lines, index, line, nearbyDescription);
      const preferred = PREFERRED_EXPENSE_PATTERN.test(`${line} ${descriptionSource}`);

      if (isCoverOrCouponContext(extendedContext)) {
        return;
      }

      if (isAggregateOrSubtotalContext(extendedContext)) {
        return;
      }

      if (EXCLUDED_LINE_PATTERN.test(line) && !preferred) {
        return;
      }

      if (!hasDescriptionText(descriptionSource)) {
        return;
      }

      if (amountMatches.length > MAX_AMOUNTS_PER_CANDIDATE_LINE && !preferred) {
        return;
      }

      const amount = extractBestAmount(amountMatches);
      if (amount === null || amount < 100) {
        return;
      }

      if (shouldDiscardRelatedAmount(line, extendedContext, amount)) {
        return;
      }

      if (amount > MAX_SINGLE_EXPENSE_AMOUNT && !isLikelyExtraordinaryExpense(line)) {
        return;
      }

      const score =
        (preferred ? 80 : 20) +
        Math.min(descriptionSource.length, 240) / 12 +
        (hasUppercaseDescription(descriptionSource) ? 15 : 0) +
        (amount >= 100000 ? 15 : 0);

      const candidateId = `p${page.pageNumber || 0}-l${index + 1}-a${Math.round(amount)}`;
      if (isStructuralLine(descriptionSource)) {
        return;
      }

      const description = descriptionSource
        .replace(AMOUNT_PATTERN_GLOBAL, " ")
        .replace(/\s+/g, " ")
        .trim();

      if (isAggregateDescription(description, amount) || isAggregateDescription(extendedContext, amount)) {
        return;
      }

      candidates.push({
        candidate_id: candidateId,
        page_number: page.pageNumber,
        line_number: index + 1,
        description: description.slice(0, 300),
        original_line: descriptionSource.slice(0, 600),
        normalized_amount: amount,
        amount,
        original_text: `${descriptionSource} ${line}`.slice(0, 600),
        nearby_description: nearbyDescription.slice(0, 600),
        preferred,
        score: Number(score.toFixed(2)),
      });
    });
  }

  return {
    rawAmountLineCount,
    candidates: dedupeExpenseLines(candidates).sort((a, b) => b.score - a.score),
    filteredCandidateCount: candidates.length,
  };
}

export function buildCandidateExpenseLinesText(lines: CandidateExpenseLine[], limit = 150) {
  return lines
    .slice(0, limit)
    .map(
      (line, index) =>
        `${index + 1}. candidate_id=${line.candidate_id} page=${line.page_number ?? "unknown"} line=${line.line_number} amount=${line.amount} preferred=${line.preferred ? "yes" : "no"} description="${line.description}" original="${line.original_text}"`,
    )
    .join("\n");
}

export function buildTotalCandidatesText(candidates: TotalCandidate[], limit = 40) {
  return candidates
    .slice(0, limit)
    .map(
      (candidate, index) =>
        `${index + 1}. page=${candidate.page_number ?? "unknown"} type=${candidate.type} kind=${candidate.kind} amount=${candidate.amount} confidence=${candidate.confidence} selected=${candidate.is_selected ? "yes" : "no"} | ${candidate.source_text}`,
    )
    .join("\n");
}

function splitTextLines(text: string) {
  return text
    .split(/\n|(?<=\d,\d{2})\s+(?=\S)/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .flatMap(splitOverlongLine);
}

function extractBestAmount(matches: string[]) {
  const amounts = matches.map(parseSpanishAmount).filter((amount): amount is number => amount !== null);
  if (!amounts.length) {
    return null;
  }

  return amounts[amounts.length - 1];
}

function extractAmountMatches(line: string) {
  return line.match(AMOUNT_PATTERN_GLOBAL) || [];
}

function parseSpanishAmount(value: string) {
  const normalized = value
    .replace(/\$/g, "")
    .replace(/\s/g, "")
    .replace(/\./g, "")
    .replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function hasDescriptionText(line: string) {
  const withoutAmounts = line.replace(AMOUNT_PATTERN, " ");
  return /[a-záéíóúñA-ZÁÉÍÓÚÑ]{4,}/.test(withoutAmounts);
}

function findBestExpenseDescription(
  lines: string[],
  amountLineIndex: number,
  amountLine: string,
  nearbyDescription: string,
) {
  const nearbyPreferredDescription = findNearbyPreferredDescription(lines, amountLineIndex);
  if (nearbyPreferredDescription) {
    return nearbyPreferredDescription;
  }

  if (hasDescriptionText(amountLine)) {
    return amountLine;
  }

  return findPreviousExpenseDescription(lines, amountLineIndex) || nearbyDescription;
}

function findNearbyPreferredDescription(lines: string[], amountLineIndex: number) {
  const candidates = lines
    .slice(Math.max(0, amountLineIndex - 12), amountLineIndex + 1)
    .reverse()
    .filter((line) => hasDescriptionText(line))
    .filter((line) => !isStructuralLine(line));

  return candidates.find((line) => PREFERRED_EXPENSE_PATTERN.test(line)) || null;
}

function findPreviousExpenseDescription(lines: string[], amountLineIndex: number) {
  const candidates = lines
    .slice(Math.max(0, amountLineIndex - 8), amountLineIndex)
    .reverse()
    .filter((line) => hasDescriptionText(line))
    .filter((line) => !isStructuralLine(line));

  return candidates.find((line) => PREFERRED_EXPENSE_PATTERN.test(line)) || candidates[0] || null;
}

function isStructuralLine(line: string) {
  return /total\s+rubro|subtotal|mis expensas|gobierno de la ciudad|administracion jorge|detalle de sueldos|todos\s+1deptos|remuneraciones\s+al\s+personal|pagos\s+del\s+periodo|pagos\s+del\s+período|servicios\s+publicos|servicios\s+públicos|abonos\s+de\s+servicios|mantenimiento\s+de\s+partes\s+comunes|gastos\s+bancarios|gastos\s+de\s+limpieza|concepto\s+%?\s*prorrateo|id\s+unidad|descarga\s+la\s+app|presupuesto\s+consorcio|solo\s+departamentos|prevision\s+aguinaldos|previsión\s+aguinaldos|^\d+\s+-\s+/i.test(
    line,
  );
}

function isAggregateOrSubtotalContext(text: string) {
  return /total\s+rubro|subtotal|presupuesto\s+consorcio|solo\s+departamentos|prevision\s+aguinaldos|previsión\s+aguinaldos/i.test(
    text,
  );
}

function isCoverOrCouponContext(text: string) {
  return /expensas\s+vencimiento|unidad\s+piso\/dpto|id\s+unidad|concepto\s+%?\s*prorrateo|descarga\s+la\s+app|total\s+al\s+1|total\s+al\s+2|presupuesto\s+consorcio|solo\s+departamentos/i.test(
    text,
  );
}

function isAggregateDescription(description: string, amount: number) {
  const trimmed = description.trim();
  const comparable = normalizeDedupeText(trimmed);

  if (
    amount > 1_000_000 &&
    /sueldos y cargas sociales libro de sueldos|libro de sueldos digital|rubrica consorcios sueldos|consorcios sueldos y cargas sociales|mantenimiento de partes comunes|servicios publicos|abonos de servicios|pagos del periodo/i.test(
      comparable,
    )
  ) {
    return true;
  }

  return /^(sueldos\s+y\s+cargas|pagos\s+del\s+periodo|pagos\s+del\s+período|servicios\s+publicos|servicios\s+públicos|abonos\s+de\s+servicios|mantenimiento\s+de\s+partes\s+comunes|gastos\s+bancarios|gastos\s+de\s+limpieza|factura\s+de\s+servicio\s+publico|factura\s+de\s+servicio\s+público)$/i.test(
    trimmed,
  );
}

function shouldDiscardRelatedAmount(line: string, context: string, amount: number) {
  const normalizedContext = normalizeDedupeText(context);

  if (/saldo abonado a la empresa/.test(normalizedContext)) {
    const saldoAmount = extractAmountAfterPhrase(context, /saldo\s+abonado\s+a\s+la\s+empresa\s*:\s*\$?\s*/i);
    if (saldoAmount !== null && Math.abs(amount - saldoAmount) > 0.01) {
      return true;
    }
  }

  if (/\bcuota\s+\d+\s+de\s+\d+\b/i.test(context)) {
    const lineAmounts = extractAmountMatches(line).map(parseSpanishAmount).filter(isNumber);
    const contextAmounts = extractAmountMatches(context).map(parseSpanishAmount).filter(isNumber);
    const cuotaMatch = context.match(/\bcuota\s+\d+\s+de\s+(\d+)\b/i);
    const quotaCount = cuotaMatch ? Number(cuotaMatch[1]) : null;
    const largestAmount = Math.max(...contextAmounts);
    const expectedQuotaAmount =
      quotaCount && Number.isFinite(largestAmount) ? largestAmount / quotaCount : null;
    const likelyQuotaAmount =
      expectedQuotaAmount !== null
        ? contextAmounts.find((candidate) => Math.abs(candidate - expectedQuotaAmount) <= 1)
        : null;

    if (
      likelyQuotaAmount !== undefined &&
      likelyQuotaAmount !== null &&
      Math.abs(amount - likelyQuotaAmount) > 0.01 &&
      lineAmounts.length === 1
    ) {
      return true;
    }
  }

  return false;
}

function extractAmountAfterPhrase(text: string, phrasePattern: RegExp) {
  const match = text.match(new RegExp(`${phrasePattern.source}(${AMOUNT_PATTERN.source})`, "i"));
  if (!match?.[1]) {
    return null;
  }

  return parseSpanishAmount(match[1]);
}

function isNumber(value: number | null): value is number {
  return value !== null;
}

function splitOverlongLine(line: string) {
  const maxLength = 420;
  if (line.length <= maxLength) {
    return [line];
  }

  return line
    .split(/(?<=,\d{2})\s+(?=[A-ZÁÉÍÓÚÑa-záéíóúñ])/)
    .flatMap((segment) => {
      if (segment.length <= maxLength) {
        return [segment];
      }

      const chunks: string[] = [];
      for (let index = 0; index < segment.length; index += maxLength) {
        chunks.push(segment.slice(index, index + maxLength));
      }

      return chunks;
    })
    .map((segment) => segment.trim())
    .filter(Boolean);
}

function isLikelyExtraordinaryExpense(line: string) {
  return /extraordinaria|extraordinario|obra|cuota|presupuesto|columna|cloacal|ascensor|terraza/i.test(
    line,
  );
}

function hasUppercaseDescription(line: string) {
  return /[A-ZÁÉÍÓÚÑ]{4,}(?:\s+[A-ZÁÉÍÓÚÑ0-9]{2,})+/.test(line);
}

function buildNearbyDescription(lines: string[], index: number) {
  return lines.slice(Math.max(0, index - 1), index + 2).join(" ");
}

function buildContextWindow(lines: string[], index: number, radius: number) {
  return lines.slice(Math.max(0, index - radius), index + radius + 1).join(" ");
}

function dedupeExpenseLines(lines: CandidateExpenseLine[]) {
  const seen = new Set<string>();

  return lines.filter((line) => {
    const normalizedDescription = normalizeDedupeText(line.description);
    const key = `${line.normalized_amount}|${normalizedDescription}`;
    if (seen.has(key)) {
      return false;
    }

    seen.add(key);
    return true;
  });
}

function normalizeDedupeText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(factura|fecha|pago|periodo|período|n|nro|numero|nº)\b.*$/i, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .slice(0, 120);
}
