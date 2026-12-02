/**
 * Guía de introducción · la puerta común para abrirla (§5 de `architecture/guias-introduccion.md`).
 * ═══════════════════════════════════════════════════════════════════════════
 * «Una sola puerta»: la pantalla de acceso, la bienvenida, Ajustes, cada aviso «Inicia sesión
 * para…» o un botón suelto llaman a `abrirGuia({desde, temaInicial?})`, que lanza el evento
 * siempre (`starseed:open-guide`, el que escucha `aurora-guide.tsx`) con de dónde se abre y,
 * si se quiere, el tema por el que empezar.
 *
 * Aquí viven también las reglas del modo invitado (GUI1021I): si hay sesión, qué acciones del
 * paso se ofrecen, en qué capa se pinta la guía y cómo se une lo visto sin cuenta a la marca
 * de la cuenta. Quién las lleva a la interfaz: `aurora-guide.tsx` (acciones y capa, GUI1021J),
 * `guia-vista.ts` (une al entrar) y los botones de cada ventana de acceso (GUI1021K–O).
 *
 * Módulo PURO: sin React ni imports de valor; el destino del evento es inyectable
 * para probarlo. Sin `window` (servidor, Node, script fuera del navegador),
 * `abrirGuia` no hace nada y no lanza: la guía nunca queda en bucle.
 */

import type { TemaGuia } from "./guia-temas-sistema";

/** El evento que escucha la guía (mismo nombre que `OPEN_GUIDE_EVENT` de `aurora-guide.tsx`). */
export const EVENTO_ABRIR_GUIA = "starseed:open-guide";

/** Desde dónde se puede abrir la guía. */
export const ORIGENES_GUIA = ["login", "bienvenida", "ajustes", "aviso", "boton"] as const;
export type OrigenGuia = (typeof ORIGENES_GUIA)[number];

/** Lo que viaja en el evento: de dónde se abre y, opcionalmente, la clave del tema inicial. */
export interface PeticionGuia {
  desde: OrigenGuia;
  temaInicial?: TemaGuia["key"];
}

export type ModoGuia = "invitado" | "cuenta";

/**
 * Lo que se ofrece en CADA paso según el modo. En invitado «Ir» y «Hazlo por
 * mí» van detrás de la pantalla de acceso: no se ofrecen; se muestra la
 * etiqueta honesta «Disponible al entrar». Con cuenta, la guía de siempre.
 */
export interface AccionesPaso {
  /** «Ir/mostrar»: acompañar a la ruta real del paso (anda sin cuenta). */
  puedeIr: boolean;
  /** «Hazlo por mí»: disparar la acción real de la interfaz (toca al sistema). */
  puedeHazloPorMi: boolean;
  /** Etiqueta que sustituye a esas acciones; con cuenta no se enseña (queda `null`). */
  etiqueta: string | null;
}

/** Etiqueta única para las acciones reservadas a la cuenta (con acentos). */
export const ETIQUETA_SOLO_CUENTA = "Disponible al entrar";

/** Orígenes que son ventanas de acceso encima de las que la guía se pinta. */
export const VENTANAS_ACCESO: readonly OrigenGuia[] = ["login", "bienvenida", "aviso"];

/** Altura de HOY del panel de la guía (`aurora-guide.tsx`, `z-[95]`). */
export const Z_GUIA_HOY = 95;
/** Por encima de AuthGate (z 200) y la bienvenida (z 210), con margen. */
export const Z_GUIA_SOBRE_ACCESO = 240;

/**
 * El modo que toca según si hay sesión (§6.3: `useHaySesion` también devuelve `null`
 * cuando aún no se sabe; mientras no se sepa, no se le quita nada a la guía): solo
 * un «no» claro es invitado.
 */
export function modoGuia(haySesion: boolean | null | undefined): ModoGuia {
  return haySesion === false ? "invitado" : "cuenta";
}

/** Acciones del paso según el modo: en invitado se reservan a la cuenta. */
export function accionesDelPaso(modo: ModoGuia): AccionesPaso {
  if (modo === "cuenta") return { puedeIr: true, puedeHazloPorMi: true, etiqueta: null };
  return { puedeIr: false, puedeHazloPorMi: false, etiqueta: ETIQUETA_SOLO_CUENTA };
}

/**
 * A qué altura se pinta la guía (§5): por encima de cualquier ventana de acceso si se abre
 * desde una de ellas, o sin sesión conocida (el invitado está más tapado que nadie); en
 * el resto de los casos, la de hoy (95), para no tapar de más a quien tiene cuenta y
 * la abrió a mano o desde Ajustes.
 */
export function zGuia(desde: OrigenGuia, haySesion: boolean | null | undefined): number {
  const esVentanaAcceso = VENTANAS_ACCESO.includes(desde);
  return esVentanaAcceso || !haySesion ? Z_GUIA_SOBRE_ACCESO : Z_GUIA_HOY;
}

/**
 * Abre la guía. Devuelve `true` si el evento salió y `false` si no había dónde lanzarlo
 * (servidor) o el navegador lo impidió. Nunca lanza.
 */
export function abrirGuia(peticion: PeticionGuia, destino?: EventTarget | null): boolean {
  const objetivo = destino ?? (typeof window === "undefined" ? null : window);
  if (!objetivo || typeof CustomEvent === "undefined") return false;
  const detalle: PeticionGuia = { desde: peticion.desde };
  if (peticion.temaInicial) detalle.temaInicial = peticion.temaInicial;
  try {
    objetivo.dispatchEvent(new CustomEvent<PeticionGuia>(EVENTO_ABRIR_GUIA, { detail: detalle }));
    return true;
  } catch {
    return false;
  }
}

/**
 * El evento con el que la guía le dice a la ventana de acceso de la PÁGINA que vaya al formulario.
 */
export const EVENTO_ACCION_GUIA = "starseed:guia-accion";

/** Qué pidió quien terminó la guía sin cuenta. */
export type AccionGuia = "crear-cuenta" | "entrar";

/**
 * La guía (que va por encima de la página de acceso) pide ir al formulario en la pestaña que toque.
 * Devuelve `true` si el evento salió. Nunca lanza.
 */
export function pedirAccesoDesdeGuia(accion: AccionGuia, destino?: EventTarget | null): boolean {
  const objetivo = destino ?? (typeof window === "undefined" ? null : window);
  if (!objetivo || typeof CustomEvent === "undefined") return false;
  try {
    objetivo.dispatchEvent(new CustomEvent<{ accion: AccionGuia }>(EVENTO_ACCION_GUIA, { detail: { accion } }));
    return true;
  } catch {
    return false;
  }
}

/**
 * Une lo visto como INVITADO (claves guardadas en el aparato) a la marca de la CUENTA,
 * sin perder nada ni duplicar: primero lo de la cuenta y detrás lo nuevo del aparato.
 * Idempotente: unir dos veces lo mismo no repite claves.
 */
export function unirVistas(local: readonly string[] | null | undefined, cuenta: readonly string[] | null | undefined): string[] {
  const unidas: string[] = [];
  for (const vista of [...(cuenta ?? []), ...(local ?? [])]) {
    const clave = typeof vista === "string" ? vista.trim() : "";
    if (clave && !unidas.includes(clave)) unidas.push(clave);
  }
  return unidas;
}