import { Badge, Card } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { humanizeCategoryName } from "@/lib/insights";
import type { ExpenseCategory } from "@/lib/types";

type Comparison = Record<string, { previous: number; change: number | null }>;

function confidenceLabel(confidence: number): { label: string; tone: "good" | "warn" | "bad" } {
  if (confidence >= 0.8) return { label: "alta", tone: "good" };
  if (confidence >= 0.6) return { label: "media", tone: "warn" };
  return { label: "baja", tone: "bad" };
}

export function RubricGrid({
  categories,
  identifiedTotal,
  comparison = {},
}: {
  categories: ExpenseCategory[];
  identifiedTotal: number | null;
  comparison?: Comparison;
}) {
  if (!categories.length) {
    return (
      <p className="text-sm text-muted">No se detectaron rubros con confianza suficiente.</p>
    );
  }

  const sorted = [...categories].sort((a, b) => b.amount - a.amount);

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {sorted.map((category) => {
        const pct =
          identifiedTotal && identifiedTotal > 0
            ? Math.round((category.amount / identifiedTotal) * 100)
            : null;
        const comp = comparison[category.name.toLowerCase()];
        const confidence = confidenceLabel(category.confidence);

        return (
          <Card key={category.name} className="flex flex-col gap-3">
            <div className="flex items-start justify-between gap-2">
              <p className="font-semibold">{humanizeCategoryName(category.name)}</p>
              {comp && comp.change !== null ? (
                <Badge tone={comp.change > 25 ? "bad" : comp.change > 10 ? "warn" : "good"}>
                  {comp.change > 0 ? "+" : ""}
                  {comp.change.toFixed(0)}%
                </Badge>
              ) : null}
            </div>

            <p className="text-2xl font-bold">{formatMoney(category.amount)}</p>

            {pct !== null ? (
              <div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-line">
                  <div
                    className="h-full rounded-full bg-moss"
                    style={{ width: `${Math.min(pct, 100)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-xs text-muted">{pct}% del total identificado</p>
              </div>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={confidence.tone}>
                Confianza {confidence.label}
                {category.confidence < 0.8 ? " · Revisar" : ""}
              </Badge>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
