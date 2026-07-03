alter table public.expense_documents
  drop constraint if exists expense_documents_status_check;

alter table public.expense_documents
  add constraint expense_documents_status_check check (
    status in (
      'uploaded',
      'extracting',
      'extracted',
      'analyzing',
      'analyzed',
      'needs_review',
      'failed'
    )
  );

create table if not exists public.analysis_attempts (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.expense_documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null,
  model text not null,
  input_tokens integer,
  output_tokens integer,
  total_tokens integer,
  estimated_cost_usd numeric(12, 6),
  duration_ms integer not null check (duration_ms >= 0),
  failure_reason text,
  created_at timestamptz not null default now()
);

create index if not exists analysis_attempts_user_created_idx
  on public.analysis_attempts(user_id, created_at desc);

create index if not exists analysis_attempts_document_idx
  on public.analysis_attempts(document_id);

alter table public.analysis_attempts enable row level security;

create policy "Users can read own analysis attempts"
  on public.analysis_attempts for select
  using (auth.uid() = user_id);

create policy "Users can insert own analysis attempts"
  on public.analysis_attempts for insert
  with check (auth.uid() = user_id);

grant select, insert on public.analysis_attempts to authenticated;
grant all on public.analysis_attempts to service_role;

create or replace function public.replace_document_analysis(
  p_document_id uuid,
  p_period text,
  p_building_name text,
  p_unit text,
  p_total_amount numeric,
  p_total_category_discrepancy_percentage numeric,
  p_currency text,
  p_summary text,
  p_questions_for_administrator text[],
  p_categories jsonb,
  p_items jsonb,
  p_alerts jsonb
)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then
    raise exception 'Not authenticated';
  end if;

  update public.expense_documents
  set
    period = p_period,
    building_name = p_building_name,
    unit = p_unit,
    total_amount = p_total_amount,
    total_category_discrepancy_percentage = p_total_category_discrepancy_percentage,
    currency = p_currency,
    status = 'analyzed',
    error_message = null
  where id = p_document_id
    and user_id = v_user_id;

  if not found then
    raise exception 'Document not found';
  end if;

  delete from public.expense_categories
  where document_id = p_document_id
    and user_id = v_user_id;

  delete from public.expense_items
  where document_id = p_document_id
    and user_id = v_user_id;

  delete from public.expense_alerts
  where document_id = p_document_id
    and user_id = v_user_id;

  delete from public.expense_analyses
  where document_id = p_document_id
    and user_id = v_user_id;

  insert into public.expense_analyses (
    document_id,
    user_id,
    summary,
    questions_for_administrator
  )
  values (
    p_document_id,
    v_user_id,
    p_summary,
    p_questions_for_administrator
  );

  insert into public.expense_categories (
    document_id,
    user_id,
    name,
    amount,
    confidence
  )
  select
    p_document_id,
    v_user_id,
    category.name,
    category.amount,
    category.confidence
  from jsonb_to_recordset(coalesce(p_categories, '[]'::jsonb)) as category(
    name text,
    amount numeric,
    confidence numeric
  );

  insert into public.expense_items (
    document_id,
    user_id,
    description,
    category,
    amount,
    is_extraordinary,
    confidence
  )
  select
    p_document_id,
    v_user_id,
    item.description,
    item.category,
    item.amount,
    item.is_extraordinary,
    item.confidence
  from jsonb_to_recordset(coalesce(p_items, '[]'::jsonb)) as item(
    description text,
    category text,
    amount numeric,
    is_extraordinary boolean,
    confidence numeric
  );

  insert into public.expense_alerts (
    document_id,
    user_id,
    severity,
    title,
    explanation
  )
  select
    p_document_id,
    v_user_id,
    alert.severity,
    alert.title,
    alert.explanation
  from jsonb_to_recordset(coalesce(p_alerts, '[]'::jsonb)) as alert(
    severity text,
    title text,
    explanation text
  );
end;
$$;

grant execute on function public.replace_document_analysis(
  uuid,
  text,
  text,
  text,
  numeric,
  numeric,
  text,
  text,
  text[],
  jsonb,
  jsonb,
  jsonb
) to authenticated;
