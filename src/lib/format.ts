export function formatMoney(value: number | null | undefined) {
  if (value === null || value === undefined) {
    return "Sin detectar";
  }

  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPeriod(period: string | null | undefined) {
  if (!period) {
    return "Período no detectado";
  }

  const [year, month] = period.split("-");
  return `${month}/${year}`;
}

const MONTH_NAMES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];

export function formatPeriodLong(period: string | null | undefined) {
  if (!period) {
    return "este período";
  }

  const [year, month] = period.split("-");
  const monthName = MONTH_NAMES[Number(month) - 1];
  return monthName ? `${monthName} ${year}` : formatPeriod(period);
}

export function percentageChange(current: number, previous: number) {
  if (!previous) {
    return null;
  }

  return ((current - previous) / previous) * 100;
}
