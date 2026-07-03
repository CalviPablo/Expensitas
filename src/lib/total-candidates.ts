import type { ExtractedPdfPage } from "@/lib/types";

export type TotalCandidateType =
  | "total_general_expenses"
  | "unit_payment_total"
  | "coupon_total"
  | "debt_total"
  | "reserve_fund"
  | "rubric_total"
  | "unknown";

export type TotalCandidateKind =
  | "liquidacion"
  | "gastos"
  | "general"
  | "unidad"
  | "primer_vencimiento"
  | "segundo_vencimiento"
  | "coupon"
  | "rubro"
  | "unknown";

export type TotalCandidate = {
  label: string;
  type: TotalCandidateType;
  kind: TotalCandidateKind;
  amount: number;
  confidence: number;
  page_number: number | null;
  nearby_text: string;
  source_text: string;
  rank_score: number;
  is_selected: boolean;
  rejection_reason: string | null;
  detail_context: boolean;
};

type LineContext = {
  pageNumber: number | null;
  line: string;
  nearbyText: string;
};

export function extractTotalCandidates(rawText: string): TotalCandidate[] {
  return extractTotalCandidatesFromPages([
    {
      pageNumber: 1,
      text: rawText,
      charCount: rawText.length,
      preview: rawText.slice(0, 500),
    },
  ]);
}

export function extractTotalCandidatesFromPages(pages: ExtractedPdfPage[]): TotalCandidate[] {
  const candidates = pages.flatMap((page) => {
    const lines = page.text
      .split("\n")
      .map((line) => line.trim())
      .filter(Boolean);

    return lines.flatMap((line, index) => {
      if (!hasTotalSignal(line)) {
        return [];
      }

      return extractCandidatesFromLine({
        pageNumber: page.pageNumber,
        line,
        nearbyText: buildNearbyText(lines, index),
      });
    });
  });

  return selectBestTotalCandidate(dedupeCandidates(candidates));
}

function hasTotalSignal(line: string) {
  return /total|importe final|saldo a pagar|vto|vencimiento|liquidaci[oó]n/i.test(line);
}

function extractCandidatesFromLine(context: LineContext): TotalCandidate[] {
  const detailContext =
    isDetailSectionText(context.line) || isDetailSectionText(context.nearbyText);

  return extractAmounts(context.line).map((amount) => {
    const kind = classifyCandidate(context.line);
    const type = classifyCandidateType(context.line, kind);
    const rankScore = calculateRankScore(kind, context.line, detailContext);

    return {
      label: labelForType(type, kind),
      type,
      kind,
      amount,
      confidence: confidenceForScore(rankScore),
      page_number: context.pageNumber,
      nearby_text: context.nearbyText.slice(0, 800),
      source_text: context.line.slice(0, 300),
      rank_score: rankScore,
      is_selected: false,
      rejection_reason: null,
      detail_context: detailContext,
    };
  });
}

function selectBestTotalCandidate(candidates: TotalCandidate[]) {
  const selected =
    [...candidates]
      .filter((candidate) => candidate.type === "total_general_expenses")
      .sort((a, b) => b.rank_score - a.rank_score || b.amount - a.amount)[0] || null;

  return candidates.map((candidate) => {
    const isSelected = Boolean(
      selected &&
        candidate.kind === selected.kind &&
        candidate.amount === selected.amount &&
        candidate.page_number === selected.page_number &&
        candidate.source_text === selected.source_text,
    );

    return {
      ...candidate,
      is_selected: isSelected,
      rejection_reason: isSelected ? null : getRejectionReason(candidate),
    };
  });
}

function dedupeCandidates(candidates: TotalCandidate[]) {
  const byKey = new Map<string, TotalCandidate>();

  for (const candidate of candidates) {
    const key = [
      candidate.kind,
      candidate.type,
      candidate.amount,
      candidate.page_number || 0,
      candidate.source_text.toLowerCase(),
    ].join("|");
    const existing = byKey.get(key);

    if (!existing || candidate.rank_score > existing.rank_score) {
      byKey.set(key, candidate);
    }
  }

  return Array.from(byKey.values()).sort((a, b) => b.rank_score - a.rank_score);
}

function classifyCandidate(line: string): TotalCandidateKind {
  if (/total\s+liquidaci[oó]n|total\s+de\s+la\s+liquidaci[oó]n/i.test(line)) {
    return "liquidacion";
  }

  if (
    /total\s+gastos|total\s+de\s+gastos|total\s+expensas|total\s+a\s+prorratear|total\s+ordinarias|total\s+extraordinarias/i.test(
      line,
    )
  ) {
    return "gastos";
  }

  if (/total\s+general/i.test(line)) {
    if (/unidad|uf\b|depto|departamento|\bpiso\b/i.test(line)) {
      return "unidad";
    }
    return "general";
  }

  if (isRubricTotalLine(line)) {
    return "rubro";
  }

  if (/saldo\s+anterior|deuda|deuda\s+unidad/i.test(line)) {
    return "coupon";
  }

  if (/total\s+unidad|total\s+de\s+la\s+unidad|unidad|uf|depto|departamento|saldo\s+unidad/i.test(line)) {
    return "unidad";
  }

  if (/1[º°]?\s*vto|primer\s+vencimiento|1er\s+vencimiento/i.test(line)) {
    return "primer_vencimiento";
  }

  if (/2[º°]?\s*vto|segundo\s+vencimiento|2do\s+vencimiento/i.test(line)) {
    return "segundo_vencimiento";
  }

  if (/cupon|cup[oó]n|pago|vencimiento|saldo\s+a\s+pagar|importe\s+final/i.test(line)) {
    return "coupon";
  }

  return "unknown";
}

function typeForKind(kind: TotalCandidateKind): TotalCandidateType {
  if (kind === "liquidacion" || kind === "gastos" || kind === "general") {
    return "total_general_expenses";
  }

  if (kind === "unidad") {
    return "unit_payment_total";
  }

  if (kind === "coupon" || kind === "primer_vencimiento" || kind === "segundo_vencimiento") {
    return "coupon_total";
  }

  if (kind === "rubro") {
    return "rubric_total";
  }

  return "unknown";
}

function classifyCandidateType(line: string, kind: TotalCandidateKind): TotalCandidateType {
  if (/saldo\s+anterior|deuda|deuda\s+unidad/i.test(line)) {
    return "debt_total";
  }

  if (/fondo\s+de\s+reserva|reserva/i.test(line)) {
    return "reserve_fund";
  }

  return typeForKind(kind);
}

function calculateRankScore(kind: TotalCandidateKind, line: string, detailContext = false) {
  const baseScore: Record<TotalCandidateKind, number> = {
    liquidacion: 115,
    gastos: 105,
    general: 75,
    unknown: 20,
    unidad: 10,
    primer_vencimiento: -5,
    segundo_vencimiento: -10,
    coupon: -15,
    rubro: -40,
  };
  let score = baseScore[kind];

  if (/cupon|cup[oó]n|tal[oó]n|codigo\s+de\s+pago|c[oó]digo\s+de\s+pago|vto|vencimiento/i.test(line)) {
    score -= 30;
  }

  if (
    /total\s+liquidaci[oó]n|total\s+gastos|total\s+general|total\s+expensas|total\s+a\s+prorratear|total\s+ordinarias|total\s+extraordinarias/i.test(
      line,
    )
  ) {
    score += 20;
  }

  if (isRubricTotalLine(line) && !/total\s+general|total\s+gastos|total\s+liquidaci[oó]n/i.test(line)) {
    score -= 45;
  }

  if (detailContext) {
    score -= 70;
  }

  return score;
}

function confidenceForScore(score: number) {
  if (score >= 115) {
    return 0.95;
  }

  if (score >= 90) {
    return 0.85;
  }

  if (score >= 35) {
    return 0.55;
  }

  return 0.25;
}

function labelForKind(kind: TotalCandidateKind) {
  const labels: Record<TotalCandidateKind, string> = {
    liquidacion: "Total liquidacion",
    gastos: "Total gastos",
    general: "Total general",
    unidad: "Total unidad",
    primer_vencimiento: "Total primer vencimiento",
    segundo_vencimiento: "Total segundo vencimiento",
    coupon: "Total cupon/pago",
    rubro: "Total de rubro",
    unknown: "Total no clasificado",
  };

  return labels[kind];
}

function labelForType(type: TotalCandidateType, kind: TotalCandidateKind) {
  if (type === "debt_total") {
    return "Total deuda/saldo";
  }

  if (type === "reserve_fund") {
    return "Fondo de reserva";
  }

  return labelForKind(kind);
}

function getRejectionReason(candidate: TotalCandidate) {
  if (candidate.detail_context && candidate.type === "total_general_expenses") {
    return "Descartado: el candidato proviene de una sección de detalle (reparaciones, abonos, facturas de proveedores), no de un resumen general de gastos.";
  }

  if (candidate.type === "unit_payment_total") {
    return "No se usa para cobertura porque parece un total de unidad.";
  }

  if (candidate.type === "coupon_total" || candidate.type === "debt_total") {
    return "No se usa para cobertura porque parece asociado a cupones o vencimientos.";
  }

  if (candidate.type === "rubric_total") {
    return "No se usa para cobertura porque parece un total de rubro.";
  }

  if (candidate.type === "unknown") {
    return "No tiene etiqueta suficiente para compararlo contra rubros.";
  }

  return "Otro candidato general tuvo mayor prioridad.";
}

function isRubricTotalLine(line: string) {
  return /remuneraciones|cargas\s+sociales|seguridad|limpieza|edenor|aysa|abono|servicio|factura|proveedor|mantenimiento|sueldos|encargad|suterh|fateryh|art|seguro/i.test(
    line,
  );
}

function isDetailSectionText(text: string): boolean {
  return /TRABAJOS\s+DE\s+REPARACIONES|REPARACIONES\s+EN\s+UNIDADES|ABONOS\s+DE\s+SERVICIOS|continuaci[oó]n|Factura\s+n[ºo°]|CUIT:\s*\d|Cuota:\s*\d|redepago/i.test(
    text,
  );
}

function buildNearbyText(lines: string[], index: number) {
  return lines.slice(Math.max(0, index - 1), index + 2).join("\n");
}

function extractAmounts(text: string) {
  const matches = [...text.matchAll(/\$?\s*(\d{1,3}(?:[.\s]\d{3})+(?:,\d{2})?|\d+(?:,\d{2}))/g)];
  if (!matches.length) {
    return [];
  }

  return matches
    .filter((m) => {
      const afterMatch = text.slice(m.index! + m[0].length).trimStart();
      return !/^\//.test(afterMatch); // skip legal file numbers like 22.700/26
    })
    .map((m) => parseSpanishAmount(m[0]))
    .filter((amount): amount is number => amount !== null && amount >= 100);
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
