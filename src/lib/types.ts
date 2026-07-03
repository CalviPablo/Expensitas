export type {
  ExpenseAlert,
  ExpenseAnalysis,
  ExpenseCategory,
  ExpenseItem,
} from "@/lib/validations/expense-analysis";

export type DocumentStatus =
  | "uploaded"
  | "extracting"
  | "extracted"
  | "analyzing"
  | "analyzed"
  | "needs_review"
  | "failed";

export type ExpenseDocument = {
  id: string;
  user_id: string;
  file_path: string;
  file_hash: string | null;
  original_filename: string;
  period: string | null;
  building_name: string | null;
  unit: string | null;
  total_amount: number | null;
  total_general_expenses_amount: number | null;
  total_unit_payment_amount: number | null;
  total_payment_coupon_amount: number | null;
  total_detected_confidence: number | null;
  total_comparison_status:
    | "comparable"
    | "not_comparable"
    | "unit_payment"
    | "payment_coupon"
    | "not_detected"
    | "ambiguous"
    | null;
  detected_category_total: number | null;
  total_category_discrepancy_amount: number | null;
  total_category_discrepancy_percentage: number | null;
  analysis_coverage_percentage: number | null;
  analysis_extracted_item_count: number | null;
  analysis_discarded_duplicate_count: number | null;
  analysis_accepted_item_count: number | null;
  total_amount_is_comparable: boolean;
  total_amount_warning: string | null;
  currency: "ARS";
  raw_text: string | null;
  raw_text_pages: ExtractedPdfPage[] | null;
  page_count: number | null;
  char_count_per_page: number[] | null;
  extraction_preview_per_page: string[] | null;
  status: DocumentStatus;
  error_message: string | null;
  created_at: string;
  updated_at: string;
};

export type ExtractedPdfPage = {
  pageNumber: number;
  text: string;
  charCount: number;
  preview: string;
};
