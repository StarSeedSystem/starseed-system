/**
 * Repeticiones y eventos de varios días del calendario (PRB0102).
 * Funciones puras: sin red, sin disco y sin React. Las fechas son locales (YYYY-MM-DD).
 */
import type { CalendarItem } from "@/contexts/calendar-context";

type Fechable = Pick<CalendarItem, "date" | "endDate" | "recurrence">;

const MS_DIA = 24 * 60 * 60 * 1000;

/** Número de día absoluto de una fecha YYYY-MM-DD (en UTC, para que no lo mueva el cambio de hora). */
export function numeroDia(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Math.round(Date.UTC(y, (m ?? 1) - 1, d ?? 1) / MS_DIA);
}

export function fechaDeNumero(n: number): string {
  return new Date(n * MS_DIA).toISOString().slice(0, 10);
}

export function sumarDias(iso: string, dias: number): string {
  return fechaDeNumero(numeroDia(iso) + dias);
}

/** Instante local de una fecha y hora. Lo de todo el día se ancla a las 09:00 para los avisos. */
export function instanteLocal(fecha: string, hora?: string, todoElDia?: boolean): number {
  const [y, m, d] = fecha.split("-").map(Number);
  const f = new Date(y, (m ?? 1) - 1, d ?? 1, 9, 0, 0, 0);
  if (!todoElDia && hora) {
    const [h, min] = hora.split(":").map(Number);
    f.setHours(h ?? 0, min ?? 0, 0, 0);
  }
  return f.getTime();
}

/** ¿Una repetición del evento EMPIEZA ese día? */
export function empiezaEn(item: Fechable, iso: string): boolean {
  if (item.date === iso) return true;
  const dif = numeroDia(iso) - numeroDia(item.date);
  if (dif < 0) return false;
  const [, mes, dia] = item.date.split("-");
  const [, mesB, diaB] = iso.split("-");
  switch (item.recurrence) {
    case "daily":
      return true;
    case "weekly":
      return dif % 7 === 0;
    case "monthly":
      return dia === diaB;
    case "yearly":
      return mes === mesB && dia === diaB;
    default:
      return false;
  }
}

/** Días extra que dura cada repetición (0 = un solo día). */
export function diasExtra(item: Fechable): number {
  if (!item.endDate) return 0;
  return Math.min(366, Math.max(0, numeroDia(item.endDate) - numeroDia(item.date)));
}

/** ¿El evento ocupa ese día? Cuenta repeticiones y eventos de varios días. */
export function ocurreEn(item: Fechable, iso: string): boolean {
  const extra = diasExtra(item);
  if (!item.recurrence || item.recurrence === "none") {
    return iso >= item.date && iso <= (extra > 0 ? item.endDate! : item.date);
  }
  for (let i = 0; i <= extra; i++) {
    if (empiezaEn(item, sumarDias(iso, -i))) return true;
  }
  return false;
}

/** Próximo día (desde `desde`, incluido) en que ocurre, o null si ya pasó. */
export function proximaFecha(item: Fechable, desde: string): string | null {
  if (item.date >= desde) return item.date;
  // Un año bisiesto más un margen cubre también «cada 29 de febrero».
  const tope = item.recurrence === "yearly" ? 366 * 8 + 1 : 366;
  for (let i = 0; i <= tope; i++) {
    const dia = sumarDias(desde, i);
    if (ocurreEn(item, dia)) return dia;
    if (!item.recurrence || item.recurrence === "none") return null;
  }
  return null;
}
