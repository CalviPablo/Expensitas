create table if not exists public.expense_total_candidates (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.expense_documents(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  label text not null,
  kind text not null,
  amount numeric(14, 2) not null,
  confidence numeric(4, 3) not null check (confidence >= 0 and confidence <= 1),
  source_text text not null,
  rank_score integer not null,
  is_selected boolean not null default false,
  rejection_reason text,
  created_at timestamptz not null default now()
);

create index if not exists expense_total_candidates_document_idx
  on public.expense_total_candidates(document_id);

alter table public.expense_total_candidates enable row level security;

create policy "Users can read own total candidates"
  on public.expense_total_candidates for select
  using (auth.uid() = user_id);

create policy "Users can insert own total candidates"
  on public.expense_total_candidates for insert
  with check (auth.uid() = user_id);

create policy "Users can delete own total candidates"
  on public.expense_total_candidates for delete
  using (auth.uid() = user_id);

grant select, insert, delete on public.expense_total_candidates to authenticated;
grant all on public.expense_total_candidates to service_role;

drop function if exists public.replace_document_analysis(
  uuid,
  text,
  text,
  text,
  numeric,
  numeric,
  numeric,
  numeric,
  numeric,
  text,
  text,
  text[],
  jsonb,
  jsonb,
  jsonb
);

create or replace function public.replace_document_analysis(
  p_document_id uuid,
  p_period text,
  p_building_name text,
  p_unit text,
  p_total_amount numeric,
  p_detected_category_total numeric,
  p_total_category_discrepancy_amount numeric,
  p_total_category_discrepancy_percentage numeric,
  p_analysis_coverage_percentage numeric,
  p_total_amount_is_comparable boolean,
  p_total_amount_warning text,
  p_currency text,
  p_summary text,
  p_questions_for_administrator text[],
  p_categories jsonb,
  p_items jsonb,
  p_alerts jsonb,
  p_total_candidates jsonb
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
    detected_category_total = p_detected_category_total,
    total_category_discrepancy_amount = p_total_category_discrepancy_amount,
    total_category_discrepancy_percentage = p_total_category_discrepancy_percentage,
    analysis_coverage_percentage = p_analysis_coverage_percentage,
    total_amount_is_comparable = p_total_amount_is_comparable,
    total_amount_warning = p_total_amount_warning,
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

  delete from public.expense_total_candidates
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

  insert into public.expense_total_candidates (
    document_id,
    user_id,
    label,
    kind,
    amount,
    confidence,
    source_text,
    rank_score,
    is_selected,
    rejection_reason
  )
  select
    p_document_id,
    v_user_id,
    candidate.label,
    candidate.kind,
    candidate.amount,
    candidate.confidence,
    candidate.source_text,
    candidate.rank_score,
    candidate.is_selected,
    candidate.rejection_reason
  from jsonb_to_recordset(coalesce(p_total_candidates, '[]'::jsonb)) as candidate(
    label text,
    kind text,
    amount numeric,
    confidence numeric,
    source_text text,
    rank_score integer,
    is_selected boolean,
    rejection_reason text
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
  numeric,
  numeric,
  numeric,
  boolean,
  text,
  text,
  text,
  text[],
  jsonb,
  jsonb,
  jsonb,
  jsonb
) to authenticated;
