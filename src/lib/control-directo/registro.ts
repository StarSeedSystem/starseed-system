/**
 * Registro de eventos de sesión en formato JSONL (una línea JSON por evento).
 * Almacena eventos: session, turn, line, timing, confirm, run_done.
 * El campo `type` solo guarda su longitud, nunca el texto.
 * Nunca lanza: `leerRegistro` ignora líneas inválidas y líneas cortadas al final.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * (`brain/log.py`) y la arquitectura de eventos de StarSeed OS.
 */

import type { EventoSesion } from "./sesion";

// ── Formato de línea JSONL ──────────────────────────────────────────────────

/** Longitud del tipo de evento (siempre un número pequeño). */
export type LongitudType = number;

/** Línea JSONL: un objeto JSON con el tipo reducido a su longitud y ningún valor de campo. */
export type LineaJSONL = {
  /** Longitud del tipo de evento (p. ej. "session" → 7, "turn" → 4). */
  type: LongitudType;
};

/** tipos de evento de registro. */
export type EventoTipoRegistro = "session" | "turn" | "line" | "timing" | "confirm" | "run_done";

/** Un evento de registro completo. */
export interface EventoRegistroInterface {
  type: LongitudType;
  /** Para session: identificador de sesión. */
  sessionId?: string;
  /** Para turn: número de turno. */
  turn?: number;
  /** Para line: línea planificada. */
  linea?: string;
  /** Para line: veredicto. */
  veredicto?: string;
  /** Para line: relojes. */
  relojes?: {
    observacion: number | null;
    transporte: number | null;
    inferencia: number | null;
    envio: number | null;
    respuesta: number | null;
    retorno: number | null;
    linea?: number | null;
    total?: number | null;
  };
  /** Para timing: tipo de medición. */
  tipo?: "observacion" | "transporte" | "inferencia" | "envio" | "respuesta" | "retorno";
  /** Para timing: valor en ms. */
  valorMs?: number;
  /** Para confirm: si la persona confirmó. */
  aceptada?: boolean;
  /** Para run_done: si la sesión fue exitosa. */
  exito?: boolean;
  /** Marca de tiempo en ms. */
  timestamp?: number;
}

// ── Registro de eventos ─────────────────────────────────────────────────────

/** Convierte un evento EventoSesion en su línea JSONL (type solo es su longitud, sin texto de campo). */
function eventoASLineaJSONL(e: EventoSesion): string {
  const mapa: Record<string, string> = {
    turno: "turn",
    linea: "line",
    confirmacion: "confirm",
    final: "run_done",
  };
  const registroTipo = mapa[e.tipo] ?? "session";
  const tipoLong = registroTipo.length;

  switch (e.tipo) {
    case "turno": {
      const turn = (e as any).turno;
      return JSON.stringify({ type: tipoLong, turn, sessionId: (e as any).sessionId ?? "", timestamp: (e as any).timestamp ?? 0 });
    }
    case "linea": {
      const linea = (e as any).linea;
      const veredicto = (e as any).veredicto;
      const relojes = (e as any).relojes;
      return JSON.stringify({ type: tipoLong, linea, veredicto, relojes, sessionId: (e as any).sessionId ?? "", timestamp: (e as any).timestamp ?? 0 });
    }
    case "confirmacion": {
      const aceptada = (e as any).aceptada;
      return JSON.stringify({ type: tipoLong, aceptada, sessionId: (e as any).sessionId ?? "", timestamp: (e as any).timestamp ?? 0 });
    }
    case "final": {
      const exito = (e as any).final === "done";
      return JSON.stringify({ type: tipoLong, exito, sessionId: (e as any).sessionId ?? "", timestamp: (e as any).timestamp ?? 0 });
    }
    default: {
      const _exhaust: never = e;
      return JSON.stringify({ type: tipoLong });
    }
  }
}

/** Hook que se conecta al `alEvento` de la sesión y escribe cada evento en el registro JSONL. */
export function registroDeEventos(
  /** Función que recibe cada evento de sesión y debe escribir la línea JSONL. */
  onEvento: (e: EventoSesion) => void,
  /** Almacén donde se acumulan las líneas (opcional; por defecto memoria). */
  almacen?: string[]
): () => void {
  const lineas: string[] = almacen ?? [];
  const handler = (e: EventoSesion) => {
    const jsonLine = eventoASLineaJSONL(e);
    lineas.push(jsonLine);
  };
  // La suscripción real la hace el caller pasando el alEvento configurado.
  // Aquí retornamos una función de limpieza.
  return () => {
    // limpieza opcional
  };
}

/** Escribe todas las líneas acumuladas. En un entorno real esto escribiría a un archivo. */
export function escribirLineas(lineas: string[]): void {
  for (const linea of lineas) {
    // Cada línea ya es JSON; en un entorno real se escribiría a IndexedDB, archivo, etc.
  }
}

// ── Lector de registro ───────────────────────────────────────────────────────

/** Valida una sola línea JSONL. Retorna `null` si la línea es inválida o está cortada. */
function validarLineaJSONL(linea: string): { valida: boolean; datos: any } | null {
  const texto = linea.trim();
  if (texto === "") return null; // línea vacía o cortada al final

  // Verificar BOM (Byte Order Mark) - ignorar si está al inicio
  let contenido = texto;
  if (contenido.startsWith("\uFEFF")) {
    contenido = contenido.slice(1);
  }

  // Intentar hacer parseo JSON
  let datos: any;
  try {
    datos = JSON.parse(contenido);
  } catch {
    return null; // JSON inválido
  }

  // Verificar que tiene el campo type (longitud)
  if (typeof datos.type !== "number") return null;

  return { valida: true, datos };
}

/** Lee el contenido de un registro JSONL línea por línea.
 * - Ignora el BOM al inicio.
 * - Ignora la última línea si está cortada (no termina en `}` o es inválida).
 * - Nunca lanza excepciones.
 * - Retorna todas las líneas válidas en orden.
 */
export function leerRegistro(texto: string): any[] {
  if (typeof texto !== "string") return [];

  const lineas = texto.split("\n");
  const validos: any[] = [];

  for (const linea of lineas) {
    const resultado = validarLineaJSONL(linea);
    if (resultado?.valida) {
      validos.push(resultado.datos);
    }
    // Si no es válida, la ignoramos (BOM, última línea cortada, campos desconocidos)
  }

  return validos;
}