/** GENESIS · CONECTORES · REVISIÓN DEL CATÁLOGO (GCA1214A · BKL1214).
 * Marca qué fichas del catálogo están al día, cuáles conviene revisar y cuáles aún no se han
 * comprobado, a partir de fechas de última comprobación REALES: las aportan archivos o personas
 * y este módulo jamás las inventa. PURO: sin red, disco ni reloj — el «hoy» entra por parámetro
 * y los días se calculan con Date.UTC sobre AAAA-MM-DD (sin zona horaria local). */
import type { OpcionCatalogo } from "./catalogo-opciones";

/** Estado de revisión de una ficha del catálogo. */
export type EstadoRevision = "al-dia" | "a-revisar" | "sin-verificar";

/** Una fila por opción, en el mismo orden que la entrada. */
export interface FilaRevision {
  id: string;
  /** Fecha AAAA-MM-DD de la última comprobación real; `null` si no consta o no es válida. */
  verificado: string | null;
  estado: EstadoRevision;
  /** Días desde la última comprobación; `null` si no se puede calcular. */
  diasDesde: number | null;
  texto: string;
}

/** Resumen de estados de un lote de filas. */
export interface ResumenRevision {
  alDia: number;
  aRevisar: number;
  sinVerificar: number;
}

const MS_POR_DIA = 86_400_000;

/** Milisegundos UTC de una fecha AAAA-MM-DD; `null` si está mal formada (p. ej. 2026-02-30). */
function aUtc(fecha: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return null;
  const partes = fecha.split("-");
  const anio = Number(partes[0]);
  const mes = Number(partes[1]);
  const dia = Number(partes[2]);
  const ms = Date.UTC(anio, mes - 1, dia);
  // Date.UTC hace roll-over (2026-02-30 → marzo, y años 00-99 → 1900+): se exige vuelta exacta.
  const vuelta = new Date(ms);
  const exacta = vuelta.getUTCFullYear() === anio && vuelta.getUTCMonth() === mes - 1
    && vuelta.getUTCDate() === dia;
  return exacta ? ms : null;
}

/** «1 día» en singular y «N días» en plural. */
function dias(n: number): string {
  return n === 1 ? "1 día" : `${n} días`;
}

export function marcarRevision(
  opciones: OpcionCatalogo[],
  fechas: Record<string, string>,
  hoy: string,
  maxDias = 90,
): FilaRevision[] {
  const hoyMs = aUtc(hoy);
  return opciones.map((opcion) => {
    const id = opcion.id;
    const fecha = fechas[id];
    // Sin fecha, «hoy» inservible o fecha mal formada: no se puede afirmar nada.
    if (!fecha || hoyMs === null) {
      return { id, verificado: null, estado: "sin-verificar" as const, diasDesde: null, texto: "Sin verificar todavía." };
    }
    const fechaMs = aUtc(fecha);
    if (fechaMs === null) {
      return { id, verificado: null, estado: "sin-verificar" as const, diasDesde: null, texto: "Sin verificar todavía." };
    }
    // Una comprobación «del futuro» es un dato inválido, no una verificación.
    if (fechaMs > hoyMs) {
      return { id, verificado: null, estado: "sin-verificar" as const, diasDesde: null, texto: "Fecha no válida." };
    }
    const n = Math.round((hoyMs - fechaMs) / MS_POR_DIA);
    const alDia = n <= maxDias;
    return alDia
      ? { id, verificado: fecha, estado: "al-dia" as const, diasDesde: n, texto: `Verificado hace ${dias(n)}.` }
      : {
          id, verificado: fecha, estado: "a-revisar" as const, diasDesde: n,
          texto: `Hace ${dias(n)} de la última comprobación; conviene revisarla.`,
        };
  });
}

export function contarEstados(filas: FilaRevision[]): ResumenRevision {
  const resumen: ResumenRevision = { alDia: 0, aRevisar: 0, sinVerificar: 0 };
  for (const fila of filas) {
    if (fila.estado === "al-dia") resumen.alDia += 1;
    else if (fila.estado === "a-revisar") resumen.aRevisar += 1;
    else resumen.sinVerificar += 1;
  }
  return resumen;
}
