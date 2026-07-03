import Link from "next/link";
import { AuthForm } from "@/components/auth-form";

export default function RegisterPage() {
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-md space-y-4">
        <AuthForm mode="register" />
        <p className="text-center text-sm text-muted">
          Ya tenes cuenta?{" "}
          <Link className="font-semibold text-moss" href="/login">
            Ingresar
          </Link>
        </p>
      </div>
    </main>
  );
}
