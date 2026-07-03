"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Mail, LockKeyhole } from "lucide-react";
import { createSupabaseBrowserClient } from "@/lib/supabase/browser";
import { Button, Card, Input } from "@/components/ui";

export function AuthForm({
  mode,
  initialError = null,
}: {
  mode: "login" | "register";
  initialError?: string | null;
}) {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setSuccess(null);

    let result;

    try {
      const supabase = createSupabaseBrowserClient();
      result =
        mode === "login"
          ? await supabase.auth.signInWithPassword({ email, password })
          : await supabase.auth.signUp({
              email,
              password,
              options: { emailRedirectTo: `${location.origin}/auth/callback` },
            });
    } catch (authError) {
      console.error("[AuthForm] Authentication request failed:", authError);
      setLoading(false);
      setError("No se pudo conectar con Supabase. Revisa la configuracion e intenta nuevamente.");
      return;
    }

    setLoading(false);

    if (result.error) {
      setError(result.error.message);
      return;
    }

    if (mode === "register" && !result.data.session) {
      setSuccess("Cuenta creada. Revisa tu email y confirma el acceso para iniciar sesion.");
      return;
    }

    router.push("/");
    router.refresh();
  }

  return (
    <Card className="w-full max-w-md">
      <form onSubmit={onSubmit} className="space-y-4">
        <div>
          <h1 className="text-2xl font-bold">
            {mode === "login" ? "Ingresar" : "Crear cuenta"}
          </h1>
          <p className="mt-1 text-sm text-muted">
            {mode === "login"
              ? "Accede a tus analisis guardados."
              : "Empeza a revisar expensas con un PDF."}
          </p>
        </div>
        <label className="block space-y-1">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <Mail size={16} />
            Email
          </span>
          <Input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="tu@email.com"
          />
        </label>
        <label className="block space-y-1">
          <span className="flex items-center gap-2 text-sm font-semibold">
            <LockKeyhole size={16} />
            Password
          </span>
          <Input
            type="password"
            required
            minLength={6}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Minimo 6 caracteres"
          />
        </label>
        {success ? (
          <p className="rounded-md bg-teal/10 p-3 text-sm text-teal">{success}</p>
        ) : null}
        {error ? <p className="rounded-md bg-rose/10 p-3 text-sm text-rose">{error}</p> : null}
        <Button className="w-full" disabled={loading}>
          {loading ? "Procesando..." : mode === "login" ? "Ingresar" : "Crear cuenta"}
        </Button>
      </form>
    </Card>
  );
}
