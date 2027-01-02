/**
 * Avisos del calendario: cuáles tocan ahora, cuáles ya sonaron y cuáles se aplazaron (PRB0102).
 * La decisión es pura; lo que ya sonó se recuerda en este aparato para que recargar la página
 * (o tener dos pestañas) no haga sonar otra vez el mismo aviso.
 */
import type { CalendarItem, EventReminder } from "@/contexts/calendar-context";
import { empiezaEn, instanteLocal, sumarDias } from "./recurrencia";

export const CLAVE_AVISOS = "starseed.calendario.avisos.v1";
const TOLERANCIA_MS = 5 * 60 * 1000;
const OLVIDO_MS = 45 * 24 * 60 * 60 * 1000;

export interface EstadoAvisos {
  /** clave del aviso → cuándo sonó (ms). */
  sonados: Record<string, number>;
  /** clave del aviso → cuándo debe volver a sonar (ms). */
  aplazados: Record<string, number>;
}

export interface AvisoPendiente {
  item: CalendarItem;
  aviso: EventReminder;
  /** Día de la repetición a la que pertenece. */
  fecha: string;
  clave: string;
}

/** La fecha y la hora entran en la clave: si el evento se mueve, el aviso vuelve a armarse. */
export function claveAviso(item: CalendarItem, avisoId: string, fecha: string): string {
  return `${item.id}::${avisoId}::${fecha}T${item.allDay ? "dia" : item.time ?? "dia"}`;
}

function hoyLocal(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Avisos que deben sonar en `ahora`. */
export function avisosPendientes(items: CalendarItem[], ahora: number, estado: EstadoAvisos): AvisoPendiente[] {
  const hoy = hoyLocal(ahora);
  const salida: AvisoPendiente[] = [];
  for (const item of items) {
    for (const aviso of item.reminders ?? []) {
      const antelacion = Math.max(0, aviso.leadMinutes) * 60_000;
      const diasVista = Math.ceil(antelacion / 86_400_000) + 1;
      const repite = !!item.recurrence && item.recurrence !== "none";
      const fechas = repite
        ? Array.from({ length: diasVista + 2 }, (_, i) => sumarDias(hoy, i - 1)).filter((f) => empiezaEn(item, f))
        : [item.date];
      for (const fecha of fechas) {
        const clave = claveAviso(item, aviso.id, fecha);
        const aplazado = estado.aplazados[clave];
        if (aplazado !== undefined) {
          if (ahora >= aplazado) salida.push({ item, aviso, fecha, clave });
          continue;
        }
        if (estado.sonados[clave] !== undefined) continue;
        const evento = instanteLocal(fecha, item.time, item.allDay);
        if (ahora >= evento - antelacion && ahora <= evento + TOLERANCIA_MS) salida.push({ item, aviso, fecha, clave });
      }
    }
  }
  return salida;
}

export function marcarSonado(e: EstadoAvisos, clave: string, ahora: number): EstadoAvisos {
  const aplazados = { ...e.aplazados };
  delete aplazados[clave];
  return { sonados: { ...e.sonados, [clave]: ahora }, aplazados };
}

export function aplazar(e: EstadoAvisos, clave: string, hasta: number): EstadoAvisos {
  return { sonados: e.sonados, aplazados: { ...e.aplazados, [clave]: hasta } };
}

function limpiar(v: unknown, ahora: number): Record<string, number> {
  if (!v || typeof v !== "object") return {};
  return Object.fromEntries(
    Object.entries(v as Record<string, unknown>).filter(
      (p): p is [string, number] => typeof p[1] === "number" && ahora - p[1] < OLVIDO_MS,
    ),
  );
}

export function leerEstadoAvisos(ahora = Date.now()): EstadoAvisos {
  try {
    const v = JSON.parse(window.localStorage.getItem(CLAVE_AVISOS) ?? "{}") as Partial<EstadoAvisos>;
    return { sonados: limpiar(v.sonados, ahora), aplazados: limpiar(v.aplazados, ahora) };
  } catch {
    return { sonados: {}, aplazados: {} };
  }
}

export function guardarEstadoAvisos(e: EstadoAvisos): void {
  try {
    window.localStorage.setItem(CLAVE_AVISOS, JSON.stringify(e));
  } catch {
    /* sin almacenamiento: vale lo de esta sesión */
  }
}
