"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { ExpenseDocument } from "@/lib/types";

type CandidateRow = {
  label: string;
  candidate_type: string | null;
  kind: string;
  amount: number;
  confidence: number;
  page_number: number | null;
  nearby_text: string | null;
  source_text: string;
  rank_score: number;
  is_selected: boolean;
  rejection_reason: string | null;
};

export function DebugAccordion({
  document,
  candidates,
}: {
  document: ExpenseDocument;
  candidates: CandidateRow[];
}) {
  const [open, setOpen] = useState(false);

  const generalCandidates = candidates.filter((c) => c.candidate_type === "total_general_expenses");
  const found = generalCandidates.length;
  const discarded = generalCandidates.filter((c) => !c.is_selected).length;
  const selected = candidates.find((c) => c.is_selected);

  return (
    <div>
      <button
        onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between rounded-lg border border-line bg-paper px-4 py-3 text-sm font-medium text-muted hover:bg-line/30"
      >
        <span>Ver detalles técnicos del análisis</span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {open ? (
        <div className="mt-2 space-y-4">
          <Card>
            <h3 className="mb-3 font-semibold">Calidad de extracción</h3>
            <div className="grid gap-3 md:grid-cols-3">
              <div>
                <p className="text-xs text-muted">Items extraídos</p>
                <p className="text-xl font-bold">{document.analysis_extracted_item_count ?? "-"}</p>
              </div>
              <div>
                <p className="text-xs text-muted">Duplicados descartados</p>
                <p className="text-xl font-bold">
                  {document.analysis_discarded_duplicate_count ?? "-"}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted">Items aceptados</p>
                <p className="text-xl font-bold">{document.analysis_accepted_item_count ?? "-"}</p>
              </div>
            </div>
          </Card>

          <Card>
            <h3 className="mb-3 font-semibold">Candidatos de total general</h3>
            <div className="mb-4 flex flex-wrap gap-4 text-sm text-muted">
              <span>
                Encontrados: <strong>{found}</strong>
              </span>
              <span>
                Descartados: <strong>{discarded}</strong>
              </span>
              <span>
                Seleccionado:{" "}
                <strong>{selected ? formatMoney(selected.amount) : "ninguno"}</strong>
              </span>
            </div>
            {candidates.length ? (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-xs">
                  <thead className="bg-paper text-left">
                    <tr>
                      <th className="px-2 py-2">Sel.</th>
                      <th className="px-2 py-2">Tipo</th>
                      <th className="px-2 py-2 text-right">Pág.</th>
                      <th className="px-2 py-2 text-right">Monto</th>
                      <th className="px-2 py-2 text-right">Score</th>
                      <th className="px-2 py-2">Motivo descarte</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {candidates.map((c) => (
                      <tr
                        key={`${c.kind}-${c.amount}-${c.page_number ?? 0}-${c.source_text}`}
                      >
                        <td className="px-2 py-2">
                          <Badge tone={c.is_selected ? "good" : "neutral"}>
                            {c.is_selected ? "sí" : "no"}
                          </Badge>
                        </td>
                        <td className="px-2 py-2">
                          {c.label}
                          {c.rejection_reason?.includes("sección de detalle") ? (
                            <span className="ml-1 text-amber" title="Contexto de sección de detalle">
                              ⚠
                            </span>
                          ) : null}
                        </td>
                        <td className="px-2 py-2 text-right">{c.page_number ?? "-"}</td>
                        <td className="px-2 py-2 text-right">{formatMoney(c.amount)}</td>
                        <td className="px-2 py-2 text-right">{c.rank_score}</td>
                        <td className="max-w-64 px-2 py-2 text-muted">
                          {c.rejection_reason || "-"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <p className="text-sm text-muted">No se encontraron candidatos de total.</p>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
