/**
 * Ejecutor de control directo de Astraura (Freefall).
 * Convierte órdenes de la gramática en acciones según el destino:
 * (a) Dentro de StarSeed OS → bus del Mausbot sobre elementos del DOM.
 * (b) Esta neurona fuera del OS → comandos nativos de Tauri.
 * (c) Otra neurona → canal del control remoto.
 * Puro, sin efectos al importar; todo inyectable para probar.
 */

import type { AccionControl } from "./compuerta";
import type { DestinoControl, TipoDestino } from "./destinos";
import type { Nivel } from "@/lib/control-remoto/niveles";

export type TipoEjecutorDestino = "esta-neurona" | "neurona-cuenta" | "otra-neurona";

export interface ContextoEjecutor {
  destino: DestinoControl;
  deviceId?: string;
}

export interface ResultadoEjecucion {
  ok: boolean;
  tiempos?: {
    observacion: number;
    transporte: number;
    inferencia: number;
    envio: number;
    respuesta: number;
    retorno: number;
  };
  motivo?: string;
}

export interface AccionAgenteMausbot {
  tipo: "click" | "type" | "scroll" | "hover";
  rect: { x: number; y: number; width: number; height: number };
  etiqueta: string;
  nivel?: "nada" | "proponer" | "aplicar-bajo" | "aplicar";
  deviceId: string;
  reversible?: boolean;
}

export interface ArgsNativo {
  sesion: string;
  sobre: string;
}

export interface OrdenRemoto {
  para: string;
  nombre: string;
  args: Record<string, unknown>;
  nivel: Nivel;
  sesion?: string | null;
}

export type EjecutorMausbotFn = (accion: AccionAgenteMausbot) => Promise<ResultadoEjecucion>;
export type EjecutorNativoFn = (comando: string, args: ArgsNativo) => Promise<ResultadoEjecucion>;
export type EjecutorRemotoFn = (orden: OrdenRemoto) => Promise<ResultadoEjecucion>;

const ORDENES_DOM: readonly string[] = ["click", "type", "scroll", "hover", "drag"] as const;
const ORDENES_NATIVAS: readonly string[] = ["press", "open", "tecla", "volumen", "brillo", "texto", "gesto"] as const;
const ORDENES_REMOTAS: readonly string[] = ["click", "type", "press", "drag", "scroll", "open", "tecla", "volumen", "brillo", "texto", "gesto", "pantalla-iniciar", "pantalla-parar", "pantalla-cuadro", "leer-aparato", "terminal-abrir", "terminal-cerrar", "terminal-ejecutar", "terminal-registro"] as const;

function esOrdenDOM(orden: string): boolean {
  return ORDENES_DOM.includes(orden as (typeof ORDENES_DOM)[number]);
}

function esOrdenNativa(orden: string): boolean {
  return ORDENES_NATIVAS.includes(orden as (typeof ORDENES_NATIVAS)[number]);
}

function esOrdenRemota(orden: string): boolean {
  return ORDENES_REMOTAS.includes(orden as (typeof ORDENES_REMOTAS)[number]);
}

function mapearOrdenANivelRemoto(orden: string): Nivel {
  if (["pantalla-iniciar", "pantalla-parar", "pantalla-cuadro", "leer-aparato"].includes(orden)) {
    return "ver";
  }
  if (["terminal-abrir", "terminal-cerrar", "terminal-ejecutar", "terminal-registro"].includes(orden)) {
    return "modificar";
  }
  return "controlar";
}

let _ejecutorMausbot: EjecutorMausbotFn | null = null;
let _ejecutorNativo: EjecutorNativoFn | null = null;
let _ejecutorRemoto: EjecutorRemotoFn | null = null;
let _puedeActuarMausbot: ((deviceId: string, nivel?: string, reversible?: boolean) => Promise<{ ok: boolean; requiereConfirmacion?: boolean; motivo?: string }>) | null = null;

export function __setEjecutorMausbot(fn: EjecutorMausbotFn): void {
  _ejecutorMausbot = fn;
}
export function __setEjecutorNativo(fn: EjecutorNativoFn): void {
  _ejecutorNativo = fn;
}
export function __setEjecutorRemoto(fn: EjecutorRemotoFn): void {
  _ejecutorRemoto = fn;
}
export function __setPuedeActuarMausbot(fn: (deviceId: string, nivel?: string, reversible?: boolean) => Promise<{ ok: boolean; requiereConfirmacion?: boolean; motivo?: string }>): void {
  _puedeActuarMausbot = fn;
}
export function __resetMocks(): void {
  _ejecutorMausbot = null;
  _ejecutorNativo = null;
  _ejecutorRemoto = null;
  _puedeActuarMausbot = null;
}

async function ejecutarEnMausbot(accion: AccionControl, ctx: ContextoEjecutor): Promise<ResultadoEjecucion> {
  if (!_ejecutorMausbot) {
    return { ok: false, motivo: "Ejecutor Mausbot no configurado" };
  }
  if (!_puedeActuarMausbot) {
    return { ok: false, motivo: "Comprobador de permisos Mausbot no configurado" };
  }

  const deviceId = ctx.deviceId ?? ctx.destino.id;
  const puede = await _puedeActuarMausbot(deviceId, "proponer", accion.reversible);
  if (!puede.ok) {
    return { ok: false, motivo: puede.motivo ?? "No puede actuar en Mausbot" };
  }

  const rect = { x: 0, y: 0, width: 100, height: 40 };
  const accionMausbot: AccionAgenteMausbot = {
    tipo: accion.tipo as "click" | "type" | "scroll" | "hover",
    rect,
    etiqueta: accion.objetivo,
    nivel: "proponer",
    deviceId,
    reversible: accion.reversible,
  };

  if (accion.tipo === "type" && accion.texto) {
    accionMausbot.tipo = "type";
  }

  return _ejecutorMausbot(accionMausbot);
}

async function ejecutarEnNativo(accion: AccionControl, _ctx: ContextoEjecutor): Promise<ResultadoEjecucion> {
  if (!_ejecutorNativo) {
    return { ok: false, motivo: "Ejecutor nativo no configurado" };
  }

  if (accion.tipo === "press") {
    return _ejecutorNativo("control_entrada", { sesion: "local", sobre: accion.objetivo });
  }

  return { ok: false, motivo: "capacidad no disponible: el comando nativo actual solo admite sesiones remotas" };
}

async function ejecutarEnRemoto(accion: AccionControl, ctx: ContextoEjecutor): Promise<ResultadoEjecucion> {
  if (!_ejecutorRemoto) {
    return { ok: false, motivo: "Ejecutor remoto no configurado" };
  }

  const orden: OrdenRemoto = {
    para: ctx.destino.id,
    nombre: accion.tipo,
    args: { objetivo: accion.objetivo, ...(accion.texto && { texto: accion.texto }) },
    nivel: mapearOrdenANivelRemoto(accion.tipo),
    sesion: null,
  };

  return _ejecutorRemoto(orden);
}

export async function ejecutarOrden(accion: AccionControl, ctx: ContextoEjecutor): Promise<ResultadoEjecucion> {
  const inicio = Date.now();
  const tipoDestino = ctx.destino.tipo;

  let resultado: ResultadoEjecucion;

  if (tipoDestino === "esta-neurona") {
    if (esOrdenDOM(accion.tipo)) {
      resultado = await ejecutarEnMausbot(accion, ctx);
    } else if (esOrdenNativa(accion.tipo)) {
      resultado = await ejecutarEnNativo(accion, ctx);
    } else {
      resultado = { ok: false, motivo: `Orden '${accion.tipo}' no soportada para esta neurona` };
    }
  } else if (tipoDestino === "neurona-cuenta" || tipoDestino === "nodo-publico" || tipoDestino === "nodo-privado" || tipoDestino === "servidor-publico" || tipoDestino === "servidor-privado") {
    if (esOrdenRemota(accion.tipo)) {
      resultado = await ejecutarEnRemoto(accion, ctx);
    } else {
      resultado = { ok: false, motivo: `Orden '${accion.tipo}' no soportada para destino remoto` };
    }
  } else {
    resultado = { ok: false, motivo: `Tipo de destino desconocido: ${tipoDestino}` };
  }

  if (resultado.ok && !resultado.tiempos) {
    resultado.tiempos = {
      observacion: 0,
      transporte: Date.now() - inicio,
      inferencia: 0,
      envio: 0,
      respuesta: 0,
      retorno: 0,
    };
  }

  return resultado;
}

export function ordenSoportada(accion: AccionControl, tipoDestino: TipoDestino): boolean {
  if (tipoDestino === "esta-neurona") {
    return esOrdenDOM(accion.tipo) || esOrdenNativa(accion.tipo);
  }
  if (["neurona-cuenta", "nodo-publico", "nodo-privado", "servidor-publico", "servidor-privado"].includes(tipoDestino)) {
    return esOrdenRemota(accion.tipo);
  }
  return false;
}
