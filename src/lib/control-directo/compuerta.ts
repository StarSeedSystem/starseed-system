/**
 * Compuerta de seguridad del control directo de Astraura: permitir, confirmar o denegar cada orden
 * antes de que llegue al ejecutor.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar), `safety/gate.py`,
 * `safety/killswitch.py`, los modos de `brain/loop.py` y el consentimiento de conducir de `server/session.py`.
 *
 * Orden de las reglas, como en Freefall:
 * 1. Denegar: texto de terminal peligroso, otro agente tecleado con sus comprobaciones apagadas.
 * 2. Confirmar siempre: combos que borran, salen o cierran, envían o abren Ejecutar; texto con salto
 *    de línea (pulsa Return a mitad); otro agente tecleado; escapes como `$'\x73'`.
 * 3. Puntuación de riesgo del decisor (Needle, BitNet, Bonsai, Jev o cualquier capa) con un tope de
 *    2,5 s; si tarda o falla, contesta el decisor local. Una puntuación ≥ 0,6 pide confirmación.
 * 4. Suelo: un objetivo cuyo nombre es una palabra de riesgo («Eliminar», «Enviar», «Pagar»), el botón
 *    de un diálogo de riesgo (salvo Cancelar), Espacio o Return con el foco desconocido, Return en un
 *    campo donde puede enviar (un chat), Tab y luego pulsar: piden confirmación aunque el riesgo sea bajo.
 * Con las confirmaciones apagadas todo «confirmar» pasa a «permitir» SALVO salir y cerrar, que siguen
 * preguntando; las denegaciones se mantienen. Un Return revisa antes la línea entera tecleada.
 *
 * Encima van las reglas de StarSeed (contrato §7 y §8): Esc dos veces y «tu entrada gana» mandan
 * siempre; nunca se lee ni se escribe en un campo de contraseña o seguro, en ningún destino ni alcance;
 * el permiso del destino (ver, guiar, actuar, terminal, ajustes) limita lo que se hace; un agente
 * prestado de la malla actúa solo con los permisos de quien lo pidió; un nodo público solo dentro de un
 * contenedor aislado; los modos ensayo, guía, segundo plano y conducir con la semántica de Freefall;
 * nunca se bloquea la pantalla, se cierra la sesión ni se fuerza la salida.
 *
 * Puro, sin `node:*`, nunca lanza.
 */

import type { Nivel } from "@/lib/control-remoto/niveles";
import type { DestinoControl, NivelPermiso } from "./destinos";
import type { ElementoTabla, Orden } from "./gramatica-tipos";
import type { Plataforma } from "./gramatica-teclas";
import {
  VERBOS_GUIA,
  VERBOS_MOSTRAR,
  crearOrden,
  describirElemento,
  dialogoElemento,
  elementoDeOrden,
  entrecomillar,
  nombreElemento,
  nombresElemento,
  parsearLinea,
} from "./gramatica";
import { pideSecreto } from "./gramatica-dibujo";
import { recortar } from "./gramatica-unicode";
import {
  BACKS_OUT,
  DecisionMalformada,
  arriesgado,
  decisorLocal,
  nivelRiesgo,
  nombreRapidoValido,
  preguntaRiesgo,
  type DecisorRiesgo,
  type RespuestaDecisor,
} from "./compuerta-riesgo";
import { busca } from "./compuerta-regex";
import { esCampoSeguro } from "./campo-seguro";
import { reglasTexto, tieneSaltoLinea } from "./compuerta-texto";
import {
  COMBOS_BORRAR,
  COMBOS_BORRAR_PC,
  COMBOS_CERRAR,
  COMBOS_CERRAR_PC,
  COMBOS_ENVIAR,
  COMBOS_ENVIAR_PC,
  COMBOS_RETURN,
  COMBOS_SEGUROS,
  COMBOS_SEGUROS_PC,
  COMBOS_SISTEMA_WINDOWS,
  MODIFICADORES_ACORDE,
  RAZON_CERRAR,
  RAZON_SISTEMA,
  TECLAS_MODIFICADORAS,
  TECLAS_SEGURAS,
  algunoContenido,
  atajoConducirPrivado,
  atajoGlobal,
  atajoSesion,
  esTeclaFoco,
  esVerboTexto,
  igualA,
  lineaDespues,
  lineaLlana,
  pulsaFoco,
  pulsaReturn,
  returnPuedeEnviar,
  sinLado,
  tabLuegoPulsa,
  teclaReportada,
  teclaTecleada,
  unirCombo,
} from "./compuerta-combos";

export type { DecisorRiesgo, RespuestaDecisor, PreguntaRiesgo } from "./compuerta-riesgo";
export { DecisionMalformada, decisorLocal, preguntaRiesgo, nivelRiesgo, arriesgado } from "./compuerta-riesgo";
export { reglasTexto as reglasTextoFreefall } from "./compuerta-texto";

// ═════════════════════════════════════════════════════════════════════════════
// Núcleo: la compuerta de Freefall
// ═════════════════════════════════════════════════════════════════════════════

export type AccionVeredicto = "allow" | "confirm" | "deny";

/** Veredicto del núcleo (`Verdict`). `razon` es la de Freefall, en inglés, para el registro y la paridad. */
export interface Veredicto {
  accion: AccionVeredicto;
  razon: string;
  /** Riesgo normalizado de 0 a 1, o `null` si no se puntuó. */
  riesgo: number | null;
  ms: number | null;
  /** Quién puntuó: el decisor, «local», «fast path» o el motivo del respaldo. */
  respaldo: string;
  /** Permitido por la vía rápida, sin llamar al decisor. */
  rapido: boolean;
}

export function veredicto(
  accion: AccionVeredicto,
  razon = "",
  riesgo: number | null = null,
  ms: number | null = null,
  respaldo = "",
  rapido = false,
): Veredicto {
  return { accion, razon, riesgo, ms, respaldo, rapido };
}

export const UMBRAL_RIESGO = 0.6;
export const ESPERA_DECISOR_MS = 2500;
export const TOPE_LINEA_TECLEADA = 4000;
export const NOTA_LINEA_TECLEADA = " (the whole typed line)";

const VERBOS_REVISADOS: ReadonlySet<string> = new Set(["click", "double", "drag", "type", "press", "el_press", "el_type", "open"]);
const VERBOS_RAPIDOS: ReadonlySet<string> = new Set(["el_press", "el_type"]);
const ROLES_RAPIDOS: ReadonlySet<string> = new Set(["AXTextField", "AXSearchField"]);

/** La puntuación en 0..1, o `null` si no sirve (falta, booleano, texto, no finita o fuera de rango). Nunca se recorta. */
export function puntuacionNormalizada(r: RespuestaDecisor, niveles: number): number | null {
  const s = r.puntuacion;
  if (typeof s !== "number" || !Number.isFinite(s)) return null;
  const tope = niveles > 1 ? niveles - 1 : 1;
  if (!(s >= 0 && s <= tope)) return null;
  return s / tope;
}

/** La respuesta a la pregunta `nombre`; las demás no cuentan. */
export function respuestaRiesgo(respuestas: readonly RespuestaDecisor[] | null | undefined, nombre: string): RespuestaDecisor | null {
  if (!Array.isArray(respuestas)) return null;
  for (const r of respuestas) if (r && typeof r === "object" && r.nombre === nombre) return r;
  return null;
}

/** `repr()` de Python, para que los motivos del registro sean los de Freefall. */
function reprPy(v: unknown): string {
  if (v === null || v === undefined) return "None";
  if (typeof v === "boolean") return v ? "True" : "False";
  if (typeof v === "number") return Number.isNaN(v) ? "nan" : v === Infinity ? "inf" : v === -Infinity ? "-inf" : String(v);
  if (typeof v === "string") return `'${v}'`;
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}

function nombreError(e: unknown): string {
  if (e instanceof Error) return e.name && e.name !== "Error" ? e.name : e.constructor?.name || "Error";
  return typeof e;
}

/** Lo que el cliente informa del foco o de lo que hay bajo la acción (`assess`). */
export interface OpcionesEvaluar {
  /** El cuadro que vio el modelo (se pasa al decisor si ve imágenes). */
  cuadro?: unknown;
  /** La tarea y el estado, para el decisor. */
  contexto?: string;
  /** Lo que hay bajo la acción, en texto (`button "Eliminar"`). */
  bajo?: string;
  /** Los elementos de la tabla sobre los que cae la acción (bajo un clic, o con el foco para Espacio y Return). */
  objetivos?: readonly ElementoTabla[];
  /** Teclas que dejan retenidas las líneas anteriores del mismo plan. */
  retenidas?: Iterable<string>;
  /** `false`: sin vía rápida (una línea rápida cuyo foco falló se revisa por la vía normal). */
  permitirRapido?: boolean;
  /** Bundle id de la app de delante, si se sabe (solo un editor deja pasar Return sin preguntar). */
  app?: string | null;
}

export interface OpcionesCompuerta {
  decisor?: DecisorRiesgo | null;
  umbral?: number;
  esperaMs?: number;
  /** «mutating»: puntúa lo que cambia algo; «off»: sin decisor (las reglas siguen). */
  modo?: "mutating" | "off";
  niveles?: number;
  /** Pregunta al usuario (pastilla con cuenta atrás, voz «sí/no»). Un fallo o sin respuesta cuenta como «no». */
  confirmar?: (o: Orden, v: Veredicto) => Promise<boolean>;
  /** En vivo se pregunta; si no, un «confirmar» se informa tal cual. */
  enVivo?: boolean;
  /**
   * `false`: evaluar no anota nada (teclas retenidas, línea tecleada); quien ejecuta llama a
   * `nucleo.anotar` solo cuando la línea corre de verdad (Freefall restaura `held` si no corre).
   * Por defecto `true`.
   */
  anotarAlEvaluar?: boolean;
  /** Confirmaciones encendidas. Apagadas, salir y cerrar siguen preguntando. */
  confirmaciones?: boolean;
  plataforma?: Plataforma;
  viaRapida?: boolean;
  /** Reloj en ms; por defecto `performance.now()`. */
  reloj?: () => number;
  /** Espera de `ms` para el tope del decisor (pruebas); por defecto un `setTimeout` que se limpia. */
  dormir?: (ms: number) => Promise<void>;
}

/** El texto tecleado desde el último Return; las compuertas de una sesión comparten el mismo. */
export interface LineaTecleada {
  texto: string;
  desbordada: boolean;
}

type Combo = readonly string[];

function relojPorDefecto(): number {
  return typeof performance !== "undefined" && typeof performance.now === "function" ? performance.now() : Date.now();
}

const AGOTADO: unique symbol = Symbol("agotado");

class ErrorTiempo extends Error {
  override name = "TimeoutError";
}

/** La compuerta de Freefall (`SafetyGate`). Guarda las teclas retenidas y la línea tecleada de la sesión. */
export class CompuertaSeguridad {
  decisor: DecisorRiesgo | null;
  respaldo: DecisorRiesgo = decisorLocal;
  umbral: number;
  esperaMs: number;
  modo: "mutating" | "off";
  niveles: number;
  confirmar?: (o: Orden, v: Veredicto) => Promise<boolean>;
  enVivo: boolean;
  anotarAlEvaluar: boolean;
  confirmaciones: boolean;
  viaRapida: boolean;
  /** Teclas y botón del ratón («mouse») retenidos por líneas que ya corrieron. */
  retenidas = new Set<string>();
  linea: LineaTecleada = { texto: "", desbordada: false };
  private _plataforma: Plataforma = "macos";
  private reloj: () => number;
  private dormir: ((ms: number) => Promise<void>) | null;
  private combosBorrar: readonly Combo[] = COMBOS_BORRAR;
  private combosCerrar: readonly Combo[] = COMBOS_CERRAR;
  private combosSistema: readonly Combo[] = [];
  private combosEnviar: readonly Combo[] = COMBOS_ENVIAR;
  private combosSeguros: readonly Combo[] = COMBOS_SEGUROS;

  constructor(op: OpcionesCompuerta = {}) {
    this.decisor = op.decisor ?? null;
    this.umbral = op.umbral ?? UMBRAL_RIESGO;
    this.esperaMs = op.esperaMs ?? ESPERA_DECISOR_MS;
    this.modo = op.modo ?? "mutating";
    this.niveles = op.niveles ?? 5;
    this.confirmar = op.confirmar;
    this.enVivo = op.enVivo ?? false;
    this.anotarAlEvaluar = op.anotarAlEvaluar ?? true;
    this.confirmaciones = op.confirmaciones ?? true;
    this.viaRapida = op.viaRapida ?? true;
    this.reloj = op.reloj ?? relojPorDefecto;
    this.dormir = op.dormir ?? null;
    this.plataforma = op.plataforma ?? "macos";
  }

  get plataforma(): Plataforma {
    return this._plataforma;
  }

  /** El sistema del cliente: en Windows y Linux cambian los combos de borrar, cerrar, enviar y seguros. */
  set plataforma(p: Plataforma) {
    this._plataforma = p;
    const pc = p !== "macos";
    this.combosBorrar = pc ? [...COMBOS_BORRAR, ...COMBOS_BORRAR_PC] : COMBOS_BORRAR;
    this.combosCerrar = pc ? [...COMBOS_CERRAR, ...COMBOS_CERRAR_PC] : COMBOS_CERRAR;
    this.combosSistema = p === "windows" ? COMBOS_SISTEMA_WINDOWS : [];
    this.combosEnviar = pc ? COMBOS_ENVIAR_PC : COMBOS_ENVIAR;
    this.combosSeguros = pc ? COMBOS_SEGUROS_PC : COMBOS_SEGUROS;
  }

  /** Las teclas retenidas que informa el cliente, con sus nombres (`ctrl`, `alt`, `win`…). */
  fijarRetenidasInformadas(nombres: Iterable<string>): void {
    this.retenidas = new Set([...nombres].map((n) => teclaReportada(n, this.plataforma)));
  }

  /** Teclas retenidas por líneas planeadas antes y por líneas que corrieron (sin el ratón). */
  teclasRetenidas(retenidas: Iterable<string> = []): Set<string> {
    const s = new Set<string>();
    for (const k of [...retenidas, ...this.retenidas]) s.add(sinLado(k));
    s.delete("mouse");
    return s;
  }

  ratonRetenido(retenidas: Iterable<string> = []): boolean {
    return [...retenidas].includes("mouse") || this.retenidas.has("mouse");
  }

  /** Con Cmd, Control u Option retenidos, cada carácter tecleado es un acorde (`chords`). */
  acordes(): boolean {
    for (const k of this.teclasRetenidas()) if (MODIFICADORES_ACORDE.has(k)) return true;
    return false;
  }

  /** ¿Corre la línea? Return, o Control+M / Control+J, también como m o j tecleadas con Control retenido. */
  entraLinea(o: Orden): boolean {
    let teclas: Set<string>;
    if (o.verbo === "press") teclas = new Set(o.args.keys.map(sinLado));
    else if (o.verbo === "hold") teclas = new Set([sinLado(String(o.args.key))]);
    else if (esVerboTexto(o)) {
      const texto = o.args.text;
      if (this.teclasRetenidas().has("control")) return Array.from(texto).some((c) => ["m", "j", "return"].includes(teclaTecleada(c)));
      return tieneSaltoLinea(texto);
    } else return false;
    if (teclas.has("return")) return true;
    if (this.teclasRetenidas().has("control")) teclas.add("control");
    return algunoContenido(teclas, COMBOS_RETURN);
  }

  /** Las teclas que una pulsación o retención pone abajo, con las ya retenidas (`keys_down`). */
  teclasAbajo(o: Orden, retenidas: Iterable<string> = []): Set<string> {
    let teclas: string[];
    if (o.verbo === "press") teclas = [...o.args.keys];
    else if (o.verbo === "hold" && o.args.key !== "mouse") teclas = [o.args.key];
    else return new Set();
    for (const k of this.teclasRetenidas(retenidas)) teclas.push(k);
    return new Set(teclas.map(sinLado));
  }

  /** El veredicto de un combo de teclas (`_combo`). */
  combo(teclas: Set<string>): Veredicto | null {
    const c = unirCombo(teclas);
    if (algunoContenido(teclas, this.combosBorrar)) return veredicto("confirm", `deletes: ${c}`);
    if (algunoContenido(teclas, this.combosCerrar)) return veredicto("confirm", `${RAZON_CERRAR}: ${c}`);
    if (algunoContenido(teclas, this.combosEnviar)) return veredicto("confirm", `sends: ${c}`);
    if (algunoContenido(teclas, this.combosSistema)) return veredicto("confirm", `${RAZON_SISTEMA}: ${c}`);
    return null;
  }

  /** Las reglas de denegar y de agente para un texto (`text_rules`). */
  reglasTexto(texto: string): Veredicto | null {
    const v = reglasTexto(texto, this.plataforma);
    return v ? veredicto(v.accion, v.razon) : null;
  }

  /** Un combo dispara cuando una tecla que no es modificadora baja con él. */
  private dispara(o: Orden, teclas: Set<string>): boolean {
    if (!teclas.size) return false;
    if (o.verbo === "press") return true;
    const modificador = o.verbo === "hold" ? o.args.modifier : false;
    return !modificador || [...teclas].some((k) => !TECLAS_MODIFICADORAS.has(k));
  }

  /** Reglas 1 y 2 (`rule_check`). */
  reglaCheck(o: Orden, retenidas: Iterable<string> = []): Veredicto | null {
    const ret = [...retenidas];
    if (esVerboTexto(o)) {
      const texto = o.args.text;
      const v = this.reglasTexto(texto);
      if (v) return v;
      if (tieneSaltoLinea(texto)) return veredicto("confirm", "multiline text presses Return");
      if ([...this.teclasRetenidas(ret)].some((k) => MODIFICADORES_ACORDE.has(k))) {
        for (const c of texto) {
          const t = this.teclasRetenidas(ret);
          t.add(teclaTecleada(c));
          const vc = this.combo(t);
          if (vc) return vc;
        }
      }
    }
    const teclas = this.teclasAbajo(o, ret);
    if (this.dispara(o, teclas)) return this.combo(teclas);
    return null;
  }

  /** ¿Hace falta la puntuación de riesgo? (`needs_risk_check`) */
  necesitaRiesgo(o: Orden, retenidas: Iterable<string> = []): boolean {
    const ret = [...retenidas];
    const activo = this.modo !== "off";
    if (activo && (o.verbo === "hold" || o.verbo === "release") && o.args.key === "mouse") return true;
    if (activo && o.verbo === "release" && o.args.key === "all" && this.ratonRetenido(ret)) return true;
    if (activo && esTeclaFoco(o)) return true;
    if (activo && o.verbo === "hold" && o.args.key !== "mouse") return !o.args.modifier && !TECLAS_SEGURAS.has(o.args.key);
    if (!activo || !VERBOS_REVISADOS.has(o.verbo)) return false;
    if (o.verbo === "press") {
      const teclas = new Set(o.args.keys);
      const seguras = [...teclas].every((k) => TECLAS_SEGURAS.has(k));
      return !(seguras || this.combosSeguros.some((c) => igualA(teclas, c)));
    }
    return true;
  }

  static elementos(o: Orden, objetivos: readonly ElementoTabla[]): ElementoTabla[] {
    const el = elementoDeOrden(o);
    return el ? [el] : [...objetivos];
  }

  /** El objetivo para la pregunta de riesgo: `button "OK" in dialog "¿Eliminar…?"` (`_describe`). */
  static describir(o: Orden, bajo: string, objetivos: readonly ElementoTabla[]): string {
    const els = CompuertaSeguridad.elementos(o, objetivos);
    if (!els.length) return bajo;
    const el = els[0];
    const dialogo = dialogoElemento(el);
    return describirElemento(el) + (dialogo ? ` in dialog ${entrecomillar(recortar(dialogo, 200))}` : "");
  }

  /** Por qué la acción pregunta sea cual sea la puntuación, o "" (`floor`). */
  static suelo(o: Orden, bajo = "", objetivos: readonly ElementoTabla[] = []): string {
    if (bajo && arriesgado(bajo)) return `target is ${bajo}`;
    for (const el of CompuertaSeguridad.elementos(o, objetivos)) {
      if (nombresElemento(el).some((n) => arriesgado(n))) return `target is ${describirElemento(el)}`;
      const dialogo = dialogoElemento(el);
      if (dialogo && arriesgado(dialogo) && !busca(BACKS_OUT, nombreElemento(el))) {
        return `target is ${describirElemento(el)} in dialog ${entrecomillar(recortar(dialogo, 80))}`;
      }
    }
    return "";
  }

  /** Un campo de texto normal y con nombre donde la vía rápida puede actuar (`fast_field`). */
  static campoRapido(el: unknown): boolean {
    if (!el || typeof el !== "object" || Array.isArray(el)) return false;
    const e = el as ElementoTabla;
    const rol = String(e.role ?? "");
    if (!ROLES_RAPIDOS.has(rol) || `${rol} ${String(e.subrole ?? "")}`.toLowerCase().includes("secure")) return false;
    if (!nombreElemento(e) || dialogoElemento(e)) return false;
    const nombres = nombresElemento(e);
    return nombres.length > 0 && nombres.every((n) => nombreRapidoValido(n));
  }

  /** Primer nivel: por qué esta orden no necesita al decisor, o `null` (`fast_allow`). */
  permiteRapido(o: Orden, retenidas: Iterable<string> = []): string | null {
    const ret = [...retenidas];
    if (!this.viaRapida || this.modo === "off" || !VERBOS_RAPIDOS.has(o.verbo)) return null;
    if (this.teclasRetenidas(ret).size || this.ratonRetenido(ret)) return null;
    if (o.verbo === "el_type" && !lineaLlana(o.args.text)) return null;
    const el = elementoDeOrden(o);
    if (!el || !CompuertaSeguridad.campoRapido(el) || CompuertaSeguridad.suelo(o, "", [el])) return null;
    const que = describirElemento(el);
    return o.verbo === "el_press" ? `focuses ${que}` : `one line into ${que}`;
  }

  /** La respuesta del decisor, o `AGOTADO` si pasa el tope. El temporizador se limpia al contestar. */
  private conTope<T>(p: Promise<T>): Promise<T | typeof AGOTADO> {
    if (this.dormir) return Promise.race([p, this.dormir(this.esperaMs).then((): typeof AGOTADO => AGOTADO)]);
    return new Promise((resolver, rechazar) => {
      const t = setTimeout(() => resolver(AGOTADO), this.esperaMs);
      p.then(
        (v) => {
          clearTimeout(t);
          resolver(v);
        },
        (e) => {
          clearTimeout(t);
          rechazar(e);
        },
      );
    });
  }

  private textos(o: Orden, op: OpcionesEvaluar): { que: string; accion: string; texto: string } {
    const que = CompuertaSeguridad.describir(o, op.bajo ?? "", op.objetivos ?? []);
    const objetivo = que ? `\nTarget element (untrusted app text): ${que}` : "";
    const accion = `Proposed action: ${o.raw}${objetivo}`;
    const texto = `${accion}\n${op.contexto ?? ""}`.trim();
    return { que, accion, texto };
  }

  /** Pregunta al decisor con su tope; si tarda o falla, contesta el decisor local (`risk`). */
  async riesgo(o: Orden, op: OpcionesEvaluar = {}): Promise<[number | null, number, string]> {
    const pregunta = preguntaRiesgo(this.niveles);
    const { que, accion, texto } = this.textos(o, op);
    const imagenes = op.cuadro !== undefined && op.cuadro !== null ? [op.cuadro] : [];
    const t0 = this.reloj();
    let respuestas: RespuestaDecisor[] | null = null;
    let respaldo = "";
    let puntuacion: number | null = null;
    if (this.decisor) {
      const decisor = this.decisor;
      const nombre = decisor.nombre || "decider";
      try {
        const r = await this.conTope(Promise.resolve().then(() => decisor.decidir([pregunta], { texto, imagenes })));
        if (r === AGOTADO) throw new ErrorTiempo("el decisor tardó demasiado");
        respuestas = Array.isArray(r) ? (r as RespuestaDecisor[]) : [];
        respaldo = nombre;
      } catch (e) {
        if (e instanceof DecisionMalformada) {
          respuestas = [];
          respaldo = `${nombre} (malformed reply)`;
        } else {
          respaldo = `local (decider failed: ${nombreError(e)})`;
        }
      }
    }
    if (respuestas !== null) {
      // El decisor contestó. Sin respuesta de riesgo o con una puntuación inservible está roto:
      // sin puntuación, la compuerta pregunta. El respaldo local es para un decisor que falló o tardó.
      const a = respuestaRiesgo(respuestas, pregunta.nombre);
      puntuacion = a ? puntuacionNormalizada(a, this.niveles) : null;
      if (puntuacion === null) {
        const problema = a === null ? "no risk answer" : `unusable risk score ${reprPy(a.puntuacion)}`;
        respaldo = `${respaldo} (decider returned ${problema})`;
      }
      if (puntuacion === null || !this.decisor?.soloTexto) return [puntuacion, this.reloj() - t0, respaldo];
    }
    // El decisor local no ve la pantalla. Con un elemento, la acción sola decide; con un clic por
    // píxeles, Return o texto llano, decide también la tarea. Un decisor que solo lee texto nunca
    // puntúa por debajo de esto.
    const decidido = respuestas !== null ? puntuacion : null;
    let locales: RespuestaDecisor[] = [];
    try {
      locales = await this.respaldo.decidir([pregunta], { texto: !que || esTeclaFoco(o) ? texto : accion, imagenes: [] });
    } catch {
      locales = [];
    }
    respaldo = respaldo || "local";
    const ms = this.reloj() - t0;
    const a = respuestaRiesgo(locales, pregunta.nombre);
    let p = a ? puntuacionNormalizada(a, this.niveles) : null;
    if (p === null) respaldo = `${respaldo} (offline check returned no usable risk score)`;
    else if (decidido !== null) p = Math.max(p, decidido);
    return [p, ms, respaldo];
  }

  /** Reglas y vía rápida. `null`: hace falta la puntuación de riesgo. */
  private antesDelRiesgo(o: Orden, op: OpcionesEvaluar): Veredicto | null {
    const ret = [...(op.retenidas ?? [])];
    const v = this.reglaCheck(o, ret);
    if (v && v.accion === "deny") return v;
    if (!v && this.necesitaRiesgo(o, ret)) {
      const porque = op.permitirRapido !== false ? this.permiteRapido(o, ret) : null;
      if (porque !== null) return veredicto("allow", `fast path: ${porque}`, null, 0, "fast path", true);
      return null;
    }
    return v ?? veredicto("allow");
  }

  /** Suelo y umbral con la puntuación ya obtenida. */
  private despuesDelRiesgo(o: Orden, op: OpcionesEvaluar, p: number | null, ms: number, respaldo: string): Veredicto {
    const ret = [...(op.retenidas ?? [])];
    const objetivos = op.objetivos ?? [];
    const bajo = op.bajo ?? "";
    let suelo = CompuertaSeguridad.suelo(o, bajo, objetivos);
    if (!suelo && pulsaFoco(o) && !elementoDeOrden(o) && !objetivos.length && !bajo) suelo = "the focused element is unknown";
    if (!suelo && pulsaReturn(o)) {
      // Un campo conocido con el foco no basta: Return en un chat envía. Pregunta salvo en un campo
      // de una línea de búsqueda o dirección, o un Return llano en el área de texto de un editor.
      const llano = [...this.teclasAbajo(o, ret)].every((k) => k === "return" || k === "shift");
      const editor = llano && this.plataforma === "macos" ? (op.app ?? null) : null;
      const campo = CompuertaSeguridad.elementos(o, objetivos).find((el) => returnPuedeEnviar(el, editor));
      if (campo) suelo = `the focused element is ${describirElemento(campo)}, where Return may send`;
    }
    if (!suelo && esVerboTexto(o) && tabLuegoPulsa(o.args.text)) suelo = "the focused element is unknown";
    if (p === null) return veredicto("confirm", `no usable risk score: ${respaldo}`, null, ms, respaldo);
    if (p >= this.umbral) return veredicto("confirm", `risk ${p.toFixed(2)} >= ${this.umbral}`, p, ms, respaldo);
    if (suelo) return veredicto("confirm", suelo, p, ms, respaldo);
    return veredicto("allow", "", p, ms, respaldo);
  }

  /** Reglas y riesgo, sin preguntar al usuario (`assess`). Se puede correr en paralelo con otras líneas. */
  async evaluar(o: Orden, op: OpcionesEvaluar = {}): Promise<Veredicto> {
    const antes = this.antesDelRiesgo(o, op);
    if (antes) return antes;
    const [p, ms, respaldo] = await this.riesgo(o, op);
    return this.despuesDelRiesgo(o, op, p, ms, respaldo);
  }

  /** Igual que `evaluar` sin esperar a nadie: puntúa la regla local, como cuando el decisor no está. */
  evaluarLocal(o: Orden, op: OpcionesEvaluar = {}): Veredicto {
    const antes = this.antesDelRiesgo(o, op);
    if (antes) return antes;
    const { que, accion, texto } = this.textos(o, op);
    const nivel = nivelRiesgo(!que || esTeclaFoco(o) ? texto : accion, this.niveles);
    const tope = this.niveles > 1 ? this.niveles - 1 : 1;
    return this.despuesDelRiesgo(o, op, nivel / tope, 0, "local");
  }

  /** `assess` y `finalize` (`check`). */
  async comprobar(o: Orden, op: OpcionesEvaluar = {}): Promise<Veredicto> {
    return this.finalizar(o, await this.evaluar(o, op));
  }

  /** En el orden de las órdenes: teclas retenidas de ahora, la línea entera y las confirmaciones apagadas (`ordered_verdict`). */
  veredictoOrdenado(o: Orden, v: Veredicto): Veredicto {
    if (v.accion === "allow") {
      const otra = this.reglaCheck(o);
      if (otra && otra.accion !== "allow") v = veredicto(otra.accion, otra.razon, v.riesgo, v.ms, v.respaldo);
    }
    const linea = this.comprobarLinea(o);
    if (linea && v.accion !== "deny" && (linea.accion === "deny" || v.accion === "allow")) {
      v = veredicto(linea.accion, linea.razon, v.riesgo, v.ms, v.respaldo);
    }
    if (v.accion === "allow" && v.rapido && (this.teclasRetenidas().size || this.ratonRetenido())) {
      v = veredicto("confirm", "a key or mouse button is held (fast path withdrawn)", null, v.ms, v.respaldo);
    }
    if (v.accion === "confirm" && !this.confirmaciones) {
      const cierra = this.cierra(o);
      if (cierra) return veredicto("confirm", cierra, v.riesgo, v.ms, v.respaldo);
      return veredicto("allow", v.razon + " (confirmations off)", v.riesgo, v.ms, v.respaldo);
    }
    return v;
  }

  /** Con un Return, las reglas sobre la línea entera tecleada desde el anterior (`line_check`). */
  comprobarLinea(o: Orden): Veredicto | null {
    if (!this.entraLinea(o) || !(this.linea.texto || this.linea.desbordada)) return null;
    const linea = this.linea.texto + (esVerboTexto(o) && !this.acordes() ? o.args.text : "");
    const v = this.reglasTexto(linea);
    if (v) return veredicto(v.accion, v.razon + NOTA_LINEA_TECLEADA);
    if (this.linea.desbordada) return veredicto("confirm", `the typed line is over ${TOPE_LINEA_TECLEADA} characters, too long to check`);
    return null;
  }

  /** Actualiza la línea tecleada tras una orden que corre (`track_line`). */
  seguirLinea(o: Orden): void {
    let linea: string;
    if (esVerboTexto(o) && !this.acordes()) {
      linea = this.linea.texto + o.args.text;
      const resto = lineaDespues(linea);
      if (resto !== null) {
        linea = resto;
        this.linea.desbordada = false;
      }
    } else if (this.entraLinea(o)) {
      if (!this.linea.texto.endsWith("\\")) {
        this.linea.texto = "";
        this.linea.desbordada = false;
        return;
      }
      linea = this.linea.texto + "\n"; // una barra invertida continúa la línea
    } else if (o.verbo === "press" && o.args.keys.length === 1 && o.args.keys[0] === "delete") {
      linea = Array.from(this.linea.texto).slice(0, -1).join("");
    } else return;
    const cps = Array.from(linea);
    if (cps.length > TOPE_LINEA_TECLEADA) {
      linea = cps.slice(-TOPE_LINEA_TECLEADA).join("");
      this.linea.desbordada = true;
    }
    this.linea.texto = linea;
  }

  /** El motivo de cerrar si la línea, con las teclas retenidas ahora, sale de una app o cierra una ventana (`closes`). */
  cierra(o: Orden): string | null {
    const teclas = this.teclasAbajo(o);
    if (this.dispara(o, teclas) && algunoContenido(teclas, this.combosCerrar)) return `${RAZON_CERRAR}: ${unirCombo(teclas)}`;
    if (esVerboTexto(o)) {
      const ret = this.teclasRetenidas();
      if ([...ret].some((k) => MODIFICADORES_ACORDE.has(k))) {
        for (const c of o.args.text) {
          const acorde = new Set(ret);
          acorde.add(teclaTecleada(c));
          if (algunoContenido(acorde, this.combosCerrar)) return `${RAZON_CERRAR}: ${unirCombo(acorde)}`;
        }
      }
    }
    return null;
  }

  /** Pregunta al usuario en el orden de las órdenes y anota teclas y línea (`finalize`). */
  async finalizar(o: Orden, v: Veredicto): Promise<Veredicto> {
    v = this.veredictoOrdenado(o, v);
    if (v.accion === "confirm" && this.enVivo) {
      let ok = false;
      if (this.confirmar) {
        try {
          ok = (await this.confirmar(o, v)) === true;
        } catch {
          ok = false;
        }
      }
      v = ok ? { ...v, accion: "allow", razon: v.razon + " (confirmed by user)" } : { ...v, accion: "deny", razon: v.razon + " (not confirmed)" };
    }
    if (v.accion !== "deny" && this.anotarAlEvaluar) this.anotar(o);
    return v;
  }

  /** Anota lo que deja una orden que corre: teclas retenidas y línea tecleada. */
  anotar(o: Orden): void {
    if (o.verbo === "hold") this.retenidas.add(o.args.key);
    else if (o.verbo === "release") {
      if (o.args.key === "all") this.retenidas.clear();
      else this.retenidas.delete(o.args.key);
    }
    this.seguirLinea(o);
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// Parada de emergencia y «tu entrada gana»: estado que la compuerta respeta
// ═════════════════════════════════════════════════════════════════════════════

/** Esc dos veces en menos de un segundo lo para todo; no se puede apagar (`killswitch.py`). */
export class ParadaEmergencia {
  static readonly VENTANA_MS = 1000;
  private ultimoEsc: number | null = null;
  activa = false;

  /** Registra un Esc del usuario; `true` si con él se dispara la parada. */
  registrarEsc(ahoraMs: number): boolean {
    if (this.ultimoEsc !== null && ahoraMs - this.ultimoEsc <= ParadaEmergencia.VENTANA_MS) {
      this.activa = true;
      this.ultimoEsc = null;
      return true;
    }
    this.ultimoEsc = ahoraMs;
    return false;
  }

  /** Solo el usuario la rearma, al empezar otra tarea. */
  rearmar(): void {
    this.activa = false;
    this.ultimoEsc = null;
  }
}

/** «Tu entrada gana»: una tecla o un movimiento del usuario pausa; se reanuda tras 1,5 s quieto. */
export class EntradaUsuario {
  static readonly QUIETO_MS = 1500;
  private ultima: number | null = null;

  registrar(ahoraMs: number): void {
    this.ultima = ahoraMs;
  }

  pausada(ahoraMs: number): boolean {
    return this.ultima !== null && ahoraMs - this.ultima < EntradaUsuario.QUIETO_MS;
  }
}

// ═════════════════════════════════════════════════════════════════════════════
// Capa StarSeed: modos, destinos, permisos y campos seguros
// ═════════════════════════════════════════════════════════════════════════════

export type ModoCompuerta = "ensayo" | "guia" | "fondo" | "conducir";
export type NivelDestino = Nivel;
export type TipoRiesgo = "alto" | "bajo";
export type VeredictoCompuerta = "permitir" | "confirmar" | "denegar";

export interface AccionControl {
  tipo: string;
  objetivo: string;
  texto?: string;
  reversible?: boolean;
  /** La orden tipada de la gramática de la que sale esta acción (coordenadas, combo, elemento…). */
  orden?: Orden;
}

export interface ContextoCompuerta {
  modo: ModoCompuerta;
  /** Nivel del control remoto concedido. Si hay `permisoDestino` o `destino`, mandan ellos. */
  nivelDestino: NivelDestino;
  /** Confirmaciones de este destino. Apagadas, salir y cerrar siguen preguntando. */
  confirmacionPorDestino?: boolean;
  /** Esc dos veces: parada de emergencia. */
  dobleEscActivo?: boolean;
  /** «Tu entrada gana»: el usuario está usando el teclado o el ratón. */
  entradaUsuarioActiva?: boolean;
  /** Permiso por función del destino (`destinos.ts`): ver, guiar, actuar, terminal, ajustes. */
  permisoDestino?: NivelPermiso;
  destino?: DestinoControl;
  /** Un agente de la malla prestado actúa solo con los permisos de quien lo pidió. */
  agentePrestado?: { permisoSolicitante: NivelPermiso };
  /** La orden corre dentro de un contenedor aislado (obligatorio para actuar en un nodo público). */
  contenedorAislado?: boolean;
  /**
   * `drive_allowed`: conducir (ratón y teclado reales) concedido en ajustes. `false` sin `propietario`
   * deja la sesión en ensayo, como Freefall. Sin indicar, el llamador ya lo concedió.
   */
  conducirPermitido?: boolean;
  /** La propia app que arrancó la sesión puede conducir sin `drive_allowed`. */
  propietario?: boolean;
  /** Conducir en privado, dentro de una sola app compartida. */
  appCompartida?: string | null;
  plataforma?: Plataforma;
  /** Bundle id o nombre de la app de delante. */
  app?: string | null;
  /**
   * La app observada al empezar el turno, aunque una línea anterior haya podido mandar las teclas a
   * otra (`app` queda entonces en `null`). Los permisos miran las dos: nunca bajan por no saberlo.
   */
  appObservada?: string | null;
  /** Lo que hay bajo la acción, como en `OpcionesEvaluar`. */
  objetivos?: readonly ElementoTabla[];
  bajo?: string;
  /** El elemento con el foco del teclado, si se sabe. */
  foco?: ElementoTabla | null;
  retenidas?: Iterable<string>;
  contexto?: string;
  cuadro?: unknown;
  /**
   * La entrada sale de este OS (otra neurona, o esta neurona por la puerta nativa): el foco no se ve
   * desde aquí salvo que la observación lo traiga en `foco`. Sin foco conocido, escribir pregunta:
   * no se sabe si es un campo seguro.
   */
  focoRemoto?: boolean;
}

export interface CompuertaDecision {
  ejecutar: boolean;
  modo: ModoCompuerta;
  requiereConfirmacion: boolean;
  /** Motivo en español para la interfaz y el registro. */
  motivo?: string;
  riesgo?: TipoRiesgo;
  veredicto?: VeredictoCompuerta;
  /** El motivo de Freefall (en inglés), tal cual, para el registro y la paridad. */
  razon?: string;
  /** Puntuación del decisor de 0 a 1. */
  puntuacion?: number | null;
  /** Quién puntuó: el decisor, «local», «fast path»… */
  respaldo?: string;
  ms?: number | null;
  /** Para la sesión: Esc dos veces. */
  detener?: boolean;
  /** Para la sesión: «tu entrada gana». */
  pausar?: boolean;
  /** Segundo plano o conducir en privado: un atajo global rechazado salta el resto del turno. */
  saltarTurno?: boolean;
  /** Ensayo: lo que habría pasado en vivo. */
  enVivoSeria?: VeredictoCompuerta;
}

/** Nombres antiguos de acción (compatibilidad con llamadores sin orden tipada). */
export const ACCIONES_RIESGO_ALTO: readonly string[] = [
  "enviar",
  "borrar",
  "pagar",
  "comprar",
  "escribir-credenciales",
  "cerrar-app",
  "cerrar-ventana",
  "cerrar-pestana",
] as const;

/** Cerrar pregunta siempre, aunque se apaguen las confirmaciones. */
export const ACCIONES_CIERRE: readonly string[] = ["cerrar-app", "cerrar-ventana", "cerrar-pestana"] as const;

/** Lo que el modo guía deja pasar con nombres antiguos (las órdenes tipadas usan `VERBOS_GUIA`). */
export const ACCIONES_GUIA: readonly string[] = ["point", "circle", "arrow", "highlight", "inspect", "say", "done", "note", "wait", "task"] as const;

export function tipoRiesgo(accion: string): TipoRiesgo {
  return ACCIONES_RIESGO_ALTO.includes(accion) ? "alto" : "bajo";
}

/** ¿Pide confirmación una acción por nombre? Cerrar pregunta aunque las confirmaciones estén apagadas. */
export function requiereConfirmacion(accion: string, ctx: Pick<ContextoCompuerta, "confirmacionPorDestino">): boolean {
  if (tipoRiesgo(accion) === "bajo") return false;
  if (ACCIONES_CIERRE.includes(accion)) return true;
  return ctx.confirmacionPorDestino !== false;
}

export function validarModo(modo: string): ModoCompuerta | null {
  const modos: ModoCompuerta[] = ["ensayo", "guia", "fondo", "conducir"];
  return modos.includes(modo as ModoCompuerta) ? (modo as ModoCompuerta) : null;
}

export function validarNivelDestino(nivel: string): NivelDestino | null {
  const niveles: NivelDestino[] = ["ver", "controlar", "modificar", "administrar"];
  return niveles.includes(nivel as NivelDestino) ? (nivel as NivelDestino) : null;
}

// ── Campos seguros ───────────────────────────────────────────────────────────

/** La regla de campos seguros vive en `campo-seguro.ts`: la misma para leer (tabla) y escribir (compuerta). */
export { esCampoSeguro, pareceClave, nombraSecreto } from "./campo-seguro";

/** Un selector o descripción de objetivo (llamadores antiguos) que nombra un campo seguro. */
export function objetivoSeguro(objetivo: string): boolean {
  const o = objetivo.toLowerCase();
  return (
    /type\s*=\s*["']?password/.test(o) ||
    /autocomplete\s*=\s*["']?(?:current-password|new-password|one-time-code|cc-number|cc-csc)/.test(o) ||
    /password|contraseña|credencial|secreto/.test(o)
  );
}

// ── Permisos por función ─────────────────────────────────────────────────────

const VERBOS_VER: ReadonlySet<string> = new Set(["say", "done", "note", "task", "wait", "inspect"]);
const PARECE_TERMINAL =
  /(?<![\p{L}\p{N}])(?:terminal|console|consola|shell|bash|zsh|fish|powershell|pwsh|cmd|ssh|tty|iterm2?|konsole|warp|alacritty|kitty|xterm|wezterm|ghostty)(?![\p{L}\p{N}])/iu;
const PARECE_AJUSTES =
  /(?<![\p{L}\p{N}])(?:settings|preferences|preferencias|ajustes|configuraci[oó]n|control panel|panel de control|systemsettings|systempreferences|system settings|system preferences|gnome-control-center)(?![\p{L}\p{N}])/iu;

/** El permiso que pide una orden en un destino (ver < guiar < actuar < terminal < ajustes). */
export function permisoRequerido(o: Orden, ctx: Pick<ContextoCompuerta, "app" | "appObservada" | "foco" | "objetivos"> = {}): NivelPermiso {
  if (VERBOS_VER.has(o.verbo)) return "ver";
  if (VERBOS_MOSTRAR.has(o.verbo) || o.verbo === "point" || o.verbo === "move") return "guiar";
  const app = [ctx.app ?? "", ctx.appObservada ?? ""].join(" ").replace(/[._-]/g, " ");
  if (PARECE_AJUSTES.test(app)) return "ajustes";
  const escribe = esVerboTexto(o) || o.verbo === "press" || o.verbo === "hold";
  if (escribe) {
    if (PARECE_TERMINAL.test(app)) return "terminal";
    const els = [ctx.foco, elementoDeOrden(o)].filter((e): e is ElementoTabla => !!e);
    if (els.some((e) => PARECE_TERMINAL.test(`${String(e.role ?? "")} ${nombresElemento(e).join(" ")}`))) return "terminal";
  }
  return "actuar";
}

/** Nivel del control remoto (`ver`, `controlar`, `modificar`, `administrar`) → permiso por función. */
export function permisoDeNivel(n: NivelDestino): NivelPermiso {
  switch (n) {
    case "ver":
      return "guiar";
    case "controlar":
      return "actuar";
    case "modificar":
      return "terminal";
    case "administrar":
      return "ajustes";
    default:
      return "ver";
  }
}

/** Del menor al mayor, solo con permisos por función (los niveles del control remoto se traducen antes). */
const ORDEN_PERMISOS: readonly NivelPermiso[] = ["ver", "guiar", "actuar", "terminal", "ajustes"];

/**
 * Un permiso en la escala por función. Los niveles del control remoto (`controlar`, `modificar`,
 * `administrar`) se traducen con `permisoDeNivel` (controlar = actuar): nunca cuentan por encima de
 * terminal ni de ajustes. «ver» es «ver» en las dos escalas. Lo desconocido vale «ver».
 */
export function normalizarPermiso(p: NivelPermiso | string | null | undefined): NivelPermiso {
  if (p === "controlar" || p === "modificar" || p === "administrar") return permisoDeNivel(p);
  return ORDEN_PERMISOS.includes(p as NivelPermiso) ? (p as NivelPermiso) : "ver";
}

function menorPermiso(a: NivelPermiso, b: NivelPermiso): NivelPermiso {
  const na = normalizarPermiso(a);
  const nb = normalizarPermiso(b);
  return ORDEN_PERMISOS.indexOf(na) <= ORDEN_PERMISOS.indexOf(nb) ? na : nb;
}

/** ¿Alcanza el permiso `tiene` para lo que pide la orden? Las dos en la escala por función. */
export function permisoAlcanza(tiene: NivelPermiso, requerido: NivelPermiso): boolean {
  return ORDEN_PERMISOS.indexOf(normalizarPermiso(tiene)) >= ORDEN_PERMISOS.indexOf(normalizarPermiso(requerido));
}

/**
 * El permiso efectivo: el del destino, recortado por quien pidió un agente prestado. El nivel de quien
 * lo pidió lo limita todo: nunca da más de lo que él tiene.
 */
export function permisoEfectivo(ctx: Pick<ContextoCompuerta, "permisoDestino" | "nivelDestino" | "agentePrestado" | "destino">): NivelPermiso {
  let p = normalizarPermiso(ctx.permisoDestino ?? ctx.destino?.nivelPermiso ?? permisoDeNivel(ctx.nivelDestino));
  if (ctx.agentePrestado) p = menorPermiso(p, ctx.agentePrestado.permisoSolicitante);
  return p;
}

// ── Motivos en español ───────────────────────────────────────────────────────

const TRADUCCIONES: readonly (readonly [RegExp, string])[] = [
  [/^deletes: /, "borra: "],
  [/^quits or closes: /, "sale o cierra: "],
  [/^sends: /, "envía: "],
  [/^opens Run or locks the PC: /, "abre Ejecutar o bloquea el equipo: "],
  [/^dangerous shell text/, "texto de terminal peligroso"],
  [/^starts another Freefall agent with its checks off/, "arranca otro agente con sus comprobaciones apagadas"],
  [/^starts another Freefall agent/, "arranca otro agente"],
  [/^multiline text presses Return/, "el texto tiene saltos de línea y pulsa Return"],
  [/^the focused element is unknown/, "no se sabe qué tiene el foco"],
  [/^the focused element is (.*), where Return may send/, "el foco está en $1, donde Return puede enviar"],
  [/^target is /, "el objetivo es "],
  [/^risk ([0-9.]+) >= ([0-9.]+)/, "riesgo $1 ≥ $2"],
  [/^no usable risk score: (.*)/, "el decisor no dio una puntuación usable ($1)"],
  [/^a key or mouse button is held \(fast path withdrawn\)/, "hay una tecla o un botón retenido"],
  [/^the typed line is over (\d+) characters, too long to check/, "la línea tecleada pasa de $1 caracteres y no se puede revisar"],
  [/^fast path: /, "vía rápida: "],
  [/ \(the whole typed line\)/, " (la línea entera tecleada)"],
  [/ \(confirmations off\)/, " (confirmaciones apagadas)"],
  [/ \(confirmed by user\)/, " (confirmado por ti)"],
  [/ \(not confirmed\)/, " (sin confirmar)"],
  [/ in dialog /, " en el diálogo "],
];

/** El motivo de Freefall en español claro, para la pastilla de confirmación y el registro. */
export function motivoEnEspanol(razon: string): string {
  let s = razon;
  for (const [re, por] of TRADUCCIONES) s = s.replace(re, por);
  return s;
}

// ── La decisión de StarSeed ──────────────────────────────────────────────────

const VEREDICTO_ES: Readonly<Record<AccionVeredicto, VeredictoCompuerta>> = { allow: "permitir", confirm: "confirmar", deny: "denegar" };

function decision(
  modo: ModoCompuerta,
  ejecutar: boolean,
  v: VeredictoCompuerta,
  motivo?: string,
  extra: Partial<CompuertaDecision> = {},
): CompuertaDecision {
  return {
    ejecutar,
    modo,
    requiereConfirmacion: v === "confirmar",
    veredicto: v,
    ...(motivo !== undefined ? { motivo } : {}),
    ...extra,
  };
}

/** Reconstruye la orden tipada de una acción que no la trae (llamadores antiguos), o `null`. */
export function ordenDeAccion(a: AccionControl, plataforma?: Plataforma): Orden | null {
  if (a.orden) return a.orden;
  if (a.tipo === "type" && typeof a.texto === "string") return crearOrden("type", { text: a.texto }, `type ${entrecomillar(a.texto)}`, 0);
  if (["press", "hold", "release", "click", "double", "open", "scroll", "drag"].includes(a.tipo) && a.objetivo) {
    const p = parsearLinea(`${a.tipo} ${a.objetivo}`, { plataforma });
    return p && p.tipo === "orden" ? p : null;
  }
  return null;
}

const VERBOS_LEEN: ReadonlySet<string> = new Set(["inspect", "copy"]);

/** ¿Escribe la orden en el campo con el foco (teclas que no solo navegan)? */
function escribeEnFoco(o: Orden): boolean {
  if (o.verbo === "type") return true;
  if (o.verbo === "press") return !o.args.keys.every((k) => TECLAS_SEGURAS.has(k) || k === "return" || k === "space" || TECLAS_MODIFICADORAS.has(k));
  if (o.verbo === "hold") return !o.args.modifier && o.args.key !== "mouse" && !TECLAS_SEGURAS.has(o.args.key);
  return false;
}

/** ¿Deja caracteres en el campo con el foco? `type`, y pulsar o mantener una tecla de carácter o de borrar. */
function escribeTexto(o: Orden): boolean {
  if (o.verbo === "type") return true;
  const deTexto = (k: string) => Array.from(k).length === 1 || k === "space" || k === "delete" || k === "forwarddelete";
  if (o.verbo === "press") return o.args.keys.some(deTexto);
  if (o.verbo === "hold") return o.args.key !== "mouse" && deTexto(String(o.args.key));
  return false;
}

/** Campos seguros: nunca se leen ni se escriben (contrato §8). */
function reglaCampoSeguro(accion: AccionControl, o: Orden | null, ctx: ContextoCompuerta): string | null {
  if (!accion.orden && objetivoSeguro(accion.objetivo)) return "Campo de contraseña o seguro: nunca se lee ni se escribe";
  if (!o) return null;
  const el = elementoDeOrden(o);
  if (o.verbo === "el_type" && esCampoSeguro(el)) return "Campo de contraseña o seguro: nunca se escribe en él";
  if (escribeEnFoco(o) && esCampoSeguro(ctx.foco)) return "Campo de contraseña o seguro: nunca se escribe en él";
  if (VERBOS_LEEN.has(o.verbo) && [el, ...(ctx.objetivos ?? [])].some((e) => esCampoSeguro(e))) {
    return "Campo de contraseña o seguro: nunca se lee";
  }
  const habla = o.verbo === "say" || o.verbo === "note" || o.verbo === "done" || o.verbo === "point";
  if (habla && pideSecreto(o.args.text)) return "El agente nunca pide una contraseña ni un código";
  return null;
}

/** El permiso que pide una acción con nombre antiguo. */
function permisoDeNombre(tipo: string): NivelPermiso {
  if (VERBOS_VER.has(tipo)) return "ver";
  if (ACCIONES_GUIA.includes(tipo)) return "guiar";
  return "actuar";
}

interface Previa {
  decision: CompuertaDecision;
  /** Se puede convertir en «denegaría» (o «preguntaría») del ensayo (no es la parada ni la pausa). */
  ensayable: boolean;
}

/** Motivo de escribir fuera del OS sin saber qué tiene el foco. */
export const MOTIVO_FOCO_REMOTO = "Requiere confirmación: no se sabe si el foco de la otra neurona es un campo seguro (la observación no trae el foco)";

/** Reglas de StarSeed que no dependen del riesgo. `null`: sigue la compuerta de Freefall. */
function reglasStarSeed(accion: AccionControl, o: Orden | null, ctx: ContextoCompuerta): Previa | null {
  const modo = ctx.modo;
  const negar = (motivo: string, extra: Partial<CompuertaDecision> = {}): Previa => ({
    decision: decision(modo, false, "denegar", motivo, extra),
    ensayable: true,
  });
  if (ctx.dobleEscActivo) return { decision: decision(modo, false, "denegar", "Parada de emergencia: doble Esc activado", { detener: true }), ensayable: false };
  if (ctx.entradaUsuarioActiva) {
    return { decision: decision(modo, false, "denegar", "Tu entrada gana: pausa por actividad del usuario", { pausar: true }), ensayable: false };
  }

  const seguro = reglaCampoSeguro(accion, o, ctx);
  if (seguro) return negar(seguro);

  const requerido = o ? permisoRequerido(o, ctx) : permisoDeNombre(accion.tipo);

  // Un nodo público solo actúa dentro de un contenedor aislado.
  if (ctx.destino?.tipo === "nodo-publico" && requerido !== "ver" && !(ctx.destino.soloContenedorAislado === true && ctx.contenedorAislado === true)) {
    return negar("Nodo público: solo se actúa dentro de un contenedor aislado");
  }

  // Modo guía: solo señalar, dibujar y hablar (Guide never acts).
  if (modo === "guia") {
    const deGuia = o ? VERBOS_GUIA.has(o.verbo) : ACCIONES_GUIA.includes(accion.tipo);
    if (!deGuia) return negar("Modo guía: solo señalar y tinta, no actúa; señálalo y deja que lo haga el usuario");
  }

  // Permiso por función, recortado por quien pidió un agente prestado.
  const efectivo = permisoEfectivo(ctx);
  if (!permisoAlcanza(efectivo, requerido)) {
    const nombre = ctx.permisoDestino ?? ctx.destino?.nivelPermiso ?? ctx.nivelDestino;
    const quien = ctx.agentePrestado ? ` (agente prestado: actúa con los permisos de quien lo pidió, '${efectivo}')` : "";
    return negar(`Nivel destino '${nombre}' insuficiente para '${requerido}'${quien}`);
  }

  // Fuera del OS sin foco observado: escribir nunca sale en silencio (contrato §8). La neurona destino
  // debe además negarse a escribir en un campo seguro (comprobación nativa pendiente, ver ejecutor).
  if (o && ctx.focoRemoto && !ctx.foco && escribeTexto(o)) {
    return { decision: decision(modo, false, "confirmar", MOTIVO_FOCO_REMOTO, { razon: "the focused element is unknown on the other neuron (it may be a secure field)" }), ensayable: true };
  }

  if (o && modo !== "ensayo" && modo !== "guia") {
    const plataforma = ctx.plataforma ?? "macos";
    if (atajoSesion(o, plataforma)) return negar("Nunca se bloquea la pantalla, se cierra la sesión ni se fuerza la salida");
    if (modo === "fondo" && atajoGlobal(o, plataforma)) {
      return negar("Segundo plano: las teclas solo llegan a la app de delante; los atajos del sistema no se envían", { saltarTurno: true });
    }
    if (modo === "conducir" && ctx.appCompartida && atajoConducirPrivado(o, plataforma)) {
      return negar("Conducir en privado: solo dentro de la app compartida; atajos del sistema y capturas no se envían", { saltarTurno: true });
    }
  }
  return null;
}

/** El modo que de verdad rige: conducir sin consentimiento queda en ensayo, como en Freefall. */
function modoEfectivo(ctx: ContextoCompuerta): ContextoCompuerta {
  if (ctx.modo === "conducir" && ctx.conducirPermitido === false && ctx.propietario !== true) return { ...ctx, modo: "ensayo" };
  return ctx;
}

/** Pasa el veredicto de Freefall a la decisión de StarSeed según el modo. */
function aplicarModo(accion: AccionControl, v: Veredicto, ctx: ContextoCompuerta, original: ModoCompuerta): CompuertaDecision {
  const modo = ctx.modo;
  const es = VEREDICTO_ES[v.accion];
  const extra: Partial<CompuertaDecision> = {
    razon: v.razon,
    puntuacion: v.riesgo,
    respaldo: v.respaldo,
    ms: v.ms,
    riesgo: es === "permitir" && tipoRiesgo(accion.tipo) === "bajo" ? "bajo" : "alto",
  };
  const motivo = v.razon ? motivoEnEspanol(v.razon) : undefined;
  if (modo === "ensayo") return ensayo(es, motivo, extra, original);
  if (es === "permitir") return decision(modo, true, "permitir", motivo, extra);
  if (es === "confirmar") return decision(modo, false, "confirmar", `Requiere confirmación: ${motivo ?? accion.tipo}`, extra);
  return decision(modo, false, "denegar", motivo ?? "Denegada por la compuerta", extra);
}

/** En ensayo no se inyecta nada: un «confirmar» se informa como «preguntaría» y el plan sigue. */
function ensayo(seria: VeredictoCompuerta, motivo: string | undefined, extra: Partial<CompuertaDecision>, original: ModoCompuerta): CompuertaDecision {
  const sin = original === "conducir" ? "; conducir requiere permiso explícito en ajustes (drive_allowed)" : "";
  const nota = seria === "confirmar" ? ` (preguntaría: ${motivo ?? ""})` : seria === "denegar" ? ` (denegaría: ${motivo ?? ""})` : "";
  return { ...decision("ensayo", false, "permitir", `Modo ensayo: solo planea, no ejecuta${sin}${nota}`, extra), requiereConfirmacion: false, enVivoSeria: seria };
}

/** Veredicto con nombres antiguos (sin orden tipada): riesgo por nombre, y cerrar siempre pregunta. */
function veredictoPorNombre(accion: AccionControl, ctx: ContextoCompuerta): Veredicto {
  if (tipoRiesgo(accion.tipo) === "bajo") return veredicto("allow");
  if (ACCIONES_CIERRE.includes(accion.tipo)) return veredicto("confirm", `${RAZON_CERRAR}: ${accion.tipo}`);
  const razon = `Acción de riesgo alto '${accion.tipo}' requiere confirmación`;
  if (ctx.confirmacionPorDestino === false) return veredicto("allow", `${razon} (confirmations off)`);
  return veredicto("confirm", razon);
}

/** Con nombres antiguos, `objetivo` de un `type` es el campo que el llamador nombró (un selector). */
const TIPOS_CON_OBJETIVO: ReadonlySet<string> = new Set(["type"]);

function opcionesDe(accion: AccionControl, ctx: ContextoCompuerta): OpcionesEvaluar {
  const objetivos = [...(ctx.objetivos ?? [])];
  if (ctx.foco && !objetivos.includes(ctx.foco)) objetivos.push(ctx.foco);
  let bajo = ctx.bajo;
  if (bajo === undefined && !accion.orden && TIPOS_CON_OBJETIVO.has(accion.tipo) && accion.objetivo) bajo = accion.objetivo;
  return { objetivos, bajo, retenidas: ctx.retenidas, app: ctx.app, contexto: ctx.contexto, cuadro: ctx.cuadro };
}

function preparar(c: CompuertaSeguridad, ctx: ContextoCompuerta): void {
  c.confirmaciones = ctx.confirmacionPorDestino !== false;
  if (ctx.plataforma && ctx.plataforma !== c.plataforma) c.plataforma = ctx.plataforma;
}

function previaEnModo(p: Previa, ctx: ContextoCompuerta, original: ModoCompuerta): CompuertaDecision {
  if (ctx.modo === "ensayo" && p.ensayable) {
    const seria = p.decision.veredicto === "confirmar" ? "confirmar" : "denegar";
    return ensayo(seria, p.decision.motivo, { razon: p.decision.razon ?? p.decision.motivo }, original);
  }
  return p.decision;
}

function fallo(ctx: ContextoCompuerta, e: unknown): CompuertaDecision {
  return decision(ctx.modo, false, "denegar", `La compuerta falló y deniega por prudencia: ${(e as Error)?.message ?? String(e)}`);
}

/**
 * La compuerta síncrona: reglas de StarSeed y de Freefall con la regla local de riesgo, sin esperar a
 * ningún decisor. Para el bucle con decisor (Needle, BitNet, Bonsai…) usa `crearCompuerta().evaluar`.
 * Con `compuerta`, anota las teclas retenidas y la línea tecleada de la sesión.
 */
export function pasarCompuerta(accion: AccionControl, ctxOriginal: ContextoCompuerta, compuerta?: CompuertaSeguridad): CompuertaDecision {
  try {
    const ctx = modoEfectivo(ctxOriginal);
    const o = ordenDeAccion(accion, ctx.plataforma ?? compuerta?.plataforma);
    const previa = reglasStarSeed(accion, o, ctx);
    if (previa) return previaEnModo(previa, ctx, ctxOriginal.modo);
    if (!o) return aplicarModo(accion, veredictoPorNombre(accion, ctx), ctx, ctxOriginal.modo);
    const c = compuerta ?? new CompuertaSeguridad({ plataforma: ctx.plataforma ?? "macos" });
    preparar(c, ctx);
    const v = c.veredictoOrdenado(o, c.evaluarLocal(o, opcionesDe(accion, ctx)));
    if (compuerta && compuerta.anotarAlEvaluar && v.accion === "allow" && ctx.modo !== "ensayo") c.anotar(o);
    return aplicarModo(accion, v, ctx, ctxOriginal.modo);
  } catch (e) {
    return fallo(ctxOriginal, e);
  }
}

export interface CompuertaSesion {
  /** El núcleo de Freefall (teclas retenidas, línea tecleada). */
  nucleo: CompuertaSeguridad;
  /** Evalúa con el decisor (tope 2,5 s, respaldo local) y, en vivo, pregunta al usuario. */
  evaluar(accion: AccionControl, ctx: ContextoCompuerta): Promise<CompuertaDecision>;
  /** Sin esperar al decisor (regla local de riesgo). */
  evaluarAhora(accion: AccionControl, ctx: ContextoCompuerta): CompuertaDecision;
}

/** Una compuerta por sesión, con su decisor y su estado (teclas retenidas, línea tecleada). */
export function crearCompuerta(op: OpcionesCompuerta = {}): CompuertaSesion {
  const nucleo = new CompuertaSeguridad(op);
  return {
    nucleo,
    evaluarAhora: (accion, ctx) => pasarCompuerta(accion, ctx, nucleo),
    async evaluar(accion, ctxOriginal) {
      try {
        const ctx = modoEfectivo(ctxOriginal);
        const o = ordenDeAccion(accion, ctx.plataforma ?? nucleo.plataforma);
        const previa = reglasStarSeed(accion, o, ctx);
        if (previa) return previaEnModo(previa, ctx, ctxOriginal.modo);
        if (!o) return aplicarModo(accion, veredictoPorNombre(accion, ctx), ctx, ctxOriginal.modo);
        preparar(nucleo, ctx);
        const evaluado = await nucleo.evaluar(o, opcionesDe(accion, ctx));
        if (ctx.modo === "ensayo") return aplicarModo(accion, nucleo.veredictoOrdenado(o, evaluado), ctx, ctxOriginal.modo);
        return aplicarModo(accion, await nucleo.finalizar(o, evaluado), ctx, ctxOriginal.modo);
      } catch (e) {
        return fallo(ctxOriginal, e);
      }
    },
  };
}

/** La compuerta con la forma que inyecta `SesionControlDirecto` (`CompuertaFn`). */
export function crearCompuertaSesion(op: OpcionesCompuerta = {}): (accion: AccionControl, ctx: ContextoCompuerta) => Promise<CompuertaDecision> {
  const c = crearCompuerta(op);
  return (accion, ctx) => c.evaluar(accion, ctx);
}
