/**
 * Piezas puras del bucle de sesión del control directo: estados finales, mensajes cortos bilingües,
 * límites, los seis relojes de cada acción, el detector de repetición, la cuenta de turnos rechazados
 * y las pistas de recuperación por código de error.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `brain/loop.py`
 * (`BrainConfig`, `RunResult`, `_repeats`, `_after_repeat`, `REFUSED_TURNS_LIMIT`) y `clock.py`
 * (`ActionTiming`, los seis relojes).
 */

// ── Estados finales (`RunResult.status`) ──────────────────────────────────────

/**
 * Cómo termina una sesión.
 * - `done`: el planificador escribió `done` (o el decisor vio la tarea hecha).
 * - `asked`: el turno solo habló (`say`): la persona contesta con otra petición.
 * - `stuck`: tres turnos seguidos sin que corriera nada, o un tercer intento de las mismas acciones.
 * - `stopped`: Esc dos veces, Parar, o una parada de la compuerta.
 * - `paused`: «tu entrada gana»; se reanuda con `reanudar()`.
 * - `needs_confirmation`: una línea espera la confirmación de la persona; se reanuda con `confirmar()`.
 * - `error`: el planificador falló dos veces, otro agente está actuando, o un fallo inesperado.
 * - `budget`: se acabaron los turnos, los segundos o los tokens.
 * - `unverified`: el modelo dijo `done` pero no se pudo comprobar en pantalla (la última acción no
 *   cambió nada y no quedaban turnos, o `step_done` no dio veredicto o quedó por debajo del umbral).
 */
export type EstadoFinal = "done" | "asked" | "stuck" | "stopped" | "paused" | "needs_confirmation" | "error" | "budget" | "unverified";

export const ESTADOS_FINALES: readonly EstadoFinal[] = ["done", "asked", "stuck", "stopped", "paused", "needs_confirmation", "error", "budget", "unverified"];

/** Los que se pueden reanudar (la sesión guarda la línea pendiente). */
export const FINALES_REANUDABLES: ReadonlySet<EstadoFinal> = new Set<EstadoFinal>(["paused", "needs_confirmation"]);

export type LimiteAgotado = "turnos" | "segundos" | "tokens";

/** Mensaje corto para la tarjeta del orbe y el historial (FF-WS-51), en español y en inglés. */
export const MENSAJES_FINAL: Readonly<Record<EstadoFinal, { es: string; en: string }>> = {
  done: { es: "Hecho.", en: "Done." },
  asked: { es: "Astraura te pregunta algo antes de seguir.", en: "Astraura needs an answer before going on." },
  stuck: { es: "Atascado: nada avanzaba, así que paré.", en: "Stuck: nothing was making progress, so it stopped." },
  stopped: { es: "Parado.", en: "Stopped." },
  paused: { es: "En pausa: tu entrada gana. Reanuda cuando quieras.", en: "Paused: your input wins. Resume when ready." },
  needs_confirmation: { es: "Necesito tu confirmación para seguir.", en: "Needs your confirmation to go on." },
  error: { es: "No se pudo terminar por un error.", en: "Could not finish because of an error." },
  budget: { es: "Se acabó el presupuesto de la sesión.", en: "The session ran out of budget." },
  unverified: { es: "Dice que terminó, pero no se pudo comprobar en pantalla.", en: "Said done, but it could not be checked on screen." },
};

// ── Respuesta cortada por el límite de tokens (`truncated`) ───────────────────

/**
 * El modelo dejó de escribir por su límite de tokens (`finish_reason: "length"`): la línea que
 * escribía quedó a medias y no corre. El planificador lanza esto al final del flujo; la sesión
 * descarta lo que quedaba en el búfer y se lo dice al modelo.
 */
export class RespuestaTruncada extends Error {
  constructor(mensaje = "la respuesta del modelo se cortó por su límite de tokens") {
    super(mensaje);
    this.name = "RespuestaTruncada";
  }
}

export const AVISO_TRUNCADA = "Your reply was cut off at the model's length limit; its last line did not run. Write shorter replies.";
export const AVISO_CORTADA = "Your reply was cut off; its last line did not run.";

// ── Falta la clave de un proveedor (`MissingKey`) ─────────────────────────────

/** Aviso corto con el nombre del proveedor: nunca lleva la clave ni el nombre de su variable. */
export function mensajeFaltaClave(proveedor: string): { es: string; en: string } {
  return {
    es: `Falta la clave de ${proveedor}: ponla en Ajustes › IA o usa un modelo local`,
    en: `The ${proveedor} key is missing: add it in Settings › AI or use a local model`,
  };
}

/** El único eslabón que quedaba necesita una clave que no está. Repetir el turno no lo arregla. */
export class FaltaClave extends Error {
  constructor(readonly proveedor: string) {
    super(mensajeFaltaClave(proveedor).es);
    this.name = "FaltaClave";
  }
}

/** Mensaje del límite agotado. */
export const MENSAJES_LIMITE: Readonly<Record<LimiteAgotado, { es: string; en: string }>> = {
  turnos: { es: "Paré tras el máximo de turnos sin terminar.", en: "Stopped after the most turns without finishing." },
  segundos: { es: "Paré al llegar al tiempo máximo.", en: "Stopped at the time limit." },
  tokens: { es: "Paré al gastar los tokens del planificador.", en: "Stopped after using the planner's token budget." },
};

// ── Límites (`BrainConfig`) ───────────────────────────────────────────────────

export interface LimitesSesion {
  /** Turnos del planificador (Freefall: 6). */
  turnos?: number;
  /** Segundos de reloj de la sesión (Freefall: 120). */
  segundos?: number;
  /** Tokens que puede escribir el planificador en toda la sesión (estimados si el modelo no los da). */
  tokens?: number;
  /** Reintentos de un turno cuyo modelo falló antes de que corriera ninguna línea (Freefall: 1). */
  reintentos?: number;
}

export const LIMITES_POR_DEFECTO: Readonly<Required<LimitesSesion>> = { turnos: 6, segundos: 120, tokens: 4800, reintentos: 1 };

export function limitesEfectivos(l: LimitesSesion | undefined): Required<LimitesSesion> {
  const n = (v: number | undefined, d: number, min: number) => (typeof v === "number" && Number.isFinite(v) && v >= min ? v : d);
  return {
    turnos: Math.floor(n(l?.turnos, LIMITES_POR_DEFECTO.turnos, 1)),
    segundos: n(l?.segundos, LIMITES_POR_DEFECTO.segundos, 0.001),
    tokens: Math.floor(n(l?.tokens, LIMITES_POR_DEFECTO.tokens, 1)),
    reintentos: Math.floor(n(l?.reintentos, LIMITES_POR_DEFECTO.reintentos, 0)),
  };
}

/** Tokens de un trozo de texto cuando el modelo no los informa: ~4 caracteres por token. */
export function estimarTokens(texto: string): number {
  return Math.ceil(Array.from(texto).length / 4);
}

// ── Los seis relojes (`clock.py`) ─────────────────────────────────────────────

/** Marcas (ms del reloj de la sesión) de una línea. `null`: aún no se sabe o no aplica. */
export interface MarcasLinea {
  /** Captura del cuadro que vio el planificador. */
  cuadro: number | null;
  /** Petición enviada al planificador. */
  peticion: number | null;
  /** Primer trozo de la respuesta (las «cabeceras»: el planificador no da otra marca). */
  cabeceras: number | null;
  /** Primer carácter de esta línea. */
  inicioLinea: number | null;
  /** La línea se cerró (salto de línea). */
  finLinea: number | null;
  /** La acción salió hacia el destino (o se planeó, en ensayo). */
  enviada: number | null;
  /** Primer cuadro cambiado después de la acción. */
  respuesta: number | null;
  /** Siguiente petición al planificador que incluye ese cuadro. */
  retorno: number | null;
}

export function marcasVacias(): MarcasLinea {
  return { cuadro: null, peticion: null, cabeceras: null, inicioLinea: null, finLinea: null, enviada: null, respuesta: null, retorno: null };
}

const dif = (a: number | null, b: number | null): number | null => (a === null || b === null ? null : Math.round((b - a) * 10) / 10);

/**
 * Los seis relojes de una acción en ms, como `ActionTiming.clocks()`:
 * observación (captura → petición), transporte (petición → primer trozo), inferencia (primer trozo →
 * inicio de la línea), envío (fin de la línea → acción enviada; incluye decisor, compuerta y
 * confirmación), respuesta (acción → primer cuadro cambiado) y retorno (ese cuadro → la siguiente
 * petición que lo lleva). Además `linea` (lo que tardó el modelo en escribirla) y `total`.
 */
export interface RelojesAccion {
  observacion: number | null;
  transporte: number | null;
  inferencia: number | null;
  envio: number | null;
  respuesta: number | null;
  retorno: number | null;
  linea?: number | null;
  total?: number | null;
}

export function relojes(m: MarcasLinea): RelojesAccion {
  const cabeceras = m.cabeceras ?? m.peticion;
  return {
    observacion: dif(m.cuadro, m.peticion),
    transporte: dif(m.peticion, m.cabeceras),
    inferencia: dif(cabeceras, m.inicioLinea),
    envio: dif(m.finLinea, m.enviada),
    respuesta: dif(m.enviada, m.respuesta),
    retorno: dif(m.respuesta, m.retorno),
    linea: dif(m.inicioLinea, m.finLinea),
    total: dif(m.cuadro, m.enviada),
  };
}

// ── Repetición y turnos rechazados (`_repeats`, `_after_repeat`) ──────────────

/** Turnos seguidos en los que todo se rechazó antes de que la sesión pare como `stuck` (Freefall #1226). */
export const LIMITE_TURNOS_RECHAZADOS = 3;
export const RAZON_TODO_RECHAZADO = "every line was refused";

export interface ResultadoTurnoRepeticion {
  /** La sesión está atascada: para con este motivo. */
  atascado?: string;
  /** Aviso para el planificador (primera repetición). */
  aviso?: string;
}

/**
 * Detector de repetición: recuerda las acciones de cada turno. Si los dos últimos turnos hicieron
 * exactamente lo mismo sin que cambiara la pantalla, el tercer intento se salta; si todo un turno
 * fue un tercer intento, la sesión está atascada. Cuenta también los turnos en los que todo se
 * rechazó: tres seguidos y la sesión para.
 */
export class DetectorRepeticion {
  private previas: string[] = [];
  private racha = 0;
  private rachaRechazos = 0;
  /** Acciones del turno en curso (como se escribieron). */
  acciones: string[] = [];
  /** Acciones saltadas por repetidas en el turno en curso. */
  bloqueadas: string[] = [];

  nuevoTurno(): void {
    this.acciones = [];
    this.bloqueadas = [];
  }

  /** Anota una acción; `true` si no debe correr (tercera copia de las mismas acciones). */
  repite(linea: string): boolean {
    const i = this.acciones.length;
    this.acciones.push(linea);
    if (this.racha < 1 || this.previas.length < i + 1) return false;
    for (let k = 0; k <= i; k++) if (this.acciones[k] !== this.previas[k]) return false;
    return true;
  }

  bloquear(linea: string): void {
    this.bloqueadas.push(linea);
  }

  /**
   * Cierra el turno. `rechazado`: el turno tuvo líneas rechazadas o denegadas y no corrió ninguna.
   * `corrioAlgo`: alguna línea llegó al destino (o se planeó en ensayo). `movio`: la pantalla cambió
   * durante el turno (entonces repetir es avanzar: la misma flecha que pasa de página).
   */
  cerrarTurno(p: { rechazado: boolean; corrioAlgo: boolean; movio: boolean; guia?: boolean }): ResultadoTurnoRepeticion {
    // En modo guía no se cuenta la racha (Freefall: `not self.cfg.guide`): ahí se rechaza actuar a propósito.
    if (!p.corrioAlgo && p.rechazado && !p.guia) {
      this.rachaRechazos += 1;
      if (this.rachaRechazos >= LIMITE_TURNOS_RECHAZADOS) {
        return { atascado: `${RAZON_TODO_RECHAZADO} in ${this.rachaRechazos} turns in a row, so nothing ran` };
      }
    } else if (p.corrioAlgo) {
      this.rachaRechazos = 0;
    }
    const acts = this.acciones;
    if (!acts.length) return {};
    const iguales = acts.length === this.previas.length && acts.every((a, i) => a === this.previas[i]);
    this.racha = iguales && !p.movio ? this.racha + 1 : 0;
    this.previas = [...acts];
    if (this.bloqueadas.length === acts.length) {
      return { atascado: ("skipped a third attempt at the same actions: " + this.bloqueadas.join("; ")).slice(0, 300) };
    }
    if (this.racha === 1) {
      return {
        aviso:
          "You wrote exactly the same actions as last turn: " +
          acts.join("; ") +
          ". They did not finish the task. Do something different, or say what is blocking you. The same actions again will be skipped.",
      };
    }
    return {};
  }

  get turnosRechazadosSeguidos(): number {
    return this.rachaRechazos;
  }
}

/** Cómo se anota una línea en el motivo de «atascado»: el texto tecleado nunca sale. */
export function lineaParaRegistro(verbo: string, escrita: string, elemento?: number): string {
  if (verbo === "type") return "type [redacted]";
  if (verbo === "el_type") return `type #${elemento ?? "?"} [redacted]`;
  return escrita;
}

// ── Pistas de recuperación por código (FF-CAP-24) ─────────────────────────────

/** Pista para el planificador según el código de error de una línea; se dan como mucho 2 seguidas. */
export const PISTAS_RECUPERACION: Readonly<Record<string, string>> = {
  stale_target: "The element changed since the table was read. Use the numbers of the new element table, not the old ones.",
  element_disabled: "That element is disabled. Do what enables it first, or pick another element.",
  off_target_window: "That point is not on anything you can act on. Aim inside a visible part of the screen, or use #N from the element table.",
  off_target_element: "That is not a field you can type into, or it belongs to the assistant's own panel. Focus the right field first.",
  no_frame_mapping: "The screen size is unknown, so coordinates cannot be mapped. Use #N from the element table.",
  bad_command: "Write one valid command per line, exactly as the command list shows.",
  secure_field: "Password and code fields are never read or typed into. Ask the user to fill it in, with say.",
  level_denied: "You are not allowed to do that on this target. Ask the user, with say, or do something else.",
  needs_confirmation: "That action needs the user's confirmation. Wait for it; do not repeat it in another way.",
  native_gate_missing: "This neuron cannot take direct input yet. Say so to the user, with say.",
  no_remote_mapping: "The other neuron cannot do that remotely. Use a click, typing or a StarSeed path instead.",
  open_not_found: "Nothing with that name could be opened. Check the name, or open it from the screen.",
  guide_mode: "Guide mode never acts: point, circle or say instead.",
};

export function pistaRecuperacion(codigo: string | undefined | null): string | null {
  return codigo ? (PISTAS_RECUPERACION[codigo] ?? null) : null;
}

/** El código al principio de un motivo («stale_target: …»), si lo hay. */
export function codigoDeMotivo(motivo: string | undefined | null): string | null {
  const m = /^([a-z][a-z_]+):/.exec(String(motivo ?? ""));
  return m ? m[1] : null;
}
