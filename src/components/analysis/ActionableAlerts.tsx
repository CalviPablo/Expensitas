import { AlertTriangle, Info, Siren } from "lucide-react";
import { Card } from "@/components/ui";
import type { ExpenseAlert } from "@/lib/types";

const HUMAN_OVERRIDES: Record<string, { title: string; explanation: string }> = {
  "Total general no detectado": {
    title: "Total general poco claro",
    explanation:
      "El PDF no permitió identificar con confianza el total general de gastos del período. Conviene pedirle a la administración que indique el total final.",
  },
  "Total general no confiable": {
    title: "Total general poco claro",
    explanation:
      "El PDF no permitió identificar con confianza el total general de gastos del período. Conviene pedir a la administración que indique el total final del período.",
  },
  "Total mencionado sin estructura confiable": {
    title: "Se menciona un total, pero no se pudo confirmar",
    explanation:
      "El resumen del período hace referencia a un total general, pero no encontramos un monto confiable asociado a esa mención. Conviene pedir a la administración que confirme el total final del período.",
  },
  "Total detectado incompatible": {
    title: "El total del PDF no coincide con los gastos identificados",
    explanation:
      "Encontramos un monto que parecía ser el total general, pero no coincide con la suma de los rubros identificados. Es más seguro guiarse por los gastos clasificados que se muestran abajo y confirmar el total con la administración.",
  },
  "Candidato de total descartado": {
    title: "No se pudo confirmar el total general",
    explanation:
      "Detectamos un monto que podría ser el total general del período, pero no nos dio la confianza suficiente para usarlo. Por eso se muestran solo los gastos que sí pudimos identificar con claridad.",
  },
  "Posible error en extraccion del total": {
    title: "El total detectado podría no ser el correcto",
    explanation:
      "El monto que identificamos como total general difiere bastante de la suma de los gastos clasificados. Puede tratarse de otro tipo de total (de tu unidad, de un cupón de pago, etc.). Conviene confirmarlo con la liquidación original.",
  },
  "Diferencia menor de extraccion": {
    title: "Pequeña diferencia al sumar un rubro",
    explanation:
      "Encontramos una diferencia menor entre el monto de un rubro y la suma de sus gastos individuales. Es habitual por redondeos o por cómo el PDF agrupa la información, y normalmente no es relevante.",
  },
  "El analisis no explica todo el total informado": {
    title: "Quedan gastos del período sin identificar",
    explanation:
      "Los rubros que pudimos identificar no llegan a cubrir el total general informado. Es probable que el PDF incluya otros conceptos que no logramos clasificar con confianza, así que conviene pedir el detalle completo.",
  },
  "Analisis parcial / baja confianza": {
    title: "Análisis incompleto para un PDF extenso",
    explanation:
      "Este PDF es largo y tiene muchos montos, pero solo pudimos clasificar una parte con confianza suficiente. El resultado sirve como punto de partida, aunque conviene revisar el detalle original para tener el panorama completo.",
  },
};

// Varias alertas distintas en la base de datos terminan describiendo el mismo
// problema ("no pudimos confirmar el total general"). Mostrarlas todas se siente
// repetitivo, así que para esta familia conservamos solo la más relevante.
const TOTAL_ALERT_TITLES = new Set([
  "Total general no detectado",
  "Total general no confiable",
  "Total mencionado sin estructura confiable",
  "Total detectado incompatible",
  "Candidato de total descartado",
  "Posible error en extraccion del total",
]);

const SEVERITY_RANK: Record<ExpenseAlert["severity"], number> = { high: 0, medium: 1, low: 2 };

function dedupeAlerts(alerts: ExpenseAlert[]): ExpenseAlert[] {
  const totalAlerts = alerts.filter((alert) => TOTAL_ALERT_TITLES.has(alert.title));
  if (totalAlerts.length <= 1) return alerts;

  const [keptTotalAlert] = [...totalAlerts].sort(
    (a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity],
  );
  const otherAlerts = alerts.filter((alert) => !TOTAL_ALERT_TITLES.has(alert.title));

  return [keptTotalAlert, ...otherAlerts];
}

const ICON = {
  low: Info,
  medium: AlertTriangle,
  high: Siren,
};

const BORDER = {
  low: "",
  medium: "border-amber/30 bg-amber/5",
  high: "border-rose/30 bg-rose/5",
};

const ICON_COLOR = {
  low: "text-muted",
  medium: "text-amber",
  high: "text-rose",
};

export function ActionableAlerts({ alerts }: { alerts: ExpenseAlert[] }) {
  const deduped = dedupeAlerts(alerts);
  if (!deduped.length) return null;

  return (
    <div className="space-y-3">
      {deduped.map((alert, index) => {
        const override = HUMAN_OVERRIDES[alert.title];
        const title = override?.title ?? alert.title;
        const explanation = override?.explanation ?? alert.explanation;
        const Icon = ICON[alert.severity];

        return (
          <Card key={`${alert.title}-${index}`} className={`flex gap-3 ${BORDER[alert.severity]}`}>
            <Icon className={`mt-1 h-5 w-5 shrink-0 ${ICON_COLOR[alert.severity]}`} />
            <div className="space-y-1">
              <h3 className="font-semibold">{title}</h3>
              <p className="text-sm leading-6 text-muted">{explanation}</p>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
