create extension if not exists "pgcrypto";

create table if not exists public.expense_documents (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_path text not null,
  original_filename text not null,
  period text,
  building_name text,
  unit text,
  total_amount numeric(14, 2),
  total_general_expenses_amount numeric(14, 2),
  total_unit_payment_amount numeric(14, 2),
  total_payment_coupon_amount numeric(14, 2),
  total_detected_confidence numeric(4, 3)
    check (total_detected_confidence is null or (total_detected_confidence >= 0 and total_detected_confidence <= 1)),
  total_comparison_status text check (
    total_comparison_status is null or total_comparison_status in (
      'comparable',
      'not_comparable',
      'unit_payment',
      'payment_coupon',
      'not_detected',
      'ambiguous'
    )
  ),
  detected_category_total numeric(14, 2),
  total_category_discrepancy_amount numeric(14, 2),
  total_category_discrepancy_percentage numeric(8, 2),
  analysis_coverage_percentage numeric(8, 2),
  analysis_extracted_item_count integer,
  analysis_discarded_duplicate_count integer,
  analysis_accepted_item_count integer,
  total_amount_is_comparable boolean not null default true,
  total_amount_warning text,
  currency text not null default 'ARS',
  raw_text text,
  raw_text_pages jsonb,
  page_count integer,
  char_count_per_page integer[],
  extraction_preview_per_page text[],
  status text not null default 'uploaded' check (
    status in (
      'uploaded',
      'extracting',
      'extracted',
      'analyzing',
      'analyzed',
      'needs_review',
      'failed'
    )
  ),
  error_message text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.expense_analyses (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.expense_documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  summary text not null,
  questions_for_administrator text[] not null default '{}',
  created_at timestamptz not null default now()
);

create table if not exists public.expense_categories (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.expense_documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  amount numeric(14, 2) not null,
  confidence numeric(4, 3) not null check (confidence >= 0 and confidence <= 1),
  created_at timestamptz not null default now()
);

create table if not exists public.expense_items (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.expense_documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  description text not null,
  category text not null,
  amount numeric(14, 2) not null,
  is_extraordinary boolean not null default false,
  confidence numeric(4, 3) not null check (confidence >= 0 and confidence <= 1),
  created_at timestamptz not null default now()
);

create table if not exists public.expense_alerts (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.expense_documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  severity text not null check (severity in ('low', 'medium', 'high')),
  title text not null,
  explanation text not null,
  created_at timestamptz not null default now()
);

create index if not exists expense_documents_user_created_idx
  on public.expense_documents(user_id, created_at desc);

create index if not exists expense_documents_user_period_idx
  on public.expense_documents(user_id, period);

create index if not exists expense_categories_document_idx
  on public.expense_categories(document_id);

create index if not exists expense_items_document_idx
  on public.expense_items(document_id);

create index if not exists expense_alerts_document_idx
  on public.expense_alerts(document_id);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists set_expense_documents_updated_at on public.expense_documents;
create trigger set_expense_documents_updated_at
before update on public.expense_documents
for each row execute function public.set_updated_at();

alter table public.expense_documents enable row level security;
alter table public.expense_analyses enable row level security;
alter table public.expense_categories enable row level security;
alter table public.expense_items enable row level security;
alter table public.expense_alerts enable row level security;

create policy "Users can read own documents"
  on public.expense_documents for select
  using (auth.uid() = user_id);

create policy "Users can insert own documents"
  on public.expense_documents for insert
  with check (auth.uid() = user_id);

create policy "Users can update own documents"
  on public.expense_documents for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own documents"
  on public.expense_documents for delete
  using (auth.uid() = user_id);

create policy "Users can manage own analyses"
  on public.expense_analyses for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage own categories"
  on public.expense_categories for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage own items"
  on public.expense_items for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can manage own alerts"
  on public.expense_alerts for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

insert into storage.buckets (id, name, public)
values ('expense-documents', 'expense-documents', false)
on conflict (id) do nothing;

create policy "Users can upload own PDFs"
  on storage.objects for insert
  with check (
    bucket_id = 'expense-documents'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can read own PDFs"
  on storage.objects for select
  using (
    bucket_id = 'expense-documents'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can update own PDFs"
  on storage.objects for update
  using (
    bucket_id = 'expense-documents'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can delete own PDFs"
  on storage.objects for delete
  using (
    bucket_id = 'expense-documents'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
