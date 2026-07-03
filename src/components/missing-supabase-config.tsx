import { Header } from "@/components/header";
import { Card } from "@/components/ui";

export function MissingSupabaseConfig() {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <Card className="space-y-3 border-amber/30 bg-amber/10">
          <h1 className="text-2xl font-bold">Falta configurar Supabase</h1>
          <p className="leading-7 text-muted">
            Completa `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`
            en `.env`, reinicia el servidor y volve a intentar.
          </p>
          <pre className="overflow-x-auto rounded-md bg-white p-4 text-sm">
            {`NEXT_PUBLIC_SUPABASE_URL=https://tu-proyecto.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=tu_anon_key`}
          </pre>
        </Card>
      </main>
    </>
  );
}
