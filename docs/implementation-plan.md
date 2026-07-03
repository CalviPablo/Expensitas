# Implementation Plan

## Current Tier

Tier 3: architecture and database layout alignment with `AGENTS.md`.

## Scope

- Keep the existing Expensitas MVP behavior.
- Align source folders with the project architecture rules.
- Move validation schemas into `src/lib/validations`.
- Treat database schema as migrations.
- Preserve Supabase RLS and Storage policies.
- Keep Docker support working with the new layout.

## Next Product Steps

1. Configure a real Supabase project and run migrations.
2. Add shadcn/ui formally if the UI system is going to be standardized around it.
3. Add automated tests for upload, analysis failure, and document rendering.
4. Add a manual review form for PDFs with insufficient extracted text.
5. Add OCR for scanned PDFs after validating demand.
