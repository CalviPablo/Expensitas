import { ShieldAlert } from "lucide-react";
import { DISCLAIMER } from "@/lib/constants";

export function Disclaimer() {
  return (
    <div className="flex gap-3 rounded-lg border border-amber/30 bg-amber/10 p-4 text-sm text-ink">
      <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-amber" />
      <p>{DISCLAIMER}</p>
    </div>
  );
}
