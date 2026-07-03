import Link from "next/link";
import { FileText, Upload } from "lucide-react";
import { Header } from "@/components/header";
import { Button, Card, Badge } from "@/components/ui";
import { Disclaimer } from "@/components/disclaimer";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/env";
import { formatMoney, formatPeriod } from "@/lib/format";
import type { ExpenseDocument } from "@/lib/types";

export default async function HomePage() {
  if (!hasSupabaseConfig()) {
    return <PublicHome setupMissing />;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return <PublicHome />;
  }

  const { data: documents } = await supabase
    .from("expense_documents")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .returns<ExpenseDocument[]>();

  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-8">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold">Tus analisis</h1>
            <p className="mt-1 text-muted">Historial de PDFs cargados y estado del procesamiento.</p>
          </div>
          <Link href="/upload">
            <Button>
              <Upload size={18} />
              Subir PDF
            </Button>
          </Link>
        </div>
        <Disclaimer />
        {documents?.length ? (
          <div className="grid gap-4">
            {documents.map((document) => (
              <Link key={document.id} href={`/documents/${document.id}`}>
                <Card className="grid gap-3 transition hover:border-moss md:grid-cols-[1fr_auto] md:items-center">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-semibold">
                        {document.building_name || document.original_filename}
                      </h2>
                      <Badge tone={document.status === "analyzed" ? "good" : "warn"}>
                        {document.status}
                      </Badge>
                    </div>
                    <p className="mt-1 text-sm text-muted">
                      {formatPeriod(document.period)} {document.unit ? `- Unidad ${document.unit}` : ""}
                    </p>
                  </div>
                  <p className="text-lg font-bold">
                    {document.total_amount_is_comparable
                      ? formatMoney(document.total_general_expenses_amount)
                      : document.detected_category_total !== null
                        ? `Gastos identificados: ${formatMoney(document.detected_category_total)}`
                        : "Total no confiable"}
                  </p>
                </Card>
              </Link>
            ))}
          </div>
        ) : (
          <Card className="grid min-h-60 place-items-center text-center">
            <div className="space-y-3">
              <FileText className="mx-auto h-10 w-10 text-moss" />
              <h2 className="text-xl font-semibold">Todavia no subiste PDFs</h2>
              <p className="text-sm text-muted">Empeza con una liquidacion mensual.</p>
              <Link href="/upload">
                <Button>Subir primer PDF</Button>
              </Link>
            </div>
          </Card>
        )}
      </main>
    </>
  );
}

function PublicHome({ setupMissing = false }: { setupMissing?: boolean }) {
  return (
    <>
      <Header />
      <main className="mx-auto max-w-6xl px-4 py-12">
        <section className="grid gap-8 md:grid-cols-[1.1fr_0.9fr] md:items-center">
          <div className="space-y-6">
            <Badge tone="good">MVP para propietarios e inquilinos</Badge>
            <div className="space-y-4">
              <h1 className="max-w-3xl text-4xl font-bold tracking-normal md:text-6xl">
                Entende tus expensas en 60 segundos.
              </h1>
              <p className="max-w-2xl text-lg leading-8 text-muted">
                Subi una liquidacion en PDF, extraemos el texto, pedimos un JSON
                estructurado a IA y te mostramos montos, rubros, alertas y preguntas
                utiles para la administracion.
              </p>
            </div>
            <div className="flex flex-wrap gap-3">
              <Link href="/register">
                <Button>
                  <Upload size={18} />
                  Probar con un PDF
                </Button>
              </Link>
              <Link href="/login">
                <Button variant="secondary">Ingresar</Button>
              </Link>
            </div>
            {setupMissing ? (
              <Card className="border-amber/30 bg-amber/10">
                <p className="font-semibold">Falta configurar Supabase</p>
                <p className="mt-2 text-sm leading-6 text-muted">
                  Completa `NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`
                  en `.env.local`, ejecuta `supabase/schema.sql` y reinicia el servidor.
                </p>
              </Card>
            ) : null}
            <Disclaimer />
          </div>
          <Card className="space-y-4">
            <div className="flex items-center gap-3">
              <FileText className="h-9 w-9 text-moss" />
              <div>
                <p className="font-semibold">Flujo del MVP</p>
                <p className="text-sm text-muted">Simple, auditable y preparado para mejorar.</p>
              </div>
            </div>
            <ol className="space-y-3 text-sm text-muted">
              <li>1. Guardado del PDF original en Supabase Storage.</li>
              <li>2. Extraccion server-side del texto del PDF.</li>
              <li>3. Analisis con OpenAI en JSON estricto.</li>
              <li>4. Validacion con Zod antes de guardar resultados.</li>
              <li>5. Fallback a revision manual si falla la estructura.</li>
            </ol>
          </Card>
        </section>
      </main>
    </>
  );
}
