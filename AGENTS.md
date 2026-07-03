# Project Guidelines

## Overview

This is a production Next.js application using Supabase for auth, database, storage, and server functionality.

Stack:
- Next.js App Router
- TypeScript
- Supabase
- PostgreSQL with RLS
- Tailwind CSS
- shadcn/ui
- React Hook Form + Zod

## Work Classification

Before starting, classify the task:

- Tier 1: Small change, one file, no business logic.
- Tier 2: Multi-file change, bug fix, validation, server action, UI flow, or business logic.
- Tier 3: New feature, database migration, auth/permission change, integration, or architectural change.

When unsure, use the higher tier.

## Required Checks

Tier 1:
- Implement the change.
- Run `npm run build`.

Tier 2:
- Implement the change.
- Run `npm run build`.
- Run `npm run lint`.
- Test the affected flow manually.
- Update `CHANGELOG.md`.

Tier 3:
- Write or update the implementation plan.
- Add migrations/tests where needed.
- Run `npm run build`.
- Run `npm run lint`.
- Test the full affected flow manually.
- Update `CHANGELOG.md` and project progress docs.

## Architecture Rules

- Use Server Components by default.
- Use Client Components only for state, effects, browser APIs, or event handlers.
- Keep server actions in `src/app/actions/`.
- Keep route handlers in `src/app/api/`.
- Keep shared business logic in `src/lib/`.
- Keep validation schemas in `src/lib/validations/`.
- Do not put privileged logic in Client Components.
- Do not introduce new dependencies unless clearly justified.

## Supabase Rules

- All schema changes must be done through migrations.
- Enable RLS on all user-owned or business data tables.
- Never rely on client-side filtering for authorization.
- Use the server Supabase client for authenticated server-side operations.
- Use the service role key only in trusted server-only code.
- Never expose service role keys to the browser.
- Do not write RLS policies that query the same table they protect.
- Use security-definer helper functions for permission checks when needed.
- Helper functions used by RLS must use `LANGUAGE plpgsql`, `SECURITY DEFINER`, `SET search_path = public`, and `SET row_security = off`.

## Error Handling

Never silently swallow errors.

Bad:

```ts
if (error) {
  console.error(error);
}
```

Good:

```ts
if (error) {
  console.error("[createProject] Failed:", error);
  return { error: "Could not create the project. Please try again." };
}
```

If an operation fails, it must:
- Return an error.
- Throw.
- Stop the operation.

Do not log and continue as if the operation succeeded.

## Validation

- Validate all external input with Zod.
- Validate server action inputs.
- Validate route handler payloads.
- Do not trust client-side validation alone.
- Use `.min(1)` before `.uuid()` for required UUID fields.

## UI Rules

- Use existing shadcn/ui components where possible.
- Forms must show loading, success, and error states.
- Inputs must have labels and validation messages.
- Do not use empty string values in Radix `SelectItem`; use a sentinel like `__none__`.
- For UI changes, verify the page manually in the browser.

## Security Rules

- Never commit `.env` files or secrets.
- Never log tokens, passwords, session cookies, or service keys.
- Check authorization on the server before mutations.
- Admin bypasses must be explicit and easy to audit.
- Any permission change requires careful review.

## Database Conventions

- Table names use `snake_case`.
- Primary key: `id uuid default gen_random_uuid()`.
- Foreign keys: `{entity}_id`.
- Timestamps: `created_at`, `updated_at`.
- Prefer `deleted_at` for soft deletes.
- Use `jsonb` only when the shape is genuinely flexible.

## Git Rules

- Keep changes scoped to the request.
- Do not refactor unrelated code.
- Do not revert user changes unless explicitly asked.
- Summarize modified files before finishing.

## Before Finishing

Always report:
- What changed.
- What commands were run.
- Whether build/lint passed.
- What was not tested.
- Any risks or follow-up work.
