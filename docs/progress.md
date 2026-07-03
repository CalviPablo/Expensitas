# Project Progress

## 2026-06-05

- Built the first Next.js MVP for PDF upload and AI analysis.
- Added Supabase schema with RLS and private Storage policies.
- Added Docker and Compose files for production-style builds.
- Added `AGENTS.md` with project operating rules.
- Aligned the project structure with `src/` conventions.
- Added validation-specific modules under `src/lib/validations`.
- Converted the initial Supabase schema into `supabase/migrations/202606050001_initial_schema.sql`.
- Added a grants migration so authenticated users can access app tables through PostgREST while RLS enforces ownership.
- Audited the auth/upload/analyze flow and tightened user ownership filters, PDF upload validation, API error handling, and AI timeout behavior.
- Added analysis attempt tracking with RLS and moved analysis replacement into a transactional Postgres RPC.
- Added deterministic total-vs-category consistency checks with persisted discrepancy percentage and UI warnings.
- Improved analysis honesty by showing coverage levels, unexplained totals, item-derived category summaries, and low-priority parsing-difference warnings.
- Tightened fallback/mock behavior so total lines and duplicate rows do not inflate category coverage.
- Improved total extraction by ranking all detected total candidates and storing candidate metadata for debug review.
- Added total comparability checks to prevent category sums from being compared against rubric, coupon, or otherwise suspicious totals.
- Added AI timeout handling and user-scoped analysis caching keyed by raw text hash, prompt version, provider, and model.
- Added per-page extraction metadata and relevance-based page selection for long PDFs.
- Hardened AI output validation by dropping amount-less categories/items before persistence.
- Improved long-PDF payload selection by compacting each relevant page into high-signal lines instead of skipping full pages when near the character limit.
- Split total detection into general expense, unit payment, and coupon/payment fields so coverage is only calculated against comparable general expense totals.
- Fixed dense-page analysis selection so long extracted lines are split and partially trimmed instead of producing empty selected pages.
- Reweighted analysis input selection toward expense-like line items and added partial/low-confidence marking when a long amount-dense PDF yields too few extracted items.
- Added deterministic amount-line extraction and total-candidate sections to the AI payload so long PDFs preserve many more classifiable expense rows.
- Refactored AI extraction so the model classifies candidate IDs only and the backend owns amounts, category totals, unknown-ID discards, and generated summaries.
- Tightened amount parsing for the Benjamin Matienzo PDF case by rejecting plain IDs, overly contaminated amount lines, and implausibly large non-extraordinary line items.
- Fixed standalone amount rows by associating them with nearby provider/concept text so real rows like LIMPIOMAX, PRENAVL, AYSA, and abonos are not lost just because the PDF splits amount and description.
- Filtered section totals/subtotals such as total rubro, servicios publicos, abonos, mantenimiento de partes comunes, and deduplicated repeated PDF text by normalized concept plus amount.
- Added backend vendor rules for PRENAVL, EDENOR, AYSA, LIMPIOMAX, and ADMINISTRACION AJK, sending only unknown-vendor candidates to AI classification.
- Expanded vendor/source rules, preserved source names in item descriptions, added duplicate detection with discard logs, and stored item quality metrics for debug UI.
- Improved candidate source recovery by preferring nearby provider lines over generic amount lines and filtering large payroll/bookkeeping aggregate rows.
- Hardened extraction against cover/coupon budget rows and nearby total-rubro/subtotal contexts, including OCR-split bookkeeping aggregate text.
- Added related-amount filtering so saldo-abonado rows and cuota rows do not double count full invoice totals or full presupuestos from the same context.

## Open Risks

- Supabase credentials are required to test auth, upload, Storage, and database writes.
- OpenAI credentials are required to test the analysis route end to end.
- Scanned PDFs still need OCR support.
- `npm audit` reports a moderate advisory through the current Next.js dependency chain.
- Cost estimation depends on model pricing defaults or the `AI_INPUT_COST_PER_MILLION_TOKENS` and `AI_OUTPUT_COST_PER_MILLION_TOKENS` overrides.
