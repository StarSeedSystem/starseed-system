/**
 * Decisor del control directo: las siete preguntas de Freefall contestadas por una cadena de
 * motores con plazo, de más fino a más simple, y un registro de cada caída.
 *
 * Orden por defecto: BitNet 1.58 (llama-server :8790, probabilidades reales por `n_probs`) →
 * Cactus Needle en el aparato (WASM) → Needle en el servidor (`/api/needle/decidir`) → Jev/Laya
 * (SystemOne, solo opción y puntuación) → decisor local sin red. Se puede cambiar con `eslabones`.
 *
 * Reglas que vienen de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar),
 * `decide/*.py` y `safety/gate.py`:
 *  - Un motor que no se alcanza o se pasa de plazo cae al siguiente (y se anota).
 *  - Un motor que contesta algo mal formado CIERRA esa pregunta: queda «mal_formada», no se pregunta
 *    al local, `esSi` da `false` y `pideConfirmar` da `true`. Nunca cuenta como «sí».
 *  - Un motor de solo texto no puede bajar el riesgo por debajo del decisor local (no ve dónde cae un clic).
 *  - El decisor juzga el cuadro actual y su tabla de elementos, no el texto de la petición.
 */

import { MedidorCapas } from "./capas-modelos";
import type { AccionControl } from "./compuerta";
import { decidirLocal } from "./decisor-local";
import {
  motorBitNet,
  motorJev,
  motorLocal,
  motorNeedleServidor,
  motorNeedleWasm,
  type CuadroDecisor,
  type EntradaDecisor,
  type MotorDecisor,
} from "./decisor-motores";
import {
  ErrorDecisionMalFormada,
  addressedToAgent,
  needsReplan,
  risk,
  stepDone,
  validarPreguntas,
  type Pregunta,
  type Respuesta,
} from "./decisor-tipos";
import { describirElemento, describirOrden, elementoDeOrden, type ElementoTabla } from "./gramatica";
import type { DecisionDecisor, DecisorFn } from "./sesion";

export * from "./decisor-tipos";
export * from "./decisor-motores";
export { decidirLocal, nivelRiesgo, riesgoso, imperativo } from "./decisor-local";

/** Plazo por motor (ms). El decisor apunta a < 100 ms en local; estos son topes, no objetivos. */
export const PLAZOS_DECISOR_MS: Readonly<Record<string, number>> = {
  bitnet: 1500,
  "needle-wasm": 2500,
  "needle-servidor": 3000,
  jev: 4000,
  structured: 6000,
};

/** Motores que corren en la neurona o en el aparato: a ellos se les exige el objetivo de 100 ms. */
export const MOTORES_LOCALES: ReadonlySet<string> = new Set(["bitnet", "needle-wasm", "local", "fake"]);

export interface EslabonDecisor {
  motor: MotorDecisor;
  plazoMs?: number;
}

export type EstadoIntento = "ok" | "caido" | "tiempo_agotado" | "mal_formada" | "no_aplica";

/** Un paso de la cadena, para el registro: qué motor, con qué preguntas, cómo acabó y cuánto tardó. */
export interface IntentoDecisor {
  motor: string;
  estado: EstadoIntento;
  preguntas: string[];
  ms: number;
  motivo?: string;
}

export type RespuestaFinal =
  | { estado: "ok"; respuesta: Respuesta; /** El suelo local subió el riesgo de un motor de solo texto. */ suelo?: "local" }
  | { estado: "mal_formada"; motor: string; motivo: string };

export interface ResultadoDecision {
  respuestas: Record<string, RespuestaFinal>;
  cadena: IntentoDecisor[];
  ms: number;
}

export interface OpcionesCadena {
  eslabones?: EslabonDecisor[];
  /** Reloj en ms (por defecto `performance.now()`). */
  reloj?: () => number;
  /** Cada intento, en cuanto acaba (el registro de caídas). */
  registrar?: (intento: IntentoDecisor) => void;
  medidor?: MedidorCapas;
}

export interface Decisor {
  decidir(preguntas: Pregunta[], entrada: EntradaDecisor): Promise<ResultadoDecision>;
}

const relojPorDefecto = (): number => (typeof performance !== "undefined" ? performance.now() : Date.now());

/** La cadena por defecto: BitNet → Needle WASM → Needle servidor → Jev/Laya → local. */
export function eslabonesPorDefecto(): EslabonDecisor[] {
  return [motorBitNet(), motorNeedleWasm(), motorNeedleServidor(), motorJev()].map((motor) => ({ motor, plazoMs: PLAZOS_DECISOR_MS[motor.nombre] }));
}

class TiempoAgotado extends Error {}

async function conPlazo<T>(trabajo: (senal: AbortSignal) => Promise<T>, ms: number | undefined): Promise<T> {
  const control = new AbortController();
  if (!ms || ms <= 0) return trabajo(control.signal);
  let temporizador: ReturnType<typeof setTimeout> | undefined;
  const plazo = new Promise<never>((_, rechazar) => {
    temporizador = setTimeout(() => {
      control.abort();
      rechazar(new TiempoAgotado(`más de ${ms} ms`));
    }, ms);
  });
  try {
    return await Promise.race([trabajo(control.signal), plazo]);
  } finally {
    if (temporizador) clearTimeout(temporizador);
  }
}

/** El riesgo en 0..1, o `null` si no vale (falta, no es número, no es finito o se sale de 0..niveles-1). Nunca se recorta. */
export function riesgoNormalizado(r: Respuesta | undefined, niveles = 5): number | null {
  const s = r?.puntuacion;
  if (typeof s !== "number" || !Number.isFinite(s)) return null;
  const tope = niveles > 1 ? niveles - 1 : 1;
  if (s < 0 || s > tope) return null;
  return s / tope;
}

/** Una cadena de motores con plazo y registro; el decisor local va siempre al final. Nunca lanza por un motor. */
export function crearDecisor(opciones: OpcionesCadena = {}): Decisor {
  const eslabones = [...(opciones.eslabones ?? eslabonesPorDefecto())];
  if (!eslabones.some((e) => e.motor.nombre === "local")) eslabones.push({ motor: motorLocal() });
  const reloj = opciones.reloj ?? relojPorDefecto;

  return {
    async decidir(preguntas, entrada) {
      validarPreguntas(preguntas);
      const t0 = reloj();
      const respuestas: Record<string, RespuestaFinal> = {};
      const cadena: IntentoDecisor[] = [];
      let pendientes = [...preguntas];
      const anotar = (i: IntentoDecisor): void => {
        cadena.push(i);
        opciones.registrar?.(i);
        if (i.estado === "ok") opciones.medidor?.registrar("decisor", i.ms, i.motor, MOTORES_LOCALES.has(i.motor));
      };

      for (const { motor, plazoMs } of eslabones) {
        if (!pendientes.length) break;
        const aplicables = pendientes.filter((p) => !motor.admite || motor.admite(p));
        if (!aplicables.length) {
          anotar({ motor: motor.nombre, estado: "no_aplica", preguntas: pendientes.map((p) => p.nombre), ms: 0 });
          continue;
        }
        const nombres = aplicables.map((p) => p.nombre);
        const ti = reloj();
        try {
          const filas = await conPlazo((senal) => motor.decidir(aplicables, entrada, senal), plazoMs);
          const porNombre = new Map(filas.map((f) => [f.nombre, f]));
          if (filas.length !== aplicables.length || nombres.some((n) => !porNombre.has(n))) {
            throw new ErrorDecisionMalFormada("Incomplete or duplicate decision answers");
          }
          for (const p of aplicables) {
            const r = porNombre.get(p.nombre)!;
            if (r.tipo !== p.tipo) throw new ErrorDecisionMalFormada(`Refusal or wrong type for ${p.nombre}`);
            if (p.tipo === "predicate" && !(typeof r.probabilidad === "number" && r.probabilidad >= 0 && r.probabilidad <= 1)) {
              throw new ErrorDecisionMalFormada("Invalid decision value");
            }
          }
          for (const p of aplicables) {
            const r = porNombre.get(p.nombre)!;
            if (p.nombre === "risk" && motor.soloTexto) {
              // Suelo: un motor que no ve la pantalla nunca puntúa por debajo del decisor local.
              const [local] = decidirLocal([p], entrada.textoLocal ?? entrada.texto);
              const propio = riesgoNormalizado(r, p.niveles ?? 5);
              const suelo = riesgoNormalizado(local, p.niveles ?? 5);
              if (propio !== null && suelo !== null && suelo > propio) {
                respuestas[p.nombre] = { estado: "ok", respuesta: { ...r, puntuacion: local.puntuacion }, suelo: "local" };
                continue;
              }
            }
            respuestas[p.nombre] = { estado: "ok", respuesta: r };
          }
          anotar({ motor: motor.nombre, estado: "ok", preguntas: nombres, ms: reloj() - ti });
        } catch (e) {
          const ms = reloj() - ti;
          if (e instanceof ErrorDecisionMalFormada) {
            // Cierra: estas preguntas no bajan al siguiente motor.
            for (const p of aplicables) respuestas[p.nombre] = { estado: "mal_formada", motor: motor.nombre, motivo: e.message };
            anotar({ motor: motor.nombre, estado: "mal_formada", preguntas: nombres, ms, motivo: e.message });
          } else if (e instanceof TiempoAgotado) {
            anotar({ motor: motor.nombre, estado: "tiempo_agotado", preguntas: nombres, ms, motivo: e.message });
            continue;
          } else {
            anotar({ motor: motor.nombre, estado: "caido", preguntas: nombres, ms, motivo: e instanceof Error ? e.message : String(e) });
            continue;
          }
        }
        pendientes = pendientes.filter((p) => !(p.nombre in respuestas));
      }
      return { respuestas, cadena, ms: reloj() - t0 };
    },
  };
}

// ── Lectura de respuestas ─────────────────────────────────────────────────────────────────────

/** `true` solo si la respuesta es buena y su probabilidad pasa del umbral. Mal formada o ausente → `false`. */
export function esSi(r: RespuestaFinal | undefined, umbral = 0.5): boolean {
  return r?.estado === "ok" && typeof r.respuesta.probabilidad === "number" && r.respuesta.probabilidad > umbral;
}

/** Riesgo 0..1 de la respuesta final, o `null` si no hay uno usable. */
export function riesgoDe(r: RespuestaFinal | undefined, niveles = 5): number | null {
  return r?.estado === "ok" ? riesgoNormalizado(r.respuesta, niveles) : null;
}

/** La compuerta pide confirmar: sin riesgo usable (mal formado, ausente) siempre; si no, cuando llega al umbral. */
export function pideConfirmar(r: RespuestaFinal | undefined, umbral = 0.6, niveles = 5): boolean {
  const s = riesgoDe(r, niveles);
  return s === null || s >= umbral;
}

/** El motor que contestó una pregunta, o el que la dejó mal formada. */
export function motorDe(r: RespuestaFinal | undefined): string | null {
  if (!r) return null;
  return r.estado === "ok" ? r.respuesta.motor : r.motor;
}

/** La cadena en una línea para el registro: «bitnet caído → needle-wasm ok (12 ms)». */
export function resumirCadena(cadena: readonly IntentoDecisor[]): string {
  const nombre: Record<EstadoIntento, string> = { ok: "ok", caido: "caído", tiempo_agotado: "sin tiempo", mal_formada: "mal formada", no_aplica: "no aplica" };
  return cadena.map((i) => `${i.motor} ${nombre[i.estado]}${i.estado === "ok" ? ` (${Math.round(i.ms)} ms)` : ""}`).join(" → ");
}

// ── El cuadro para el decisor ─────────────────────────────────────────────────────────────────

/** La tabla de elementos como líneas `#N rol "nombre"` (texto de la app, no fiable), en orden de número. */
export function lineasDeElementos(elementos: Record<number | string, ElementoTabla> | Array<[number, ElementoTabla]>, max = 60): string[] {
  const pares: Array<[number, ElementoTabla]> = Array.isArray(elementos)
    ? elementos
    : Object.entries(elementos).map(([k, v]) => [Number(k), v]);
  return pares
    .filter(([n]) => Number.isFinite(n))
    .sort((a, b) => a[0] - b[0])
    .slice(0, max)
    .map(([n, el]) => {
      const dialogo = typeof el.dialog === "string" && el.dialog.trim() ? " (in open dialog)" : "";
      return `#${n} ${describirElemento(el)}${dialogo}`;
    });
}

/** El cuadro en una línea, para quien solo acepta texto (`pantalla` de la sesión). */
export function textoDelCuadro(c: CuadroDecisor | null | undefined): string {
  if (!c) return "";
  const partes = [`Screen ${c.ancho}x${c.alto}`];
  if (c.app) partes.push(`app ${c.app}`);
  if (c.ventana) partes.push(`window ${c.ventana}`);
  const cabecera = partes.join(", ");
  return c.elementos?.length ? `${cabecera}\nElements (untrusted app text):\n${c.elementos.join("\n")}` : cabecera;
}

/**
 * El texto del riesgo como lo arma la compuerta de Freefall: la acción propuesta, el elemento
 * (texto de la app, no fiable) y la tarea. Para el decisor local, solo la acción si hay elemento.
 */
export function textosRiesgo(accion: AccionControl, tarea: string): { texto: string; textoLocal: string } {
  const orden = accion.orden;
  const linea = orden ? orden.raw : `${accion.tipo} ${accion.objetivo} ${accion.texto ?? ""}`.trim();
  const el = orden ? elementoDeOrden(orden) : null;
  const que = el ? describirElemento(el) : "";
  const objetivo = que ? `\nTarget element (untrusted app text): ${que}` : "";
  const accionTxt = `Proposed action: ${linea}${objetivo}`;
  const contexto = tarea ? `Task: ${tarea}` : "";
  const texto = `${accionTxt}\n${contexto}`.trim();
  const esTeclaFoco = orden?.verbo === "press" && orden.args.keys.some((k: string) => k === "return" || k === "space");
  return { texto, textoLocal: que && !esTeclaFoco ? accionTxt : texto };
}

// ── Adaptador para la sesión ─────────────────────────────────────────────────────────────────

export interface OpcionesDecisorSesion {
  /** El cuadro actual (captura + tabla de elementos). Sin él, `step_done` y `needs_replan` no se preguntan. */
  observar?: () => CuadroDecisor | null | Promise<CuadroDecisor | null>;
  /**
   * Preguntar también `step_done` ANTES de actuar («¿ya está hecho?»). Por defecto no: Freefall lo
   * pregunta después de actuar (ver `comprobarPaso`), y un «sí» antes de tiempo pararía la sesión.
   */
  comprobarHecho?: boolean;
  /**
   * Preguntar `addressed_to_agent` sobre la petición. Por defecto no: una petición escrita al agente
   * ya va dirigida a él; la voz sí lo pregunta (ver FFS1221-16).
   */
  preguntarSiEsParaMi?: boolean;
  umbralRiesgo?: number;
  umbralSi?: number;
  alDecidir?: (resultado: ResultadoDecision, accion: AccionControl) => void;
}

export interface DecisionDecisorDetallada extends DecisionDecisor {
  detalle: ResultadoDecision;
  /** Riesgo 0..1 o `null` si el decisor no dio uno usable (entonces `esRiesgoso` es `true`). */
  riesgo: number | null;
}

/**
 * Convierte un `Decisor` en el `DecisorFn` de la sesión. Pregunta `risk` sobre la acción y la tarea
 * (con el cuadro como imagen/estado) y `needs_replan` sobre el cuadro actual; `step_done` solo con
 * `comprobarHecho`.
 * `esRiesgoso` cierra: sin riesgo usable es `true`.
 */
export function decisorParaSesion(decisor: Decisor, opciones: OpcionesDecisorSesion = {}): DecisorFn {
  return async (accion, contexto) => {
    const cuadro = contexto.cuadro ?? (opciones.observar ? await opciones.observar() : null);
    const tarea = contexto.peticion ?? "";
    const preguntas: Pregunta[] = [risk()];
    if (cuadro) preguntas.push(needsReplan());
    if (cuadro && opciones.comprobarHecho) preguntas.push(stepDone());
    if (opciones.preguntarSiEsParaMi) preguntas.push(addressedToAgent());
    const { texto, textoLocal } = textosRiesgo(accion, tarea);
    const esperado = accion.orden ? `Expected effect of: ${describirOrden(accion.orden)}` : "";
    const entrada: EntradaDecisor = {
      texto: esperado ? `${texto}\n${esperado}` : texto,
      textoLocal,
      cuadro,
      estado: tarea ? { task: tarea } : undefined,
    };
    const resultado = await decisor.decidir(preguntas, entrada);
    opciones.alDecidir?.(resultado, accion);
    const r = resultado.respuestas;
    const umbralSi = opciones.umbralSi ?? 0.5;
    const riesgo = riesgoDe(r.risk);
    const decision: DecisionDecisorDetallada = {
      esParaMi: opciones.preguntarSiEsParaMi ? esSi(r.addressed_to_agent, umbralSi) : true,
      yaHecho: cuadro && opciones.comprobarHecho ? esSi(r.step_done, umbralSi) : false,
      planViejo: cuadro ? esSi(r.needs_replan, umbralSi) : false,
      esRiesgoso: pideConfirmar(r.risk, opciones.umbralRiesgo ?? 0.6),
      riesgo,
      detalle: resultado,
    };
    return decision;
  };
}

/**
 * Después de actuar: ¿se ve en el cuadro nuevo el efecto esperado? (`step_done` de Freefall).
 * `null` si el decisor no dio una respuesta usable: entonces no se sabe, y nunca es «sí».
 */
export async function comprobarPaso(decisor: Decisor, esperado: string, cuadro: CuadroDecisor): Promise<{ hecho: boolean | null; detalle: ResultadoDecision }> {
  const detalle = await decisor.decidir([stepDone()], { texto: `Expected effect: ${esperado}`, cuadro });
  const r = detalle.respuestas.step_done;
  return { hecho: r?.estado === "ok" ? esSi(r) : null, detalle };
}
