"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui";

export function RetryAnalysisButton({ documentId }: { documentId: string }) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function retryAnalysis() {
    setLoading(true);

    const response = await fetch(`/api/documents/${documentId}/analyze`, {
      method: "POST",
    });

    setLoading(false);

    if (!response.ok) {
      router.refresh();
      return;
    }

    router.refresh();
  }

  return (
    <div className="mt-4 space-y-2">
      <Button type="button" onClick={retryAnalysis} disabled={loading} variant="secondary">
        <RefreshCw className={loading ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
        {loading ? "Reintentando..." : "Reintentar análisis"}
      </Button>
    </div>
  );
}
