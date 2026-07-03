# Expensitas

MVP para analizar liquidaciones de expensas de Argentina desde PDFs.

## Stack

- Next.js 15 App Router
- TypeScript
- TailwindCSS
- Supabase Auth, Postgres y Storage
- OpenAI API u OpenRouter
- Zod para validar JSON de IA

## Desarrollo local

```bash
npm install
cp .env.example .env.local
npm run dev
```

Configura Supabase aplicando las migraciones de `supabase/migrations/`. La migracion inicial crea el bucket privado `expense-documents` si no existe.

```bash
supabase db push
```

En Supabase Auth, configura:
- Site URL: `http://localhost:3000` en desarrollo, o la URL real de deploy.
- Redirect URL permitida: `http://localhost:3000/auth/callback`.
- En produccion, agrega tambien `https://tu-dominio.com/auth/callback`.

## Flujo

1. Usuario crea cuenta o inicia sesion.
2. Sube un PDF.
3. El backend guarda el PDF en Supabase Storage.
4. El backend extrae texto del PDF.
5. OpenAI devuelve JSON estricto.
6. Zod valida el JSON.
7. Supabase guarda documento, rubros, items, alertas y resumen.
8. Si falla la extraccion o validacion, el documento queda como `needs_review`.

## Docker

Ver `docs/docker.md`.

## Troubleshooting

Si Next falla en desarrollo con:

```text
ENOENT: no such file or directory, open '.next/routes-manifest.json'
```

significa que el cache de `.next` quedo incompleto, normalmente por cortar el servidor mientras compilaba o por correr varios procesos `next dev/build` sobre el mismo workspace.

Detene el servidor y reinicialo con:

```bash
npm run dev:clean
```

Si el upload devuelve `permission denied for table expense_documents`, aplica las migraciones pendientes o ejecuta el SQL de `supabase/migrations/202606060001_grant_app_table_privileges.sql` en Supabase SQL Editor.

Si estas en free tier o sin creditos de OpenAI API, podes probar el flujo completo sin llamar a OpenAI:

```env
AI_PROVIDER=mock
```

Luego reinicia el servidor. El resultado sera heuristico y solo sirve para desarrollo.

Para usar OpenRouter en lugar de OpenAI:

```env
AI_PROVIDER=openrouter
OPENROUTER_API_KEY=tu_openrouter_key
OPENROUTER_MODEL=qwen/qwen3-4b:free
OPENROUTER_SITE_URL=http://localhost:3000
OPENROUTER_APP_NAME=Expensitas
AI_ANALYSIS_TIMEOUT_MS=45000
AI_ANALYSIS_MAX_INPUT_CHARS=24000
AI_FALLBACK_TO_MOCK=true
```

OpenRouter tambien acepta modelos gratuitos o baratos segun disponibilidad. Si usas uno gratuito, elegilo desde el catalogo de OpenRouter y pegalo en `OPENROUTER_MODEL`.

Si `openrouter/free` devuelve `504 Provider returned error`, evita el router gratuito automatico y usa un modelo concreto. Para pruebas gratis, por ejemplo:

```env
OPENROUTER_MODEL=qwen/qwen3-4b:free
```

Para mejor estabilidad, usa un modelo pago/barato como:

```env
OPENROUTER_MODEL=openai/gpt-4o-mini
```

Si `AI_PROVIDER` no esta definido pero `OPENROUTER_API_KEY` existe, la app usa OpenRouter automaticamente.

## Project rules

Development rules live in `AGENTS.md`. Follow the tiered checks before finishing changes.
