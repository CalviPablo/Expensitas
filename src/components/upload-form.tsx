"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileUp, Loader2 } from "lucide-react";
import { Button, Card } from "@/components/ui";
import { MAX_UPLOAD_BYTES } from "@/lib/validations/upload-document";

export function UploadForm() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) return;

    if (file.size > MAX_UPLOAD_BYTES) {
      setError("El PDF no puede superar 10 MB.");
      return;
    }

    setLoading(true);
    setError(null);
    setStatus("Subiendo y extrayendo texto...");

    const formData = new FormData();
    formData.append("file", file);

    let uploadResponse: Response;

    try {
      uploadResponse = await fetch("/api/documents/upload", {
        method: "POST",
        body: formData,
      });
    } catch (fetchError) {
      console.error("[UploadForm] Upload request failed:", fetchError);
      setLoading(false);
      setError("No se pudo conectar con el servidor para subir el PDF.");
      setStatus(null);
      return;
    }

    const uploadBody = await readJsonResponse(uploadResponse);
    if (!uploadResponse.ok) {
      setLoading(false);
      setError(uploadBody.error || "No se pudo subir el PDF.");
      setStatus(null);
      return;
    }

    if (!uploadBody.id) {
      setLoading(false);
      setError("El servidor no devolvio el documento creado.");
      setStatus(null);
      return;
    }

    setStatus("Analizando con IA...");

    let analyzeResponse: Response;

    try {
      analyzeResponse = await fetch(`/api/documents/${uploadBody.id}/analyze`, {
        method: "POST",
      });
    } catch (fetchError) {
      console.error("[UploadForm] Analyze request failed:", fetchError);
      setLoading(false);
      setError("No se pudo conectar con el servidor para analizar el PDF.");
      router.push(`/documents/${uploadBody.id}`);
      return;
    }

    const analyzeBody = await readJsonResponse(analyzeResponse);
    setLoading(false);

    if (!analyzeResponse.ok) {
      setError(analyzeBody.error || "No se pudo analizar el PDF.");
      router.push(`/documents/${uploadBody.id}`);
      return;
    }

    router.push(`/documents/${uploadBody.id}`);
    router.refresh();
  }

  return (
    <Card>
      <form onSubmit={onSubmit} className="space-y-5">
        <label className="flex min-h-56 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-line bg-paper/70 px-6 text-center transition hover:border-moss">
          <FileUp className="mb-4 h-10 w-10 text-moss" />
          <span className="text-base font-semibold">
            {file ? file.name : "Selecciona una liquidacion en PDF"}
          </span>
          <span className="mt-2 text-sm text-muted">
            Se extrae texto del PDF y se guarda el original en Supabase Storage. Maximo 10 MB.
          </span>
          <input
            className="sr-only"
            type="file"
            accept="application/pdf"
            onChange={(event) => setFile(event.target.files?.[0] || null)}
          />
        </label>
        {status ? (
          <p className="flex items-center gap-2 rounded-md bg-teal/10 p-3 text-sm text-teal">
            <Loader2 className="h-4 w-4 animate-spin" />
            {status}
          </p>
        ) : null}
        {error ? <p className="rounded-md bg-rose/10 p-3 text-sm text-rose">{error}</p> : null}
        <Button disabled={!file || loading} className="w-full">
          {loading ? "Procesando..." : "Analizar expensas"}
        </Button>
      </form>
    </Card>
  );
}

async function readJsonResponse(response: Response): Promise<{ error?: string; id?: string }> {
  try {
    return (await response.json()) as { error?: string; id?: string };
  } catch (error) {
    console.error("[UploadForm] Failed to parse API response:", {
      status: response.status,
      message: error instanceof Error ? error.message : "Unknown parse error",
    });

    return { error: "El servidor devolvio una respuesta invalida." };
  }
}
