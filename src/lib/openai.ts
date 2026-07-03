import OpenAI from "openai";
import { z } from "zod";
import { buildAnalysisTextFromPages } from "@/lib/analysis-page-selection";
import { COMMON_CATEGORIES } from "@/lib/constants";
import {
  buildCandidateExpenseLinesText,
  buildTotalCandidatesText,
  extractCandidateExpenseLines,
  type CandidateExpenseLine,
} from "@/lib/expense-line-extraction";
import { analyzeExpenseTextWithMock } from "@/lib/mock-analysis";
import { extractTotalCandidates, extractTotalCandidatesFromPages } from "@/lib/total-candidates";
import type { ExtractedPdfPage } from "@/lib/types";
import {
  expenseAnalysisSchema,
  normalizeExpenseAnalysisJson,
  type ExpenseAnalysis,
} from "@/lib/validations/expense-analysis";

export type AnalysisAttemptMetadata = {
  status: "success" | "failure" | "cache_hit";
  provider: string;
  model: string;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  raw_text_length: number | null;
  analysis_text_length: number | null;
  estimated_input_tokens: number | null;
  estimated_cost_usd: number | null;
  duration_ms: number;
  error_code: string | null;
  failure_reason: string | null;
};

export type AnalyzeExpenseTextResult = {
  analysis: ExpenseAnalysis;
  attempts: AnalysisAttemptMetadata[];
  qualityMetrics: AnalysisQualityMetrics;
};

export type AnalysisQualityMetrics = {
  extractedItemCount: number;
  discardedDuplicateCount: number;
  acceptedItemCount: number;
};

export class ExpenseAnalysisError extends Error {
  attempts: AnalysisAttemptMetadata[];
  cause: unknown;

  constructor(message: string, attempts: AnalysisAttemptMetadata[], cause: unknown) {
    super(message);
    this.name = "ExpenseAnalysisError";
    this.attempts = attempts;
    this.cause = cause;
  }
}

export class AIProviderTimeoutError extends Error {
  error_code = "ai_timeout";

  constructor(message = "AI provider timed out") {
    super(message);
    this.name = "AIProviderTimeoutError";
  }
}

export const PROMPT_VERSION = "expense-analysis-v16";

export type AnalysisRuntimeConfig = {
  provider: string;
  model: string;
  timeoutMs: number;
  maxAnalysisChars: number;
};

export type AnalysisTextPayload = {
  rawTextLength: number;
  analysisText: string;
  analysisTextLength: number;
  estimatedInputTokens: number;
  selectedPageNumbers: number[];
  skippedPageNumbers: number[];
  candidateExpenseLines: CandidateExpenseLine[];
  aiCandidateExpenseLines: CandidateExpenseLine[];
  ruleBasedClassifications: ClassifiedCandidate[];
};

const analyzerPrompt = `Sos un asistente que analiza liquidaciones de expensas de Argentina.

Tu tarea es clasificar lineas candidatas de gastos de una liquidacion de expensas argentina.

Devolve SOLO JSON valido con esta estructura:

{
  "period": "YYYY-MM or null",
  "building_name": "string or null",
  "unit": "string or null",
  "total_amount": number or null,
  "total_general_expenses_amount": number or null,
  "total_unit_payment_amount": number or null,
  "total_payment_coupon_amount": number or null,
  "total_detected_confidence": number or null,
  "total_comparison_status": "comparable|not_comparable|unit_payment|payment_coupon|not_detected|ambiguous",
  "currency": "ARS",
  "classified_items": [
    {
      "candidate_id": "string",
      "category": "string",
      "normalized_description": "string",
      "is_extraordinary": boolean,
      "confidence": number
    }
  ],
  "alerts": [
    {
      "severity": "low|medium|high",
      "title": "string",
      "explanation": "string"
    }
  ],
  "questions_for_administrator": ["string"]
}

Reglas:
- No inventes montos.
- Si no estas seguro, usa null.
- El input incluye CANDIDATE_EXPENSE_LINES extraidas por regex. Tu tarea principal es clasificar esas lineas candidatas en items y categorias; no intentes redescubrir todos los gastos desde cero.
- Las lineas con proveedores conocidos ya fueron clasificadas por reglas del backend y no aparecen en CANDIDATE_EXPENSE_LINES. No las recrees.
- Solo podes devolver candidate_id existentes en CANDIDATE_EXPENSE_LINES.
- No devuelvas montos en items. El backend asigna montos desde candidate_id.
- No agregues items agregados o resumidos como "gastos de limpieza"; clasifica cada candidate_id individual.
- Ignora lineas de cupon, vencimiento, deuda, pagos o transferencia aunque aparezcan en el contexto.
- total_general_expenses_amount es el TOTAL DEL EDIFICIO/CONSORCIO: la suma de todos los gastos del periodo a prorratear entre unidades. Suele ser el monto mas grande de la liquidacion. NO uses el total de una unidad o departamento especifica, ni cupones ni vencimientos.
- total_unit_payment_amount es lo que paga la unidad/departamento del documento. Generalmente mucho menor que el total del edificio. Usa null si no aparece claramente.
- total_payment_coupon_amount es el importe de cupon, primer o segundo vencimiento. Usa null si no aparece.
- total_amount debe repetir total_general_expenses_amount solo si hay un total general del edificio confiable; si no, usa null.
- total_comparison_status: usa comparable SOLO cuando total_general_expenses_amount sea el total del edificio completo y sea confiable. Si solo detectaste el total de la unidad o cupon, ponlo en total_unit_payment_amount o total_payment_coupon_amount y deja total_general_expenses_amount en null con status unit_payment o payment_coupon.
- No des asesoramiento legal.
- Marca baja confianza si el texto esta incompleto.
- Clasifica rubros comunes: ${COMMON_CATEGORIES.join(", ")}.
- Si el PDF no parece una liquidacion de expensas, devuelve arrays vacios, total null y una alerta high.
- No uses markdown. No incluyas texto fuera del JSON.`;

const aiClassifiedItemSchema = z.object({
  candidate_id: z.string().min(1),
  category: z.string().min(1),
  normalized_description: z.string().min(1),
  is_extraordinary: z.boolean(),
  confidence: z.number().min(0).max(1),
});

type ClassifiedCandidate = z.infer<typeof aiClassifiedItemSchema>;

type MappedAnalysisItem = ExpenseAnalysis["items"][number] & {
  candidateId: string;
  pageNumber: number | null;
  vendorKeyword: string | null;
  sourceText: string;
};

const vendorClassificationRules: Array<{
  vendor: string;
  pattern: RegExp;
  category: string;
}> = [
  { vendor: "PRENAVL", pattern: /\bPRENAVL\b/i, category: "seguridad" },
  { vendor: "VIGILANCIA", pattern: /\bVIGILANCIA\b/i, category: "seguridad" },
  { vendor: "VIGILADOR", pattern: /\bVIGILADOR(?:ES)?\b/i, category: "seguridad" },
  { vendor: "EDENOR", pattern: /\bEDENOR\b/i, category: "servicios" },
  { vendor: "AYSA", pattern: /\bAYSA\b/i, category: "servicios" },
  { vendor: "METROGAS", pattern: /\bMETROGAS\b/i, category: "servicios" },
  { vendor: "ABL", pattern: /\bABL\b/i, category: "servicios" },
  { vendor: "LIMPIOMAX", pattern: /\bLIMPIOMAX\b/i, category: "limpieza" },
  { vendor: "LIMPIEZA", pattern: /\bLIMPIEZA\b/i, category: "limpieza" },
  {
    vendor: "ADMINISTRACION AJK",
    pattern: /\bADMINISTRACION\s+AJK\b|\bADMINISTRACIÓN\s+AJK\b|\bADM\.?\s+JORGE\s+KESTELBOIM\b|\bAJK\b/i,
    category: "administracion",
  },
  {
    vendor: "HONORARIOS ADMINISTRACION",
    pattern: /\bHONORARIOS\s+(?:DE\s+)?ADMINISTRACI[OÓ]N\b/i,
    category: "administracion",
  },
  { vendor: "SUELDOS", pattern: /\bSUELDOS?\b/i, category: "sueldos" },
  { vendor: "CARGAS SOCIALES", pattern: /\bCARGAS?\s+SOCIALES\b/i, category: "sueldos" },
  { vendor: "F931", pattern: /\bF\.?931\b/i, category: "sueldos" },
  { vendor: "ARCA", pattern: /\bARCA\b/i, category: "sueldos" },
  { vendor: "SEGURO", pattern: /\bSEGUROS?\b/i, category: "seguros" },
  { vendor: "POLIZA", pattern: /\bP[OÓ]LIZA\b/i, category: "seguros" },
  { vendor: "ASCENSOR", pattern: /\bASCENSORES?\b/i, category: "mantenimiento" },
  { vendor: "DESTAPACIONES", pattern: /\bDESTAPACIONES?\b/i, category: "mantenimiento" },
  { vendor: "CLOACA", pattern: /\bCLOACA(?:L|LES)?\b/i, category: "mantenimiento" },
  { vendor: "REPARACION", pattern: /\bREPARACI[OÓ]N(?:ES)?\b/i, category: "mantenimiento" },
];

const aiAnalysisSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/).nullable(),
  building_name: z.string().nullable(),
  unit: z.string().nullable(),
  total_amount: z.number().nonnegative().nullable(),
  total_general_expenses_amount: z.number().nonnegative().nullable(),
  total_unit_payment_amount: z.number().nonnegative().nullable(),
  total_payment_coupon_amount: z.number().nonnegative().nullable(),
  total_detected_confidence: z.number().min(0).max(1).nullable(),
  total_comparison_status: z.enum([
    "comparable",
    "not_comparable",
    "unit_payment",
    "payment_coupon",
    "not_detected",
    "ambiguous",
  ]),
  currency: z.literal("ARS"),
  classified_items: z.array(aiClassifiedItemSchema),
  alerts: z.array(
    z.object({
      severity: z.enum(["low", "medium", "high"]),
      title: z.string().min(1),
      explanation: z.string().min(1),
    }),
  ),
  questions_for_administrator: z.array(z.string()),
});

export async function analyzeExpenseText(
  rawText: string,
  preparedPayload = prepareAnalysisText(rawText),
): Promise<AnalyzeExpenseTextResult> {
  const runtimeConfig = getAnalysisRuntimeConfig();
  const { provider, model, timeoutMs } = runtimeConfig;

  if (provider === "mock") {
    const startedAt = Date.now();
    return {
      analysis: analyzeExpenseTextWithMock(preparedPayload.analysisText),
      qualityMetrics: {
        extractedItemCount: 0,
        discardedDuplicateCount: 0,
        acceptedItemCount: 0,
      },
      attempts: [
        {
          status: "success",
          provider: "mock",
          model: "local-heuristic",
          input_tokens: null,
          output_tokens: null,
          total_tokens: null,
          raw_text_length: preparedPayload.rawTextLength,
          analysis_text_length: preparedPayload.analysisTextLength,
          estimated_input_tokens: preparedPayload.estimatedInputTokens,
          estimated_cost_usd: 0,
          duration_ms: Date.now() - startedAt,
          error_code: null,
          failure_reason: null,
        },
      ],
    };
  }

  const { client } = createAnalysisClient(provider);
  const attempts: AnalysisAttemptMetadata[] = [];
  const startedAt = Date.now();

  try {
    console.info("[analyzeExpenseText] Calling AI provider:", {
      provider,
      model,
      timeoutMs,
      rawTextLength: preparedPayload.rawTextLength,
      analysisTextLength: preparedPayload.analysisTextLength,
      estimatedInputTokens: preparedPayload.estimatedInputTokens,
    });

    const controller = new AbortController();
    const response = await withTimeout(
      client.chat.completions.create(
        {
          model,
          temperature: 0.1,
          response_format: getResponseFormat(provider, model),
          messages: [
            { role: "system", content: analyzerPrompt },
            {
              role: "user",
              content: `Texto extraido del PDF:\n\n${preparedPayload.analysisText}`,
            },
          ],
        },
        { signal: controller.signal },
      ),
      timeoutMs,
      controller,
    );

    const content = getChatCompletionContent(response, provider, model);
    const durationMs = Date.now() - startedAt;
    const usage = getUsage(response);

    if (!content) {
      attempts.push(
        createAttemptMetadata({
          provider,
          model,
          usage,
          durationMs,
          preparedPayload,
          status: "failure",
          errorCode: "empty_response",
          failureReason: `${getProviderName(provider)} returned an empty response`,
        }),
      );
      throw new Error(`${getProviderName(provider)} returned an empty response`);
    }

    const parsed = aiAnalysisSchema.parse(JSON.parse(content));
    const { analysis, qualityMetrics } = buildBackendValidatedAnalysis(
      parsed,
      preparedPayload.candidateExpenseLines,
      preparedPayload.ruleBasedClassifications,
    );

    attempts.push(
      createAttemptMetadata({
        provider,
        model,
        usage,
        durationMs,
        preparedPayload,
        status: "success",
        errorCode: null,
        failureReason: null,
      }),
    );

    return { analysis, attempts, qualityMetrics };
  } catch (error) {
    if (!attempts.length) {
      attempts.push(
        createAttemptMetadata({
          provider,
          model,
          usage: null,
          durationMs: Date.now() - startedAt,
          preparedPayload,
          status: "failure",
          errorCode: error instanceof AIProviderTimeoutError ? "ai_timeout" : "ai_error",
          failureReason: error instanceof Error ? error.message : "Unknown analysis error",
        }),
      );
    }

    throw new ExpenseAnalysisError(
      error instanceof Error ? error.message : "Unknown analysis error",
      attempts,
      error,
    );
  }
}

export function getAnalysisRuntimeConfig(): AnalysisRuntimeConfig {
  const provider = getAnalysisProvider();
  const { model } =
    provider === "mock" ? { model: "local-heuristic" } : createAnalysisClientConfig(provider);

  return {
    provider,
    model,
    timeoutMs: Number(process.env.OPENAI_ANALYSIS_TIMEOUT_MS || 90000),
    maxAnalysisChars: Number(process.env.MAX_ANALYSIS_CHARS || 60000),
  };
}

export function prepareAnalysisText(
  rawText: string,
  pages: ExtractedPdfPage[] | null = null,
): AnalysisTextPayload {
  const maxAnalysisChars = Number(process.env.MAX_ANALYSIS_CHARS || 60000);
  const pageSelection = pages?.length
    ? buildAnalysisTextFromPages(pages, maxAnalysisChars)
    : null;
  const totalCandidates = pages?.length
    ? extractTotalCandidatesFromPages(pages)
    : extractTotalCandidates(rawText);
  const expenseLineExtraction = extractCandidateExpenseLines(rawText, pages);
  const allCandidateExpenseLines = expenseLineExtraction.candidates.slice(0, 150);
  const { ruleBasedClassifications, aiCandidateExpenseLines } =
    classifyKnownVendors(allCandidateExpenseLines);
  const candidateExpenseLinesText = buildCandidateExpenseLinesText(aiCandidateExpenseLines);
  const totalCandidatesText = buildTotalCandidatesText(totalCandidates);
  const contextBudget = Math.max(
    5000,
    maxAnalysisChars - candidateExpenseLinesText.length - totalCandidatesText.length - 2500,
  );
  const contextText = (pageSelection?.analysisText || rawText).slice(0, contextBudget);
  const analysisText = [
    "DOCUMENT_METADATA_AND_CONTEXT",
    contextText,
    "CANDIDATE_EXPENSE_LINES",
    candidateExpenseLinesText || "No candidate expense lines extracted.",
    "CANDIDATE_TOTALS",
    totalCandidatesText || "No total candidates extracted.",
  ]
    .join("\n\n")
    .slice(0, maxAnalysisChars);

  console.info("[prepareAnalysisText] Deterministic extraction:", {
    total_raw_amount_lines: expenseLineExtraction.rawAmountLineCount,
    candidate_expense_lines_after_filtering: expenseLineExtraction.candidates.length,
    rule_based_classifications: ruleBasedClassifications.map((classification) => ({
      candidate_id: classification.candidate_id,
      category: classification.category,
      normalized_description: classification.normalized_description,
    })),
    candidate_totals: totalCandidates.map((candidate) => ({
      type: candidate.type,
      kind: candidate.kind,
      amount: candidate.amount,
      confidence: candidate.confidence,
      page_number: candidate.page_number,
      selected: candidate.is_selected,
    })),
    lines_sent_to_ai: aiCandidateExpenseLines.length,
  });

  if (pageSelection) {
    console.info("[prepareAnalysisText] Page selection:", {
      selectedPageNumbers: pageSelection.selectedPages.map((page) => page.pageNumber),
      skippedPageNumbers: pageSelection.skippedPages.map((page) => page.pageNumber),
      selectedReasons: pageSelection.selectedPages.map((page) => ({
        pageNumber: page.pageNumber,
        reason: page.reason,
        score: page.score,
        selectedCharCount: page.selectedCharCount,
        selected_expense_like_lines: page.selectedExpenseLikeLines,
        selected_coupon_like_lines: page.selectedCouponLikeLines,
        selected_summary_lines: page.selectedSummaryLines,
      })),
      selectedCharCountPerPage: pageSelection.selectedPages.map((page) => ({
        pageNumber: page.pageNumber,
        selectedCharCount: page.selectedCharCount,
      })),
      selectedLineCountersPerPage: pageSelection.selectedPages.map((page) => ({
        pageNumber: page.pageNumber,
        selected_expense_like_lines: page.selectedExpenseLikeLines,
        selected_coupon_like_lines: page.selectedCouponLikeLines,
        selected_summary_lines: page.selectedSummaryLines,
      })),
      skippedReasons: pageSelection.skippedPages.map((page) => ({
        pageNumber: page.pageNumber,
        reason: page.reason,
        score: page.score,
      })),
      finalAnalysisTextLength: analysisText.length,
    });
  }

  return {
    rawTextLength: rawText.length,
    analysisText,
    analysisTextLength: analysisText.length,
    estimatedInputTokens: Math.ceil(analysisText.length / 4),
    selectedPageNumbers: pageSelection?.selectedPages.map((page) => page.pageNumber) || [],
    skippedPageNumbers: pageSelection?.skippedPages.map((page) => page.pageNumber) || [],
    candidateExpenseLines: allCandidateExpenseLines,
    aiCandidateExpenseLines,
    ruleBasedClassifications,
  };
}

function buildBackendValidatedAnalysis(
  aiAnalysis: z.infer<typeof aiAnalysisSchema>,
  candidateExpenseLines: CandidateExpenseLine[],
  ruleBasedClassifications: ClassifiedCandidate[],
): { analysis: ExpenseAnalysis; qualityMetrics: AnalysisQualityMetrics } {
  const candidatesById = new Map(
    candidateExpenseLines.map((candidate) => [candidate.candidate_id, candidate]),
  );
  const discardedUnknownIds: string[] = [];
  const seen = new Set<string>();
  const aiClassifications = aiAnalysis.classified_items;
  const classifications = [...ruleBasedClassifications, ...aiClassifications];
  const extractedItems = classifications.flatMap((classifiedItem) => {
    const candidate = candidatesById.get(classifiedItem.candidate_id);

    if (!candidate) {
      discardedUnknownIds.push(classifiedItem.candidate_id);
      return [];
    }

    if (seen.has(classifiedItem.candidate_id)) {
      return [];
    }

    seen.add(classifiedItem.candidate_id);

    return [
      {
        description: preserveSourceName(candidate, classifiedItem.normalized_description),
        category: classifiedItem.category,
        amount: candidate.amount,
        is_extraordinary: classifiedItem.is_extraordinary,
        confidence: classifiedItem.confidence,
        candidateId: classifiedItem.candidate_id,
        pageNumber: candidate.page_number,
        vendorKeyword: extractVendorKeyword(candidate),
        sourceText: candidate.original_text,
      },
    ];
  });
  const { acceptedItems, discardedDuplicates } = discardDuplicateItems(extractedItems);
  const items = acceptedItems.map(stripInternalItemMetadata);
  const categories = buildCategoriesFromItems(items);

  if (discardedUnknownIds.length) {
    console.warn("[analyzeExpenseText] Discarded unknown candidate IDs:", {
      discarded_unknown_ids: discardedUnknownIds,
    });
  }

  console.info("[analyzeExpenseText] Backend item mapping:", {
    candidate_lines_count: candidateExpenseLines.length,
    rule_based_classifications: ruleBasedClassifications.map((classification) => ({
      candidate_id: classification.candidate_id,
      category: classification.category,
      normalized_description: classification.normalized_description,
    })),
    ai_classifications: aiClassifications.map((classification) => ({
      candidate_id: classification.candidate_id,
      category: classification.category,
      normalized_description: classification.normalized_description,
    })),
    extracted_items_count: extractedItems.length,
    discarded_duplicate_count: discardedDuplicates.length,
    final_accepted_items_count: items.length,
    classified_candidate_ids_count: seen.size,
    discarded_unknown_ids: discardedUnknownIds,
    discarded_duplicates: discardedDuplicates.map((duplicate) => ({
      candidate_id: duplicate.candidateId,
      amount: duplicate.amount,
      page_number: duplicate.pageNumber,
      vendor_keyword: duplicate.vendorKeyword,
      description: duplicate.description,
    })),
    backend_category_totals: categories,
  });

  const analysis = expenseAnalysisSchema.parse(
    normalizeExpenseAnalysisJson({
      period: aiAnalysis.period,
      building_name: aiAnalysis.building_name,
      unit: aiAnalysis.unit,
      total_amount: aiAnalysis.total_amount,
      total_general_expenses_amount: aiAnalysis.total_general_expenses_amount,
      total_unit_payment_amount: aiAnalysis.total_unit_payment_amount,
      total_payment_coupon_amount: aiAnalysis.total_payment_coupon_amount,
      total_detected_confidence: aiAnalysis.total_detected_confidence,
      total_comparison_status: aiAnalysis.total_comparison_status,
      currency: "ARS",
      categories,
      items,
      alerts: aiAnalysis.alerts,
      summary: buildBackendSummary(aiAnalysis, categories, items),
      questions_for_administrator: aiAnalysis.questions_for_administrator,
    }),
  );

  return {
    analysis,
    qualityMetrics: {
      extractedItemCount: extractedItems.length,
      discardedDuplicateCount: discardedDuplicates.length,
      acceptedItemCount: items.length,
    },
  };
}

function classifyKnownVendors(candidateExpenseLines: CandidateExpenseLine[]) {
  const ruleBasedClassifications: ClassifiedCandidate[] = [];
  const aiCandidateExpenseLines: CandidateExpenseLine[] = [];

  for (const candidate of candidateExpenseLines) {
    const rule = matchVendorRule(candidate);

    if (!rule) {
      aiCandidateExpenseLines.push(candidate);
      continue;
    }

    ruleBasedClassifications.push({
      candidate_id: candidate.candidate_id,
      category: rule.category,
      normalized_description: normalizeRuleBasedDescription(candidate, rule.vendor),
      is_extraordinary: /extraordinaria|extraordinario|obra|cuota|presupuesto/i.test(
        candidate.original_text,
      ),
      confidence: 0.98,
    });
  }

  return { ruleBasedClassifications, aiCandidateExpenseLines };
}

function matchVendorRule(candidate: CandidateExpenseLine) {
  const haystack = [
    candidate.description,
    candidate.original_line,
    candidate.original_text,
    candidate.nearby_description,
  ].join(" ");

  return vendorClassificationRules.find((rule) => rule.pattern.test(haystack)) || null;
}

function normalizeRuleBasedDescription(candidate: CandidateExpenseLine, vendor: string) {
  const sourceDescription = extractSourceDescription(candidate) || candidate.description;
  const cleaned = sourceDescription.replace(/\s+/g, " ").trim();
  return cleaned.toLowerCase().includes(vendor.toLowerCase())
    ? cleaned.slice(0, 220)
    : `${vendor}: ${cleaned || candidate.description}`.slice(0, 220);
}

function preserveSourceName(candidate: CandidateExpenseLine, normalizedDescription: string) {
  const sourceDescription = extractSourceDescription(candidate);
  const vendorKeyword = extractVendorKeyword(candidate);
  const cleanedDescription = normalizedDescription.replace(/\s+/g, " ").trim();

  if (!sourceDescription && !vendorKeyword) {
    return cleanedDescription || candidate.description;
  }

  if (
    vendorKeyword &&
    cleanedDescription.toLowerCase().includes(vendorKeyword.toLowerCase())
  ) {
    return cleanedDescription;
  }

  if (sourceDescription && isMoreSpecificSourceDescription(sourceDescription, cleanedDescription)) {
    return sourceDescription.slice(0, 220);
  }

  return [vendorKeyword, cleanedDescription || candidate.description]
    .filter(Boolean)
    .join(": ")
    .slice(0, 220);
}

function extractSourceDescription(candidate: CandidateExpenseLine) {
  const source = candidate.original_line || candidate.description || candidate.original_text;
  return source
    .replace(/\s+/g, " ")
    .replace(/\b(redepago|deb auto|transfer)\b/gi, "")
    .trim();
}

function isMoreSpecificSourceDescription(sourceDescription: string, normalizedDescription: string) {
  if (!normalizedDescription) {
    return true;
  }

  const sourceHasVendor = Boolean(extractUppercaseVendor(sourceDescription));
  const normalizedHasVendor = Boolean(extractUppercaseVendor(normalizedDescription));

  return sourceHasVendor && !normalizedHasVendor;
}

function discardDuplicateItems(items: MappedAnalysisItem[]) {
  const accepted: MappedAnalysisItem[] = [];
  const discardedDuplicates: MappedAnalysisItem[] = [];

  for (const item of items) {
    const duplicateIndex = accepted.findIndex((acceptedItem) => areLikelyDuplicateItems(item, acceptedItem));

    if (duplicateIndex === -1) {
      accepted.push(item);
      continue;
    }

    const current = accepted[duplicateIndex];
    const winner = pickBetterDuplicateItem(current, item);
    const loser = winner === current ? item : current;

    accepted[duplicateIndex] = winner;
    discardedDuplicates.push(loser);
  }

  return { acceptedItems: accepted, discardedDuplicates };
}

function areLikelyDuplicateItems(left: MappedAnalysisItem, right: MappedAnalysisItem) {
  if (Math.abs(left.amount - right.amount) > 0.01) {
    return false;
  }

  const leftPage = left.pageNumber ?? -100;
  const rightPage = right.pageNumber ?? -100;
  if (Math.abs(leftPage - rightPage) > 1) {
    return false;
  }

  const leftVendor = left.vendorKeyword;
  const rightVendor = right.vendorKeyword;
  if (leftVendor && rightVendor && leftVendor !== rightVendor) {
    return false;
  }

  if (leftVendor && rightVendor && leftVendor === rightVendor) {
    return descriptionsAreSimilar(left.description, right.description);
  }

  return descriptionsAreSimilar(left.description, right.description);
}

function descriptionsAreSimilar(left: string, right: string) {
  const leftNormalized = normalizeComparableText(left);
  const rightNormalized = normalizeComparableText(right);

  if (!leftNormalized || !rightNormalized) {
    return false;
  }

  if (leftNormalized.includes(rightNormalized) || rightNormalized.includes(leftNormalized)) {
    return true;
  }

  const leftTokens = new Set(leftNormalized.split(" ").filter((token) => token.length > 2));
  const rightTokens = new Set(rightNormalized.split(" ").filter((token) => token.length > 2));
  const intersection = Array.from(leftTokens).filter((token) => rightTokens.has(token)).length;
  const union = new Set([...leftTokens, ...rightTokens]).size || 1;

  return intersection / union >= 0.6;
}

function pickBetterDuplicateItem(left: MappedAnalysisItem, right: MappedAnalysisItem) {
  if (right.confidence !== left.confidence) {
    return right.confidence > left.confidence ? right : left;
  }

  return right.description.length > left.description.length ? right : left;
}

function stripInternalItemMetadata(item: MappedAnalysisItem): ExpenseAnalysis["items"][number] {
  return {
    description: item.description,
    category: item.category,
    amount: item.amount,
    is_extraordinary: item.is_extraordinary,
    confidence: item.confidence,
  };
}

function extractVendorKeyword(candidate: CandidateExpenseLine) {
  const haystack = [
    candidate.description,
    candidate.original_line,
    candidate.original_text,
    candidate.nearby_description,
  ].join(" ");
  const rule = vendorClassificationRules.find((classificationRule) =>
    classificationRule.pattern.test(haystack),
  );

  return rule?.vendor || extractUppercaseVendor(haystack);
}

function extractUppercaseVendor(value: string) {
  const normalized = value.replace(/\s+/g, " ");
  const match = normalized.match(
    /\b[A-ZÁÉÍÓÚÑ][A-ZÁÉÍÓÚÑ0-9.&/-]{2,}(?:\s+[A-ZÁÉÍÓÚÑ0-9.&/-]{2,}){0,3}\b/,
  );

  return match?.[0] || null;
}

function normalizeComparableText(value: string) {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\b(factura|periodo|fecha|pago|cuota|nro|numero|n|sr|srl|sa)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function buildCategoriesFromItems(items: ExpenseAnalysis["items"]) {
  const byCategory = new Map<string, { amount: number; confidenceTotal: number; count: number }>();

  for (const item of items) {
    const key = item.category.trim().toLowerCase() || "otros";
    const current = byCategory.get(key) || { amount: 0, confidenceTotal: 0, count: 0 };
    byCategory.set(key, {
      amount: current.amount + item.amount,
      confidenceTotal: current.confidenceTotal + item.confidence,
      count: current.count + 1,
    });
  }

  return Array.from(byCategory.entries())
    .map(([name, value]) => ({
      name,
      amount: Number(value.amount.toFixed(2)),
      confidence: Number((value.confidenceTotal / value.count).toFixed(3)),
    }))
    .sort((a, b) => b.amount - a.amount);
}

function buildBackendSummary(
  aiAnalysis: z.infer<typeof aiAnalysisSchema>,
  categories: ExpenseAnalysis["categories"],
  items: ExpenseAnalysis["items"],
) {
  const categoryTotal = categories.reduce((sum, category) => sum + category.amount, 0);
  const topCategories = categories
    .slice(0, 5)
    .map((category) => `${category.name} (${formatCurrency(category.amount)})`)
    .join(", ");
  const totalText = aiAnalysis.total_general_expenses_amount
    ? `Total general detectado: ${formatCurrency(aiAnalysis.total_general_expenses_amount)}.`
    : "No se detecto un total general confiable.";

  return [
    `Se clasificaron ${items.length} lineas de gasto por ${formatCurrency(categoryTotal)}.`,
    topCategories ? `Rubros principales: ${topCategories}.` : null,
    totalText,
  ]
    .filter(Boolean)
    .join(" ");
}

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(amount);
}

function getResponseFormat(
  provider: string,
  model: string,
): OpenAI.Chat.Completions.ChatCompletionCreateParams["response_format"] {
  if (provider === "openrouter" && (model.endsWith(":free") || model === "openrouter/free")) {
    return { type: "json_object" };
  }

  return {
    type: "json_schema",
    json_schema: {
      name: "expense_analysis",
      strict: true,
      schema: {
        type: "object",
        additionalProperties: false,
        properties: {
          period: {
            anyOf: [{ type: "string", pattern: "^\\d{4}-\\d{2}$" }, { type: "null" }],
          },
          building_name: { anyOf: [{ type: "string" }, { type: "null" }] },
          unit: { anyOf: [{ type: "string" }, { type: "null" }] },
          total_amount: { anyOf: [{ type: "number", minimum: 0 }, { type: "null" }] },
          total_general_expenses_amount: {
            anyOf: [{ type: "number", minimum: 0 }, { type: "null" }],
          },
          total_unit_payment_amount: {
            anyOf: [{ type: "number", minimum: 0 }, { type: "null" }],
          },
          total_payment_coupon_amount: {
            anyOf: [{ type: "number", minimum: 0 }, { type: "null" }],
          },
          total_detected_confidence: {
            anyOf: [{ type: "number", minimum: 0, maximum: 1 }, { type: "null" }],
          },
          total_comparison_status: {
            type: "string",
            enum: [
              "comparable",
              "not_comparable",
              "unit_payment",
              "payment_coupon",
              "not_detected",
              "ambiguous",
            ],
          },
          currency: { type: "string", enum: ["ARS"] },
          classified_items: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                candidate_id: { type: "string" },
                category: { type: "string" },
                normalized_description: { type: "string" },
                is_extraordinary: { type: "boolean" },
                confidence: { type: "number", minimum: 0, maximum: 1 },
              },
              required: [
                "candidate_id",
                "category",
                "normalized_description",
                "is_extraordinary",
                "confidence",
              ],
            },
          },
          alerts: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              properties: {
                severity: { type: "string", enum: ["low", "medium", "high"] },
                title: { type: "string" },
                explanation: { type: "string" },
              },
              required: ["severity", "title", "explanation"],
            },
          },
          questions_for_administrator: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: [
          "period",
          "building_name",
          "unit",
          "total_amount",
          "total_general_expenses_amount",
          "total_unit_payment_amount",
          "total_payment_coupon_amount",
          "total_detected_confidence",
          "total_comparison_status",
          "currency",
          "classified_items",
          "alerts",
          "questions_for_administrator",
        ],
      },
    },
  };
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  controller: AbortController,
) {
  let timeout: ReturnType<typeof setTimeout> | null = null;

  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timeout = setTimeout(() => {
          controller.abort();
          reject(
            new AIProviderTimeoutError(
              "El análisis tardó demasiado. Probá con un PDF más liviano o reintentá en unos minutos.",
            ),
          );
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timeout) {
      clearTimeout(timeout);
    }
  }
}

function getChatCompletionContent(
  response: OpenAI.Chat.Completions.ChatCompletion,
  provider: string,
  model: string,
) {
  const providerError = (response as unknown as { error?: { message?: string; code?: string } })
    .error;

  if (providerError) {
    throw new Error(
      `${getProviderName(provider)} error${providerError.code ? ` (${providerError.code})` : ""}: ${
        providerError.message || "Unknown provider error"
      }`,
    );
  }

  if (!Array.isArray(response.choices)) {
    console.error("[analyzeExpenseText] Provider returned response without choices:", {
      provider,
      model,
      responseKeys: Object.keys(response as object),
    });

    throw new Error(
      `${getProviderName(provider)} returned an invalid response for model ${model}. Try a different model or disable the free router.`,
    );
  }

  return response.choices[0]?.message?.content;
}

function getUsage(response: OpenAI.Chat.Completions.ChatCompletion) {
  return response.usage
    ? {
        inputTokens: response.usage.prompt_tokens,
        outputTokens: response.usage.completion_tokens,
        totalTokens: response.usage.total_tokens,
      }
    : null;
}

function createAttemptMetadata({
  provider,
  model,
  usage,
  durationMs,
  preparedPayload,
  status,
  errorCode,
  failureReason,
}: {
  provider: string;
  model: string;
  usage: ReturnType<typeof getUsage>;
  durationMs: number;
  preparedPayload: AnalysisTextPayload;
  status: AnalysisAttemptMetadata["status"];
  errorCode: string | null;
  failureReason: string | null;
}): AnalysisAttemptMetadata {
  const estimatedCost = estimateCostUsd(provider, model, usage);

  return {
    status,
    provider,
    model,
    input_tokens: usage?.inputTokens ?? null,
    output_tokens: usage?.outputTokens ?? null,
    total_tokens: usage?.totalTokens ?? null,
    raw_text_length: preparedPayload.rawTextLength,
    analysis_text_length: preparedPayload.analysisTextLength,
    estimated_input_tokens: preparedPayload.estimatedInputTokens,
    estimated_cost_usd: estimatedCost,
    duration_ms: durationMs,
    error_code: errorCode,
    failure_reason: failureReason,
  };
}

function estimateCostUsd(
  provider: string,
  model: string,
  usage: ReturnType<typeof getUsage>,
) {
  if (!usage) {
    return null;
  }

  if (provider === "mock" || model.endsWith(":free") || model === "openrouter/free") {
    return 0;
  }

  const inputCostPerMillion = Number(
    process.env.AI_INPUT_COST_PER_MILLION_TOKENS || getDefaultInputCost(provider, model),
  );
  const outputCostPerMillion = Number(
    process.env.AI_OUTPUT_COST_PER_MILLION_TOKENS || getDefaultOutputCost(provider, model),
  );

  if (!Number.isFinite(inputCostPerMillion) || !Number.isFinite(outputCostPerMillion)) {
    return null;
  }

  return Number(
    (
      (usage.inputTokens / 1_000_000) * inputCostPerMillion +
      (usage.outputTokens / 1_000_000) * outputCostPerMillion
    ).toFixed(6),
  );
}

function getDefaultInputCost(provider: string, model: string) {
  if (provider === "openai" && model === "gpt-4.1-mini") {
    return 0.4;
  }

  return Number.NaN;
}

function getDefaultOutputCost(provider: string, model: string) {
  if (provider === "openai" && model === "gpt-4.1-mini") {
    return 1.6;
  }

  return Number.NaN;
}

function getProviderName(provider: string) {
  return provider === "openrouter" ? "OpenRouter" : "OpenAI";
}

function getAnalysisProvider() {
  if (process.env.AI_PROVIDER) {
    return process.env.AI_PROVIDER;
  }

  if (process.env.OPENAI_ANALYSIS_MODE === "mock") {
    return "mock";
  }

  if (process.env.OPENROUTER_API_KEY) {
    return "openrouter";
  }

  return "openai";
}

function createAnalysisClient(provider: string) {
  const clientConfig = createAnalysisClientConfig(provider);

  if (provider === "openrouter") {
    return {
      model: clientConfig.model,
      client: new OpenAI({
        apiKey: process.env.OPENROUTER_API_KEY,
        baseURL: "https://openrouter.ai/api/v1",
        defaultHeaders: {
          "HTTP-Referer":
            process.env.OPENROUTER_SITE_URL ||
            process.env.NEXT_PUBLIC_APP_URL ||
            "http://localhost:3000",
          "X-OpenRouter-Title": process.env.OPENROUTER_APP_NAME || "Expensitas",
        },
      }),
    };
  }

  if (!process.env.OPENAI_API_KEY) {
    throw new Error("OPENAI_API_KEY is not configured");
  }

  return {
    model: clientConfig.model,
    client: new OpenAI({
      apiKey: process.env.OPENAI_API_KEY,
    }),
  };
}

function createAnalysisClientConfig(provider: string) {
  if (provider === "openrouter") {
    if (!process.env.OPENROUTER_API_KEY) {
      throw new Error("OPENROUTER_API_KEY is not configured");
    }

    return { model: process.env.OPENROUTER_MODEL || "openai/gpt-4o-mini" };
  }

  return { model: process.env.OPENAI_MODEL || "gpt-4.1-mini" };
}
