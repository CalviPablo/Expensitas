"use client";

import { useState } from "react";
import { Button, Card } from "@/components/ui";
import { buildAdminMessage } from "@/lib/insights";
import type { ExpenseDocument } from "@/lib/types";

export function AdminMessageCard({
  document,
  questions,
}: {
  document: ExpenseDocument;
  questions: string[];
}) {
  const [copied, setCopied] = useState(false);

  if (!questions.length) return null;

  const message = buildAdminMessage(document, questions);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(message);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">Mensaje listo para copiar</h2>
      <Card>
        <p className="mb-3 text-sm text-muted">
          Un texto corto y formal para enviar por WhatsApp o email a la administración.
        </p>
        <pre className="whitespace-pre-wrap rounded-lg bg-paper p-4 text-xs leading-5 text-muted">
          {message}
        </pre>
        <Button className="mt-3 w-full" variant="secondary" onClick={handleCopy}>
          {copied ? "¡Copiado!" : "Copiar mensaje"}
        </Button>
      </Card>
    </section>
  );
}
