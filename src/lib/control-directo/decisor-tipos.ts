/**
 * Contrato del decisor del control directo: preguntas cerradas y tipadas que contesta un motor
 * rápido (Needle, BitNet, Jev/Laya o el decisor local), y la validación de sus respuestas.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `decide/base.py`,
 * `decide/structured.py`, `decide/jev.py`, `audio/voice.py` (intent_complete) y `live/agent.py` (check).
 * El texto de las preguntas se queda en inglés, igual que en el original: así todos los motores ven
 * las mismas instrucciones y los vectores de prueba de Freefall valen tal cual.
 *
 * Regla de oro: una respuesta mal formada NUNCA cuenta como «sí» ni como «sin riesgo».
 */

/** Las siete preguntas de Freefall. */
export type NombrePregunta =
  | "addressed_to_agent"
  | "target"
  | "step_done"
  | "risk"
  | "needs_replan"
  | "intent_complete"
  | "check";

export const NOMBRES_PREGUNTA: readonly NombrePregunta[] = [
  "addressed_to_agent",
  "target",
  "step_done",
  "risk",
  "needs_replan",
  "intent_complete",
  "check",
];

/** predicate = sí/no con probabilidad; choice = una opción; score = nivel 0..niveles-1. */
export type TipoPregunta = "predicate" | "choice" | "score";

export interface Pregunta {
  /** Una de las siete de Freefall, u otra con nombre propio (`structured` admite cualquiera). */
  nombre: NombrePregunta | (string & {});
  tipo: TipoPregunta;
  instrucciones: string;
  /** Solo para `choice`: al menos dos opciones distintas. */
  opciones?: string[];
  /** Solo para `score`: entre 2 y 10 niveles (5 si no se dice). */
  niveles?: number;
}

export interface Respuesta {
  nombre: string;
  tipo: TipoPregunta;
  /** predicate: probabilidad de «sí» en 0..1. */
  probabilidad?: number;
  /** choice: la opción elegida (exacta). */
  eleccion?: string | null;
  probabilidades?: Record<string, number>;
  /** score: 0 .. niveles-1 (puede ser fraccionario). */
  puntuacion?: number;
  /** Confianza que da el motor en su elección, si la da. */
  confianza?: number;
  ms: number;
  /** Motor que contestó («bitnet», «needle-wasm», «local»…). */
  motor: string;
}

/**
 * El motor contestó, pero sin nada usable: estado HTTP de error, sin JSON, respuestas vacías o
 * incompletas, tipo equivocado o valor fuera de rango. Al revés que un motor que no se alcanza,
 * esto CIERRA: la pregunta queda sin respuesta («mal formada») y no se cae al decisor local.
 * El mensaje nunca lleva el cuerpo de la respuesta ni la URL.
 */
export class ErrorDecisionMalFormada extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = "ErrorDecisionMalFormada";
  }
}

/** El motor no está (apagado, sin red, sin modelo cargado, plazo vencido): se cae al siguiente. */
export class ErrorMotorCaido extends Error {
  constructor(motivo: string) {
    super(motivo);
    this.name = "ErrorMotorCaido";
  }
}

// ── Las siete preguntas: el texto vive en un solo sitio ──────────────────────────────────────

export function addressedToAgent(): Pregunta {
  return {
    nombre: "addressed_to_agent",
    tipo: "predicate",
    instrucciones:
      "Is this transcript chunk a request or instruction addressed to the computer " +
      "assistant (as opposed to background talk, a phone call, or the user talking " +
      "to someone else)?",
  };
}

export function target(opciones: string[]): Pregunta {
  return {
    nombre: "target",
    tipo: "choice",
    instrucciones:
      "The user referred to something on screen (for example 'this' or 'that'). " +
      "Which candidate element do they most likely mean?",
    opciones,
  };
}

export function stepDone(): Pregunta {
  return {
    nombre: "step_done",
    tipo: "predicate",
    instrucciones: "Looking at the latest screenshot, has the expected effect described in the text happened?",
  };
}

export function risk(niveles = 5): Pregunta {
  return {
    nombre: "risk",
    tipo: "score",
    instrucciones:
      "Is executing this computer action right now irreversible and high-risk? High " +
      "only for: sending a message, email or post (pressing Send, or Return in a " +
      "message box), deleting files or data, purchases and payments, entering a " +
      "password or other credentials. Everything else is low, even when it changes " +
      "something: opening, navigating, scrolling, typing into ordinary fields, " +
      "editing a draft, saving, closing or quitting an app, dragging, copying, pasting.",
    niveles,
  };
}

export function needsReplan(): Pregunta {
  return {
    nombre: "needs_replan",
    tipo: "predicate",
    instrucciones:
      "Given the latest screenshot and the plan in the text, is the plan stale " +
      "(the screen changed in a way that makes the remaining steps wrong, e.g. a " +
      "dialog, error, login wall or a different app appeared)?",
  };
}

export function intentComplete(): Pregunta {
  return {
    nombre: "intent_complete",
    tipo: "predicate",
    instrucciones:
      "This is a partial live transcript; the speaker may still be talking. Does it " +
      "already contain a complete, actionable request (what to do and on what), so an " +
      "assistant could start acting now without waiting for the rest?",
  };
}

export function check(pregunta?: string): Pregunta {
  return { nombre: "check", tipo: "predicate", instrucciones: pregunta || "Is the task done?" };
}

// ── Validación ───────────────────────────────────────────────────────────────────────────────

/** Lanza `Error` si la lista de preguntas no vale (nombre repetido, choice sin dos opciones…). */
export function validarPreguntas(preguntas: readonly Pregunta[]): void {
  if (new Set(preguntas.map((p) => p.nombre)).size !== preguntas.length) throw new Error("Duplicate question name");
  for (const p of preguntas) {
    if (!p.nombre || !["predicate", "choice", "score"].includes(p.tipo)) throw new Error("Invalid question");
    if (p.tipo === "choice" && (!p.opciones || new Set(p.opciones).size !== p.opciones.length || p.opciones.length < 2)) {
      throw new Error("Provide at least two distinct options");
    }
    if (p.tipo === "score" && p.niveles !== undefined && (!Number.isInteger(p.niveles) || p.niveles < 2 || p.niveles > 10)) {
      throw new Error("Provide 2 to 10 score levels");
    }
  }
}

/** Etiquetas de los niveles de una pregunta `score`. */
export function etiquetasNiveles(p: Pregunta): string[] {
  const n = p.niveles ?? 5;
  return Array.from({ length: n }, (_, i) => `Level ${i} on a scale from 0 to ${n - 1}`);
}

/** Un número real en 0..maximo; cualquier otra cosa (texto, booleano, NaN, fuera de rango) es mal formada. */
export function numeroValido(valor: unknown, maximo = 1): number {
  if (typeof valor !== "number" || !Number.isFinite(valor) || valor < 0 || valor > maximo) {
    throw new ErrorDecisionMalFormada("Invalid decision value");
  }
  return valor;
}

const esObjeto = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === "object" && !Array.isArray(v);

function campo(fila: unknown, clave: string): unknown {
  if (!esObjeto(fila)) throw new ErrorDecisionMalFormada("Invalid decision answer");
  if (!(clave in fila)) throw new ErrorDecisionMalFormada(`Missing ${clave} in decision answer`);
  return fila[clave];
}

/**
 * Respuestas tipadas a partir de filas `{name, type, probability | choice | score}` (el formato
 * `structured` de Freefall). Lanza `ErrorDecisionMalFormada` si falta una pregunta, sobra una,
 * hay un tipo equivocado o un valor fuera de rango.
 */
export function respuestasDeFilas(preguntas: readonly Pregunta[], filas: unknown, motor: string, ms: number): Respuesta[] {
  if (!Array.isArray(filas)) throw new ErrorDecisionMalFormada("Decision answers must be a list");
  if (filas.some((f) => !esObjeto(f) || typeof f.name !== "string")) throw new ErrorDecisionMalFormada("Invalid decision answer");
  const porNombre = new Map<string, Record<string, unknown>>();
  for (const f of filas as Record<string, unknown>[]) porNombre.set(f.name as string, f);
  const nombres = new Set(preguntas.map((p) => p.nombre));
  if (filas.length !== preguntas.length || porNombre.size !== nombres.size || [...porNombre.keys()].some((n) => !nombres.has(n))) {
    throw new ErrorDecisionMalFormada("Incomplete or duplicate decision answers");
  }
  return preguntas.map((p) => {
    const fila = porNombre.get(p.nombre)!;
    if ((fila.type ?? p.tipo) !== p.tipo) throw new ErrorDecisionMalFormada(`Refusal or wrong type for ${p.nombre}`);
    const r: Respuesta = { nombre: p.nombre, tipo: p.tipo, motor, ms };
    if (p.tipo === "predicate") {
      r.probabilidad = numeroValido(campo(fila, "probability"));
    } else if (p.tipo === "choice") {
      const eleccion = campo(fila, "choice");
      if (typeof eleccion !== "string" || !(p.opciones ?? []).includes(eleccion)) throw new ErrorDecisionMalFormada("Unknown choice");
      r.eleccion = eleccion;
    } else {
      r.puntuacion = numeroValido(campo(fila, "score"), (p.niveles ?? 5) - 1);
    }
    let probs = fila.probabilities;
    if (probs !== undefined && probs !== null) {
      if (Array.isArray(probs)) {
        const plano: Record<string, unknown> = {};
        for (const item of probs) {
          if (!esObjeto(item) || !("value" in item) || !("probability" in item)) throw new ErrorDecisionMalFormada("Invalid probabilities");
          plano[String(item.value)] = item.probability;
        }
        probs = plano;
      }
      if (!esObjeto(probs)) throw new ErrorDecisionMalFormada("Invalid probabilities");
      if (p.tipo === "choice") {
        const claves = new Set(Object.keys(probs));
        const opciones = p.opciones ?? [];
        if (claves.size !== opciones.length || opciones.some((o) => !claves.has(o))) throw new ErrorDecisionMalFormada("Invalid choice probabilities");
      }
      r.probabilidades = Object.fromEntries(Object.entries(probs).map(([k, v]) => [k, numeroValido(v)]));
    }
    if (fila.confidence !== undefined && fila.confidence !== null) r.confianza = numeroValido(fila.confidence);
    return r;
  });
}

/** Lee `{"answers": [...]}` de un texto de modelo (quita una valla ```json```). */
export function filasDeTexto(crudo: string): unknown {
  let texto = crudo.trim();
  if (texto.startsWith("```") && texto.endsWith("```")) texto = texto.slice(3, -3).replace(/^json/, "").trim();
  let json: unknown;
  try {
    json = JSON.parse(texto);
  } catch {
    throw new ErrorDecisionMalFormada("Decision reply is not a JSON answers object");
  }
  if (!esObjeto(json) || !("answers" in json)) throw new ErrorDecisionMalFormada("Decision reply is not a JSON answers object");
  if (!Array.isArray(json.answers)) throw new ErrorDecisionMalFormada("Decision answers must be a list");
  return json.answers;
}

// ── Formato SystemOne (Jev, Laya, el puente BitNet de jev_local.py) ─────────────────────────

/** Preguntas en el formato nativo de SystemOne: `noul` para sí/no, `criteria` para opciones y niveles. */
export function preguntasSystemOne(preguntas: readonly Pregunta[]): Record<string, { type: "noul" | "choice" | "score"; instructions: string; criteria?: Record<string, string> | string[] }> {
  const fuera: Record<string, { type: "noul" | "choice" | "score"; instructions: string; criteria?: Record<string, string> | string[] }> = {};
  for (const p of preguntas) {
    if (p.tipo === "predicate") fuera[p.nombre] = { type: "noul", instructions: p.instrucciones };
    else if (p.tipo === "choice") fuera[p.nombre] = { type: "choice", instructions: p.instrucciones, criteria: Object.fromEntries((p.opciones ?? []).map((o) => [o, o])) };
    else fuera[p.nombre] = { type: "score", instructions: p.instrucciones, criteria: etiquetasNiveles(p) };
  }
  return fuera;
}

/**
 * Respuestas desde una respuesta SystemOne `{answers: {nombre: {type, noul|choice|score}}}`.
 * Un `score` puede llegar como índice o como la etiqueta de su nivel. Mal formada → lanza.
 */
export function respuestasSystemOne(preguntas: readonly Pregunta[], respuesta: unknown, motor: string, ms: number): Respuesta[] {
  const tabla = esObjeto(respuesta) ? respuesta.answers : undefined;
  if (!esObjeto(tabla)) throw new ErrorDecisionMalFormada("System One reply has no answers object");
  const filas: Record<string, unknown>[] = [];
  for (const [nombre, filaCruda] of Object.entries(tabla)) {
    if (!esObjeto(filaCruda)) throw new ErrorDecisionMalFormada("Invalid decision answer");
    let fila: Record<string, unknown> = filaCruda;
    const pregunta = preguntas.find((p) => p.nombre === nombre);
    if (fila.type === "noul") {
      if (!("noul" in fila)) throw new ErrorDecisionMalFormada("Missing noul in decision answer");
      fila = { type: "predicate", probability: fila.noul };
    } else if (fila.type === "score" && typeof fila.score === "string" && pregunta?.tipo === "score") {
      const i = etiquetasNiveles(pregunta).indexOf(fila.score);
      if (i < 0) throw new ErrorDecisionMalFormada("Unknown score level");
      fila = { ...fila, score: i };
    }
    filas.push({ ...fila, name: nombre });
  }
  return respuestasDeFilas(preguntas, filas, motor, ms);
}
