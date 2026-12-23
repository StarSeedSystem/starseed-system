/**
 * Anclaje visual: el gesto de la orden `point "instrucción"`, que corre `SesionControl.anclar` (`sesion.ts`).
 * (FFS1221-07 · FF-GRA-22, FF-CAP-17..21, FF-CFG-21).
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): carril del puntero
 * (`point "instrucción"`), con tope de 20 s y 2 pulsaciones por instrucción.
 *
 * Flujo:
 * 1. Resuelve el punto con `resolverPunto` (tabla → visión local → visión malla → externo).
 * 2. Señala con el compañero (`point_at`) antes de pulsar.
 * 3. Pulsa con `pulsar`: la sesión lo manda como `click X Y` por el decisor, la compuerta (con el elemento que
 *    hay bajo el punto y la instrucción), la confirmación y el ejecutor de siempre.
 * 4. Tras pulsar, compara la pantalla: si nada cambió, como mucho un segundo intento.
 * 5. La entrada de la persona lo interrumpe en el acto.
 * 6. En modo guía (`soloSenalar`) señala y termina: nunca pulsa.
 */

import { limitesAnclaje, resolverPunto, TurnoAnclaje, type AjustesAnclaje, type MotorAnclaje, type OpcionesAnclaje } from "./anclaje";
import type { CapturaAnclaje, TablaAnclaje } from "./anclaje-privacidad";
import type { ContextoEjecucion, ResultadoEjecucion } from "./ejecutor";
import type { Orden } from "./gramatica-tipos";

/** Pulsaciones de una instrucción, digan lo que digan los ajustes: la primera y un segundo intento. */
const MAX_PULSACIONES = 2;
type ResultadoPaso = Pick<ResultadoEjecucion, "ok" | "motivo">;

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
  /** La parada y la entrada de la persona, leídas en cada paso (la sesión las da vivas). */
  ctxEjecucion: Pick<ContextoEjecucion, "dobleEscActivo" | "entradaUsuarioActiva">;
  /** Modo guía: señala y termina, sin pulsar. */
  soloSenalar?: boolean;
  /** Función para señalar con el compañero (`point_at`). */
  senalar: (punto: { x: number; y: number }, etiqueta?: string) => Promise<ResultadoPaso>;
  /** Función para comparar la pantalla (devuelve true si cambió). */
  pantallaCambio: () => Promise<boolean>;
  /** Función para ejecutar el click en el punto resuelto. */
  pulsar: (punto: { x: number; y: number }) => Promise<ResultadoPaso>;
}

export interface ResultadoAnclajeGesto {
  ok: boolean;
  punto?: { x: number; y: number };
  fuente?: "tabla" | "vision-local" | "vision-malla" | "externo";
  confianza?: number;
  intentos: number;
  motivo?: string;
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
    soloSenalar,
    senalar,
    pantallaCambio,
    pulsar,
  } = opts;

  const limites = turno ?? new TurnoAnclaje(limitesAnclaje(ajustes), reloj);

  // 1. Resolver el punto
  const opcionesAnclaje: OpcionesAnclaje = { tabla, captura, motores, ajustes, senal, reloj, turno: limites };
  const res = await resolverPunto(instruccion, opcionesAnclaje);

  if ("motivo" in res) {
    return { ok: false, intentos: 0, motivo: res.motivo };
  }

  const { punto, fuente, confianza } = res;

  // 2. Señalar con el compañero antes de pulsar
  const senalado = await senalar(punto, instruccion);

  // 3. Comprobar interrupción antes de pulsar
  if (senal?.aborted || ctxEjecucion.entradaUsuarioActiva || ctxEjecucion.dobleEscActivo) {
    return { ok: false, punto, fuente, confianza, intentos: 0, motivo: "interrumpido" };
  }
  if (soloSenalar) return { ok: senalado.ok, punto, fuente, confianza, intentos: 0, motivo: senalado.motivo };

  // 4. Pulsar (máx 2 intentos si la pantalla no cambia)
  let intentos = 0;
  const maxIntentos = Math.min(MAX_PULSACIONES, limites.limites.pulsaciones);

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
export function esAnclajeVisual(o: Orden): o is Extract<Orden, { verbo: "point" }> {
  return o.verbo === "point";
}

/**
 * Determina si una orden `point` solo señala (`point X Y` o `point #N`): nunca pulsa.
 */
export function esModoGuia(o: Orden): boolean {
  return o.verbo === "point_at" || o.verbo === "el_point";
}
