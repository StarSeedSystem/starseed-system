/**
 * Ejecutor del control directo de Astraura: convierte cada `Orden` tipada de la gramática en una
 * acción REAL según el destino, o dice con honestidad por qué no pudo.
 *   (a) dentro de StarSeed OS → DOM con las acciones reales de Aurora (`ejecutor-dom.ts`), tabla
 *       numerada `#N`, Mausbot volando al rectángulo real;
 *   (b) esta neurona → la puerta nativa de entrada propia (`control_entrada_propia`, FF1221N1: Rust
 *       decide con `decidir` y solo entonces actúa; sin app nativa o con la puerta apagada,
 *       `native_gate_missing` y nada se finge);
 *   (c) otra neurona → el canal de control remoto con coordenadas y teclas reales (nunca un centro fijo).
 * Cada resultado lleva `via` y, si falla, un código de Freefall (o una extensión de StarSeed).
 * Repite la compuerta (defensa en profundidad), deduplica órdenes por id y suelta lo mantenido al fallar.
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `Executor.swift`,
 * `act/executor.py`, `SeenCommands.swift`.
 * Sin efectos al importar; puertos inyectables (dobles en las pruebas).
 */

import { pasarCompuerta, validarModo, validarNivelDestino, type AccionControl, type ContextoCompuerta, type ModoCompuerta, type NivelDestino } from "./compuerta";
import type { AccionAgente, NivelBot } from "@/lib/mausbot/cursor-agente";
import { RegistroSesiones, registroGlobal } from "@/lib/control-remoto/registro-sesiones";
import { MOTIVOS_TERMINALES } from "@/lib/control-remoto/palabras";
import { definicion as obtenerDefinicion, MAX_TEXTO, type Args, type Nivel } from "@/lib/control-remoto/niveles";
import type { RespuestaOrden } from "@/lib/control-remoto/orden";
import type { EjecutorFn } from "./sesion";
import { MUTANTES, parsearLinea } from "./gramatica";
import type { ElementoTabla, Orden } from "./gramatica-tipos";
import { EjecutorDom, type CodigoEjecucion as CodigoDom, type PoliticaEnlaces, type PuertosDom, type ResultadoAccion, type TablaPublicada, type Via } from "./ejecutor-dom";
import { EstadoSostenido, Mapeo, OrdenesVistas, SinMapeo, mapeoRejilla, mapeoViewport, planificarEventos, type EventoSO, type GeometriaPantalla } from "./mapeo";
import { focoDom, type OpcionesTablaDom } from "./tabla-elementos";
import { codigoDeMotivoNativo } from "./puerta-propia";
import { ejecutarAnclajeGesto, esAnclajeVisual, type OpcionesAnclajeGesto, type ResultadoAnclajeGesto } from "./anclaje-gestos";
import { resolverPunto, type OpcionesAnclaje, type MotorAnclaje, type TurnoAnclaje } from "./anclaje";
import type { CapturaAnclaje, TablaAnclaje } from "./anclaje-privacidad";
import type { AjustesAnclaje } from "./anclaje";
import { ajustesPorDefecto } from "./perfil";

export type { CodigoFreefall,CodigoStarSeed, Via, PoliticaEnlaces, TablaPublicada, ResultadoAccion } from "./ejecutor-dom";
export { viaFreefall, publicarTablaDom, ALMACEN_DOM, tipoDeAbrir } from "./ejecutor-dom";

// ── Tipos ─────────────────────────────────────────────────────────────────────

/** Los códigos del DOM y el de «la otra neurona no deja controlarla». */
export type CodigoEjecucion = CodigoDom | "remote_consent_denied";

export type DestinoEjecucion = "os" | "neurona-propia" | "otra-neurona";

export interface ContextoEjecucion {
  destino: DestinoEjecucion;
  /** Para «otra-neurona»: id de la neurona destino. */
  neuronaDestino?: string;
  /** Para el Mausbot y los permisos de la neurona. */
  dispositivoId?: string;
  modo: ModoCompuerta;
  nivelDestino: NivelDestino;
  confirmacionPorDestino?: boolean;
  dobleEscActivo?: boolean;
  entradaUsuarioActiva?: boolean;
  /** Cuadro (píxeles) en el que escribe el modelo. Dentro del OS, sin él, el cuadro es el viewport. */
  cuadro?: { ancho: number; alto: number } | null;
  /** «norm1000» si las coordenadas llegan sin convertir, en la rejilla 0-1000. */
  espacio?: "pixels" | "norm1000";
  /** Pantalla de la propia neurona en puntos globales (para la llamada nativa). */
  pantalla?: GeometriaPantalla | null;
  /** Qué hacer con un `open` de un enlace externo dentro del OS (por defecto, abrir en pestaña nueva). */
  politicaEnlaces?: PoliticaEnlaces;
  /**
   * El resto del contexto de la compuerta que conoce la sesión (foco, objetivos, app, plataforma,
   * destino, permisos, agente prestado…). La compuerta del ejecutor lo usa tal cual; dentro del OS, si
   * no trae `foco`, el ejecutor lee el foco real del DOM.
   */
  compuerta?: Partial<Omit<ContextoCompuerta, "modo" | "nivelDestino">>;
}

/** Opciones de una orden: su id (deduplicación), su acción ya calculada y si el usuario ya la confirmó. */
export interface OpcionesOrden {
  id?: string;
  accion?: AccionControl;
  /**
   * La persona ya aceptó esta acción (la sesión le preguntó). La compuerta del ejecutor no vuelve a
   * pedir confirmación, pero toda denegación (campo seguro, permisos, parada, tu entrada) sigue en pie.
   */
  confirmado?: boolean;
  /**
   * La compuerta de la sesión ya evaluó esta línea (con su decisor) y la dejó pasar: la compuerta del
   * ejecutor no vuelve a pedir confirmación por lo mismo. NO vale por la persona: el Mausbot, un enlace
   * externo con «pedir» y un foco real distinto del previsto siguen preguntando.
   */
  permitidaPorSesion?: boolean;
  /** Para anclaje visual (`point "instrucción"`): captura de pantalla codificada. */
  capturaAnclaje?: CapturaAnclaje | null;
  /** Para anclaje visual: tabla de elementos del turno. */
  tablaAnclaje?: TablaAnclaje | null;
  /** Para anclaje visual: motores de visión inyectados. */
  motoresAnclaje?: readonly MotorAnclaje[];
  /** Para anclaje visual: ajustes con límites. */
  ajustesAnclaje?: AjustesAnclaje;
  /** Para anclaje visual: turno compartido (plazo y pulsaciones). */
  turnoAnclaje?: TurnoAnclaje;
  /** Para anclaje visual: función para señalar con el compañero. */
  senalarCompanero?: (punto: { x: number; y: number }, etiqueta?: string) => Promise<ResultadoEjecucion>;
  /** Para anclaje visual: función para comparar la pantalla. */
  pantallaCambio?: () => Promise<boolean>;
}

export interface ResultadoEjecucion extends Omit<ResultadoAccion, "codigo"> {
  codigo?: CodigoEjecucion;
  orden: Orden;
  destino: DestinoEjecucion;
  /** Eventos del sistema que corresponden a la orden (siempre planeados, también en ensayo). */
  eventos?: EventoSO[];
  requiereConfirmacion?: boolean;
  /** La orden ya se había tomado con este id: no se ejecutó otra vez. */
  repetida?: boolean;
  /** Neurona propia: la llamada tipada al comando nativo futuro. */
  llamadaNativa?: LlamadaEntradaPropia;
  /** Otra neurona: las órdenes del canal remoto que salieron (o saldrían, en ensayo). */
  ordenesRemotas?: OrdenRemota[];
  /** Tiempo total de la orden en ms. */
  ms?: number;
}

// ── Puertos ───────────────────────────────────────────────────────────────────

type Permiso = { ok: boolean; motivo?: string; requiereConfirmacion?: boolean };

export interface PuertoMausbot {
  puedeActuar: (p: { deviceId: string; nivel?: NivelBot; reversible?: boolean }) => Promise<Permiso> | Permiso;
  anunciarAccion: (accion: Omit<AccionAgente, "ts">) => void;
}

/** Nombre del comando nativo de entrada PROPIA (su tabla de comandos es `COMANDOS_PUERTA_PROPIA` de `puerta-propia.ts`). */
export const COMANDO_ENTRADA_PROPIA = "control_entrada_propia";

/** Lo que recibirá el comando nativo propio: los eventos ya mapeados a puntos de la pantalla, o el elemento. */
export interface SobreEntradaPropia {
  v: 1;
  origen: "control-directo";
  modo: "fondo" | "conducir";
  /** La línea canónica (para el registro y la compuerta nativa). */
  linea: string;
  /** Pantalla de destino (id del sistema) o null. */
  pantalla: number | null;
  eventos: EventoSO[];
  /** Órdenes `#N`: las resuelve la tabla nativa (AX/UIA/AT-SPI/Android). */
  elemento?: { tabla: string | null; n: number; accion: "press" | "focus" | "type" | "point"; texto?: string };
  /** `open`: app, carpeta o enlace que abre el sistema. */
  abrir?: string;
}

export interface LlamadaEntradaPropia {
  comando: typeof COMANDO_ENTRADA_PROPIA;
  args: { sobre: SobreEntradaPropia };
}

export interface PuertoNativo {
  /** ¿Existe y está concedida la puerta de entrada propia en esta neurona? (`crearPuertoNativo` la pregunta a Rust). */
  puertaPropia: () => boolean | Promise<boolean>;
  invocar: (llamada: LlamadaEntradaPropia) => Promise<{ ok: boolean; motivo?: string; observado?: Record<string, string> }>;
}

export interface PuertoCanalRemoto {
  mandarOrden: (para: string, nombre: string, args: Args, opciones?: { nivel?: Nivel; sesion?: string | null; esperaMs?: number }) => Promise<RespuestaOrden>;
  /** Abre o reutiliza la sesión que acepta el otro lado. El canal real (`canalRemotoReal`) siempre la trae. */
  pedirSesion?: (para: string) => Promise<SesionRemota>;
}

export type SesionRemota = { ok: true; sesion: string; usada: () => void; olvidar: () => void } | { ok: false; motivo: string };

/** La sesión ya no existe en el otro lado, pero nadie la ha retirado: se vuelve a pedir una vez. */
const SESION_PERDIDA: ReadonlySet<string> = new Set(["sin-sesion", "sesion-caducada"]);

/**
 * El canal remoto de verdad: la sesión es la de `registroGlobal`, compartida con la ventana de control
 * (una sola petición de permiso, un solo carril de envío). Quien decide es la puerta del otro aparato.
 */
export function canalRemotoReal(
  registro: RegistroSesiones = registroGlobal,
  mandar: PuertoCanalRemoto["mandarOrden"] = async (para, nombre, args, o) => (await import("@/lib/control-remoto/canal")).mandarOrden(para, nombre, args, o),
): PuertoCanalRemoto {
  const enCarril: PuertoCanalRemoto["mandarOrden"] = (para, nombre, args, o) => {
    const carril = registro.carrilDe(para);
    const envio = () => mandar(para, nombre, args, o);
    const siguiente = carril.cola.then(envio, envio);
    carril.cola = siguiente.catch(() => undefined);
    return siguiente;
  };
  return {
    mandarOrden: enCarril,
    pedirSesion: async (para) => {
      // `debil`: no impide que la cierre su dueño. `auto`: tras un «no», no insiste en cada orden.
      const r = await registro.abrir(para, (nombre, args, o) => enCarril(para, nombre, args, o), { nivel: "controlar", debil: true, auto: true });
      const s = r.resultado as { sesion?: string; nivel?: string } | undefined;
      const sesion = s?.sesion;
      if (!r.ok || !sesion) return { ok: false, motivo: r.motivo || "sin-sesion" };
      if (s?.nivel !== "controlar") return { ok: false, motivo: "nivel: allí solo dejan ver" };
      return { ok: true, sesion, usada: () => registro.usada(para), olvidar: () => registro.olvidar(para, sesion) };
    },
  };
}

export interface PuertosEjecucion {
  mausbot?: PuertoMausbot;
  nativo?: PuertoNativo;
  canalRemoto?: PuertoCanalRemoto;
  dom?: PuertosDom;
}

let _puertos: PuertosEjecucion = {};

/** Inyecta puertos para pruebas (sustituyen a los reales). */
export function __setPuertosMock(puertos: PuertosEjecucion): void {
  _puertos = { ..._puertos, ...puertos };
}

/** Vuelve a los puertos reales (en `afterEach`). */
export function __resetPuertos(): void {
  _puertos = {};
}

/**
 * Puertos reales, cargados al usarse. Sin puerto nativo aquí: lo añade `crearControlDirecto` solo dentro
 * de la app nativa y con destino «neurona-propia» (`crearPuertoNativo`, FF1221N1); sin él, el ejecutor
 * dice `native_gate_missing` y no finge nada.
 */
export function puertosReales(): PuertosEjecucion {
  return {
    mausbot: {
      puedeActuar: async (p) => (await import("@/lib/mausbot/cursor-agente")).puedeActuar(p),
      anunciarAccion: (a) => void import("@/lib/mausbot/cursor-agente").then((m) => m.anunciarAccion(a)),
    },
    canalRemoto: canalRemotoReal(),
  };
}

// ── Utilidades ────────────────────────────────────────────────────────────────

export function nivelPermite(nivelDestino: NivelDestino, nivelRequerido: NivelDestino): boolean {
  const orden: NivelDestino[] = ["ver", "controlar", "modificar", "administrar"];
  return orden.indexOf(nivelDestino) >= orden.indexOf(nivelRequerido);
}

/** Reversible como lo ve la sesión: lo que no cambia nada, y el scroll. */
export function esReversible(o: Orden): boolean {
  return !MUTANTES.has(o.verbo) || o.verbo === "scroll";
}

const VERBOS_SIN_ENTRADA = new Set(["say", "done", "note", "task", "point"]);
const VERBOS_ELEMENTO = new Set(["el_press", "el_focus", "el_type", "el_point"]);
/** Órdenes que van al elemento con el foco del teclado. */
const VERBOS_TECLADO = new Set(["type", "press", "hold"]);
const VERBOS_TINTA = new Set(["box", "highlight", "circle", "ellipse", "line", "arrow", "stroke", "step", "label", "card", "text", "pen", "marker", "erase", "answer", "clear"]);

function cuadroEfectivo(ctx: ContextoEjecucion): { ancho: number; alto: number } | null {
  if (ctx.espacio === "norm1000") return { ancho: 1000, alto: 1000 };
  return ctx.cuadro ? { ancho: ctx.cuadro.ancho, alto: ctx.cuadro.alto } : null;
}

function nivelBot(modo: ModoCompuerta): NivelBot {
  return modo === "conducir" ? "aplicar" : modo === "fondo" ? "aplicar-bajo" : "proponer";
}

const dormirReal = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// ── Otra neurona: vocabulario del canal remoto ────────────────────────────────

export interface OrdenRemota {
  nombre: string;
  args: Args;
}

/** Teclas de la gramática que el canal remoto sabe mandar (su lista cerrada, `TECLAS`). */
export const TECLAS_REMOTAS: Readonly<Record<string, string>> = { volumeup: "volumen-subir", volumedown: "volumen-bajar", mute: "silencio" };

const u4 = (v: number): number => Math.round(Math.min(1, Math.max(0, v)) * 10_000) / 10_000;

function toque(x: number, y: number, ms: number): OrdenRemota {
  return { nombre: "gesto", args: { dedos: [{ id: 0, puntos: [[u4(x), u4(y), 0], [u4(x), u4(y), ms]] }], sigue: false } };
}

/** Punto de partida de un deslizamiento de `paso` (fracción) alrededor de `c`, sin salirse de la pantalla. */
function inicioDeslizamiento(c: number, paso: number): number {
  return Math.min(0.98 - Math.max(0, -paso), Math.max(0.02 + Math.max(0, paso), c + paso / 2));
}

/**
 * Traduce una orden a órdenes del canal remoto (`gesto`, `texto`, `tecla`, `abrir-ruta`) con las
 * coordenadas REALES del cuadro pasadas a fracciones 0-1 de la pantalla remota. Lo que el canal no
 * sabe expresar se dice (`no_remote_mapping`), nunca se aproxima con un gesto fijo.
 */
export function ordenesRemotas(
  o: Orden,
  cuadro: { ancho: number; alto: number } | null,
): { ordenes: OrdenRemota[]; via: Via; nota?: string } | { codigo: CodigoEjecucion; motivo: string } {
  const sinMapeo = { codigo: "no_frame_mapping" as const, motivo: "no_frame_mapping: falta el tamaño del cuadro de la otra neurona" };
  const m = cuadro ? new Mapeo(cuadro.ancho, cuadro.alto, { id: 0, x: 0, y: 0, anchoPt: 1, altoPt: 1, escala: 1 }) : null;
  const noExpresable = (que: string) => ({ codigo: "no_remote_mapping" as const, motivo: `el canal remoto no sabe ${que}; nada se envió` });
  switch (o.verbo) {
    case "click":
    case "double": {
      if (!m) return sinMapeo;
      const [x, y] = m.aUnidad(o.args.x, o.args.y);
      const boton = o.verbo === "double" ? "left" : o.args.button;
      if (boton === "middle") return noExpresable("hacer clic central (solo toques)");
      if (boton === "right") return { ordenes: [toque(x, y, 650)], via: "gesto-remoto", nota: "clic derecho como pulsación larga" };
      const veces = o.verbo === "double" ? 2 : o.args.count;
      return { ordenes: Array.from({ length: veces }, () => toque(x, y, 60)), via: "gesto-remoto" };
    }
    case "drag": {
      if (!m) return sinMapeo;
      const [x1, y1] = m.aUnidad(o.args.x1, o.args.y1);
      const [x2, y2] = m.aUnidad(o.args.x2, o.args.y2);
      const puntos: [number, number, number][] = [[u4(x1), u4(y1), 0]];
      for (let i = 1; i <= 8; i++) puntos.push([u4(x1 + ((x2 - x1) * i) / 8), u4(y1 + ((y2 - y1) * i) / 8), 100 + i * 40]);
      return { ordenes: [{ nombre: "gesto", args: { dedos: [{ id: 0, puntos }], sigue: false } }], via: "gesto-remoto" };
    }
    case "scroll": {
      if (!m) return sinMapeo;
      const [x, y] = m.aUnidad(o.args.x, o.args.y);
      // Con el dedo el contenido sigue al dedo: bajar por la página (dy > 0) es deslizar hacia arriba.
      let restoY = o.args.dy / m.altoCuadro;
      let restoX = o.args.dx / m.anchoCuadro;
      const ordenes: OrdenRemota[] = [];
      while ((Math.abs(restoY) > 1e-4 || Math.abs(restoX) > 1e-4) && ordenes.length < 6) {
        const py = Math.max(-0.7, Math.min(0.7, restoY));
        const px = Math.max(-0.7, Math.min(0.7, restoX));
        const y0 = inicioDeslizamiento(y, py);
        const x0 = inicioDeslizamiento(x, px);
        const puntos = [[u4(x0), u4(y0), 0], [u4(x0 - px / 2), u4(y0 - py / 2), 120], [u4(x0 - px), u4(y0 - py), 240]];
        ordenes.push({ nombre: "gesto", args: { dedos: [{ id: 0, puntos }], sigue: false } });
        restoY -= py;
        restoX -= px;
      }
      return { ordenes, via: "gesto-remoto" };
    }
    case "type": {
      const trozos: string[] = [];
      const cps = Array.from(o.args.text);
      for (let i = 0; i < cps.length; i += MAX_TEXTO) trozos.push(cps.slice(i, i + MAX_TEXTO).join(""));
      return { ordenes: trozos.map((t) => ({ nombre: "texto", args: { texto: t } })), via: "texto-remoto" };
    }
    case "press": {
      if (o.args.keys.length === 1 && TECLAS_REMOTAS[o.args.keys[0]]) {
        return { ordenes: [{ nombre: "tecla", args: { cual: TECLAS_REMOTAS[o.args.keys[0]] } }], via: "tecla-remota" };
      }
      return noExpresable(
        `mandar «${o.args.keys.join("+")}» (solo teclas del sistema: volumen y silencio; los combos de teclado llegan con el protocolo de sesión, FFS1221-21)`,
      );
    }
    case "open":
      if (/^\/[a-z0-9_\-/]{0,120}$/.test(o.args.text) && !o.args.text.includes("//") && !o.args.text.includes("..")) {
        return { ordenes: [{ nombre: "abrir-ruta", args: { ruta: o.args.text } }], via: "ruta-remota" };
      }
      return noExpresable("abrir apps ni enlaces en la otra neurona (solo rutas de StarSeed como /memorias)");
    case "move":
      return noExpresable("mover el puntero sin tocar (no hay hover táctil)");
    case "hold":
    case "release":
      return noExpresable("mantener teclas o botones");
    case "inspect":
    case "copy":
      return noExpresable("leer ni copiar una región (llega con la observación, FFS1221-08)");
    default:
      if (VERBOS_ELEMENTO.has(o.verbo)) return { codigo: "bad_command", motivo: "bad_command: element commands need an element table" };
      if (VERBOS_TINTA.has(o.verbo) || o.verbo.startsWith("el_") || o.verbo === "point_at") {
        return { codigo: "ink_unavailable", motivo: "la tinta y el señalado en otra neurona llegan con el compañero (FFS1221-13/14)" };
      }
      return noExpresable(o.verbo);
  }
}

/**
 * ¿Informa la respuesta del canal remoto de que el foco es un campo seguro? El lado remoto lo dirá
 * con `resultado.campoSeguro` / `resultado.foco.seguro`, o con un rechazo `secure_field`.
 *
 * Comprobación nativa pendiente (FFS1221-09/10/11): la neurona destino, al recibir `texto` o `tecla`,
 * debe mirar el foco de su sistema (`AXSecureTextField` / `isSecure` en macOS, `IsPassword` de UIA en
 * Windows, `ATSPI_STATE`/rol `password text` en Linux, `isPassword()` del nodo de accesibilidad en
 * Android) y rechazar con `secure_field` sin escribir. Hasta entonces la sesión pide confirmación
 * para escribir en otra neurona sin foco observado (`focoRemoto` en la compuerta).
 */
export function informaCampoSeguro(r: RespuestaOrden | null | undefined): boolean {
  if (!r) return false;
  if (!r.ok && /secure_field|campo seguro|contraseña|password/i.test(String(r.motivo ?? ""))) return true;
  const res = r.resultado;
  if (!res || typeof res !== "object") return false;
  const x = res as { campoSeguro?: unknown; foco?: { seguro?: unknown; secure?: unknown } };
  return x.campoSeguro === true || x.foco?.seguro === true || x.foco?.secure === true;
}

// ── Neurona propia: llamada nativa futura ─────────────────────────────────────

/**
 * La llamada tipada al comando nativo de entrada propia, con los eventos ya mapeados a puntos de la
 * pantalla (`plan_events`). FFS1221-09/10/11 solo tienen que enchufar `PuertoNativo.invocar`.
 */
export function llamadaEntradaPropia(
  o: Orden,
  mapeo: Mapeo | null,
  sostenido: EstadoSostenido,
  modo: "fondo" | "conducir",
  pantalla: number | null = null,
): LlamadaEntradaPropia | { codigo: CodigoEjecucion; motivo: string } {
  const sobre: SobreEntradaPropia = { v: 1, origen: "control-directo", modo, linea: o.raw, pantalla, eventos: [] };
  if (o.verbo === "el_press" || o.verbo === "el_focus" || o.verbo === "el_type" || o.verbo === "el_point") {
    const accion = o.verbo === "el_press" ? "press" : o.verbo === "el_focus" ? "focus" : o.verbo === "el_type" ? "type" : "point";
    sobre.elemento = { tabla: o.args.table, n: o.args.el, accion, ...(o.verbo === "el_type" ? { texto: o.args.text } : {}) };
  } else if (o.verbo === "open") {
    sobre.abrir = o.args.text;
  } else {
    try {
      sobre.eventos = planificarEventos(o, mapeo, sostenido);
    } catch (e) {
      if (e instanceof SinMapeo) return { codigo: "no_frame_mapping", motivo: "no_frame_mapping: falta la geometría de la pantalla de esta neurona" };
      return { codigo: "bad_command", motivo: e instanceof Error ? e.message : "bad_command" };
    }
  }
  return { comando: COMANDO_ENTRADA_PROPIA, args: { sobre } };
}

// ── Ejecutor con estado (una sesión) ──────────────────────────────────────────

/**
 * Ejecutor de una sesión: recuerda las órdenes ya tomadas (por id), las teclas y botones mantenidos
 * y las tablas de elementos publicadas. Nunca lanza: todo error vuelve como resultado con código.
 */
export class EjecutorControl {
  readonly dom: EjecutorDom;
  readonly vistas = new OrdenesVistas();
  readonly sostenidoNativo = new EstadoSostenido();
  private ctx: ContextoEjecucion;
  private puertos: PuertosEjecucion;
  /** La otra neurona retiró el control: en esta sesión no se vuelve a pedir ni a mandar nada. */
  private retirado: string | null = null;
  /** Opciones de la orden en curso (para anclaje visual). */
  private opcionesActuales: OpcionesOrden | null = null;

  constructor(ctx: ContextoEjecucion, puertos?: PuertosEjecucion) {
    this.ctx = ctx;
    this.puertos = puertos ?? (Object.keys(_puertos).length ? _puertos : puertosReales());
    const mausbot = this.puertos.mausbot;
    const anunciar: PuertosDom["anunciar"] = mausbot
      ? (a) => mausbot.anunciarAccion({ tipo: a.tipo, rect: a.rect, etiqueta: a.etiqueta, deviceId: ctx.dispositivoId ?? "local", nivel: nivelBot(ctx.modo) })
      : undefined;
    this.dom = new EjecutorDom({ ...(anunciar ? { anunciar } : {}), ...(this.puertos.dom ?? {}) });
  }

  /** Publica la tabla de elementos del DOM (solo dentro del OS) para el prompt y el parser. */
  publicarTabla(opciones: OpcionesTablaDom = {}): TablaPublicada {
    return this.dom.publicarTabla({ cuadro: this.ctx.cuadro ?? null, ...opciones });
  }

  /**
   * Suelta todo lo mantenido (parada, Esc Esc, cierre). En esta neurona, también en el sistema: manda
   * `release all` por la puerta nativa antes de olvidar lo mantenido (si la puerta no existe, no hay
   * nada mantenido en el sistema).
   */
  soltarTodo(): string[] {
    const soltadas = this.dom.soltarTodo();
    const nativo = this.puertos.nativo;
    const habia = this.sostenidoNativo.teclas.length > 0 || this.sostenidoNativo.boton !== null;
    if (habia && nativo && this.ctx.destino === "neurona-propia") {
      try {
        const soltar = ordenSoltarTodo();
        const eventos = soltar ? planificarEventos(soltar, null, this.sostenidoNativo.copia()) : [];
        const llamada: LlamadaEntradaPropia = {
          comando: COMANDO_ENTRADA_PROPIA,
          args: { sobre: { v: 1, origen: "control-directo", modo: this.ctx.modo === "fondo" ? "fondo" : "conducir", linea: "release all", pantalla: this.ctx.pantalla?.id ?? null, eventos } },
        };
        void Promise.resolve()
          .then(() => nativo.invocar(llamada))
          .catch(() => {
            /* el sistema suelta al cerrar la sesión nativa */
          });
      } catch {
        /* noop */
      }
    }
    this.sostenidoNativo.teclas = [];
    this.sostenidoNativo.boton = null;
    return soltadas;
  }

  /** Sesión nueva: los ids vuelven a empezar (`SeenCommands.reset`). */
  reiniciar(): void {
    this.vistas.reiniciar();
    this.retirado = null;
    this.dom.tablas.vaciar();
    this.soltarTodo();
  }

  /** Cambia el contexto de la compuerta y de los paros entre órdenes (foco, Esc×2, tu entrada…). */
  actualizarContexto(parcial: Partial<ContextoEjecucion>): void {
    this.ctx = { ...this.ctx, ...parcial, compuerta: { ...(this.ctx.compuerta ?? {}), ...(parcial.compuerta ?? {}) } };
  }

  get contexto(): Readonly<ContextoEjecucion> {
    return this.ctx;
  }

  async ejecutar(orden: Orden, opciones: OpcionesOrden = {}): Promise<ResultadoEjecucion> {
    const ahora = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
    const t0 = ahora();
    let r: ResultadoEjecucion;
    try {
      r = await this.ejecutarSinMedir(orden, opciones);
    } catch (e) {
      r = { orden, destino: this.ctx.destino, ok: false, ejecutado: false, via: "none", codigo: "bad_command", motivo: e instanceof Error ? e.message : "error del ejecutor" };
    }
    if (!r.ok) this.soltarTodo();
    return { ...r, ms: Math.max(0, ahora() - t0) };
  }

  private async ejecutarSinMedir(orden: Orden, opciones: OpcionesOrden): Promise<ResultadoEjecucion> {
    this.opcionesActuales = opciones;
    try {
      const ctx = this.ctx;
      const base = { orden, destino: ctx.destino };
      const fallo = (codigo: CodigoEjecucion, motivo: string): ResultadoEjecucion => ({ ...base, ok: false, ejecutado: false, via: "none", codigo, motivo });

      if (!orden || orden.tipo !== "orden") return fallo("bad_command", "bad_command: no es una orden de la gramática");
      const modo = validarModo(ctx.modo);
      const nivel = validarNivelDestino(ctx.nivelDestino);
      if (!modo || !nivel) return fallo("bad_command", `Modo o nivel destino inválido: modo=${ctx.modo}, nivel=${ctx.nivelDestino}`);

      if (opciones.id !== undefined && !this.vistas.tomar(opciones.id)) {
        return { ...base, ok: true, ejecutado: false, via: "none", repetida: true, motivo: `la orden ${opciones.id} ya se tomó: no se ejecuta otra vez` };
      }

      // Fuera del OS, lo que el destino no puede hacer se dice antes de preguntar nada a la persona: una
      // orden que el canal remoto no sabe expresar, o esta neurona sin la puerta nativa.
      if (!VERBOS_SIN_ENTRADA.has(orden.verbo) && !ctx.dobleEscActivo && !ctx.entradaUsuarioActiva) {
        if (ctx.destino === "otra-neurona" && orden.verbo !== "wait") {
          const plan = ordenesRemotas(orden, cuadroEfectivo(ctx));
          if ("codigo" in plan && plan.codigo !== "no_frame_mapping") return fallo(plan.codigo, plan.motivo);
        } else if (ctx.destino === "neurona-propia" && !(await this.hayPuertaPropia())) {
          return this.enNeuronaPropia(orden, modo === "ensayo");
        }
      }

      // Dentro del OS, el teclado nunca va al orbe, al compañero ni a un panel del control directo:
      // eso no se pregunta, se rechaza antes de la compuerta.
      const previsto = ctx.compuerta?.foco;
      let foco = previsto;
      let focoDistinto = false;
      if (ctx.destino === "os") {
        // El foco real se mira siempre (ALTA-1): el previsto por la sesión nunca lo tapa.
        const f = focoDom();
        const alTeclado = VERBOS_TECLADO.has(orden.verbo) && !(orden.verbo === "hold" && orden.args.key === "mouse");
        if (f.propia && alTeclado) {
          return fallo("off_target_element", "el foco está en el orbe, el compañero o un panel del control directo: no se teclea ahí");
        }
        if (previsto === undefined) foco = f.info;
        else if (alTeclado && !mismoElemento(previsto, f.info)) {
          foco = f.info;
          focoDistinto = true;
        }
      }

      // Compuerta (defensa en profundidad: la sesión ya la pasó, con el decisor y el contexto completo).
      // Con el foco real cuando no es el previsto.
      const accion = opciones.accion ?? (await import("./sesion")).accionDeOrden(orden);
      const d = pasarCompuerta(accion, {
        ...(ctx.compuerta ?? {}),
        ...(ctx.destino !== "os" ? { focoRemoto: true } : {}),
        foco,
        modo,
        nivelDestino: nivel,
        confirmacionPorDestino: ctx.confirmacionPorDestino,
        dobleEscActivo: ctx.dobleEscActivo,
        entradaUsuarioActiva: ctx.entradaUsuarioActiva,
      });
      const ensayo = modo === "ensayo";
      if (ensayo && (ctx.dobleEscActivo || ctx.entradaUsuarioActiva)) return fallo(ctx.dobleEscActivo ? "stopped" : "input_nack", d.motivo ?? "parada");
      if (!ensayo) {
        // Lo que la sesión ya evaluó no se pregunta otra vez, salvo que el foco real no sea el previsto.
        const yaEvaluada = opciones.permitidaPorSesion === true && !focoDistinto;
        if (d.requiereConfirmacion && focoDistinto && opciones.confirmado && previsto) {
          // La persona confirmó la línea sobre otro foco: no vale para este.
          return fallo("target_changed", `el foco real (${describirFoco(foco)}) no es el previsto (${describirFoco(previsto)}): ${d.motivo ?? "requiere confirmación"}`);
        }
        if (d.requiereConfirmacion && !opciones.confirmado && !yaEvaluada) {
          const motivo = focoDistinto ? `El foco real (${describirFoco(foco)}) no es el previsto. ${d.motivo ?? "Requiere confirmación del usuario"}` : (d.motivo ?? "Requiere confirmación del usuario");
          return { ...base, ok: true, ejecutado: false, via: "none", codigo: "needs_confirmation", requiereConfirmacion: true, motivo };
        }
        if (!d.ejecutar && !(d.requiereConfirmacion && (opciones.confirmado || yaEvaluada))) {
          if (ctx.dobleEscActivo) return fallo("stopped", d.motivo ?? "Parada de emergencia");
          if (ctx.entradaUsuarioActiva) return fallo("input_nack", d.motivo ?? "Tu entrada gana");
          if (/contraseña|seguro/i.test(d.motivo ?? "")) return fallo("secure_field", d.motivo ?? "campo seguro");
          if (modo === "guia") return fallo("guide_mode", "guide_mode: Guide never acts; point, circle or say instead");
          return fallo("level_denied", d.motivo ?? "la compuerta no deja ejecutar");
        }
      }

      if (VERBOS_SIN_ENTRADA.has(orden.verbo)) {
        return { ...base, ok: true, ejecutado: false, via: ensayo ? "dry-run" : "noop", motivo: "sin entrada de pantalla: lo atiende la sesión" };
      }

      switch (ctx.destino) {
        case "os":
          return this.enOS(orden, accion, ensayo, opciones.confirmado === true);
        case "neurona-propia":
          return this.enNeuronaPropia(orden, ensayo);
        case "otra-neurona":
          return this.enOtraNeurona(orden, ensayo);
        default:
          return fallo("no_target_app", `Destino desconocido: ${String(ctx.destino)}`);
      }
    } finally {
      this.opcionesActuales = null;
    }
  }

  private async enOS(orden: Orden, accion: AccionControl, ensayo: boolean, confirmado: boolean): Promise<ResultadoEjecucion> {
    const ctx = this.ctx;
    const base = { orden, destino: ctx.destino };
    const cuadro = cuadroEfectivo(ctx);
    let eventos: EventoSO[] | undefined;
    if (typeof window !== "undefined") {
      try {
        const vp = { ancho: window.innerWidth || 1, alto: window.innerHeight || 1 };
        eventos = planificarEventos(orden, mapeoViewport(vp, cuadro), this.dom.sostenido.copia());
      } catch {
        eventos = undefined;
      }
    }

    // Anclaje visual: `point "instrucción"` (FFS1221-07)
    if (esAnclajeVisual(orden) && !ensayo) {
      const ops = this.opcionesActuales;
      if (ops?.capturaAnclaje && ops.motoresAnclaje?.length) {
        const senalar = async (punto: { x: number; y: number }, etiqueta?: string) => {
          // Señalar con el compañero usando `point_at`
          const ordenSenal: Orden = {
            tipo: "orden",
            verbo: "point_at",
            args: { x: punto.x, y: punto.y, label: etiqueta },
            raw: `point ${punto.x} ${punto.y}${etiqueta ? ` ${JSON.stringify(etiqueta)}` : ""}`,
            indice: 0,
          };
          return this.dom.ejecutar(ordenSenal, { cuadro, ensayo: false, modo: ctx.modo, moverCursor: true });
        };
        const pulsar = async (punto: { x: number; y: number }) => {
          const ordenClick: Orden = {
            tipo: "orden",
            verbo: "click",
            args: { x: punto.x, y: punto.y, button: "left", count: 1 },
            raw: `click ${punto.x} ${punto.y}`,
            indice: 0,
          };
          return this.dom.ejecutar(ordenClick, { cuadro, ensayo: false, modo: ctx.modo, moverCursor: ctx.modo !== "fondo" });
        };
        const pantallaCambio = ops.pantallaCambio ?? (async () => false);

        const resAnclaje = await ejecutarAnclajeGesto({
          instruccion: orden.args.text,
          tabla: ops.tablaAnclaje ?? null,
          captura: ops.capturaAnclaje,
          motores: ops.motoresAnclaje,
          ajustes: ops.ajustesAnclaje ?? { ...ajustesPorDefecto(), anclaje: { segundos: 20, pulsaciones: 2, confianzaMinima: 0.6, motor: null } },
          senal: ops.senal,
          reloj: ops.reloj,
          turno: ops.turnoAnclaje,
          ctxEjecucion: ctx,
          senalar,
          pantallaCambio,
          pulsar,
        });

        if (!resAnclaje.ok) {
          return { ...base, ok: false, ejecutado: false, via: "none", codigo: "bad_command", motivo: resAnclaje.motivo ?? "anclaje visual falló", eventos };
        }
        return { ...base, ok: true, ejecutado: true, via: "dom-events", cursor: resAnclaje.punto, eventos, observado: { fuente: resAnclaje.fuente, confianza: String(resAnclaje.confianza ?? 0), intentos: String(resAnclaje.intentos) } };
      }
    }

    if (MUTANTES.has(orden.verbo) && !ensayo) {
      const mausbot = this.puertos.mausbot;
      if (!mausbot) return { ...base, ok: false, ejecutado: false, via: "none", codigo: "no_port", motivo: "Puerto Mausbot no disponible: sin él no se comprueban los permisos de la neurona" };
      const puede = await mausbot.puedeActuar({ deviceId: ctx.dispositivoId ?? "local", nivel: nivelBot(ctx.modo), reversible: accion.reversible ?? esReversible(orden) });
      if (!puede.ok) return { ...base, ok: false, ejecutado: false, via: "none", codigo: "level_denied", motivo: puede.motivo ?? "la neurona no deja actuar al agente", eventos };
      if (puede.requiereConfirmacion && !confirmado) {
        return { ...base, ok: true, ejecutado: false, via: "none", codigo: "needs_confirmation", requiereConfirmacion: true, motivo: puede.motivo ?? "Requiere confirmación", eventos };
      }
    }
    const r = await this.dom.ejecutar(orden, { cuadro, ensayo, modo: ctx.modo, moverCursor: ctx.modo !== "fondo", politicaEnlaces: ctx.politicaEnlaces, confirmado });
    return { ...base, ...r, ...(eventos ? { eventos } : {}) };
  }

  /** ¿Existe y está concedida la puerta nativa de entrada propia? */
  private async hayPuertaPropia(): Promise<boolean> {
    const nativo = this.puertos.nativo;
    try {
      return !!nativo && (await nativo.puertaPropia());
    } catch {
      return false;
    }
  }

  private async enNeuronaPropia(orden: Orden, ensayo: boolean): Promise<ResultadoEjecucion> {
    const ctx = this.ctx;
    const base = { orden, destino: ctx.destino };
    const cuadro = cuadroEfectivo(ctx);
    let mapeo: Mapeo | null = null;
    if (ctx.pantalla) mapeo = ctx.espacio === "norm1000" ? mapeoRejilla(ctx.pantalla) : cuadro ? new Mapeo(cuadro.ancho, cuadro.alto, ctx.pantalla) : null;
    const copia = this.sostenidoNativo.copia();
    const llamada = llamadaEntradaPropia(orden, mapeo, copia, ctx.modo === "fondo" ? "fondo" : "conducir", ctx.pantalla?.id ?? null);
    const nativo = this.puertos.nativo;
    const puerta = await this.hayPuertaPropia();
    if (!puerta || !nativo) {
      return {
        ...base,
        ok: false,
        ejecutado: false,
        via: "none",
        codigo: "native_gate_missing",
        motivo:
          "No disponible: la puerta nativa de entrada propia está apagada o no existe en esta neurona (se enciende en Ajustes → Astraura → Control directo, dentro de la app nativa). Nada se ejecutó.",
        ...("comando" in llamada ? { llamadaNativa: llamada, eventos: llamada.args.sobre.eventos } : { observado: { plan: llamada.motivo } }),
      };
    }
    if (!("comando" in llamada)) return { ...base, ok: false, ejecutado: false, via: "none", codigo: llamada.codigo, motivo: llamada.motivo };
    if (ensayo) return { ...base, ok: true, ejecutado: false, via: "dry-run", llamadaNativa: llamada, eventos: llamada.args.sobre.eventos };
    try {
      const r = await nativo.invocar(llamada);
      if (!r.ok) {
        // FF1221N1: el rechazo nativo (`Rechazo::codigo()`, delante de los dos puntos) se traduce a su código propio:
        // contraseña → secure_field, elemento cambiado → stale_target, tu entrada → input_nack, Esc×2 → stopped…
        const codigo = codigoDeMotivoNativo(String(r.motivo ?? "").split(":")[0].trim());
        return { ...base, ok: false, ejecutado: false, via: "none", codigo, motivo: r.motivo ?? "el sistema no aceptó la entrada", llamadaNativa: llamada };
      }
      this.sostenidoNativo.teclas = copia.teclas;
      this.sostenidoNativo.boton = copia.boton;
      return { ...base, ok: true, ejecutado: true, via: "nativo-propio", llamadaNativa: llamada, eventos: llamada.args.sobre.eventos, ...(r.observado ? { observado: r.observado } : {}) };
    } catch (e) {
      return { ...base, ok: false, ejecutado: false, via: "none", codigo: "no_target_app", motivo: e instanceof Error ? e.message : "fallo del comando nativo", llamadaNativa: llamada };
    }
  }

  private async enOtraNeurona(orden: Orden, ensayo: boolean): Promise<ResultadoEjecucion> {
    const ctx = this.ctx;
    const base = { orden, destino: ctx.destino };
    const fallo = (codigo: CodigoEjecucion, motivo: string, extra: Partial<ResultadoEjecucion> = {}): ResultadoEjecucion =>
      ({ ...base, ok: false, ejecutado: false, via: "none", codigo, motivo, ...extra });
    if (orden.verbo === "wait") {
      if (ensayo) return { ...base, ok: true, ejecutado: false, via: "dry-run" };
      await (this.puertos.dom?.dormir ?? dormirReal)(orden.args.ms);
      return { ...base, ok: true, ejecutado: true, via: "espera", observado: { ms: String(orden.args.ms) } };
    }
    const canal = this.puertos.canalRemoto;
    if (!canal) return fallo("no_port", "Canal remoto no disponible");
    if (!ctx.neuronaDestino) return fallo("no_target_app", "Falta neuronaDestino para destino 'otra-neurona'");
    const plan = ordenesRemotas(orden, cuadroEfectivo(ctx));
    if ("codigo" in plan) return fallo(plan.codigo, plan.motivo);
    for (const o of plan.ordenes) {
      const def = obtenerDefinicion(o.nombre);
      if (!def || !def.validar(o.args)) return fallo("no_remote_mapping", `la orden remota ${o.nombre} no pasa la validación del canal`, { ordenesRemotas: plan.ordenes });
      if (!nivelPermite(ctx.nivelDestino, def.nivel as NivelDestino)) {
        return fallo("level_denied", `Nivel destino '${ctx.nivelDestino}' insuficiente (requiere '${def.nivel}')`, { ordenesRemotas: plan.ordenes });
      }
    }
    if (ensayo) return { ...base, ok: true, ejecutado: false, via: "dry-run", ordenesRemotas: plan.ordenes };
    const destino = ctx.neuronaDestino;
    let enviadas = 0;
    // Contrato §7: sin la aceptación del otro lado no sale ninguna orden.
    const denegado = (motivo: string) =>
      fallo("remote_consent_denied", `remote_consent_denied: la otra neurona no deja controlarla (${motivo}). Acéptalo allí y vuelve a pedirlo.`, {
        ordenesRemotas: plan.ordenes,
        ejecutado: enviadas > 0,
        observado: { enviadas: String(enviadas), de: String(plan.ordenes.length) },
      });
    if (this.retirado) return denegado(this.retirado);
    const pedir = async (): Promise<SesionRemota | null> => {
      try {
        return (await canal.pedirSesion?.(destino)) ?? null;
      } catch (e) {
        return { ok: false, motivo: e instanceof Error ? e.message : "sin respuesta" };
      }
    };
    let permiso = await pedir();
    if (permiso && !permiso.ok) return denegado(permiso.motivo);
    for (const o of plan.ordenes) {
      const args = obtenerDefinicion(o.nombre)!.validar(o.args)!;
      const mandar = async (): Promise<RespuestaOrden> => {
        try {
          const con = permiso?.ok ? { nivel: "controlar" as const, sesion: permiso.sesion } : { nivel: ctx.nivelDestino as Nivel };
          return await canal.mandarOrden(destino, o.nombre, args, con);
        } catch (e) {
          return { tipo: "respuesta", nonce: "", ok: false, motivo: e instanceof Error ? e.message : "sin respuesta" };
        }
      };
      let r = await mandar();
      if (permiso?.ok && !r.ok && SESION_PERDIDA.has(r.motivo)) {
        permiso.olvidar();
        permiso = await pedir();
        if (permiso && !permiso.ok) return denegado(permiso.motivo);
        r = await mandar();
      }
      if (permiso?.ok && r.ok) permiso.usada();
      else if (permiso?.ok && (MOTIVOS_TERMINALES.has(r.motivo) || r.motivo === "limite-cumplido")) {
        permiso.olvidar();
        this.retirado = r.motivo;
        return denegado(r.motivo);
      }
      if (informaCampoSeguro(r)) {
        // La neurona destino dice que el foco es un campo seguro: no se escribe nada más en él.
        return fallo("secure_field", `la otra neurona tiene el foco en un campo de contraseña o de código: ${o.nombre} no se escribe ahí`, {
          ordenesRemotas: plan.ordenes,
          ejecutado: enviadas > 0 && r.ok,
          observado: { enviadas: String(enviadas + (r.ok ? 1 : 0)), de: String(plan.ordenes.length) },
        });
      }
      if (!r.ok) {
        return fallo("remote_failed", `la otra neurona rechazó ${o.nombre}: ${r.motivo}`, {
          ordenesRemotas: plan.ordenes,
          ejecutado: enviadas > 0,
          observado: { enviadas: String(enviadas), de: String(plan.ordenes.length) },
        });
      }
      enviadas += 1;
    }
    return { ...base, ok: true, ejecutado: true, via: plan.via, ordenesRemotas: plan.ordenes, observado: { enviadas: String(enviadas), ...(plan.nota ? { nota: plan.nota } : {}) } };
  }
}

// ── Foco previsto y real ──────────────────────────────────────────────────────

/** `release all` tipada, para soltar por la puerta nativa (se interpreta al usarse). */
function ordenSoltarTodo(): Orden | null {
  const p = parsearLinea("release all");
  return p && p.tipo === "orden" ? p : null;
}

/** ¿Es el mismo elemento? Rol y marco (con 2 px de margen por redondeo); los dos desconocidos también. */
export function mismoElemento(a: ElementoTabla | null | undefined, b: ElementoTabla | null | undefined): boolean {
  if (!a || !b) return !a && !b;
  if (String(a.role ?? "") !== String(b.role ?? "")) return false;
  const cerca = (x: unknown, y: unknown) => {
    const nx = Number(x);
    const ny = Number(y);
    if (!Number.isFinite(nx) && !Number.isFinite(ny)) return true;
    return Number.isFinite(nx) && Number.isFinite(ny) && Math.abs(nx - ny) <= 2;
  };
  return cerca(a.x, b.x) && cerca(a.y, b.y) && cerca(a.w, b.w) && cerca(a.h, b.h);
}

function describirFoco(el: ElementoTabla | null | undefined): string {
  if (!el) return "desconocido";
  const nombre = String(el.title ?? el.label ?? el.placeholder ?? el.name ?? "").slice(0, 60);
  return nombre ? `${String(el.role ?? "?")} «${nombre}»` : String(el.role ?? "?");
}

// ── Atajos ────────────────────────────────────────────────────────────────────

/** Ejecuta una sola orden con un ejecutor nuevo (sin memoria de ids ni teclas mantenidas entre llamadas). */
export async function ejecutarOrden(
  orden: Orden,
  ctx: ContextoEjecucion,
  puertos?: PuertosEjecucion,
  opciones: OpcionesOrden = {},
): Promise<ResultadoEjecucion> {
  return new EjecutorControl(ctx, puertos).ejecutar(orden, opciones);
}

/**
 * Ejecutor para `SesionControl`: un `EjecutorControl` por sesión. Cada acción debe traer su `Orden`
 * tipada; un fallo vuelve como `{ ok: false, codigo, motivo }` (no se lanza) para que la sesión lo
 * devuelva al modelo; una confirmación pendiente vuelve con `codigo: "needs_confirmation"`. La sesión
 * pasa el contexto de su compuerta (foco, objetivos, app…) y `confirmado` cuando ya la resolvió. Las
 * acciones del dock del reflejo (atrás/adelante) van al historial cuando la sesión no trae las suyas.
 * El resultado completo (via, observado, eventos) va en `resultado`.
 */
export function ejecutorDeSesion(ctx: ContextoEjecucion, puertos?: PuertosEjecucion): EjecutorFn {
  return ejecutorSesionDe(new EjecutorControl(ctx, puertos));
}

/** Igual que `ejecutorDeSesion`, sobre un `EjecutorControl` ya creado (comparte tablas, foco y lo mantenido). */
export function ejecutorSesionDe(ej: EjecutorControl): EjecutorFn {
  const ctx = ej.contexto;
  return async (accion, opciones = {}) => {
    if (!accion.orden) {
      if (accion.tipo === "dock" && ctx.destino === "os" && (accion.objetivo === "atras" || accion.objetivo === "adelante")) {
        const r = ej.dom.historial(accion.objetivo);
        if (!r.ok) return { ok: false, codigo: r.codigo, motivo: r.motivo, resultado: r };
        return { ok: true, resultado: r };
      }
      return { ok: false, codigo: "bad_command", motivo: `la acción «${accion.tipo}» no trae la orden tipada de la gramática` };
    }
    const parcial: Partial<ContextoEjecucion> = {};
    if (opciones.compuerta) {
      const resto: Partial<ContextoCompuerta> = { ...opciones.compuerta };
      delete resto.modo;
      delete resto.nivelDestino;
      parcial.compuerta = resto;
    }
    if (opciones.dobleEscActivo !== undefined) parcial.dobleEscActivo = opciones.dobleEscActivo;
    if (opciones.entradaUsuarioActiva !== undefined) parcial.entradaUsuarioActiva = opciones.entradaUsuarioActiva;
    if (Object.keys(parcial).length) ej.actualizarContexto(parcial);
    const r = await ej.ejecutar(accion.orden, { accion, id: opciones.id, confirmado: opciones.confirmado, permitidaPorSesion: opciones.permitidaPorSesion });
    if (r.requiereConfirmacion && r.ok !== false) {
      return { ok: false, codigo: "needs_confirmation", motivo: r.motivo ?? "requiere confirmación", resultado: r };
    }
    if (!r.ok) return { ok: false, codigo: r.codigo ?? "bad_command", motivo: r.motivo ?? "orden rechazada", resultado: r };
    return { ok: true, resultado: r };
  };
}
