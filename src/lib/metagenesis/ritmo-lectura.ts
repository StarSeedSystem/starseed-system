/**
 * metagenesis/ritmo-lectura — cada cuánto la vista de MetaGenesis vuelve a leer la nube (DIR1129G · 2026-11-29).
 *
 * MEDIDO el 29-11: la vista leía cada 90 s (2 o 3 peticiones por vuelta) y volvía a elegir la fuente cada 5 min
 * (5 peticiones más), aunque los nodos solo laten cada 5 min y un nodo cuenta como vivo durante 15. Una vista abierta
 * eran unas 3.300 peticiones al día para enseñar datos que cambian 288 veces al día.
 *
 * Regla: en reposo se lee al ritmo del latido de los nodos; con una orden en marcha se lee seguido, porque alguien
 * está esperando su resultado. Los cambios importantes (mando, bajas, órdenes hechas) siguen llegando al instante
 * por tiempo real.
 */

/** Los nodos laten cada 5 min (`LATIDO_S` en `nodo_metagenesis_logica.py`). */
export const LECTURA_REPOSO_MS = 5 * 60_000;
/** Hay una orden esperando respuesta: se mira seguido hasta que se resuelva o caduque. */
export const LECTURA_ESPERANDO_MS = 20_000;
/** Con nodos vivos en la fuente elegida no hace falta volver a comparar tablas y bus en media hora. */
export const REELEGIR_CON_VIDA_MS = 30 * 60_000;
/** Si la fuente elegida no muestra a nadie vivo, se vuelve a comparar pronto. */
export const REELEGIR_SIN_VIDA_MS = 2 * 60_000;

const EN_MARCHA: ReadonlySet<string> = new Set(["pendiente", "tomada", "en_marcha"]);

/** PURA. Cuánto esperar hasta la próxima lectura según las órdenes que se ven. */
export function esperaDeLectura(ordenes: ReadonlyArray<{ estado: string }> | null | undefined): number {
  return (ordenes ?? []).some((o) => EN_MARCHA.has(o.estado)) ? LECTURA_ESPERANDO_MS : LECTURA_REPOSO_MS;
}

/** PURA. ¿Toca volver a comparar las dos fuentes (tablas y bus)? */
export function tocaReelegir(ahora: number, elegidoEn: number, hayVivos: boolean): boolean {
  return ahora - elegidoEn > (hayVivos ? REELEGIR_CON_VIDA_MS : REELEGIR_SIN_VIDA_MS);
}
