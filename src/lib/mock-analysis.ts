import type { ExpenseAnalysis, ExpenseCategory, ExpenseItem } from "@/lib/types";

const categoryMatchers: Array<{ name: string; pattern: RegExp }> = [
  { name: "sueldos", pattern: /sueldo|encargad|carga social|afip|suterh/i },
  { name: "seguridad", pattern: /seguridad|vigilancia|monitoreo/i },
  { name: "limpieza", pattern: /limpieza|maestranza|higiene/i },
  { name: "mantenimiento", pattern: /mantenimiento|reparaci[oó]n|ascensor|service/i },
  { name: "servicios", pattern: /luz|agua|gas|aysa|edenor|edesur|metrogas/i },
  { name: "administracion", pattern: /administraci[oó]n|honorarios/i },
  { name: "seguros", pattern: /seguro|p[oó]liza/i },
  { name: "extraordinarias", pattern: /extraordinaria|extraordinario/i },
  { name: "fondo de reserva", pattern: /fondo de reserva|reserva/i },
];

export function analyzeExpenseTextWithMock(rawText: string): ExpenseAnalysis {
  const lines = rawText
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const items = extractItems(lines);
  const categories = groupItemsByCategory(items);
  const totalAmount = extractTotalAmount(lines) ?? sumAmounts(items);
  const period = extractPeriod(rawText);

  return {
    period,
    building_name: extractBuildingName(lines),
    unit: null,
    total_amount: totalAmount || null,
    total_general_expenses_amount: totalAmount || null,
    total_unit_payment_amount: null,
    total_payment_coupon_amount: null,
    total_detected_confidence: totalAmount ? 0.3 : null,
    total_comparison_status: totalAmount ? "comparable" : "not_detected",
    currency: "ARS",
    categories,
    items,
    alerts: [
      {
        severity: "medium",
        title: "Analisis de prueba sin IA",
        explanation:
          "Este resultado fue generado con heuristicas locales porque OPENAI_ANALYSIS_MODE esta en mock. Usalo solo para probar el flujo.",
      },
    ],
    summary:
      "Analisis de prueba generado sin OpenAI. Revisa los montos detectados antes de usar este resultado.",
    questions_for_administrator: [
      "Podrian confirmar el detalle de los rubros principales?",
      "Hay gastos extraordinarios incluidos en esta liquidacion?",
      "El total informado coincide con el importe final de la unidad?",
    ],
  };
}

function extractItems(lines: string[]): ExpenseItem[] {
  const seen = new Set<string>();

  return lines
    .filter((line) => !isTotalLine(line))
    .map((line) => {
      const amount = extractLastAmount(line);
      if (!amount) {
        return null;
      }

      const category = detectCategory(line);

      return {
        description: line.slice(0, 140),
        category,
        amount,
        is_extraordinary: category === "extraordinarias",
        confidence: 0.45,
      };
    })
    .filter((item): item is ExpenseItem => Boolean(item))
    .filter((item) => {
      const key = `${item.description.toLowerCase()}|${item.amount}`;
      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    })
    .slice(0, 40);
}

function groupItemsByCategory(items: ExpenseItem[]): ExpenseCategory[] {
  const totals = new Map<string, number>();

  for (const item of items) {
    totals.set(item.category, (totals.get(item.category) || 0) + item.amount);
  }

  return Array.from(totals.entries())
    .map(([name, amount]) => ({
      name,
      amount,
      confidence: 0.45,
    }))
    .sort((a, b) => b.amount - a.amount);
}

function detectCategory(line: string) {
  return categoryMatchers.find((matcher) => matcher.pattern.test(line))?.name || "otros";
}

function extractTotalAmount(lines: string[]) {
  const totalLine = lines.find((line) => /total|importe final|saldo a pagar/i.test(line));
  return totalLine ? extractLastAmount(totalLine) : null;
}

function isTotalLine(line: string) {
  return /total\s+al|total\s+a\s+pagar|importe\s+final|saldo\s+a\s+pagar|total\s+detectado/i.test(line);
}

function extractLastAmount(text: string) {
  const matches = text.match(/\$?\s*\d{1,3}(?:[.\s]\d{3})*(?:,\d{2})?|\$?\s*\d+(?:,\d{2})?/g);
  if (!matches?.length) {
    return null;
  }

  return parseAmount(matches[matches.length - 1]);
}

function parseAmount(value: string) {
  const normalized = value.replace(/\$/g, "").replace(/\s/g, "").replace(/\./g, "").replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) && amount > 0 ? amount : null;
}

function sumAmounts(items: ExpenseItem[]) {
  const total = items.reduce((sum, item) => sum + item.amount, 0);
  return total > 0 ? total : null;
}

function extractPeriod(rawText: string) {
  const isoMatch = rawText.match(/\b(20\d{2})[-/](0?[1-9]|1[0-2])\b/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, "0")}`;
  }

  const monthMatch = rawText.match(
    /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(20\d{2})\b/i,
  );

  if (!monthMatch) {
    return null;
  }

  const month = [
    "enero",
    "febrero",
    "marzo",
    "abril",
    "mayo",
    "junio",
    "julio",
    "agosto",
    "septiembre",
    "octubre",
    "noviembre",
    "diciembre",
  ].indexOf(monthMatch[1].toLowerCase());

  return month >= 0 ? `${monthMatch[2]}-${String(month + 1).padStart(2, "0")}` : null;
}

function extractBuildingName(lines: string[]) {
  return lines.find((line) => /consorcio|edificio/i.test(line))?.slice(0, 120) || null;
}
