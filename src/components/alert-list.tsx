import { AlertTriangle, Info, Siren } from "lucide-react";
import { Badge, Card } from "@/components/ui";
import type { ExpenseAlert } from "@/lib/types";

const iconBySeverity = {
  low: Info,
  medium: AlertTriangle,
  high: Siren,
};

const toneBySeverity = {
  low: "neutral",
  medium: "warn",
  high: "bad",
} as const;

export function AlertList({ alerts }: { alerts: ExpenseAlert[] }) {
  if (!alerts.length) {
    return (
      <Card>
        <p className="text-sm text-muted">No se detectaron alertas relevantes en este analisis.</p>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {alerts.map((alert, index) => {
        const Icon = iconBySeverity[alert.severity];
        return (
          <Card key={`${alert.title}-${index}`} className="flex gap-3">
            <Icon className="mt-1 h-5 w-5 shrink-0 text-moss" />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-semibold">{alert.title}</h3>
                <Badge tone={toneBySeverity[alert.severity]}>{alert.severity}</Badge>
              </div>
              <p className="text-sm leading-6 text-muted">{alert.explanation}</p>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
