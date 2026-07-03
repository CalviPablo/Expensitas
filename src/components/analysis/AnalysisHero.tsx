import { Badge } from "@/components/ui";
import { formatPeriodLong } from "@/lib/format";
import { getAnalysisStatus, ANALYSIS_STATUS_CONFIG } from "@/lib/analysis-status";
import type { ExpenseDocument } from "@/lib/types";

export function AnalysisHero({ document }: { document: ExpenseDocument }) {
  const status = getAnalysisStatus(document);
  const config = ANALYSIS_STATUS_CONFIG[status];
  const periodLabel = document.period ? formatPeriodLong(document.period) : null;
  const periodDisplay = periodLabel ? periodLabel.charAt(0).toUpperCase() + periodLabel.slice(1) : null;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <Badge tone={config.tone}>{config.badge}</Badge>
        {periodDisplay ? (
          <span className="text-sm text-muted">· {periodDisplay}</span>
        ) : null}
      </div>
      <h1 className="mt-2 text-3xl font-bold">{config.heroTitle}</h1>
      {document.building_name ? (
        <p className="mt-1 text-sm font-medium text-muted">{document.building_name}</p>
      ) : null}
      <p className="mt-3 max-w-2xl leading-7 text-muted">{config.heroDescription(document)}</p>
    </div>
  );
}
