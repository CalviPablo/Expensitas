import { Badge } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import type { ExpenseItem } from "@/lib/types";

export function ItemList({ items }: { items: ExpenseItem[] }) {
  const topItems = [...items].sort((a, b) => b.amount - a.amount).slice(0, 8);

  if (!topItems.length) {
    return <p className="text-sm text-muted">No se detectaron items individuales.</p>;
  }

  return (
    <div className="divide-y divide-line rounded-lg border border-line bg-white">
      {topItems.map((item, index) => (
        <div key={`${item.description}-${index}`} className="grid gap-2 px-4 py-3 md:grid-cols-[1fr_auto]">
          <div>
            <p className="font-medium">{item.description}</p>
            <div className="mt-1 flex flex-wrap gap-2">
              <Badge>{item.category}</Badge>
              {item.is_extraordinary ? <Badge tone="warn">Extraordinaria</Badge> : null}
            </div>
          </div>
          <p className="font-semibold md:text-right">{formatMoney(item.amount)}</p>
        </div>
      ))}
    </div>
  );
}
