/**
 * Bucle de sesión para control directo de Astraura (Freefall).
 * Recibe petición, prueba reflejo, planifica en flujo, ejecuta por compuerta,
 * consulta decisor, para con doble Esc o pausa por entrada usuario.
 * Registra tiempos de cada acción.
 */

import type { DestinoControl } from "./destinos";
import type { ModoCompuerta } from "./compuerta";

export type EstadoSesion =
  | "iniciando"
  | "planificando"
  | "ejecutando"
  | "pausada"
  | "completada"
  | "parada-emergencia"
  | "error";

export interface OrdenEjecucion {
  orden: string;
  ejecutada: boolean;
  tiempoMs: number;
  timestamp: string;
}

export interface TiemposAccion {
  observacionMs: number;
  inferenciaMs: number;
  envioMs: number;
  respuestaMs: number;
  timestamp: string;
}

export interface Planificador {
  planificar(peticion: string): AsyncIterable<string>;
}

export interface Decisor {
  esParaMi(contexto: unknown): boolean;
  yaHecho(contexto: unknown): boolean;
  esRiesgoso(contexto: unknown): boolean;
  planViejo(contexto: unknown): boolean;
}

export interface DobleEscDetector {
  registrarEsc(): void;
  esDobleEsc(): boolean;
  reiniciar(): void;
}

export interface PausaDetector {
  activar(): void;
  desactivar(): void;
  estaPausado(): boolean;
}

export interface SesionControl {
  id: string;
  peticion: string;
  modo: ModoCompuerta;
  destino: DestinoControl;
  estado: EstadoSesion;
  ordenesEjecutadas: OrdenEjecucion[];
  tiempos: TiemposAccion[];
  creadaEn: string;
}

export interface ConfiguracionSesion {
  peticion: string;
  modo: ModoCompuerta;
  destino: DestinoControl;
  planificador: Planificador;
  decisor: Decisor;
  ordenesInstantaneas?: string[];
  dobleEscDetector?: DobleEscDetector;
  pausaDetector?: PausaDetector;
}

export function crearDobleEscDetector(umbralMs: number = 500): DobleEscDetector {
  let ultimoEsc = 0;
  let dobleEscDetectado = false;

  return {
    registrarEsc() {
      const ahora = Date.now();
      if (ultimoEsc > 0 && ahora - ultimoEsc <= umbralMs) {
        dobleEscDetectado = true;
      }
      ultimoEsc = ahora;
    },
    esDobleEsc() {
      return dobleEscDetectado;
    },
    reiniciar() {
      ultimoEsc = 0;
      dobleEscDetectado = false;
    },
    // Para testing: simular paso de tiempo
    _testSetUltimoEsc(ms: number) {
      ultimoEsc = ms;
    },
  } as DobleEscDetector & { _testSetUltimoEsc(ms: number): void };
}

export function crearPausaDetector(): PausaDetector {
  let pausado = false;
  return {
    activar() { pausado = true; },
    desactivar() { pausado = false; },
    estaPausado() { return pausado; },
  };
}

export class PlanificadorFalso implements Planificador {
  private ordenes: string[];
  private indice = 0;

  constructor(ordenes: string[]) {
    this.ordenes = ordenes;
  }

  async *planificar(peticion: string): AsyncIterable<string> {
    for (const orden of this.ordenes) {
      yield orden;
    }
  }
}

export class DecisorFalso implements Decisor {
  private respuestas: {
    esParaMi: boolean;
    yaHecho: boolean;
    esRiesgoso: boolean;
    planViejo: boolean;
  };

  constructor(respuestas: {
    esParaMi: boolean;
    yaHecho: boolean;
    esRiesgoso: boolean;
    planViejo: boolean;
  }) {
    this.respuestas = respuestas;
  }

  esParaMi(_contexto: unknown) { return this.respuestas.esParaMi; }
  yaHecho(_contexto: unknown) { return this.respuestas.yaHecho; }
  esRiesgoso(_contexto: unknown) { return this.respuestas.esRiesgoso; }
  planViejo(_contexto: unknown) { return this.respuestas.planViejo; }
}

export function registrarTiempos(tiempos: Omit<TiemposAccion, "timestamp">): TiemposAccion {
  return {
    ...tiempos,
    timestamp: new Date().toISOString(),
  };
}

export function crearSesion(config: ConfiguracionSesion): SesionControl {
  return {
    id: `sesion-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    peticion: config.peticion,
    modo: config.modo,
    destino: config.destino,
    estado: "iniciando",
    ordenesEjecutadas: [],
    tiempos: [],
    creadaEn: new Date().toISOString(),
  };
}

export function siguienteEstado(actual: EstadoSesion, siguiente: EstadoSesion): EstadoSesion {
  const transicionesValidas: Record<EstadoSesion, EstadoSesion[]> = {
    iniciando: ["planificando", "ejecutando", "error"],
    planificando: ["ejecutando", "pausada", "parada-emergencia", "error"],
    ejecutando: ["completada", "pausada", "parada-emergencia", "error"],
    pausada: ["ejecutando", "parada-emergencia", "error"],
    completada: [],
    "parada-emergencia": [],
    error: [],
  };

  if (transicionesValidas[actual]?.includes(siguiente)) {
    return siguiente;
  }
  return actual;
}

async function medirTiempo<T>(fn: () => Promise<T>): Promise<{ resultado: T; tiempoMs: number }> {
  const inicio = performance.now();
  const resultado = await fn();
  const tiempoMs = performance.now() - inicio;
  return { resultado, tiempoMs };
}

export async function ejecutarSesion(config: ConfiguracionSesion): Promise<SesionControl> {
  const sesion = crearSesion(config);
  const { planificador, decisor, ordenesInstantaneas = [], dobleEscDetector, pausaDetector } = config;

  sesion.estado = siguienteEstado(sesion.estado, "planificando");

  // Probar primero reflejo (órdenes instantáneas)
  const peticionLower = config.peticion.toLowerCase().trim();
  const ordenInstantanea = ordenesInstantaneas.find(o => peticionLower.startsWith(o.toLowerCase()));

  if (ordenInstantanea) {
    sesion.estado = siguienteEstado(sesion.estado, "ejecutando");
    const { resultado: ejecutada, tiempoMs } = await medirTiempo(async () => {
      // Simular ejecución de orden instantánea
      return true;
    });
    sesion.ordenesEjecutadas.push({
      orden: ordenInstantanea,
      ejecutada: true,
      tiempoMs,
      timestamp: new Date().toISOString(),
    });
    sesion.tiempos.push(registrarTiempos({
      observacionMs: 0,
      inferenciaMs: 0,
      envioMs: tiempoMs,
      respuestaMs: 0,
    }));
    sesion.estado = siguienteEstado(sesion.estado, "completada");
    return sesion;
  }

  // Planificador en flujo
  sesion.estado = siguienteEstado(sesion.estado, "ejecutando");

  for await (const orden of planificador.planificar(config.peticion)) {
    // Verificar doble Esc
    if (dobleEscDetector?.esDobleEsc()) {
      sesion.estado = siguienteEstado(sesion.estado, "parada-emergencia");
      break;
    }

    // Verificar pausa por entrada de usuario
    if (pausaDetector?.estaPausado()) {
      sesion.estado = siguienteEstado(sesion.estado, "pausada");
      break;
    }

    // Consultar decisor
    const contexto = { orden, sesion };
    decisor.esParaMi(contexto);
    decisor.yaHecho(contexto);
    decisor.esRiesgoso(contexto);
    decisor.planViejo(contexto);
    
    if (!decisor.esParaMi(contexto)) continue;
    if (decisor.yaHecho(contexto)) {
      sesion.estado = siguienteEstado(sesion.estado, "completada");
      break;
    }
    if (decisor.planViejo(contexto)) {
      // Plan viejo: replanificar (simplificado: continuar)
    }

    const { tiempoMs } = await medirTiempo(async () => {
      // Ejecutar orden por compuerta (simulado)
      return true;
    });

    sesion.ordenesEjecutadas.push({
      orden,
      ejecutada: true,
      tiempoMs,
      timestamp: new Date().toISOString(),
    });

    sesion.tiempos.push(registrarTiempos({
      observacionMs: 0,
      inferenciaMs: 0,
      envioMs: tiempoMs,
      respuestaMs: 0,
    }));

    if (orden === "done") {
      sesion.estado = siguienteEstado(sesion.estado, "completada");
      break;
    }
  }

  if (sesion.estado === "ejecutando") {
    sesion.estado = siguienteEstado(sesion.estado, "completada");
  }

  return sesion;
}

export { SesionControl as Sesion };