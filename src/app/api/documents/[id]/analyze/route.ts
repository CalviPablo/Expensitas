import { NextResponse } from "next/server";
import { z, ZodError } from "zod";
import { AI_TIMEOUT_USER_MESSAGE, getAnalysisFailureMessage } from "@/lib/analysis-errors";
import { applyConsistencyValidation } from "@/lib/analysis-consistency";
import { applyDeterministicMetadata } from "@/lib/document-metadata";
import { sha256Hex } from "@/lib/hash";
import {
  analyzeExpenseText,
  ExpenseAnalysisError,
  getAnalysisRuntimeConfig,
  prepareAnalysisText,
  PROMPT_VERSION,
  type AnalysisAttemptMetadata,
  type AnalysisQualityMetrics,
} from "@/lib/openai";
import { hasSupabaseConfig } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { extractTotalCandidates, extractTotalCandidatesFromPages } from "@/lib/total-candidates";
import {
  expenseAnalysisSchema,
  normalizeExpenseAnalysisJson,
  type ExpenseAnalysis,
} from "@/lib/validations/expense-analysis";
import type { ExpenseDocument, ExtractedPdfPage } from "@/lib/types";

export const runtime = "nodejs";

const routeParamsSchema = z.object({
  id: z.string().min(1).uuid(),
});

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  if (!hasSupabaseConfig()) {
    return NextResponse.json(
      { error: "Falta configurar Supabase en las variables de entorno." },
      { status: 500 },
    );
  }

  const parsedParams = routeParamsSchema.safeParse(await params);
  if (!parsedParams.success) {
    return NextResponse.json({ error: "Documento invalido." }, { status: 400 });
  }

  const { id } = parsedParams.data;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Tenes que iniciar sesion." }, { status: 401 });
  }

  const { data: document, error: fetchError } = await supabase
    .from("expense_documents")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single<ExpenseDocument>();

  if (fetchError || !document) {
    return NextResponse.json({ error: "Documento no encontrado." }, { status: 404 });
  }

  if (!document.raw_text || document.raw_text.length < 20) {
    const attemptError = await saveAnalysisAttempts({
      supabase,
      documentId: id,
      userId: user.id,
      attempts: [
        {
          status: "failure",
          provider: "none",
          model: "none",
          input_tokens: null,
          output_tokens: null,
          total_tokens: null,
          raw_text_length: document.raw_text?.length || null,
          analysis_text_length: null,
          estimated_input_tokens: null,
          estimated_cost_usd: null,
          duration_ms: 0,
          error_code: "no_extractable_text",
          failure_reason: "No hay texto suficiente para analizar.",
        },
      ],
    });

    if (attemptError) {
      return NextResponse.json(
        { error: "No se pudo registrar el intento de analisis." },
        { status: 500 },
      );
    }

    const { error: reviewError } = await supabase
      .from("expense_documents")
      .update({
        status: "needs_review",
        error_message:
          "No hay texto suficiente para analizar. Pedi confirmacion manual de total y periodo.",
      })
      .eq("id", id)
      .eq("user_id", user.id);

    if (reviewError) {
      console.error("[analyzeDocument] Failed to mark document for review:", reviewError);
      return NextResponse.json(
        { error: "No se pudo actualizar el estado del documento." },
        { status: 500 },
      );
    }

    return NextResponse.json(
      { error: "No hay texto suficiente para analizar este PDF." },
      { status: 422 },
    );
  }

  const { error: markAnalyzingError } = await supabase
    .from("expense_documents")
    .update({
      period: null,
      building_name: null,
      unit: null,
      total_amount: null,
      total_general_expenses_amount: null,
      total_unit_payment_amount: null,
      total_payment_coupon_amount: null,
      total_detected_confidence: null,
      total_comparison_status: "not_detected",
      detected_category_total: null,
      total_category_discrepancy_amount: null,
      total_category_discrepancy_percentage: null,
      analysis_coverage_percentage: null,
      analysis_extracted_item_count: null,
      analysis_discarded_duplicate_count: null,
      analysis_accepted_item_count: null,
      total_amount_is_comparable: false,
      total_amount_warning: null,
      currency: "ARS",
      status: "analyzing",
      error_message: null,
    })
    .eq("id", id)
    .eq("user_id", user.id);

  if (markAnalyzingError) {
    console.error("[analyzeDocument] Failed to mark document as analyzing:", markAnalyzingError);
    return NextResponse.json(
      { error: "No se pudo iniciar el analisis del documento." },
      { status: 500 },
    );
  }

  try {
    const runtimeConfig = getAnalysisRuntimeConfig();
    const extractedPages = normalizeExtractedPages(document.raw_text_pages);
    const preparedPayload = prepareAnalysisText(
      document.raw_text,
      extractedPages,
    );
    const rawTextHash = sha256Hex(document.raw_text);
    const cacheKey = [
      user.id,
      rawTextHash,
      PROMPT_VERSION,
      runtimeConfig.provider,
      runtimeConfig.model,
    ].join(":");
    const cacheStartedAt = Date.now();
    const cachedAnalysis = await getCachedAnalysis({
      supabase,
      userId: user.id,
      rawTextHash,
      provider: runtimeConfig.provider,
      model: runtimeConfig.model,
    });
    console.info("[analyzeDocument] Analysis cache/provider decision:", {
      analysis_cache_hit: Boolean(cachedAnalysis),
      ai_provider_called: !cachedAnalysis,
      cache_key: cacheKey,
      prompt_version: PROMPT_VERSION,
    });
    const analysisResult = cachedAnalysis
      ? {
          analysis: cachedAnalysis,
          attempts: [
            {
              status: "cache_hit" as const,
              provider: runtimeConfig.provider,
              model: runtimeConfig.model,
              input_tokens: null,
              output_tokens: null,
              total_tokens: null,
              raw_text_length: preparedPayload.rawTextLength,
              analysis_text_length: preparedPayload.analysisTextLength,
              estimated_input_tokens: preparedPayload.estimatedInputTokens,
              estimated_cost_usd: 0,
              duration_ms: Date.now() - cacheStartedAt,
              error_code: null,
              failure_reason: null,
            },
          ],
          qualityMetrics: buildCachedAnalysisQualityMetrics(cachedAnalysis),
        }
      : await analyzeExpenseText(document.raw_text, preparedPayload);
    console.info("[analyzeDocument] AI analysis result:", {
      items_returned: analysisResult.analysis.items.length,
      categories_returned: analysisResult.analysis.categories.length,
      total_general_expenses_amount: analysisResult.analysis.total_general_expenses_amount,
      total_comparison_status: analysisResult.analysis.total_comparison_status,
      quality_metrics: analysisResult.qualityMetrics,
    });
    const attemptError = await saveAnalysisAttempts({
      supabase,
      documentId: id,
      userId: user.id,
      attempts: analysisResult.attempts,
    });

    if (attemptError) {
      throw new Error("No se pudo registrar el intento de analisis.");
    }

    if (!cachedAnalysis) {
      await saveAnalysisCache({
        supabase,
        userId: user.id,
        fileHash: document.file_hash,
        rawTextHash,
        provider: runtimeConfig.provider,
        model: runtimeConfig.model,
        analysis: analysisResult.analysis,
      });
    }

    const totalCandidates = extractedPages?.length
      ? extractTotalCandidatesFromPages(extractedPages)
      : extractTotalCandidates(document.raw_text);
    const deterministicAnalysis = applyDeterministicMetadata(
      analysisResult.analysis,
      document.raw_text,
      extractedPages,
    );
    const dedupResult = deduplicateAnalysisItems(deterministicAnalysis.items);
    const hasReliableGeneralCandidate = totalCandidates.some(
      (c) => c.type === "total_general_expenses" && !c.detail_context,
    );
    const baseForConsistency =
      dedupResult.removedCount > 0
        ? { ...deterministicAnalysis, items: dedupResult.items }
        : deterministicAnalysis;
    const analysisForConsistency = hasReliableGeneralCandidate
      ? baseForConsistency
      : { ...baseForConsistency, total_general_expenses_amount: null };
    const finalQualityMetrics = {
      ...analysisResult.qualityMetrics,
      discardedDuplicateCount:
        analysisResult.qualityMetrics.discardedDuplicateCount + dedupResult.removedCount,
      acceptedItemCount: dedupResult.items.length,
    };
    const aiMatchedCandidate = findMatchingTotalCandidate(
      totalCandidates,
      analysisForConsistency.total_general_expenses_amount,
    );
    const selectedTotalCandidate =
      aiMatchedCandidate ||
      (analysisForConsistency.total_comparison_status !== "comparable"
        ? totalCandidates.find((candidate) => candidate.is_selected) || null
        : null);
    const {
      analysis,
      categoryTotal,
      discrepancyAmount,
      discrepancyPercentage,
      coveragePercentage,
      totalAmountIsComparable,
      totalAmountWarning,
    } = applyConsistencyValidation(
      markLowConfidencePartialAnalysis(
        analysisForConsistency,
        document.raw_text,
      ),
      selectedTotalCandidate,
    );

    const { error: replaceError } = await supabase.rpc("replace_document_analysis", {
      p_document_id: id,
      p_period: analysis.period,
      p_building_name: analysis.building_name,
      p_unit: analysis.unit,
      p_total_amount: analysis.total_amount,
      p_total_general_expenses_amount: analysis.total_general_expenses_amount,
      p_total_unit_payment_amount: analysis.total_unit_payment_amount,
      p_total_payment_coupon_amount: analysis.total_payment_coupon_amount,
      p_total_detected_confidence: analysis.total_detected_confidence,
      p_total_comparison_status: analysis.total_comparison_status,
      p_detected_category_total: categoryTotal,
      p_total_category_discrepancy_amount: discrepancyAmount,
      p_total_category_discrepancy_percentage: discrepancyPercentage,
      p_analysis_coverage_percentage: coveragePercentage,
      p_total_amount_is_comparable: totalAmountIsComparable,
      p_total_amount_warning: totalAmountWarning,
      p_analysis_extracted_item_count: finalQualityMetrics.extractedItemCount,
      p_analysis_discarded_duplicate_count: finalQualityMetrics.discardedDuplicateCount,
      p_analysis_accepted_item_count: finalQualityMetrics.acceptedItemCount,
      p_currency: analysis.currency,
      p_summary: analysis.summary,
      p_questions_for_administrator: analysis.questions_for_administrator,
      p_categories: analysis.categories,
      p_items: analysis.items,
      p_alerts: analysis.alerts,
      p_total_candidates: totalCandidates,
    });

    if (replaceError) {
      throw new Error(replaceError.message);
    }

    return NextResponse.json({ id, status: "analyzed" });
  } catch (error) {
    if (error instanceof ExpenseAnalysisError) {
      const attemptError = await saveAnalysisAttempts({
        supabase,
        documentId: id,
        userId: user.id,
        attempts: error.attempts,
      });

      if (attemptError) {
        console.error("[analyzeDocument] Failed to persist failed analysis attempt:", attemptError);
      }
    }

    const isTimeout =
      error instanceof ExpenseAnalysisError &&
      error.attempts.some((attempt) => attempt.error_code === "ai_timeout");
    const message = isTimeout
      ? AI_TIMEOUT_USER_MESSAGE
      : error instanceof ZodError
        ? `La IA devolvio JSON invalido: ${error.issues.map((issue) => issue.path.join(".")).join(", ")}`
        : getAnalysisFailureMessage(error);

    const failureStatus = error instanceof ExpenseAnalysisError ? "needs_review" : "failed";
    const { error: reviewError } = await supabase
      .from("expense_documents")
      .update({ status: failureStatus, error_message: message })
      .eq("id", id)
      .eq("user_id", user.id);

    if (reviewError) {
      console.error("[analyzeDocument] Failed to persist analysis error:", reviewError);
    }

    return NextResponse.json({ error: message }, { status: 422 });
  }
}

function buildCachedAnalysisQualityMetrics(analysis: ExpenseAnalysis): AnalysisQualityMetrics {
  return {
    extractedItemCount: analysis.items.length,
    discardedDuplicateCount: 0,
    acceptedItemCount: analysis.items.length,
  };
}

function findMatchingTotalCandidate(
  candidates: ReturnType<typeof extractTotalCandidates>,
  amount: number | null,
) {
  if (!amount) {
    return null;
  }

  return (
    candidates.find((candidate) => Math.abs(candidate.amount - amount) <= Math.max(1, amount * 0.005)) ||
    null
  );
}

function markLowConfidencePartialAnalysis(analysis: ExpenseAnalysis, rawText: string) {
  const amountCount = countCurrencyAmounts(rawText);
  const isLongAmountDensePdf = rawText.length > 60000 && amountCount >= 200;

  if (!isLongAmountDensePdf || analysis.items.length >= 20) {
    return analysis;
  }

  const alreadyMarked = analysis.alerts.some((alert) =>
    /baja confianza|analisis parcial/i.test(`${alert.title} ${alert.explanation}`),
  );

  return {
    ...analysis,
    total_comparison_status:
      analysis.total_comparison_status === "comparable"
        ? "ambiguous"
        : analysis.total_comparison_status,
    alerts: [
      ...analysis.alerts,
      ...(alreadyMarked
        ? []
        : [
            {
              severity: "medium" as const,
              title: "Analisis parcial / baja confianza",
              explanation: `El PDF es largo y contiene muchos montos (${amountCount}), pero la IA extrajo solo ${analysis.items.length} items. El resultado puede estar incompleto y conviene revisar el detalle original.`,
            },
          ]),
    ],
    summary: analysis.summary
      ? `Analisis parcial: se extrajeron pocos items para un PDF largo con muchos montos. ${analysis.summary}`
      : "Analisis parcial: se extrajeron pocos items para un PDF largo con muchos montos.",
  };
}

function countCurrencyAmounts(text: string) {
  return (
    text.match(/\$?\s*\d{1,3}(?:[.\s]\d{3})+(?:,\d{2})?|\$?\s*\d+(?:,\d{2})/g)?.length || 0
  );
}

function deduplicateAnalysisItems(items: ExpenseAnalysis["items"]): {
  items: ExpenseAnalysis["items"];
  removedCount: number;
} {
  const seen = new Set<string>();
  const deduped: ExpenseAnalysis["items"] = [];
  let removedCount = 0;

  for (const item of items) {
    const key = buildItemDedupeKey(item);
    if (seen.has(key)) {
      removedCount++;
    } else {
      seen.add(key);
      deduped.push(item);
    }
  }

  return { items: deduped, removedCount };
}

function buildItemDedupeKey(item: ExpenseAnalysis["items"][number]): string {
  const category = item.category.toLowerCase().trim();
  const amount = item.amount.toFixed(2);
  const invoiceMatch = item.description.match(/[Ff]actura\s*[Nn][º°o]?\.?\s*:?\s*(\d+)/);
  if (invoiceMatch) {
    return `${category}|${amount}|fac:${invoiceMatch[1]}`;
  }
  return `${category}|${amount}|${normalizeDescForDedup(item.description)}`;
}

function normalizeDescForDedup(desc: string): string {
  let text = desc
    .toLowerCase()
    .replace(/(\w{4,})\1+/g, "$1") // collapse stuck duplicates: "redepagoredepago" → "redepago"
    .replace(/\b(\w{3,}) \1\b/gi, "$1") // collapse consecutive duplicate words
    .replace(/\s+/g, " ")
    .trim();
  for (const n of [4, 3, 2]) {
    const partLen = Math.floor(text.length / n);
    if (partLen < 15) continue;
    const firstPart = text.slice(0, partLen).trim();
    if (text.slice(partLen).trimStart().startsWith(firstPart.slice(0, 20))) {
      text = firstPart;
      break;
    }
  }
  return text.slice(0, 50);
}

function normalizeExtractedPages(pages: ExpenseDocument["raw_text_pages"]) {
  if (!Array.isArray(pages)) {
    return null;
  }

  return pages.filter(isExtractedPdfPage);
}

function isExtractedPdfPage(page: unknown): page is ExtractedPdfPage {
  const candidate = page as Partial<ExtractedPdfPage>;

  return (
    typeof candidate.pageNumber === "number" &&
    typeof candidate.text === "string" &&
    typeof candidate.charCount === "number" &&
    typeof candidate.preview === "string"
  );
}

async function saveAnalysisAttempts({
  supabase,
  documentId,
  userId,
  attempts,
}: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  documentId: string;
  userId: string;
  attempts: AnalysisAttemptMetadata[];
}) {
  if (!attempts.length) {
    return null;
  }

  const { error } = await supabase.from("analysis_attempts").insert(
    attempts.map((attempt) => ({
      document_id: documentId,
      user_id: userId,
      provider: attempt.provider,
      model: attempt.model,
      input_tokens: attempt.input_tokens,
      output_tokens: attempt.output_tokens,
      total_tokens: attempt.total_tokens,
      raw_text_length: attempt.raw_text_length,
      analysis_text_length: attempt.analysis_text_length,
      estimated_input_tokens: attempt.estimated_input_tokens,
      estimated_cost_usd: attempt.estimated_cost_usd,
      duration_ms: attempt.duration_ms,
      status: attempt.status,
      error_code: attempt.error_code,
      failure_reason: attempt.failure_reason,
    })),
  );

  if (error) {
    console.error("[analyzeDocument] Failed to save analysis attempts:", {
      documentId,
      userId,
      message: error.message,
      code: error.code,
    });
  }

  return error;
}

async function getCachedAnalysis({
  supabase,
  userId,
  rawTextHash,
  provider,
  model,
}: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  userId: string;
  rawTextHash: string;
  provider: string;
  model: string;
}) {
  const { data, error } = await supabase
    .from("analysis_cache")
    .select("analysis_json")
    .eq("user_id", userId)
    .eq("raw_text_hash", rawTextHash)
    .eq("prompt_version", PROMPT_VERSION)
    .eq("provider", provider)
    .eq("model", model)
    .maybeSingle<{ analysis_json: unknown }>();

  if (error) {
    console.error("[analyzeDocument] Failed to read analysis cache:", {
      userId,
      rawTextHash,
      provider,
      model,
      message: error.message,
    });
    return null;
  }

  if (!data) {
    return null;
  }

  return expenseAnalysisSchema.parse(normalizeExpenseAnalysisJson(data.analysis_json));
}

async function saveAnalysisCache({
  supabase,
  userId,
  fileHash,
  rawTextHash,
  provider,
  model,
  analysis,
}: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  userId: string;
  fileHash: string | null;
  rawTextHash: string;
  provider: string;
  model: string;
  analysis: ExpenseAnalysis;
}) {
  const { error } = await supabase.from("analysis_cache").insert({
    user_id: userId,
    file_hash: fileHash,
    raw_text_hash: rawTextHash,
    prompt_version: PROMPT_VERSION,
    provider,
    model,
    analysis_json: analysis,
  });

  if (error && error.code !== "23505") {
    console.error("[analyzeDocument] Failed to save analysis cache:", {
      userId,
      rawTextHash,
      provider,
      model,
      message: error.message,
      code: error.code,
    });
  }
}
