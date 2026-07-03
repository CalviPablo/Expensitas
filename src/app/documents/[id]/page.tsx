import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { AlertTriangle, ArrowLeft, FileWarning } from "lucide-react";
import { Disclaimer } from "@/components/disclaimer";
import { Header } from "@/components/header";
import { MissingSupabaseConfig } from "@/components/missing-supabase-config";
import { RetryAnalysisButton } from "@/components/retry-analysis-button";
import { Card } from "@/components/ui";
import { AnalysisHero } from "@/components/analysis/AnalysisHero";
import { RubricGrid } from "@/components/analysis/RubricGrid";
import { ExpenseList } from "@/components/analysis/ExpenseList";
import { ActionableAlerts } from "@/components/analysis/ActionableAlerts";
import { ReviewPriorities } from "@/components/analysis/ReviewPriorities";
import { SuggestedQuestions } from "@/components/analysis/SuggestedQuestions";
import { AdminMessageCard } from "@/components/analysis/AdminMessageCard";
import { DebugAccordion } from "@/components/analysis/DebugAccordion";
import { hasSupabaseConfig } from "@/lib/env";
import { formatMoney, percentageChange } from "@/lib/format";
import { formatStoredAnalysisErrorMessage } from "@/lib/analysis-errors";
import { buildMonthInsight, buildReviewPriorities, buildSuggestedQuestions } from "@/lib/insights";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { ExpenseAlert, ExpenseCategory, ExpenseDocument, ExpenseItem } from "@/lib/types";

type AnalysisRow = {
  summary: string | null;
  questions_for_administrator: string[] | null;
};

type CandidateRow = {
  label: string;
  candidate_type: string | null;
  kind: string;
  amount: number;
  confidence: number;
  page_number: number | null;
  nearby_text: string | null;
  source_text: string;
  rank_score: number;
  is_selected: boolean;
  rejection_reason: string | null;
};

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  if (!hasSupabaseConfig()) {
    return <MissingSupabaseConfig />;
  }

  const { id } = await params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: document } = await supabase
    .from("expense_documents")
    .select("*")
    .eq("id", id)
    .eq("user_id", user.id)
    .single<ExpenseDocument>();

  if (!document) {
    notFound();
  }

  const shouldShowAnalysis = document.status === "analyzed";

  const [{ data: categories }, { data: items }, { data: alerts }, { data: analysis }] =
    shouldShowAnalysis
      ? await Promise.all([
          supabase
            .from("expense_categories")
            .select("name, amount, confidence")
            .eq("document_id", id)
            .eq("user_id", user.id)
            .returns<ExpenseCategory[]>(),
          supabase
            .from("expense_items")
            .select("description, category, amount, is_extraordinary, confidence")
            .eq("document_id", id)
            .eq("user_id", user.id)
            .returns<ExpenseItem[]>(),
          supabase
            .from("expense_alerts")
            .select("severity, title, explanation")
            .eq("document_id", id)
            .eq("user_id", user.id)
            .returns<ExpenseAlert[]>(),
          supabase
            .from("expense_analyses")
            .select("summary, questions_for_administrator")
            .eq("document_id", id)
            .eq("user_id", user.id)
            .maybeSingle<AnalysisRow>(),
        ])
      : [
          { data: [] as ExpenseCategory[] },
          { data: [] as ExpenseItem[] },
          { data: [] as ExpenseAlert[] },
          { data: null as AnalysisRow | null },
        ];

  const { data: candidates } = shouldShowAnalysis
    ? await supabase
        .from("expense_total_candidates")
        .select(
          "label, candidate_type, kind, amount, confidence, page_number, nearby_text, source_text, rank_score, is_selected, rejection_reason",
        )
        .eq("document_id", id)
        .eq("user_id", user.id)
        .order("rank_score", { ascending: false })
        .returns<CandidateRow[]>()
    : { data: [] as CandidateRow[] };

  const comparison = await getPreviousComparison({
    supabase,
    userId: user.id,
    currentDocument: document,
    currentCategories: categories || [],
  });

  const monthInsight = shouldShowAnalysis ? buildMonthInsight(categories || [], items || []) : null;
  const reviewPriorities = shouldShowAnalysis
    ? buildReviewPriorities(document, categories || [], items || [])
    : [];
  const suggestedQuestions = shouldShowAnalysis
    ? buildSuggestedQuestions(
        document,
        categories || [],
        items || [],
        analysis?.questions_for_administrator || [],
      )
    : [];

  return (
    <>
      <Header />
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-8">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-semibold text-moss"
        >
          <ArrowLeft size={16} />
          Volver
        </Link>

        <AnalysisHero document={document} />

        <Disclaimer />

        {document.status === "needs_review" || document.status === "failed" ? (
          <Card className="flex gap-3 border-rose/30 bg-rose/5">
            <FileWarning className="mt-1 h-5 w-5 text-rose" />
            <div>
              <h2 className="font-semibold">Necesita revisión manual</h2>
              <p className="mt-1 text-sm leading-6 text-muted">
                {formatStoredAnalysisErrorMessage(document.error_message)}
              </p>
              {document.raw_text ? <RetryAnalysisButton documentId={document.id} /> : null}
            </div>
          </Card>
        ) : null}

        {shouldShowAnalysis ? (
          <>
            {document.total_amount_is_comparable &&
            document.total_category_discrepancy_percentage !== null &&
            document.total_category_discrepancy_percentage > 15 ? (
              <Card className="flex gap-3 border-rose/30 bg-rose/5">
                <AlertTriangle className="mt-1 h-5 w-5 shrink-0 text-rose" />
                <p className="text-sm leading-6 text-muted">
                  {formatDiscrepancyMessage(document)}
                </p>
              </Card>
            ) : null}

            {monthInsight ? (
              <Card>
                <h2 className="mb-3 text-lg font-bold">Qué pasó este mes</h2>
                <p className="leading-7 text-muted">{monthInsight}</p>
              </Card>
            ) : null}

            <section>
              <h2 className="mb-3 text-xl font-bold">Rubros del mes</h2>
              <RubricGrid
                categories={categories || []}
                identifiedTotal={document.detected_category_total}
                comparison={comparison}
              />
            </section>

            <section>
              <h2 className="mb-3 text-xl font-bold">Gastos principales</h2>
              <ExpenseList items={items || []} period={document.period} />
            </section>

            <ReviewPriorities points={reviewPriorities} />

            {alerts?.length ? (
              <section>
                <h2 className="mb-3 text-xl font-bold">Alertas</h2>
                <ActionableAlerts alerts={alerts} />
              </section>
            ) : null}

            {suggestedQuestions.length ? (
              <>
                <SuggestedQuestions questions={suggestedQuestions} />
                <AdminMessageCard document={document} questions={suggestedQuestions} />
              </>
            ) : null}

            <DebugAccordion document={document} candidates={candidates || []} />
          </>
        ) : null}
      </main>
    </>
  );
}

function formatDiscrepancyMessage(document: ExpenseDocument) {
  const base = `El total detectado es ${formatMoney(document.total_general_expenses_amount)}, pero la suma de los rubros identificados es ${formatMoney(document.detected_category_total)}.`;
  const percentage = Math.round(document.total_category_discrepancy_percentage || 0);

  if (
    document.total_general_expenses_amount !== null &&
    document.detected_category_total !== null &&
    document.detected_category_total > document.total_general_expenses_amount
  ) {
    return `${base} Los rubros identificados superan el total por ${formatMoney(document.total_category_discrepancy_amount)}, equivalente al ${percentage}% del total detectado. Puede haber montos duplicados o conceptos que no corresponden al total final.`;
  }

  return `${base} Hay una diferencia no explicada de ${formatMoney(document.total_category_discrepancy_amount)} (${percentage}% del total). Puede haber rubros no detectados u otros conceptos en la liquidación.`;
}

async function getPreviousComparison({
  supabase,
  userId,
  currentDocument,
  currentCategories,
}: {
  supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>;
  userId: string;
  currentDocument: ExpenseDocument;
  currentCategories: ExpenseCategory[];
}) {
  if (!currentDocument.period || !currentCategories.length) {
    return {};
  }

  let query = supabase
    .from("expense_documents")
    .select("id, period")
    .eq("user_id", userId)
    .eq("status", "analyzed")
    .neq("id", currentDocument.id)
    .lt("period", currentDocument.period)
    .order("period", { ascending: false })
    .limit(1);

  if (currentDocument.building_name) {
    query = query.eq("building_name", currentDocument.building_name);
  }

  const { data: previousDocument } = await query.maybeSingle<{ id: string; period: string }>();
  if (!previousDocument) {
    return {};
  }

  const { data: previousCategories } = await supabase
    .from("expense_categories")
    .select("name, amount, confidence")
    .eq("document_id", previousDocument.id)
    .eq("user_id", userId)
    .returns<ExpenseCategory[]>();

  const previousByName = new Map(
    (previousCategories || []).map((category) => [category.name.toLowerCase(), category.amount]),
  );

  return Object.fromEntries(
    currentCategories.map((category) => {
      const previous = previousByName.get(category.name.toLowerCase()) || 0;
      return [
        category.name.toLowerCase(),
        { previous, change: previous ? percentageChange(category.amount, previous) : null },
      ];
    }),
  );
}
