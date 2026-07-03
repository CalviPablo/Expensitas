import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

const callbackErrors: Record<string, string> = {
  missing_code: "El link de confirmacion no incluyo un codigo valido.",
  auth_callback: "No se pudo confirmar la sesion. Volve a iniciar sesion.",
  supabase_config: "Falta configurar Supabase en las variables de entorno.",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const params = await searchParams;
  const initialError = params.error ? callbackErrors[params.error] : null;

  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <AuthForm mode="login" initialError={initialError} />
        <p className="text-center text-sm text-muted">
          No tenes cuenta?{" "}
          <Link className="font-semibold text-moss" href="/register">
            Crear cuenta
          </Link>
        </p>
      </div>
    </main>
  );
}
