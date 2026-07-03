import { redirect } from "next/navigation";
import { Header } from "@/components/header";
import { UploadForm } from "@/components/upload-form";
import { Disclaimer } from "@/components/disclaimer";
import { MissingSupabaseConfig } from "@/components/missing-supabase-config";
import { hasSupabaseConfig } from "@/lib/env";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function UploadPage() {
  if (!hasSupabaseConfig()) {
    return <MissingSupabaseConfig />;
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <>
      <Header />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
        <div>
          <h1 className="text-3xl font-bold">Subir expensas</h1>
          <p className="mt-2 text-muted">
            El MVP procesa un PDF por vez. Si el formato falla, guarda el texto crudo
            para revision y correccion manual posterior.
          </p>
        </div>
        <UploadForm />
        <Disclaimer />
      </main>
    </>
  );
}
