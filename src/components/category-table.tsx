import { Badge } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { ExpenseCategory } from "@/lib/types";

type Comparison = Record<string, { previous: number; change: number | null }>;

export function CategoryTable({
  categories,
  comparison = {},
}: {
  categories: ExpenseCategory[];
  comparison?: Comparison;
}) {
  if (!categories.length) {
    return <p className="text-sm text-muted">No se detectaron categorias con confianza suficiente.</p>;
  }

  return (
    <div className="overflow-hidden rounded-lg border border-line">
      <table className="w-full border-collapse text-sm">
        <thead className="bg-paper text-left">
          <tr>
            <th className="px-4 py-3 font-semibold">Rubro</th>
            <th className="px-4 py-3 text-right font-semibold">Monto</th>
            <th className="px-4 py-3 text-right font-semibold">Confianza</th>
            <th className="px-4 py-3 text-right font-semibold">Vs anterior</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line bg-white">
          {categories.map((category) => {
            const match = comparison[category.name.toLowerCase()];
            return (
              <tr key={category.name}>
                <td className="px-4 py-3 font-medium capitalize">{category.name}</td>
                <td className="px-4 py-3 text-right">{formatMoney(category.amount)}</td>
                <td className="px-4 py-3 text-right">
                  <Badge tone={category.confidence >= 0.75 ? "good" : "warn"}>
                    {Math.round(category.confidence * 100)}%
                  </Badge>
                </td>
                <td className="px-4 py-3 text-right">
                  {match?.change === null || match === undefined ? (
                    <span className="text-muted">-</span>
                  ) : (
                    <Badge tone={match.change > 25 ? "bad" : match.change > 10 ? "warn" : "good"}>
                      {match.change > 0 ? "+" : ""}
                      {match.change.toFixed(0)}%
                    </Badge>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
