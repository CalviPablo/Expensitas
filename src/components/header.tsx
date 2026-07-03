import Link from "next/link";
import { LogOut, Upload } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { hasSupabaseConfig } from "@/lib/env";

export async function Header() {
  if (!hasSupabaseConfig()) {
    return (
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
          <Link href="/" className="text-lg font-bold tracking-normal text-ink">
            Expensitas
          </Link>
          <nav className="flex items-center gap-2 text-sm">
            <Link className="rounded-md px-3 py-2 font-semibold hover:bg-paper" href="/login">
              Ingresar
            </Link>
            <Link className="rounded-md bg-moss px-3 py-2 font-semibold text-white" href="/register">
              Crear cuenta
            </Link>
          </nav>
        </div>
      </header>
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  return (
    <header className="border-b border-line bg-white">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-4">
        <Link href="/" className="text-lg font-bold tracking-normal text-ink">
          Expensitas
        </Link>
        <nav className="flex items-center gap-2 text-sm">
          {user ? (
            <>
              <Link
                href="/upload"
                className="inline-flex h-10 items-center gap-2 rounded-md bg-moss px-3 font-semibold text-white hover:bg-teal"
              >
                <Upload size={16} />
                Subir PDF
              </Link>
              <form action="/auth/sign-out" method="post">
                <button className="inline-flex h-10 items-center gap-2 rounded-md border border-line px-3 font-semibold hover:bg-paper">
                  <LogOut size={16} />
                  Salir
                </button>
              </form>
            </>
          ) : (
            <>
              <Link className="rounded-md px-3 py-2 font-semibold hover:bg-paper" href="/login">
                Ingresar
              </Link>
              <Link className="rounded-md bg-moss px-3 py-2 font-semibold text-white" href="/register">
                Crear cuenta
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
