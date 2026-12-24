/*
 * permisos-cadena — lo que el resto de la app debe saber de la cadena de permisos (PIN1224C, 2026-12-24).
 * Contrato: architecture/permisos-y-control-del-dispositivo.md §5.
 *
 *  · `permisoEnMarcha`: hay un permiso pedido y la persona puede estar en Ajustes. En Android el cambio de versión de la
 *    web cierra la app en cuanto queda oculta (REL1222A), y abrir Ajustes la oculta: sin este dato la cerraba a mitad.
 *  · la marca de «sigue solo»: si el sistema reabre la app a mitad, la cadena continúa sin repetir el toque.
 *  · la línea de diagnóstico de cada paso, sin datos personales.
 */

import type { AccionPermiso, EstadoSistema } from "./permisos-registro";
import type { EstadosSistema, IdPermiso, ResultadoPermiso } from "./permisos-inicio";

/** Pasado esto, quien se fue a Ajustes ya no va a volver a este paso: la app puede cambiar de versión. */
export const TOPE_PERMISO_EN_MARCHA_MS = 5 * 60_000;
/** Cuánto vale el «Permitir todo» si la app se reabre a mitad. */
export const VIGENCIA_CADENA_MS = 10 * 60_000;
export const CLAVE_CADENA = "starseed.permisos-cadena.v1";

let desde: number | null = null;

export function marcarPermisoEnMarcha(ahora: number | null): void {
  desde = ahora;
}

export function permisoEnMarcha(ahora: number = Date.now()): boolean {
  return desde !== null && ahora - desde < TOPE_PERMISO_EN_MARCHA_MS;
}

/** ¿La cadena seguía en marcha hace poco? `raw` es lo guardado en `CLAVE_CADENA`. Pura. */
export function cadenaVigente(raw: string | null, ahora: number): boolean {
  const t = raw ? Number(raw) : NaN;
  return Number.isFinite(t) && t <= ahora && ahora - t < VIGENCIA_CADENA_MS;
}

export function lineaPaso(id: IdPermiso, accion: AccionPermiso, r: ResultadoPermiso, ms: number): string {
  return `permiso-paso id=${id} accion=${accion} r=${r} ms=${Math.max(0, Math.round(ms))}`;
}

const CORTO: Record<EstadoSistema, string> = { concedido: "si", "no-concedido": "no", denegado: "neg", "no-aplica": "na", "sin-preguntar": "sp", desconocido: "?" };

/** El estado de toda la lista en líneas cortas (el registro corta a 200 caracteres). Pura. */
export function lineasLista(ids: readonly IdPermiso[], estados: EstadosSistema, porLinea = 7): string[] {
  const partes = ids.map((id) => `${id}=${estados[id] ? CORTO[estados[id]!] : "-"}`);
  const total = Math.ceil(partes.length / porLinea);
  return Array.from({ length: total }, (_, i) => `permisos-lista ${i + 1}/${total} ${partes.slice(i * porLinea, (i + 1) * porLinea).join(" ")}`);
}
