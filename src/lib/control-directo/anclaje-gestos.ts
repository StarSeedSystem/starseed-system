/**
 * Anclaje visual: conecta `resolverPunto` con el ejecutor para la orden `point "instrucción"`.
 * (FFS1221-07 · FF-GRA-22, FF-CAP-17..21, FF-CFG-21).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): carril del puntero
 * (`point "instrucción"`), con tope de 20 s y 2 pulsaciones por instrucción.
 *
 * Flujo:
 * 1. Resuelve el punto con `resolverPunto` (tabla → visión local → visión malla → externo).
 * 2. Señala con el compañero (`point_at`) antes de pulsar.
 * 3. Pasa por la compuerta con el texto del elemento encontrado, no solo con la instrucción.
 * 4. Pulsa (click). Tras pulsar, compara la pantalla: si nada cambió, como mucho un segundo intento.
 * 5. La entrada de la persona lo interrumpe en el acto.
 * 6. En modo guía (`point X Y`) solo señala, nunca pulsa.
 */

import { resolverPunto, type OpcionesAnclaje, type ResultadoAnclaje, type AjustesAnclaje, type TurnoAnclaje } from "./anclaje";
import { ejecutarOrden, type ContextoEjecucion, type OpcionesOrden, type ResultadoEjecucion } from "./ejecutor";
import { accionDeOrden, type AccionControl, type Orden } from "./sesion";
import type { CapturaAnclaje, TablaAnclaje, MotorAnclaje } from "./anclaje-privacidad";
import type { ElementoTabla } from "./tabla-elementos";
import { MUTANTES, type Parseado } from "./gramatica";

export interface OpcionesAnclajeGesto {
  /** Instrucción de texto (p. ej. "el botón Publicar"). */
  instruccion: string;
  /** Tabla de elementos del turno actual. */
  tabla: TablaAnclaje | null;
  /** Captura de pantalla codificada. */
  captura: CapturaAnclaje | null;
  /** Motores de visión inyectados (ordenados por escalón). */
  motores: readonly MotorAnclaje[];
  /** Ajustes del control directo (incluye límites de anclaje). */
  ajustes: AjustesAnclaje;
  /** Señal de aborto (parada, entrada del usuario, caducidad). */
  senal?: AbortSignal;
  /** Reloj inyectable (para tests). */
  reloj?: { ahora(): number; programar(ms: number, fn: () => void): () => void };
  /** Turno de anclaje compartido (plazo y pulsaciones). */
  turno?: TurnoAnclaje;
  /** Contexto de ejecución (destino, modo, nivel, cuadro…). */
  ctxEjecucion: ContextoEjecucion;
  /** Función para señalar con el compañero (`point_at`). */
  senalar: (punto: { x: number; y: number }, etiqueta?: string) => Promise<ResultadoEjecucion>;
  /** Función para comparar la pantalla (devuelve true si cambió). */
  pantallaCambio: () => Promise<boolean>;
  /** Función para ejecutar el click en el punto resuelto. */
  pulsar: (punto: { x: number; y: number }) => Promise<ResultadoEjecucion>;
}

export interface ResultadoAnclajeGesto {
  ok: boolean;
  punto?: { x: number; y: number };
  fuente?: "tabla" | "vision-local" | "vision-malla" | "externo";
  confianza?: number;
  intentos: number;
  motivo?: string;
  /** La orden original `point "instrucción"` ya no se usa; se sustituye por el click resuelto. */
  ordenResuelta?: Orden;
}

/**
 * Ejecuta el gesto de anclaje visual: resuelve, señala, pulsa (máx 2 intentos),
 * y respeta la interrupción del usuario.
 */
export async function ejecutarAnclajeGesto(opts: OpcionesAnclajeGesto): Promise<ResultadoAnclajeGesto> {
  const {
    instruccion,
    tabla,
    captura,
    motores,
    ajustes,
    senal,
    reloj,
    turno,
    ctxEjecucion,
    senalar,
    pantallaCambio,
    pulsar,
  } = opts;

  const limites = turno ?? new TurnoAnclaje({ segundos: 20, pulsaciones: 2, confianzaMinima: 0.6, motor: null }, reloj ?? { ahora: () => Date.now(), programar: (ms, fn) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); } });

  // 1. Resolver el punto
  const opcionesAnclaje: OpcionesAnclaje = { tabla, captura, motores, ajustes, senal, reloj, turno: limites };
  const res = await resolverPunto(instruccion, opcionesAnclaje);

  if ("motivo" in res) {
    return { ok: false, intentos: 0, motivo: res.motivo };
  }

  const { punto, fuente, confianza } = res;

  // 2. Señalar con el compañero antes de pulsar
  await senalar(punto, instruccion);

  // 3. Comprobar interrupción antes de pulsar
  if (senal?.aborted || ctxEjecucion.entradaUsuarioActiva || ctxEjecucion.dobleEscActivo) {
    return { ok: false, punto, fuente, confianza, intentos: 0, motivo: "interrumpido" };
  }

  // 4. Pulsar (máx 2 intentos si la pantalla no cambia)
  let intentos = 0;
  const maxIntentos = limites.limites.pulsaciones;

  while (intentos < maxIntentos) {
    if (senal?.aborted || ctxEjecucion.entradaUsuarioActiva || ctxEjecucion.dobleEscActivo) {
      return { ok: false, punto, fuente, confianza, intentos, motivo: "interrumpido" };
    }

    if (!limites.pulsar()) {
      return { ok: false, punto, fuente, confianza, intentos, motivo: "sin_pulsaciones" };
    }

    const rClick = await pulsar(punto);
    intentos += 1;

    if (!rClick.ok) {
      return { ok: false, punto, fuente, confianza, intentos, motivo: rClick.motivo ?? "fallo_click" };
    }

    // Comparar pantalla: si cambió, éxito
    const cambio = await pantallaCambio();
    if (cambio) {
      return { ok: true, punto, fuente, confianza, intentos };
    }

    // Si no cambió y quedan intentos, continuar el bucle
  }

  return { ok: false, punto, fuente, confianza, intentos, motivo: "sin_cambio_despues_de_pulsar" };
}

/**
 * Determina si una orden `point` es de anclaje visual (`point "instrucción"`)
 * o de modo guía (`point X Y` / `point #N`).
 */
export function esAnclajeVisual(o: Orden): boolean {
  return o.verbo === "point";
}

/**
 * Determina si una orden `point` es de modo guía (`point_at`).
 */
export function esModoGuia(o: Orden): boolean {
  return o.verbo === "point_at";
}
