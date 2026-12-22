/**
 * Registro local de sesión en JSONL y su lector. Nunca guarda la petición, lo tecleado, campos ni
 * motivos. No escribe en disco ni envía nada.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */
import type { EventoSesion, LineaPlan } from "./sesion";
import { FINALES_REANUDABLES, type EstadoFinal, type RelojesAccion } from "./sesion-turnos";

type Base = { t: number; sesion: string };
type DeLinea = Base & { turno: number; verbo: string; largo?: number };

export type EventoRegistro =
  | (Base & { ev: "session" })
  | (Base & { ev: "turn"; turno: number })
  | (DeLinea & { ev: "line"; indice: number; veredicto: string; origen: string; ejecutada: boolean; simulada: boolean; codigo?: string; relojes: RelojesAccion | null })
  | (Base & { ev: "timing"; turno: number; indice: number; relojes: RelojesAccion })
  | (DeLinea & { ev: "confirm" })
  | (Base & { ev: "run_done"; final: EstadoFinal; tokens: number | null; costeUsd: number | null });

/** `tokens`: los de la sesión; `usdPorMillon`: sin él no hay coste; `ahora`: ms desde 1970. */
export type OpcionesRegistro = { tokens?: () => number; usdPorMillon?: number; ahora?: () => number };

/** Solo estos verbos se anotan: la primera palabra de una línea rechazada puede ser texto privado. */
const VERBOS = new Set("move double click drag scroll inspect copy press hold release open type say done note point wait task circle arrow underline highlight box draw clear dock".split(" "));
const RELOJES = ["observacion", "transporte", "inferencia", "envio", "respuesta", "retorno", "linea", "total"];

const numero = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const relojesDe = (r: object) => Object.fromEntries(RELOJES.map((k) => [k, numero((r as Record<string, unknown>)[k])])) as unknown as RelojesAccion;

/** El verbo de una línea y, si teclea, cuántos caracteres. Nunca el texto. */
function resumen(linea: string): { verbo: string; largo?: number } {
  const [, palabra = "", resto = ""] = /^\s*(\S+)\s*([\s\S]*)$/.exec(linea) ?? [];
  if (!VERBOS.has(palabra)) return { verbo: "otro" };
  if (palabra !== "type") return { verbo: palabra };
  const texto = resto.replace(/^#\d+\s*/, "").replace(/^"([\s\S]*)"$/, "$1");
  return { verbo: palabra, largo: Array.from(texto).length };
}

/** Acumula en memoria las líneas JSONL; `alEvento` se pasa tal cual a la sesión. */
export function registroDeEventos(opciones: OpcionesRegistro = {}) {
  const ahora = opciones.ahora ?? Date.now;
  const lineas: string[] = [];
  /** Cada línea del plan con los relojes ya escritos: la respuesta y el retorno llegan después. */
  let vistas: Array<{ entrada: LineaPlan; escrito: string }> = [];
  let sesion = "";
  let cuenta = 0;
  let turno = 0;
  let indice = 0;
  let cierre: EstadoFinal | null = null;

  const escribir = (e: EventoRegistro) => lineas.push(JSON.stringify(e));
  const base = (): Base => ({ t: ahora(), sesion });

  function alEvento(e: EventoSesion): void {
    // Sesión nueva: la primera, tras un final definitivo, o si los números vuelven atrás.
    const atras = cierre !== null && ((e.tipo === "turno" && e.turno <= turno) || (e.tipo === "linea" && e.linea.indice <= indice));
    if (!sesion || (cierre !== null && !FINALES_REANUDABLES.has(cierre)) || atras) {
      sesion = `${ahora().toString(36)}-${++cuenta}`;
      vistas = [];
      turno = indice = 0;
      escribir({ ev: "session", ...base() });
    }
    cierre = null;
    if (e.tipo === "turno") {
      turno = e.turno;
      escribir({ ev: "turn", ...base(), turno });
    } else if (e.tipo === "linea") {
      const l = e.linea;
      indice = l.indice;
      const relojes = l.relojes ? relojesDe(l.relojes) : null;
      vistas.push({ entrada: l, escrito: JSON.stringify(relojes) });
      const codigo = l.codigo && /^[a-z_]{1,40}$/.test(l.codigo) ? l.codigo : undefined;
      const { veredicto, origen, ejecutada, simulada } = l;
      escribir({ ev: "line", ...base(), turno: l.turno, indice, ...resumen(l.linea), veredicto, origen, ejecutada, simulada, codigo, relojes });
    } else if (e.tipo === "confirmacion") {
      escribir({ ev: "confirm", ...base(), turno: e.pendiente.turno, ...resumen(e.pendiente.linea) });
    } else {
      for (const v of vistas) {
        const relojes = v.entrada.relojes ? relojesDe(v.entrada.relojes) : null;
        if (!relojes || JSON.stringify(relojes) === v.escrito) continue;
        v.escrito = JSON.stringify(relojes);
        escribir({ ev: "timing", ...base(), turno: v.entrada.turno, indice: v.entrada.indice, relojes });
      }
      const tokens = numero(opciones.tokens?.());
      const precio = numero(opciones.usdPorMillon);
      const costeUsd = tokens === null || precio === null ? null : (tokens * precio) / 1_000_000;
      escribir({ ev: "run_done", ...base(), final: e.final, tokens, costeUsd });
      cierre = e.final;
    }
  }
  return { alEvento, lineas, texto: () => lineas.map((l) => `${l}\n`).join("") };
}

/** Campos obligatorios de cada evento, además de `ev`, `t` y `sesion`. */
const FORMA: Record<string, Record<string, string>> = {
  session: {}, turn: { turno: "number" }, confirm: { turno: "number", verbo: "string" }, timing: { turno: "number", indice: "number" }, run_done: { final: "string" },
  line: { turno: "number", indice: "number", verbo: "string", veredicto: "string", origen: "string", ejecutada: "boolean", simulada: "boolean" },
};
function leerLinea(linea: string): EventoRegistro[] {
  try {
    const o = JSON.parse(linea) as Record<string, unknown>;
    if (!Object.prototype.hasOwnProperty.call(FORMA, String(o.ev))) return [];
    const forma = { ev: "string", t: "number", sesion: "string", ...FORMA[String(o.ev)] };
    if (Object.entries(forma).some(([k, tipo]) => typeof o[k] !== tipo)) return [];
    const e: Record<string, unknown> = Object.fromEntries(Object.keys(forma).map((k) => [k, o[k]]));
    if (typeof o.largo === "number") e.largo = o.largo;
    if (typeof o.codigo === "string") e.codigo = o.codigo;
    const relojes = o.relojes && typeof o.relojes === "object" ? relojesDe(o.relojes) : null;
    if (o.ev === "timing" && !relojes) return [];
    if (o.ev === "line" || o.ev === "timing") e.relojes = relojes;
    if (o.ev === "run_done") Object.assign(e, { tokens: numero(o.tokens), costeUsd: numero(o.costeUsd) });
    return [e as unknown as EventoRegistro];
  } catch {
    return []; // Línea cortada o que no es un objeto JSON.
  }
}
/** Valida línea a línea (BOM, última línea cortada, campos y eventos desconocidos). Nunca lanza. */
export function leerRegistro(texto: string): EventoRegistro[] {
  return typeof texto === "string" ? texto.replace(/^﻿/, "").split("\n").flatMap(leerLinea) : [];
}
