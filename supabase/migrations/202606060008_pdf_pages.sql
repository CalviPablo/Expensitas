alter table public.expense_documents
  add column if not exists raw_text_pages jsonb;

alter table public.expense_documents
  add column if not exists page_count integer;

alter table public.expense_documents
  add column if not exists char_count_per_page integer[];

alter table public.expense_documents
  add column if not exists extraction_preview_per_page text[];
