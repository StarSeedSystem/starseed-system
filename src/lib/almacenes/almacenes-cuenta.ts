/**
 * Almacenes de la cuenta (USV1223A): medios externos vinculados como cerebros.
 *
 * Cada medio externo es un cerebro propio (`brains.config.almacen`). La ficha la escribe la neurona
 * donde está conectado (hoy `scripts/puente/usb_viva.py`); la persona decide en
 * `brains.config.almacenPreferencias` y esa neurona lo obedece en su próxima pasada.
 * Puro: sin red, sin React. Contrato: architecture/usb-viva.md.
 */
import type { Brain } from "@/lib/brains/brains";
import type { Almacen as AlmacenNativo } from "@/lib/nativa/tipos";

export type EstadoCarpetaAlmacen = "al-dia" | "pendiente" | "fallo" | "archivo";

export interface CarpetaAlmacenCuenta {
  ruta: string;
  que: string;
  /** Otros medios que también guardan esta carpeta. Vacío: solo está aquí. */
  tambienEn: string[];
  estado: EstadoCarpetaAlmacen;
  ultimaCopiaMs: number | null;
}

export interface PreferenciasAlmacen {
  pausado: boolean;
  pedirAhoraMs: number;
}

export interface AlmacenCuenta {
  cerebroId: string;
  nombre: string;
  idVolumen: string;
  neurona: string;
  /** Lo último que dijo la neurona; caduca: úsese `conexionDe`. */
  enLinea: boolean;
  actualizadoMs: number;
  ultimaConexionMs: number;
  totalBytes: number;
  libreBytes: number;
  carpetas: CarpetaAlmacenCuenta[];
  preferencias: PreferenciasAlmacen;
  /** Si alguna neurona hace copias sola en este medio. */
  automatico: boolean;
}

/** La neurona escribe cada 30 min; pasada hora y media sin noticias no se puede decir «conectada». */
export const CADUCA_MS = 90 * 60_000;

const ESTADOS: readonly EstadoCarpetaAlmacen[] = ["al-dia", "pendiente", "fallo", "archivo"];

const texto = (v: unknown): string => (typeof v === "string" ? v : "");
const numero = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
const objeto = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};

export function preferenciasDe(config: Record<string, unknown>): PreferenciasAlmacen {
  const p = objeto(config.almacenPreferencias);
  return { pausado: p.pausado === true, pedirAhoraMs: numero(p.pedirAhoraMs) };
}

/** El almacén de un cerebro, o `null` si ese cerebro no vive en un medio externo. */
export function almacenDeCerebro(cerebro: Pick<Brain, "id" | "name" | "config">): AlmacenCuenta | null {
  const a = objeto(cerebro.config.almacen);
  const idVolumen = texto(a.idVolumen);
  if (!idVolumen) return null;
  const carpetas = (Array.isArray(a.carpetas) ? a.carpetas : []).map(objeto).filter((c) => texto(c.ruta));
  return {
    cerebroId: cerebro.id,
    nombre: cerebro.name || texto(a.nombre),
    idVolumen,
    neurona: texto(a.neurona),
    enLinea: a.enLinea === true,
    actualizadoMs: numero(a.actualizadoMs),
    ultimaConexionMs: numero(a.ultimaConexionMs),
    totalBytes: numero(a.totalBytes),
    libreBytes: Math.min(numero(a.libreBytes), numero(a.totalBytes)),
    carpetas: carpetas.map((c) => ({
      ruta: texto(c.ruta),
      que: texto(c.que),
      tambienEn: Array.isArray(c.tambienEn) ? c.tambienEn.filter((x): x is string => typeof x === "string") : [],
      estado: ESTADOS.find((e) => e === c.estado) ?? "pendiente",
      ultimaCopiaMs: numero(c.ultimaCopiaMs) || null,
    })),
    preferencias: preferenciasDe(cerebro.config),
    automatico: carpetas.length > 0,
  };
}

export type Conexion = "conectada" | "desconectada" | "sin-noticias";

/** `conectadosAqui`: identificadores que ve ahora mismo la app nativa en este aparato. */
export function conexionDe(a: AlmacenCuenta, ahoraMs: number, conectadosAqui: ReadonlySet<string> = new Set()): Conexion {
  if (conectadosAqui.has(a.idVolumen.toUpperCase())) return "conectada";
  if (!a.enLinea) return "desconectada";
  return ahoraMs - a.actualizadoMs <= CADUCA_MS ? "conectada" : "sin-noticias";
}

/** «hace 5 min», «hace 3 h», «hace 2 días». */
export function hace(ms: number | null, ahoraMs: number): string {
  if (!ms) return "nunca";
  const min = Math.max(0, Math.round((ahoraMs - ms) / 60_000));
  if (min < 1) return "ahora";
  if (min < 60) return `hace ${min} min`;
  const h = Math.round(min / 60);
  if (h < 48) return `hace ${h} h`;
  return `hace ${Math.round(h / 24)} días`;
}

/** El cerebro nuevo para un medio que la app nativa acaba de ver y la cuenta no conoce. */
export function cerebroParaMedio(m: AlmacenNativo, neurona: string, ahoraMs: number): Partial<Brain> {
  const nombre = m.etiqueta.trim() || "Memoria externa";
  return {
    name: nombre,
    scope: "account",
    description: "Medio de almacenamiento externo vinculado a esta cuenta.",
    config: {
      almacen: {
        version: 1,
        idVolumen: m.uuid.trim() || m.serie.trim(),
        nombre,
        neurona,
        enLinea: true,
        actualizadoMs: ahoraMs,
        ultimaConexionMs: ahoraMs,
        totalBytes: m.total_bytes,
        libreBytes: m.libre_bytes,
        carpetas: [],
      },
    },
  };
}

/** Medios que ve este aparato y que ningún cerebro de la cuenta representa todavía. */
export function mediosSinCerebro(medios: AlmacenNativo[], almacenes: AlmacenCuenta[]): AlmacenNativo[] {
  const conocidos = new Set(almacenes.map((a) => a.idVolumen.toUpperCase()));
  return medios.filter((m) => !conocidos.has((m.uuid.trim() || m.serie.trim()).toUpperCase()));
}
