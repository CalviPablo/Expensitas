grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on table public.expense_documents to authenticated;
grant select, insert, update, delete on table public.expense_analyses to authenticated;
grant select, insert, update, delete on table public.expense_categories to authenticated;
grant select, insert, update, delete on table public.expense_items to authenticated;
grant select, insert, update, delete on table public.expense_alerts to authenticated;

grant select, insert, update, delete on table public.expense_documents to service_role;
grant select, insert, update, delete on table public.expense_analyses to service_role;
grant select, insert, update, delete on table public.expense_categories to service_role;
grant select, insert, update, delete on table public.expense_items to service_role;
grant select, insert, update, delete on table public.expense_alerts to service_role;
