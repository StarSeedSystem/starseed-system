import type { DestinoControl, TipoDestino, NivelPermiso } from "./destinos";
import type { ModoCompuerta, AccionControl, CompuertaDecision } from "./compuerta";

export type TipoOrdenFreefall =
  | "click"
  | "type"
  | "press"
  | "drag"
  | "scroll"
  | "open"
  | "point"
  | "inspect"
  | "say"
  | "done"
  | "circle"
  | "arrow"
  | "highlight";

export interface OrdenFreefall {
  tipo: TipoOrdenFreefall;
  objetivo?: string;
  texto?: string;
  tecla?: string;
  x?: number;
  y?: number;
  dx?: number;
  dy?: number;
  direccion?: "arriba" | "abajo" | "izquierda" | "derecha";
  url?: string;
  elemento?: string;
  nota?: string;
  reversible?: boolean;
}

export interface ResultadoEjecucion {
  ok: boolean;
  motivo?: string;
  accionEjecutada?: string;
  requiereConfirmacion?: boolean;
}

export interface MausbotDeps {
  anunciarAccion: (accion: Omit<import("@/lib/mausbot/cursor-agente").AccionAgente, "ts">) => void;
  puedeActuar: (opts: { deviceId: string; nivel?: import("@/lib/mausbot/cursor-agente").NivelBot; reversible?: boolean }) => { ok: boolean; motivo?: string; requiereConfirmacion?: boolean };
}

export interface NativoDeps {
  controlEntrada: (sesion: string, sobre: string) => Promise<{ ok: boolean; motivo?: string }>;
  controlCapacidades: () => Promise<{ ok: boolean; valor?: string[] }>;
}

export interface CanalDeps {
  mandarOrden: (para: string, nombre: string, args: Record<string, unknown>, opciones?: { nivel?: string; sesion?: string | null }) => Promise<{ tipo: "respuesta"; nonce: string; ok: boolean; motivo: string; resultado?: unknown }>;
  abrirSesion: (para: string, nivel: string) => Promise<{ ok: boolean; sessionId?: string }>;
}

export interface CompuertaDeps {
  pasar: (accion: AccionControl, ctx: { modo: ModoCompuerta; nivelDestino: string; confirmacionPorDestino?: boolean; dobleEscActivo?: boolean; entradaUsuarioActiva?: boolean }) => CompuertaDecision;
}

export interface EjecutorDeps {
  mausbot?: MausbotDeps;
  nativo?: NativoDeps;
  canal?: CanalDeps;
  compuerta?: CompuertaDeps;
  modo?: ModoCompuerta;
  nivelDestino?: NivelPermiso;
  confirmacionPorDestino?: boolean;
  dobleEscActivo?: boolean;
  entradaUsuarioActiva?: boolean;
  sesionNativa?: string;
}

const ORDENES_DOM: readonly TipoOrdenFreefall[] = ["click", "type", "scroll", "point", "inspect", "circle", "arrow", "highlight"] as const;
const ORDENES_NATIVAS: readonly TipoOrdenFreefall[] = ["press", "drag", "open"] as const;
const ORDENES_FLUJO: readonly TipoOrdenFreefall[] = ["say", "done"] as const;

const ACCIONES_GUIA: readonly TipoOrdenFreefall[] = ["point", "circle", "arrow", "highlight", "inspect"] as const;

function esOrdenDOM(tipo: TipoOrdenFreefall): boolean {
  return ORDENES_DOM.includes(tipo);
}

function esOrdenNativa(tipo: TipoOrdenFreefall): boolean {
  return ORDENES_NATIVAS.includes(tipo);
}

function esOrdenFlujo(tipo: TipoOrdenFreefall): boolean {
  return ORDENES_FLUJO.includes(tipo);
}

function esAccionGuia(tipo: TipoOrdenFreefall): boolean {
  return ACCIONES_GUIA.includes(tipo);
}

function tipoDestinoEsLocal(tipo: TipoDestino): boolean {
  return tipo === "esta-neurona";
}

function tipoDestinoEsRemoto(tipo: TipoDestino): boolean {
  return ["neurona-cuenta", "nodo-publico", "nodo-privado", "servidor-publico", "servidor-privado"].includes(tipo);
}

function mapearOrdenAAcionMausbot(orden: OrdenFreefall): Omit<import("@/lib/mausbot/cursor-agente").AccionAgente, "ts"> {
  const base = {
    rect: { x: orden.x ?? 0, y: orden.y ?? 0, width: 1, height: 1 },
    etiqueta: orden.objetivo ?? orden.elemento ?? "elemento",
    deviceId: "local",
    reversible: orden.reversible ?? false,
  };

  switch (orden.tipo) {
    case "click":
      return { ...base, tipo: "click" };
    case "type":
      return { ...base, tipo: "type" };
    case "scroll":
      return { ...base, tipo: "scroll" };
    case "point":
    case "circle":
    case "arrow":
    case "highlight":
      return { ...base, tipo: "hover" };
    case "inspect":
      return { ...base, tipo: "hover" };
    default:
      return { ...base, tipo: "hover" };
  }
}

function construirSobreNativo(orden: OrdenFreefall, sesion: string): string {
  const carga = {
    accion: orden.tipo,
    args: {
      ...(orden.tecla && { tecla: orden.tecla }),
      ...(orden.x !== undefined && { x: orden.x }),
      ...(orden.y !== undefined && { y: orden.y }),
      ...(orden.dx !== undefined && { dx: orden.dx }),
      ...(orden.dy !== undefined && { dy: orden.dy }),
      ...(orden.url && { url: orden.url }),
      ...(orden.elemento && { elemento: orden.elemento }),
    },
  };
  return JSON.stringify({ sesion, sobre: carga });
}

function traducirOrdenARemoto(orden: OrdenFreefall): { nombre: string; args: Record<string, unknown> } {
  switch (orden.tipo) {
    case "click":
      return { nombre: "gesto", args: { dedos: [{ id: 0, puntos: [[0.5, 0.5, 0]] }], sigue: false } };
    case "type":
      return { nombre: "texto", args: { texto: orden.texto ?? "" } };
    case "press":
      return { nombre: "tecla", args: { cual: orden.tecla ?? "inicio" } };
    case "drag":
      return { nombre: "gesto", args: { dedos: [{ id: 0, puntos: [[0.5, 0.5, 0], [0.5 + (orden.dx ?? 0) / 1000, 0.5 + (orden.dy ?? 0) / 1000, 100]] }], sigue: false } };
    case "scroll":
      return { nombre: "gesto", args: { dedos: [{ id: 0, puntos: [[0.5, 0.5, 0], [0.5, 0.5 + (orden.direccion === "abajo" ? 0.1 : -0.1), 100]] }], sigue: false } };
    case "open":
      return { nombre: "abrir-ruta", args: { ruta: orden.url ?? "/" } };
    case "point":
    case "circle":
    case "arrow":
    case "highlight":
    case "inspect":
      return { nombre: "leer-estado", args: {} };
    case "say":
    case "done":
      return { nombre: "leer-estado", args: {} };
    default:
      return { nombre: "leer-estado", args: {} };
  }
}

const sesionesActivas = new Map<string, string>();

async function ejecutarEnDOM(orden: OrdenFreefall, destino: DestinoControl, deps: EjecutorDeps): Promise<ResultadoEjecucion> {
  const { mausbot, compuerta, modo = "conducir", nivelDestino = "actuar", confirmacionPorDestino, dobleEscActivo, entradaUsuarioActiva } = deps;

  if (!mausbot || !compuerta) {
    return { ok: false, motivo: "Dependencias Mausbot o compuerta no disponibles" };
  }

  const accionControl: AccionControl = {
    tipo: orden.tipo,
    objetivo: orden.objetivo ?? orden.elemento ?? "elemento",
    texto: orden.texto,
    reversible: orden.reversible,
  };

  const decision = compuerta.pasar(accionControl, {
    modo,
    nivelDestino,
    confirmacionPorDestino,
    dobleEscActivo,
    entradaUsuarioActiva,
  });

  if (!decision.ejecutar) {
    return { ok: false, motivo: decision.motivo, requiereConfirmacion: decision.requiereConfirmacion };
  }

  const puede = mausbot.puedeActuar({
    deviceId: destino.id,
    nivel: decision.modo === "conducir" ? "aplicar" : "proponer",
    reversible: orden.reversible,
  });

  if (!puede.ok) {
    return { ok: false, motivo: puede.motivo };
  }

  const accionMausbot = mapearOrdenAAcionMausbot(orden);
  mausbot.anunciarAccion(accionMausbot);

  return { ok: true, accionEjecutada: orden.tipo, requiereConfirmacion: puede.requiereConfirmacion };
}

async function ejecutarEnNativo(orden: OrdenFreefall, destino: DestinoControl, deps: EjecutorDeps): Promise<ResultadoEjecucion> {
  const { nativo, compuerta, modo = "conducir", nivelDestino = "actuar", confirmacionPorDestino, dobleEscActivo, entradaUsuarioActiva, sesionNativa = "local" } = deps;

  if (!nativo || !compuerta) {
    return { ok: false, motivo: "Dependencias nativas o compuerta no disponibles" };
  }

  const accionControl: AccionControl = {
    tipo: orden.tipo,
    objetivo: orden.elemento ?? orden.objetivo ?? "entrada",
    texto: orden.texto,
    reversible: orden.reversible,
  };

  const decision = compuerta.pasar(accionControl, {
    modo,
    nivelDestino,
    confirmacionPorDestino,
    dobleEscActivo,
    entradaUsuarioActiva,
  });

  if (!decision.ejecutar) {
    return { ok: false, motivo: decision.motivo, requiereConfirmacion: decision.requiereConfirmacion };
  }

  const capacidades = await nativo.controlCapacidades();
  if (!capacidades.ok || !capacidades.valor?.includes("control_entrada")) {
    return { ok: false, motivo: "capacidad no disponible: el comando nativo actual solo admite sesiones remotas" };
  }

  const sobre = construirSobreNativo(orden, sesionNativa);
  const resultado = await nativo.controlEntrada(sesionNativa, sobre);

  if (!resultado.ok) {
    return { ok: false, motivo: resultado.motivo ?? "Falló ejecución nativa" };
  }

  return { ok: true, accionEjecutada: orden.tipo };
}

async function ejecutarEnRemoto(orden: OrdenFreefall, destino: DestinoControl, deps: EjecutorDeps): Promise<ResultadoEjecucion> {
  const { canal, compuerta, modo = "conducir", nivelDestino = "actuar", confirmacionPorDestino, dobleEscActivo, entradaUsuarioActiva } = deps;

  if (!canal || !compuerta) {
    return { ok: false, motivo: "Dependencias canal o compuerta no disponibles" };
  }

  const accionControl: AccionControl = {
    tipo: orden.tipo,
    objetivo: orden.objetivo ?? orden.elemento ?? "elemento",
    texto: orden.texto,
    reversible: orden.reversible,
  };

  const decision = compuerta.pasar(accionControl, {
    modo,
    nivelDestino: destino.nivelPermiso,
    confirmacionPorDestino: destino.requiereConsentimiento ? confirmacionPorDestino : false,
    dobleEscActivo,
    entradaUsuarioActiva,
  });

  if (!decision.ejecutar) {
    return { ok: false, motivo: decision.motivo, requiereConfirmacion: decision.requiereConfirmacion };
  }

  let sessionId = sesionesActivas.get(destino.id);
  if (!sessionId) {
    const sesion = await canal.abrirSesion(destino.id, destino.nivelPermiso);
    if (!sesion.ok || !sesion.sessionId) {
      return { ok: false, motivo: "No se pudo abrir sesión de control remoto" };
    }
    sessionId = sesion.sessionId;
    sesionesActivas.set(destino.id, sessionId);
  }

  const { nombre, args } = traducirOrdenARemoto(orden);
  const respuesta = await canal.mandarOrden(destino.id, nombre, args, { nivel: destino.nivelPermiso, sesion: sessionId });

  if (!respuesta.ok) {
    if (respuesta.motivo === "sin-sesion" || respuesta.motivo === "sesion-caducada") {
      sesionesActivas.delete(destino.id);
      const sesion = await canal.abrirSesion(destino.id, destino.nivelPermiso);
      if (sesion.ok && sesion.sessionId) {
        sesionesActivas.set(destino.id, sesion.sessionId);
        const respuesta2 = await canal.mandarOrden(destino.id, nombre, args, { nivel: destino.nivelPermiso, sesion: sesion.sessionId });
        if (!respuesta2.ok) {
          return { ok: false, motivo: respuesta2.motivo };
        }
        return { ok: true, accionEjecutada: orden.tipo };
      }
    }
    return { ok: false, motivo: respuesta.motivo };
  }

  return { ok: true, accionEjecutada: orden.tipo };
}

async function ejecutarFlujo(orden: OrdenFreefall, _destino: DestinoControl, _deps: EjecutorDeps): Promise<ResultadoEjecucion> {
  return { ok: true, accionEjecutada: orden.tipo };
}

export async function ejecutarOrden(orden: OrdenFreefall, destino: DestinoControl, deps: EjecutorDeps): Promise<ResultadoEjecucion> {
  if (!ORDENES_DOM.includes(orden.tipo) && !ORDENES_NATIVAS.includes(orden.tipo) && !ORDENES_FLUJO.includes(orden.tipo)) {
    return { ok: false, motivo: `Tipo de orden desconocido: ${orden.tipo}` };
  }

  if (tipoDestinoEsLocal(destino.tipo)) {
    if (esOrdenDOM(orden.tipo)) {
      return ejecutarEnDOM(orden, destino, deps);
    }
    if (esOrdenNativa(orden.tipo)) {
      if (!deps.nativo) {
        return { ok: false, motivo: "capacidad no disponible: el comando nativo actual solo admite sesiones remotas" };
      }
      return ejecutarEnNativo(orden, destino, deps);
    }
    if (esOrdenFlujo(orden.tipo)) {
      return ejecutarFlujo(orden, destino, deps);
    }
  }

  if (tipoDestinoEsRemoto(destino.tipo)) {
    if (esOrdenFlujo(orden.tipo)) {
      return ejecutarFlujo(orden, destino, deps);
    }
    return ejecutarEnRemoto(orden, destino, deps);
  }

  return { ok: false, motivo: `Destino no soportado: ${destino.tipo}` };
}

export function limpiarSesiones(): void {
  sesionesActivas.clear();
}

export function obtenerSesionActiva(destinoId: string): string | undefined {
  return sesionesActivas.get(destinoId);
}