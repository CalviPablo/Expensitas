alter table public.expense_documents
  add column if not exists file_hash text;

create index if not exists expense_documents_user_file_hash_idx
  on public.expense_documents(user_id, file_hash);

alter table public.analysis_attempts
  add column if not exists status text not null default 'success' check (
    status in ('success', 'failure', 'cache_hit')
  );

alter table public.analysis_attempts
  add column if not exists error_code text;

alter table public.analysis_attempts
  add column if not exists raw_text_length integer;

alter table public.analysis_attempts
  add column if not exists analysis_text_length integer;

alter table public.analysis_attempts
  add column if not exists estimated_input_tokens integer;

create table if not exists public.analysis_cache (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  file_hash text,
  raw_text_hash text not null,
  prompt_version text not null,
  provider text not null,
  model text not null,
  analysis_json jsonb not null,
  created_at timestamptz not null default now()
);

create unique index if not exists analysis_cache_lookup_idx
  on public.analysis_cache(user_id, raw_text_hash, prompt_version, provider, model);

alter table public.analysis_cache enable row level security;

create policy "Users can read own analysis cache"
  on public.analysis_cache for select
  using (auth.uid() = user_id);

create policy "Users can insert own analysis cache"
  on public.analysis_cache for insert
  with check (auth.uid() = user_id);

grant select, insert on public.analysis_cache to authenticated;
grant all on public.analysis_cache to service_role;
