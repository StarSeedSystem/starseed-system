/**
 * Sesión de control directo de Astraura (Freefall).
 * Bucle: petición → reflejo → planificador (flujo) → decisor → compuerta → ejecutor.
 * Registra tiempos por acción. Puro, sin `node:*`, nunca lanza.
 */

import type { ModoCompuerta, NivelDestino, AccionControl, ContextoCompuerta } from "./compuerta";
import { ejecutorDeSesion, type ContextoEjecucion } from "./ejecutor";

export const tipoEventoSesion = {
  inicio: "inicio",
  ordenRecibida: "ordenRecibida",
  ordenEjecutada: "ordenEjecutada",
  decisorConsultado: "decisorConsultado",
  pausada: "pausada",
  detenida: "detenida",
  error: "error",
} as const;

export type TipoEventoSesion = (typeof tipoEventoSesion)[keyof typeof tipoEventoSesion];

export const ORDENES_INSTANTANEAS: readonly string[] = [
  "click",
  "type",
  "press",
  "drag",
  "scroll",
  "open",
  "point",
  "inspect",
  "say",
  "done",
] as const;

export function esOrdenInstantanea(orden: string): boolean {
  const tipo = orden.split(" ")[0];
  return ORDENES_INSTANTANEAS.includes(tipo as (typeof ORDENES_INSTANTANEAS)[number]);
}

export function parsearOrden(orden: string): AccionControl | null {
  const partes = orden.trim().split(" ");
  if (partes.length === 0) return null;
  const tipo = partes[0];
  if (!ORDENES_INSTANTANEAS.includes(tipo as (typeof ORDENES_INSTANTANEAS)[number])) return null;
  const objetivo = partes[1] ?? "";
  const texto = partes.slice(2).join(" ") || undefined;
  return { tipo, objetivo, texto, reversible: tipo !== "done" && tipo !== "say" };
}

export interface TiemposAccion {
  observacion: number;
  transporte: number;
  inferencia: number;
  envio: number;
  respuesta: number;
  retorno: number;
}

export interface DecisionDecisor {
  esParaMi: boolean;
  yaHecho: boolean;
  esRiesgoso: boolean;
  planViejo: boolean;
}

export type DecisorFn = (orden: AccionControl, contexto: { pantalla: string }) => Promise<DecisionDecisor>;

export type CompuertaFn = (accion: AccionControl, ctx: ContextoCompuerta) => Promise<{
  ejecutar: boolean;
  modo: ModoCompuerta;
  requiereConfirmacion: boolean;
  motivo?: string;
  riesgo?: "alto" | "bajo";
}>;

export type EjecutorFn = (accion: AccionControl) => Promise<{ ok: boolean; tiempos?: TiemposAccion }>;

export interface Planificador {
  generar(peticion: string): AsyncGenerator<string, void, unknown>;
}

export interface PlanificadorFalso extends Planificador {
  ordenesPredefinidas: string[];
}

export function crearPlanificadorFalso(ordenes: string[]): PlanificadorFalso {
  return {
    ordenesPredefinidas: ordenes,
    async* generar(_peticion: string) {
      for (const orden of ordenes) {
        yield orden;
      }
    },
  };
}

export interface ConfiguracionSesion {
  planificador: Planificador;
  decisor: DecisorFn;
  compuerta: CompuertaFn;
  /** Sin ejecutor propio, la sesión usa el del OS (`ejecutorDeSesion`) hacia `destino` (por defecto, dentro del OS). */
  ejecutor?: EjecutorFn;
  destino?: Pick<ContextoEjecucion, "destino" | "neuronaDestino" | "dispositivoId">;
  modo: ModoCompuerta;
  nivelDestino: NivelDestino;
  dobleEscActivo?: boolean;
  entradaUsuarioActiva?: boolean;
  confirmacionPorDestino?: boolean;
}

export type EstadoSesion = "iniciada" | "ejecutando" | "pausada" | "detenida" | "completada" | "error";

export interface OrdenEjecucion {
  orden: string;
  accion: AccionControl;
  ejecutada: boolean;
  decision?: DecisionDecisor;
  compuerta?: { ejecutar: boolean; motivo?: string; requiereConfirmacion: boolean };
  tiempos?: TiemposAccion;
  error?: string;
}

export interface ResultadoSesion {
  estado: EstadoSesion;
  ordenesEjecutadas: OrdenEjecucion[];
  tiemposPorOrden: TiemposAccion[];
  motivoDetencion?: string;
  error?: string;
}

export class SesionControl {
  private config: ConfiguracionSesion;
  private ejecutor: EjecutorFn;
  private estado: EstadoSesion = "iniciada";
  private ordenesEjecutadas: OrdenEjecucion[] = [];
  private tiemposPorOrden: TiemposAccion[] = [];
  private motivoDetencion?: string;
  private error?: string;

  constructor(config: ConfiguracionSesion) {
    this.config = config;
    this.ejecutor = config.ejecutor ?? ejecutorDeSesion({
      ...(config.destino ?? { destino: "os" }),
      modo: config.modo,
      nivelDestino: config.nivelDestino,
      confirmacionPorDestino: config.confirmacionPorDestino,
      dobleEscActivo: config.dobleEscActivo,
      entradaUsuarioActiva: config.entradaUsuarioActiva,
    });
  }

  async iniciar(peticion: string): Promise<ResultadoSesion> {
    this.estado = "ejecutando";
    this.ordenesEjecutadas = [];
    this.tiemposPorOrden = [];
    this.motivoDetencion = undefined;
    this.error = undefined;

    try {
      const ordenInstantanea = this.intentarReflejo(peticion);
      if (ordenInstantanea) {
        await this.ejecutarOrden(ordenInstantanea, peticion);
      } else {
        await this.ejecutarPlanificador(peticion);
      }

      if (this.estado === "ejecutando") {
        this.estado = "completada";
      }
    } catch (e) {
      this.estado = "error";
      this.error = e instanceof Error ? e.message : "Error desconocido";
    }

    return this.construirResultado();
  }

  private intentarReflejo(peticion: string): AccionControl | null {
    const accion = parsearOrden(peticion);
    if (accion && esOrdenInstantanea(peticion)) {
      return accion;
    }
    return null;
  }

  private async ejecutarPlanificador(peticion: string): Promise<void> {
    for await (const linea of this.config.planificador.generar(peticion)) {
      if (this.estado !== "ejecutando") break;

      const accion = parsearOrden(linea);
      if (!accion) continue;

      await this.ejecutarOrden(accion, peticion);

      if (this.estado !== "ejecutando") break;
    }
  }

  private async ejecutarOrden(accion: AccionControl, peticionOriginal: string): Promise<void> {
    const decision = await this.config.decisor(accion, { pantalla: peticionOriginal });
    this.ordenesEjecutadas.push({
      orden: `${accion.tipo} ${accion.objetivo} ${accion.texto ?? ""}`.trim(),
      accion,
      ejecutada: false,
      decision,
    });

    if (decision.yaHecho) {
      this.estado = "completada";
      this.motivoDetencion = "Decisor: ya hecho";
      return;
    }
    if (decision.planViejo) {
      this.estado = "detenida";
      this.motivoDetencion = "Decisor: plan viejo";
      return;
    }
    if (!decision.esParaMi) {
      return;
    }

    const ctxCompuerta: ContextoCompuerta = {
      modo: this.config.modo,
      nivelDestino: this.config.nivelDestino,
      confirmacionPorDestino: this.config.confirmacionPorDestino,
      dobleEscActivo: this.config.dobleEscActivo,
      entradaUsuarioActiva: this.config.entradaUsuarioActiva,
    };

    const resultadoCompuerta = await this.config.compuerta(accion, ctxCompuerta);
    const indiceOrden = this.ordenesEjecutadas.length - 1;
    this.ordenesEjecutadas[indiceOrden].compuerta = {
      ejecutar: resultadoCompuerta.ejecutar,
      motivo: resultadoCompuerta.motivo,
      requiereConfirmacion: resultadoCompuerta.requiereConfirmacion,
    };

    if (!resultadoCompuerta.ejecutar) {
      if (resultadoCompuerta.motivo?.includes("Esc")) {
        this.estado = "detenida";
        this.motivoDetencion = resultadoCompuerta.motivo;
      } else if (resultadoCompuerta.motivo?.includes("entrada")) {
        this.estado = "pausada";
        this.motivoDetencion = resultadoCompuerta.motivo;
      }
      return;
    }

    if (resultadoCompuerta.requiereConfirmacion) {
      this.estado = "pausada";
      this.motivoDetencion = "Requiere confirmación";
      return;
    }

    try {
      const resultado = await this.ejecutor(accion);
      this.ordenesEjecutadas[indiceOrden].ejecutada = true;
      if (resultado.tiempos) {
        this.ordenesEjecutadas[indiceOrden].tiempos = resultado.tiempos;
        this.tiemposPorOrden.push(resultado.tiempos);
      }
    } catch (e) {
      this.ordenesEjecutadas[indiceOrden].error = e instanceof Error ? e.message : "Error en ejecutor";
      this.estado = "error";
      this.error = e instanceof Error ? e.message : "Error en ejecutor";
    }
  }

  private construirResultado(): ResultadoSesion {
    return {
      estado: this.estado,
      ordenesEjecutadas: this.ordenesEjecutadas,
      tiemposPorOrden: this.tiemposPorOrden,
      motivoDetencion: this.motivoDetencion,
      error: this.error,
    };
  }
}