/**
 * Interruptores de los servidores StarSeed (SEM1223 · architecture/servidores-starseed-semillas-1223.md §2).
 * Todo nace apagado y así sigue hasta que haya servidores reales. Encender aquí solo cambia la pantalla: el gasto
 * lo decide la base de datos con su propio interruptor (`semillas_ajustes.encendidas`), que un aparato no puede tocar.
 */
export const SERVICIOS = ["almacen", "neurona-virtual", "refuerzo", "ia", "abrir", "compras"] as const;
export type Servicio = (typeof SERVICIOS)[number];

export interface Interruptores {
  general: boolean;
  servicios: Record<Servicio, boolean>;
  /** Región → encendida. Vacío: todavía no hay ninguna. */
  regiones: Readonly<Record<string, boolean>>;
}

export const INTERRUPTORES: Interruptores = {
  general: false,
  servicios: { almacen: false, "neurona-virtual": false, refuerzo: false, ia: false, abrir: false, compras: false },
  regiones: {},
};

export const NO_DISPONIBLE = "Todavía no disponible: faltan los servidores StarSeed reales.";

export type Permiso = { ok: true } | { ok: false; motivo: string };

/** Un servicio funciona solo con el general, el suyo y, si corre en un sitio, el de su región encendidos. */
export function puedeUsarse(servicio: Servicio, region?: string, i: Interruptores = INTERRUPTORES): Permiso {
  if (!i.general || !i.servicios[servicio]) return { ok: false, motivo: NO_DISPONIBLE };
  if (servicio === "compras") return { ok: true };
  if (!region) return { ok: false, motivo: "Falta elegir la región." };
  if (!i.regiones[region]) return { ok: false, motivo: "Todavía no hay servidores StarSeed en esa región." };
  return { ok: true };
}
