/**
 * Bucle de sesión para control directo de Astraura (Freefall).
 * Recibe petición → reflejo → planificador en flujo → decisor → compuerta → ejecutor.
 * Registra tiempos de observación, inferencia, envío y respuesta.
 * Puro, sin `node:*`, nunca lanza.
 */

import type { AccionControl, ContextoCompuerta, CompuertaDecision } from "./compuerta";
import type { CapaPlanificador, EslabonCadena } from "./capas-modelos";
import type { DestinoControl, MedioTransporte, NivelPermiso } from "./destinos";

export type EstadoSesion = "iniciando" | "escuchando" | "planificando" | "ejecutando" | "pausada" | "detenida" | "error";

export type TipoPeticion = "texto" | "voz" | "mcp";

export interface PeticionControl {
  id: string;
  tipo: TipoPeticion;
  contenido: string;
  destinoId: string;
  timestamp: string;
}

export interface OrdenPlanificador {
  linea: number;
  accion: AccionControl;
  timestamp: string;
}

export interface RespuestaDecisor {
  esParaMi: boolean;
  yaHecho: boolean;
  esRiesgoso: boolean;
  planViejo: boolean;
  confianza: number;
}

export interface TiemposAccion {
  observacionMs: number;
  inferenciaMs: number;
  envioMs: number;
  respuestaMs: number;
  totalMs: number;
}

export interface ResultadoAccion {
  accion: AccionControl;
  decision: CompuertaDecision;
  tiempos: TiemposAccion;
  exito: boolean;
  error?: string;
}

export interface SesionControl {
  id: string;
  estado: EstadoSesion;
  peticion: PeticionControl;
  destino: DestinoControl;
  ordenes: OrdenPlanificador[];
  resultados: ResultadoAccion[];
  dobleEsc: boolean;
  entradaUsuario: boolean;
  iniciadaEn: string;
  actualizadaEn: string;
}

export interface PlanificadorFalso {
  (peticion: string, contexto: ContextoPlanificador): AsyncGenerator<OrdenPlanificador, void, unknown>;
}

export interface DecisorFalso {
  (accion: AccionControl, contexto: ContextoDecisor): Promise<RespuestaDecisor>;
}

export interface EjecutorFalso {
  (accion: AccionControl, destino: DestinoControl): Promise<{ exito: boolean; error?: string }>;
}

export interface ContextoPlanificador {
  destino: DestinoControl;
  historial: OrdenPlanificador[];
  modo: ContextoCompuerta["modo"];
}

export interface ContextoDecisor {
  accion: AccionControl;
  destino: DestinoControl;
  pantallaActual: string;
  historial: ResultadoAccion[];
}

export function crearSesion(
  peticion: PeticionControl,
  destino: DestinoControl,
  opciones: {
    modo?: ContextoCompuerta["modo"];
    confirmacionPorDestino?: boolean;
  } = {}
): SesionControl {
  const ahora = new Date().toISOString();
  return {
    id: `sesion-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    estado: "iniciando",
    peticion,
    destino,
    ordenes: [],
    resultados: [],
    dobleEsc: false,
    entradaUsuario: false,
    iniciadaEn: ahora,
    actualizadaEn: ahora,
    ...opciones,
  };
}

function medirTiempo<T>(fn: () => Promise<T>): Promise<{ resultado: T; duracionMs: number }> {
  const inicio = performance.now();
  return fn().then((resultado) => ({
    resultado,
    duracionMs: performance.now() - inicio,
  }));
}

function crearTiempos(
  observacionMs: number,
  inferenciaMs: number,
  envioMs: number,
  respuestaMs: number
): TiemposAccion {
  return {
    observacionMs,
    inferenciaMs,
    envioMs,
    respuestaMs,
    totalMs: observacionMs + inferenciaMs + envioMs + respuestaMs,
  };
}

export async function ejecutarSesion(
  sesion: SesionControl,
  dependencias: {
    planificador: PlanificadorFalso;
    decisor: DecisorFalso;
    ejecutor: EjecutorFalso;
    obtenerPantalla: () => Promise<string>;
    compuerta: (accion: AccionControl, ctx: ContextoCompuerta) => CompuertaDecision;
  }
): Promise<SesionControl> {
  sesion.estado = "escuchando";
  sesion.actualizadaEn = new Date().toISOString();

  const ordenesInstantaneas = await intentarReflejo(sesion.peticion.contenido, sesion.destino);
  for (const orden of ordenesInstantaneas) {
    const resultado = await ejecutarOrden(sesion, orden, dependencias);
    sesion.resultados.push(resultado);
    if (sesion.dobleEsc || sesion.entradaUsuario) break;
  }

  if (!sesion.dobleEsc && !sesion.entradaUsuario && ordenesInstantaneas.length === 0) {
    sesion.estado = "planificando";
    sesion.actualizadaEn = new Date().toISOString();

    for await (const orden of dependencias.planificador(sesion.peticion.contenido, {
      destino: sesion.destino,
      historial: sesion.ordenes,
      modo: "conducir",
    })) {
      if (sesion.dobleEsc || sesion.entradaUsuario) break;

      sesion.ordenes.push(orden);
      const resultado = await ejecutarOrden(sesion, orden, dependencias);
      sesion.resultados.push(resultado);

      const decisionDecisor = await dependencias.decisor(orden.accion, {
        accion: orden.accion,
        destino: sesion.destino,
        pantallaActual: await dependencias.obtenerPantalla(),
        historial: sesion.resultados,
      });

      if (decisionDecisor.yaHecho || decisionDecisor.planViejo) {
        break;
      }
      if (decisionDecisor.esRiesgoso && decisionDecisor.confianza > 0.8) {
        break;
      }
    }
  }

  sesion.estado = sesion.dobleEsc ? "detenida" : sesion.entradaUsuario ? "pausada" : "ejecutando";
  sesion.actualizadaEn = new Date().toISOString();
  return sesion;
}

export async function intentarReflejo(
  texto: string,
  destino: DestinoControl
): Promise<OrdenPlanificador[]> {
  const ordenesInstantaneas: string[] = [
    "baja",
    "siguiente pestaña",
    "pestaña anterior",
    "acerca",
    "otra vez",
    "repite",
    "abre safari",
    "abre chrome",
    "abre firefox",
    "minimiza",
    "maximiza",
    "cierra pestaña",
    "cierra ventana",
  ];

  const textoLower = texto.toLowerCase().trim();
  const coincidencia = ordenesInstantaneas.find((o) => textoLower.includes(o));

  if (!coincidencia) return [];

  const accion: AccionControl = parsearOrdenInstantanea(coincidencia);
  return [
    {
      linea: 1,
      accion,
      timestamp: new Date().toISOString(),
    },
  ];
}

export function parsearOrdenInstantanea(texto: string): AccionControl {
  const mapa: Record<string, AccionControl> = {
    baja: { tipo: "press", objetivo: "Escape" },
    "siguiente pestaña": { tipo: "press", objetivo: "Control+Tab" },
    "pestaña anterior": { tipo: "press", objetivo: "Control+Shift+Tab" },
    acerca: { tipo: "press", objetivo: "Command+," },
    "otra vez": { tipo: "say", objetivo: "sistema", texto: "Repitiendo última acción" },
    repite: { tipo: "say", objetivo: "sistema", texto: "Repitiendo última acción" },
    "abre safari": { tipo: "open", objetivo: "Safari" },
    "abre chrome": { tipo: "open", objetivo: "Chrome" },
    "abre firefox": { tipo: "open", objetivo: "Firefox" },
    minimiza: { tipo: "press", objetivo: "Command+M" },
    maximiza: { tipo: "press", objetivo: "Command+Control+F" },
    "cierra pestaña": { tipo: "press", objetivo: "Command+W" },
    "cierra ventana": { tipo: "press", objetivo: "Command+Shift+W" },
  };

  return mapa[texto] ?? { tipo: "say", objetivo: "sistema", texto: `Orden no reconocida: ${texto}` };
}

async function ejecutarOrden(
  sesion: SesionControl,
  orden: OrdenPlanificador,
  dependencias: {
    decisor: DecisorFalso;
    ejecutor: EjecutorFalso;
    obtenerPantalla: () => Promise<string>;
    compuerta: (accion: AccionControl, ctx: ContextoCompuerta) => CompuertaDecision;
  }
): Promise<ResultadoAccion> {
  const t0 = performance.now();

  const pantalla = await dependencias.obtenerPantalla();
  const tObservacion = performance.now() - t0;

  const t1 = performance.now();
  const decisionDecisor = await dependencias.decisor(orden.accion, {
    accion: orden.accion,
    destino: sesion.destino,
    pantallaActual: pantalla,
    historial: sesion.resultados,
  });
  const tInferencia = performance.now() - t1;

  if (!decisionDecisor.esParaMi) {
    return {
      accion: orden.accion,
      decision: { ejecutar: false, modo: "conducir", requiereConfirmacion: false, motivo: "Decisor: no es para mí" },
      tiempos: crearTiempos(tObservacion, tInferencia, 0, 0),
      exito: false,
      error: "Decisor: no es para mí",
    };
  }

  const ctxCompuerta: ContextoCompuerta = {
    modo: "conducir",
    nivelDestino: sesion.destino.nivelPermiso,
    confirmacionPorDestino: true,
    dobleEscActivo: sesion.dobleEsc,
    entradaUsuarioActiva: sesion.entradaUsuario,
  };

  const decision = dependencias.compuerta(orden.accion, ctxCompuerta);

  if (decision.requiereConfirmacion) {
    return {
      accion: orden.accion,
      decision,
      tiempos: crearTiempos(tObservacion, tInferencia, 0, 0),
      exito: false,
      error: "Requiere confirmación",
    };
  }

  if (!decision.ejecutar) {
    return {
      accion: orden.accion,
      decision,
      tiempos: crearTiempos(tObservacion, tInferencia, 0, 0),
      exito: false,
      error: decision.motivo,
    };
  }

  const t2 = performance.now();
  const resultadoEjecucion = await dependencias.ejecutor(orden.accion, sesion.destino);
  const tEnvio = performance.now() - t2;

  const t3 = performance.now();
  await new Promise((r) => setTimeout(r, 0));
  const tRespuesta = performance.now() - t3;

  if (resultadoEjecucion.exito) {
    sesion.dobleEsc = false;
    sesion.entradaUsuario = false;
  }

  return {
    accion: orden.accion,
    decision,
    tiempos: crearTiempos(tObservacion, tInferencia, tEnvio, tRespuesta),
    exito: resultadoEjecucion.exito,
    error: resultadoEjecucion.error,
  };
}

export function marcarDobleEsc(sesion: SesionControl): void {
  sesion.dobleEsc = true;
  sesion.estado = "detenida";
  sesion.actualizadaEn = new Date().toISOString();
}

export function marcarEntradaUsuario(sesion: SesionControl, activa: boolean): void {
  sesion.entradaUsuario = activa;
  if (activa) {
    sesion.estado = "pausada";
  } else if (sesion.estado === "pausada") {
    sesion.estado = "ejecutando";
  }
  sesion.actualizadaEn = new Date().toISOString();
}

export function obtenerResumenSesion(sesion: SesionControl): {
  totalAcciones: number;
  exitosas: number;
  fallidas: number;
  tiempoTotalMs: number;
  tiempoPromedioMs: number;
} {
  const total = sesion.resultados.length;
  const exitosas = sesion.resultados.filter((r) => r.exito).length;
  const fallidas = total - exitosas;
  const tiempoTotal = sesion.resultados.reduce((sum, r) => sum + r.tiempos.totalMs, 0);
  return {
    totalAcciones: total,
    exitosas,
    fallidas,
    tiempoTotalMs: tiempoTotal,
    tiempoPromedioMs: total > 0 ? tiempoTotal / total : 0,
  };
}