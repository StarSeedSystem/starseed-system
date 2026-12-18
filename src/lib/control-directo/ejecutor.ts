/**
 * Control directo · Ejecutor de órdenes Freefall
 * Convierte órdenes de la gramática en acciones según el destino:
 * (a) dentro de StarSeed OS → bus del Mausbot (cursor-agente.ts) sobre elementos del DOM
 * (b) esta neurona fuera del OS → comandos nativos de Tauri (control-remoto/nativo-comandos.ts)
 * (c) otra neurona → canal del control remoto (control-remoto/canal.ts)
 * Sin efectos al importar; todo inyectable para probar.
 */

export type DestinoEjecucion =
  | { destino: "os"; deviceId: string; nivel?: "nada" | "proponer" | "aplicar-bajo" | "aplicar"; reversible?: boolean }
  | { destino: "nativo" }
  | { destino: "neurona"; neuronaId: string; nivel?: "ver" | "controlar" | "modificar" | "administrar" };

export interface ResultadoEjecucion {
  ok: boolean;
  motivo?: string;
  detalle?: string;
  requiereConfirmacion?: boolean;
}

export type OrdenFreefall =
  | { tipo: "click"; x: number; y: number; etiqueta: string }
  | { tipo: "type"; texto: string; etiqueta: string }
  | { tipo: "press"; tecla?: string; accesibilidad?: number; etiqueta: string }
  | { tipo: "drag"; desdeX: number; desdeY: number; hastaX: number; hastaY: number; etiqueta: string }
  | { tipo: "scroll"; x: number; y: number; etiqueta: string }
  | { tipo: "open"; objetivo: string; etiqueta: string }
  | { tipo: "say"; texto: string; etiqueta: string }
  | { tipo: "inspect"; objetivo: string; etiqueta: string }
  | { tipo: "done"; etiqueta: string }
  | { tipo: "circle"; x: number; y: number; radio: number; etiqueta: string }
  | { tipo: "arrow"; desdeX: number; desdeY: number; hastaX: number; hastaY: number; etiqueta: string }
  | { tipo: "highlight"; x: number; y: number; ancho: number; alto: number; etiqueta: string };

export interface MausbotBus {
  anunciarAccion: (accion: {
    tipo: "click" | "type" | "scroll" | "hover";
    rect: { x: number; y: number; width: number; height: number };
    etiqueta: string;
    nivel?: "nada" | "proponer" | "aplicar-bajo" | "aplicar";
    deviceId: string;
    reversible?: boolean;
  }) => void;
  puedeActuar: (params: { deviceId: string; nivel?: "nada" | "proponer" | "aplicar-bajo" | "aplicar"; reversible?: boolean }) => {
    ok: boolean;
    motivo?: string;
    requiereConfirmacion?: boolean;
  };
}

export interface NativoComandos {
  control_entrada: (params: { accion: string; [k: string]: unknown }) => Promise<{ ok: boolean; motivo?: string }>;
  disponible: () => boolean;
}

export interface CanalControl {
  mandarOrden: (neuronaId: string, nombre: string, args: Record<string, unknown>, opciones?: { nivel?: string }) => Promise<{
    tipo: "respuesta";
    nonce: string;
    ok: boolean;
    motivo: string;
    resultado?: unknown;
  }>;
}

export interface DependenciasEjecutor {
  mausbot: MausbotBus;
  nativo: NativoComandos;
  canal: CanalControl;
}

function rectDesdePunto(x: number, y: number, tamano = 24): { x: number; y: number; width: number; height: number } {
  return { x: x - tamano / 2, y: y - tamano / 2, width: tamano, height: tamano };
}

function rectDesdeArea(x: number, y: number, ancho: number, alto: number): { x: number; y: number; width: number; height: number } {
  return { x, y, width: ancho, height: alto };
}

async function ejecutarEnOS(orden: OrdenFreefall, destino: DestinoEjecucion & { destino: "os" }, deps: DependenciasEjecutor): Promise<ResultadoEjecucion> {
  const { deviceId, nivel = "proponer", reversible = false } = destino;
  const permiso = deps.mausbot.puedeActuar({ deviceId, nivel, reversible });
  if (!permiso.ok) return { ok: false, motivo: permiso.motivo };

  let accionTipo: "click" | "type" | "scroll" | "hover" = "click";
  let rect: { x: number; y: number; width: number; height: number } = { x: 0, y: 0, width: 24, height: 24 };

  switch (orden.tipo) {
    case "click":
      accionTipo = "click";
      rect = rectDesdePunto(orden.x, orden.y);
      break;
    case "type":
      accionTipo = "type";
      rect = rectDesdePunto(orden.x, orden.y);
      break;
    case "press":
      accionTipo = "click";
      rect = rectDesdePunto(orden.x, orden.y);
      break;
    case "drag":
      accionTipo = "click";
      rect = rectDesdePunto(orden.desdeX, orden.desdeY);
      break;
    case "scroll":
      accionTipo = "scroll";
      rect = rectDesdePunto(orden.x, orden.y);
      break;
    case "circle":
    case "arrow":
    case "highlight":
      accionTipo = "hover";
      if (orden.tipo === "circle") rect = rectDesdeArea(orden.x - orden.radio, orden.y - orden.radio, orden.radio * 2, orden.radio * 2);
      else if (orden.tipo === "arrow") rect = rectDesdeArea(orden.desdeX, orden.desdeY, Math.abs(orden.hastaX - orden.desdeX), Math.abs(orden.hastaY - orden.desdeY));
      else rect = rectDesdeArea(orden.x, orden.y, orden.ancho, orden.alto);
      break;
    default:
      return { ok: false, motivo: `Orden ${orden.tipo} no soportada en OS` };
  }

  deps.mausbot.anunciarAccion({ tipo: accionTipo, rect, etiqueta: orden.etiqueta, nivel, deviceId, reversible });
  return { ok: true, requiereConfirmacion: permiso.requiereConfirmacion };
}

async function ejecutarEnNativo(orden: OrdenFreefall, _destino: DestinoEjecucion & { destino: "nativo" }, deps: DependenciasEjecutor): Promise<ResultadoEjecucion> {
  if (!deps.nativo.disponible()) {
    return { ok: false, motivo: "capacidad no disponible", detalle: "El comando nativo actual solo admite sesiones remotas" };
  }

  let accion: string;
  let params: Record<string, unknown> = {};

  switch (orden.tipo) {
    case "open":
      accion = "open";
      params.objetivo = orden.objetivo;
      break;
    case "say":
      accion = "say";
      params.texto = orden.texto;
      break;
    case "inspect":
      accion = "inspect";
      params.objetivo = orden.objetivo;
      break;
    case "done":
      accion = "done";
      break;
    case "click":
      accion = "click";
      params.x = orden.x;
      params.y = orden.y;
      break;
    case "type":
      accion = "type";
      params.texto = orden.texto;
      break;
    case "press":
      accion = "press";
      if (orden.tecla) params.tecla = orden.tecla;
      if (orden.accesibilidad !== undefined) params.accesibilidad = orden.accesibilidad;
      break;
    case "drag":
      accion = "drag";
      params.desdeX = orden.desdeX;
      params.desdeY = orden.desdeY;
      params.hastaX = orden.hastaX;
      params.hastaY = orden.hastaY;
      break;
    case "scroll":
      accion = "scroll";
      params.x = orden.x;
      params.y = orden.y;
      break;
    default:
      return { ok: false, motivo: `Orden ${orden.tipo} no soportada en nativo` };
  }

  try {
    const resultado = await deps.nativo.control_entrada({ accion, ...params });
    return resultado;
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : "fallo nativo" };
  }
}

async function ejecutarEnNeurona(orden: OrdenFreefall, destino: DestinoEjecucion & { destino: "neurona" }, deps: DependenciasEjecutor): Promise<ResultadoEjecucion> {
  const { neuronaId, nivel = "controlar" } = destino;

  let nombreOrden: string;
  let args: Record<string, unknown> = {};

  switch (orden.tipo) {
    case "click":
    case "drag":
      nombreOrden = "gesto";
      const dedos = [{
        id: 0,
        puntos: orden.tipo === "click"
          ? [[orden.x / 1920, orden.y / 1080, 0]]
          : [
              [orden.desdeX / 1920, orden.desdeY / 1080, 0],
              [orden.hastaX / 1920, orden.hastaY / 1080, 100],
            ],
      }];
      args = { dedos, sigue: false };
      break;
    case "type":
      nombreOrden = "texto";
      args = { texto: orden.texto };
      break;
    case "press":
      nombreOrden = "tecla";
      args = { cual: orden.tecla ?? "Enter" };
      break;
    case "scroll":
      nombreOrden = "gesto";
      args = {
        dedos: [{ id: 0, puntos: [[0.5, 0.5, 0], [0.5, 0.3, 100]] }],
        sigue: false,
      };
      break;
    case "open":
    case "say":
    case "inspect":
    case "done":
    case "circle":
    case "arrow":
    case "highlight":
      return { ok: false, motivo: `Orden ${orden.tipo} no soportada hacia otra neurona` };
    default:
      return { ok: false, motivo: `Orden ${orden.tipo} desconocida` };
  }

  try {
    const resultado = await deps.canal.mandarOrden(neuronaId, nombreOrden, args, { nivel });
    return { ok: resultado.ok, motivo: resultado.motivo };
  } catch (e) {
    return { ok: false, motivo: e instanceof Error ? e.message : "fallo canal" };
  }
}

export function crearEjecutor(deps: DependenciasEjecutor) {
  return {
    async ejecutar(orden: OrdenFreefall, destino: DestinoEjecucion): Promise<ResultadoEjecucion> {
      switch (destino.destino) {
        case "os":
          return ejecutarEnOS(orden, destino, deps);
        case "nativo":
          return ejecutarEnNativo(orden, destino, deps);
        case "neurona":
          return ejecutarEnNeurona(orden, destino, deps);
        default:
          return { ok: false, motivo: `Destino ${(destino as DestinoEjecucion).destino} desconocido` };
      }
    },
  };
}