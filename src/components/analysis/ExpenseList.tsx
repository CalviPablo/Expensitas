"use client";

import { useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import { Badge } from "@/components/ui";
import { formatMoney } from "@/lib/format";
import { extractInvoiceRef } from "@/lib/text-utils";
import { buildShortDescription, humanizeCategoryName } from "@/lib/insights";
import type { ExpenseItem } from "@/lib/types";

function ExpenseRow({ item, period }: { item: ExpenseItem; period: string | null }) {
  const [expanded, setExpanded] = useState(false);
  const short = buildShortDescription(item.description, period);
  const showOriginal = short !== item.description;
  const invoiceRef = extractInvoiceRef(item.description);
  const badgeLabel = [
    humanizeCategoryName(item.category),
    item.is_extraordinary ? "Extraordinario" : null,
    invoiceRef,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="grid gap-2 px-4 py-3 md:grid-cols-[1fr_auto]">
      <div>
        <p className="font-medium">{short}</p>
        {expanded ? (
          <p className="mt-1 text-xs leading-5 text-muted">{item.description}</p>
        ) : null}
        <div className="mt-1.5 flex flex-wrap items-center gap-2">
          <Badge tone={item.is_extraordinary ? "warn" : "neutral"}>{badgeLabel}</Badge>
          {showOriginal ? (
            <button
              onClick={() => setExpanded(!expanded)}
              className="inline-flex items-center gap-1 text-xs text-moss hover:underline"
            >
              {expanded ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              {expanded ? "Ocultar" : "Ver texto original"}
            </button>
          ) : null}
        </div>
      </div>
      <p className="font-semibold md:text-right">{formatMoney(item.amount)}</p>
    </div>
  );
}

export function ExpenseList({ items, period }: { items: ExpenseItem[]; period: string | null }) {
  const topItems = [...items].sort((a, b) => b.amount - a.amount).slice(0, 10);

  if (!topItems.length) {
    return <p className="text-sm text-muted">No se detectaron gastos individuales.</p>;
  }

  return (
    <div className="divide-y divide-line rounded-lg border border-line bg-white">
      {topItems.map((item, index) => (
        <ExpenseRow key={`${item.description}-${index}`} item={item} period={period} />
      ))}
    </div>
  );
}
