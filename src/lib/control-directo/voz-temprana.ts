/**
 * Voz incremental: empezar a actuar mientras hablas.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `src/freefall/audio/early.py` y `tests/test_voice_partial_cancel.py`.
 *
 * Con parciales cada ~1 s, decide arrancar cuando hay ≥ 4 palabras estables y
 * confianza ≥ 0,7, o antes si el parcial ya es una frase del reflejo completa
 * («baja», «siguiente pestaña»); si el final contradice lo arrancado, devuelve
 * `cancelar`. Un parcial viejo (> 3 s) se ignora.
 */

import { reconocerFrase } from "./instantaneas";
import { limpiarTranscripcion } from "./voz-texto";
import type { Intencion } from "./instantaneas-base";

export type { Intencion };

/** Resultado de la decisión temprana. */
export type DecisionTemprana =
  | { tipo: "esperar" }
  | { tipo: "arrancar"; intencion: Intencion; parcial: string }
  | { tipo: "cancelar"; motivo: string }
  | { tipo: "ignorado"; motivo: "parcial_viejo" };

/** Parcial de transcripción con metadata. */
export interface Parcial {
  /** Texto bruto del parcial. */
  texto: string;
  /** Confianza del reconocedor (0–1). */
  confianza: number;
  /** Marca de tiempo en ms (performance.now() o Date.now()). */
  timestamp: number;
  /** `true` si es el parcial final (el usuario terminó de hablar). */
  esFinal?: boolean;
}

/** Opciones para `decidirTemprano`. */
export interface OpcionesTempranas {
  /** Umbral de palabras estables para arrancar (por defecto 4). */
  minPalabras?: number;
  /** Umbral de confianza para arrancar por palabras (por defecto 0.7). */
  minConfianza?: number;
  /** Ventana de validez del parcial en ms (por defecto 3000). */
  maxEdadMs?: number;
  /** Referencia de tiempo "ahora" en ms (por defecto Date.now()). En tests se usa un valor fijo. */
  ahora?: number;
  /** Opciones del reflejo (app, plataforma, último scroll…). */
  opcionesReflejo?: Parameters<typeof reconocerFrase>[1];
}

/** Nombres de carpetas/apps comunes en español que se consideran "completos" para open. */
const NOMBRES_CONOCIDOS_OPEN = new Set([
  "documentos",
  "descargas",
  "escritorio",
  "imagenes",
  "imágenes",
  "musica",
  "música",
  "videos",
  "vídeos",
  "papelera",
  "aplicaciones",
  "aplicaciones",
  "safari",
  "chrome",
  "firefox",
  "finder",
  "terminal",
  "configuracion",
  "configuración",
  "ajustes",
  "preferencias",
]);

/** Tipos de intención que son "instantáneos" (auto-arrancan en reflejo sin umbral de palabras). */
const INTENCIONES_INSTANTANEAS = new Set<Intencion["tipo"]>([
  "scroll",
  "click",
  "press",
  "dock",
  "repeat",
]);

function normalizar(texto: string): string {
  return limpiarTranscripcion(texto)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[¡!¿?,.;:]/g, "")
    .trim();
}

function contarPalabras(texto: string): number {
  return texto.split(/\s+/).filter(Boolean).length;
}

function esOpenType(intencion: Intencion | null): intencion is Intencion & ({ tipo: "open" } | { tipo: "type" }) {
  return intencion !== null && (intencion.tipo === "open" || intencion.tipo === "type");
}

function esInstantanea(intencion: Intencion | null): boolean {
  return intencion !== null && INTENCIONES_INSTANTANEAS.has(intencion.tipo);
}

function argumentoSustancial(intencion: Intencion): boolean {
  if (!esOpenType(intencion)) return true;
  const n = normalizar(intencion.texto);
  if (intencion.tipo === "open") return NOMBRES_CONOCIDOS_OPEN.has(n) || n.length >= 5;
  return true;
}

function esComandoDirectoOpenType(texto: string, intencion: Intencion | null): boolean {
  if (!esOpenType(intencion)) return false;
  return contarPalabras(texto) <= 3 && argumentoSustancial(intencion);
}

function mismaIntencion(a: Intencion | null, b: Intencion | null): boolean {
  if (!a || !b) return false;
  if (a.tipo !== b.tipo) return false;
  const tipo = a.tipo;
  if (tipo === "open" || tipo === "type") return (a as Extract<Intencion, { tipo: "open" | "type" }>).texto === (b as Extract<Intencion, { tipo: "open" | "type" }>).texto;
  if (tipo === "scroll") return (a as Extract<Intencion, { tipo: "scroll" }>).dx === (b as Extract<Intencion, { tipo: "scroll" }>).dx && (a as Extract<Intencion, { tipo: "scroll" }>).dy === (b as Extract<Intencion, { tipo: "scroll" }>).dy && (a as Extract<Intencion, { tipo: "scroll" }>).paginas === (b as Extract<Intencion, { tipo: "scroll" }>).paginas;
  if (tipo === "press") return (a as Extract<Intencion, { tipo: "press" }>).teclas.join("+") === (b as Extract<Intencion, { tipo: "press" }>).teclas.join("+");
  if (tipo === "click") return (a as Extract<Intencion, { tipo: "click" }>).boton === (b as Extract<Intencion, { tipo: "click" }>).boton && (a as Extract<Intencion, { tipo: "click" }>).cuenta === (b as Extract<Intencion, { tipo: "click" }>).cuenta;
  if (tipo === "repeat") return (a as Extract<Intencion, { tipo: "repeat" }>).dx === (b as Extract<Intencion, { tipo: "repeat" }>).dx && (a as Extract<Intencion, { tipo: "repeat" }>).dy === (b as Extract<Intencion, { tipo: "repeat" }>).dy && (a as Extract<Intencion, { tipo: "repeat" }>).escala === (b as Extract<Intencion, { tipo: "repeat" }>).escala;
  if (tipo === "dock") return (a as Extract<Intencion, { tipo: "dock" }>).accion === (b as Extract<Intencion, { tipo: "dock" }>).accion;
  return false;
}

function hubieraArrancado(parcial: Parcial, intencion: Intencion | null, opciones: OpcionesTempranas): boolean {
  const { minPalabras = 4, minConfianza = 0.7 } = opciones;
  const instantanea = esInstantanea(intencion);
  const directoOpenType = esComandoDirectoOpenType(parcial.texto, intencion);
  const cumplePalabras = contarPalabras(parcial.texto) >= minPalabras && parcial.confianza >= minConfianza;
  return instantanea || directoOpenType || cumplePalabras;
}

/**
 * Decide si arrancar, esperar, cancelar o ignorar basándose en los parciales
 * recibidos hasta ahora. Se llama con cada nuevo parcial (~1 s).
 */
export function decidirTemprano(parciales: Parcial[], opciones: OpcionesTempranas = {}): DecisionTemprana {
  const { minPalabras = 4, minConfianza = 0.7, maxEdadMs = 3000, opcionesReflejo = {}, ahora = Date.now() } = opciones;

  if (!parciales.length) return { tipo: "esperar" };

  const ultimo = parciales[parciales.length - 1];
  const edad = ahora - ultimo.timestamp;

  // 4. Parcial viejo (> 3 s) se ignora
  if (edad > maxEdadMs) return { tipo: "ignorado", motivo: "parcial_viejo" };

  // Si es el parcial final, verificamos contradicción con lo que se hubiera arrancado antes
  if (ultimo.esFinal) {
    const intencionFinal = reconocerFrase(limpiarTranscripcion(ultimo.texto), opcionesReflejo);
    // Buscar si ya habíamos decidido arrancar en un parcial previo no viejo
    for (let i = parciales.length - 2; i >= 0; i--) {
      const p = parciales[i];
      if (ahora - p.timestamp > maxEdadMs) continue;
      const intencionParcial = reconocerFrase(limpiarTranscripcion(p.texto), opcionesReflejo);
      // Solo cancelar si el final TIENE intención y contradice lo arrancado
      if (intencionParcial && hubieraArrancado(p, intencionParcial, opciones) && intencionFinal && !mismaIntencion(intencionParcial, intencionFinal)) {
        return { tipo: "cancelar", motivo: "contradiccion_final" };
      }
    }
    return { tipo: "esperar" };
  }

  // 1. Intención instantánea (scroll, click, press, dock, repeat) → arrancar ya
  const intencion = reconocerFrase(limpiarTranscripcion(ultimo.texto), opcionesReflejo);
  if (esInstantanea(intencion)) {
    return { tipo: "arrancar", intencion: intencion!, parcial: ultimo.texto };
  }

  // 2. Comando directo open/type (verbo + nombre conocido, ≤3 palabras) → arrancar ya
  if (esComandoDirectoOpenType(ultimo.texto, intencion)) {
    return { tipo: "arrancar", intencion: intencion!, parcial: ultimo.texto };
  }

  // 3. ≥ 4 palabras estables Y confianza ≥ 0.7 → arrancar (si el reflejo lo reconoce)
  const palabras = contarPalabras(ultimo.texto);
  if (palabras >= minPalabras && ultimo.confianza >= minConfianza) {
    const intencionPalabras = reconocerFrase(limpiarTranscripcion(ultimo.texto), opcionesReflejo);
    if (intencionPalabras) return { tipo: "arrancar", intencion: intencionPalabras, parcial: ultimo.texto };
  }

  return { tipo: "esperar" };
}

/**
 * Versión simplificada para uso directo con un solo parcial (no array).
 * Útil cuando se recibe un parcial cada segundo y se quiere decidir al vuelo.
 */
export function decidirTempranoUno(parcial: Parcial, opciones: OpcionesTempranas = {}): DecisionTemprana {
  return decidirTemprano([parcial], opciones);
}
