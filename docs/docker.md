# Docker

This setup is intended for the Expensitas Next.js MVP.

## Required Next.js setting

The production image expects the app to build with Next.js standalone output:

```js
// next.config.ts or next.config.js
const nextConfig = {
  output: "standalone",
};

export default nextConfig;
```

## Run the app

Create the runtime environment file:

```bash
cp .env.docker.example .env.docker
```

Fill in the Supabase and OpenAI values, then run:

```bash
docker compose up --build
```

The app will be available at:

```text
http://localhost:3000
```

## Optional local Postgres

If you want a local Postgres container for development:

```bash
docker compose --profile local-db up --build
```

For a Supabase-based MVP, prefer managed Supabase or the Supabase CLI for local Auth, Storage, RLS, and migrations. This Compose file only includes a plain Postgres service because Supabase's full local stack is generated and managed by the Supabase CLI.

## Production notes

- Do not bake `.env.docker` into the image.
- Keep `SUPABASE_SERVICE_ROLE_KEY` server-side only.
- Run migrations before deploying a new image.
- The Docker image assumes `npm run build`, `pnpm build`, or `yarn build` exists.
