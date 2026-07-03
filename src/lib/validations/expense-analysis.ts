import { z } from "zod";

export const expenseCategorySchema = z.object({
  name: z.string().min(1),
  amount: z.number().nonnegative(),
  confidence: z.number().min(0).max(1),
});

export const expenseItemSchema = z.object({
  description: z.string().min(1),
  category: z.string().min(1),
  amount: z.number().nonnegative(),
  is_extraordinary: z.boolean(),
  confidence: z.number().min(0).max(1),
});

export const expenseAlertSchema = z.object({
  severity: z.enum(["low", "medium", "high"]),
  title: z.string().min(1),
  explanation: z.string().min(1),
});

export const totalComparisonStatusSchema = z.enum([
  "comparable",
  "not_comparable",
  "unit_payment",
  "payment_coupon",
  "not_detected",
  "ambiguous",
]);

export const expenseAnalysisSchema = z.object({
  period: z.string().regex(/^\d{4}-\d{2}$/).nullable(),
  building_name: z.string().nullable(),
  unit: z.string().nullable(),
  total_amount: z.number().nonnegative().nullable(),
  total_general_expenses_amount: z.number().nonnegative().nullable(),
  total_unit_payment_amount: z.number().nonnegative().nullable(),
  total_payment_coupon_amount: z.number().nonnegative().nullable(),
  total_detected_confidence: z.number().min(0).max(1).nullable(),
  total_comparison_status: totalComparisonStatusSchema,
  currency: z.literal("ARS"),
  categories: z.array(expenseCategorySchema),
  items: z.array(expenseItemSchema),
  alerts: z.array(expenseAlertSchema),
  summary: z.string(),
  questions_for_administrator: z.array(z.string()),
});

export function normalizeExpenseAnalysisJson(value: unknown) {
  if (!value || typeof value !== "object") {
    return value;
  }

  const candidate = value as Record<string, unknown>;
  const totalGeneralExpensesAmount = normalizeNullableAmount(
    candidate.total_general_expenses_amount,
  );
  const totalUnitPaymentAmount = normalizeNullableAmount(candidate.total_unit_payment_amount);
  const totalPaymentCouponAmount = normalizeNullableAmount(candidate.total_payment_coupon_amount);
  const legacyTotalAmount = normalizeNullableAmount(candidate.total_amount);

  return {
    ...candidate,
    total_amount: legacyTotalAmount,
    total_general_expenses_amount: totalGeneralExpensesAmount,
    total_unit_payment_amount: totalUnitPaymentAmount,
    total_payment_coupon_amount: totalPaymentCouponAmount,
    total_detected_confidence:
      typeof candidate.total_detected_confidence === "number" &&
      Number.isFinite(candidate.total_detected_confidence) &&
      candidate.total_detected_confidence >= 0 &&
      candidate.total_detected_confidence <= 1
        ? candidate.total_detected_confidence
        : null,
    total_comparison_status: normalizeTotalComparisonStatus(
      candidate.total_comparison_status,
      totalGeneralExpensesAmount,
      totalUnitPaymentAmount,
      totalPaymentCouponAmount,
    ),
    currency: candidate.currency || "ARS",
    categories: Array.isArray(candidate.categories)
      ? candidate.categories
          .filter(isRecord)
          .filter((category) => isFiniteNonNegativeNumber(category.amount))
          .map((category) => ({
            ...category,
            name: typeof category.name === "string" && category.name.trim() ? category.name : "otros",
            confidence: normalizeConfidence(category.confidence),
          }))
      : [],
    items: Array.isArray(candidate.items)
      ? candidate.items
          .filter(isRecord)
          .filter((item) => isFiniteNonNegativeNumber(item.amount))
          .filter((item) => typeof item.description === "string" && item.description.trim())
          .map((item) => ({
            ...item,
            category: typeof item.category === "string" && item.category.trim() ? item.category : "otros",
            is_extraordinary:
              typeof item.is_extraordinary === "boolean" ? item.is_extraordinary : false,
            confidence: normalizeConfidence(item.confidence),
          }))
      : [],
    alerts: Array.isArray(candidate.alerts) ? candidate.alerts : [],
    summary: typeof candidate.summary === "string" ? candidate.summary : "",
    questions_for_administrator: Array.isArray(candidate.questions_for_administrator)
      ? candidate.questions_for_administrator.filter(
          (question): question is string => typeof question === "string",
        )
      : [],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object");
}

function isFiniteNonNegativeNumber(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function normalizeConfidence(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1
    ? value
    : 0.3;
}

function normalizeNullableAmount(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

function normalizeTotalComparisonStatus(
  value: unknown,
  totalGeneralExpensesAmount: number | null,
  totalUnitPaymentAmount: number | null,
  totalPaymentCouponAmount: number | null,
) {
  const parsed = totalComparisonStatusSchema.safeParse(value);
  if (parsed.success) {
    return parsed.data;
  }

  if (totalGeneralExpensesAmount !== null) {
    return "comparable";
  }

  if (totalUnitPaymentAmount !== null) {
    return "unit_payment";
  }

  if (totalPaymentCouponAmount !== null) {
    return "payment_coupon";
  }

  return "not_detected";
}

export type ExpenseAnalysis = z.infer<typeof expenseAnalysisSchema>;
export type ExpenseCategory = z.infer<typeof expenseCategorySchema>;
export type ExpenseItem = z.infer<typeof expenseItemSchema>;
export type ExpenseAlert = z.infer<typeof expenseAlertSchema>;
export type TotalComparisonStatus = z.infer<typeof totalComparisonStatusSchema>;
