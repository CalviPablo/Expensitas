import { AlertTriangle, Info, Siren } from "lucide-react";
import { Card } from "@/components/ui";
import type { ReviewPriority } from "@/lib/insights";

const ICON = {
  high: Siren,
  medium: AlertTriangle,
  low: Info,
};

const ICON_COLOR = {
  high: "text-rose",
  medium: "text-amber",
  low: "text-muted",
};

export function ReviewPriorities({ points }: { points: ReviewPriority[] }) {
  if (!points.length) return null;

  return (
    <section>
      <h2 className="mb-3 text-xl font-bold">Qué revisar primero</h2>
      <div className="space-y-3">
        {points.map((point, index) => {
          const Icon = ICON[point.severity];

          return (
            <Card key={`${point.title}-${index}`} className="flex gap-3">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-paper text-sm font-semibold text-muted">
                {index + 1}
              </span>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <Icon className={`h-4 w-4 ${ICON_COLOR[point.severity]}`} />
                  <h3 className="font-semibold">{point.title}</h3>
                </div>
                <p className="text-sm leading-6 text-muted">{point.explanation}</p>
                <p className="text-sm font-medium text-ink">→ {point.action}</p>
              </div>
            </Card>
          );
        })}
      </div>
    </section>
  );
}
