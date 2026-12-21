/**
 * Sesión de control directo de Astraura (Freefall).
 * Bucle: petición → reflejo (frases instantáneas, sin modelo) → planificador (flujo por líneas) →
 * decisor → compuerta → ejecutor. Registra tiempos por acción. Puro, sin `node:*`, nunca lanza.
 *
 * El planificador escribe texto en trozos; `ParserLineas` (gramatica.ts) solo entrega una orden
 * cuando su línea se cierra. Tras una línea rechazada el resto del turno no corre; tras `done`,
 * tampoco (como el bucle de Freefall). El reflejo (instantaneas.ts) reconoce frases naturales en
 * español e inglés («baja un poco», «next tab», «abre Documentos») y las convierte en líneas de
 * la misma gramática, que pasan por el mismo decisor, compuerta y ejecutor.
 * El bucle sigue al de Freefall: Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 */

import type { ModoCompuerta, NivelDestino, AccionControl, ContextoCompuerta } from "./compuerta";
import { textoDelCuadro } from "./decisor";
import type { CuadroDecisor } from "./decisor-motores";
import { ejecutorDeSesion, type ContextoEjecucion } from "./ejecutor";
import {
  MUTANTES,
  ParserLineas,
  parsearLinea,
  parsearTodo,
  verboVisible,
  type EspacioCoordenadas,
  type Orden,
  type Parseado,
  type Rechazo,
  type TablaElementos,
} from "./gramatica";
import type { Plataforma } from "./gramatica-teclas";
import {
  planificarReflejo,
  reconocerFrase,
  reflejo,
  type AccionDockReflejo,
  type Intencion,
  type UltimoScroll,
} from "./instantaneas";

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

/** App con la que la sesión dice al reflejo que la entrada va a la propia interfaz de StarSeed. */
export const APP_STARSEED = "StarSeed OS";

/**
 * `true` si el texto es una frase instantánea del reflejo («baja», «next tab», «abre Safari»).
 * Un verbo de la gramática escrito tal cual («click 10 20») NO es instantáneo: va al planificador.
 */
export function esOrdenInstantanea(texto: string, app: string | null = null): boolean {
  return reconocerFrase(texto, { app }) !== null;
}

/** Acción para la compuerta y el ejecutor a partir de una orden tipada de la gramática. */
export function accionDeOrden(o: Orden): AccionControl {
  const tipo = verboVisible(o.verbo);
  const reversible = !MUTANTES.has(o.verbo) || o.verbo === "scroll";
  const base = { tipo, reversible, orden: o };
  switch (o.verbo) {
    case "el_press":
    case "el_focus":
    case "el_point":
      return { ...base, objetivo: `#${o.args.el}` };
    case "el_type":
      return { ...base, objetivo: `#${o.args.el}`, texto: o.args.text };
    case "move":
    case "double":
    case "click":
    case "point_at":
      return { ...base, objetivo: `${o.args.x},${o.args.y}` };
    case "drag":
      return { ...base, objetivo: `${o.args.x1},${o.args.y1}`, texto: `${o.args.x2},${o.args.y2}` };
    case "scroll":
      return { ...base, objetivo: `${o.args.x},${o.args.y}`, texto: `${o.args.dx},${o.args.dy}` };
    case "inspect":
    case "copy":
      return { ...base, objetivo: `${o.args.x},${o.args.y},${o.args.w},${o.args.h}` };
    case "press":
      return { ...base, objetivo: o.args.keys.join("+") };
    case "hold":
    case "release":
      return { ...base, objetivo: o.args.key === "mouse" ? `mouse ${o.args.button ?? "left"}` : o.args.key };
    case "open":
      return { ...base, objetivo: o.args.text };
    case "type":
    case "say":
    case "done":
    case "note":
    case "point":
      return { ...base, objetivo: "", texto: o.args.text || undefined };
    case "wait":
      return { ...base, objetivo: String(o.args.ms) };
    case "task":
      return { ...base, objetivo: o.args.op, texto: o.args.op === "add" ? o.args.text : String(o.args.id) };
    default:
      return { ...base, objetivo: o.raw };
  }
}

/** Compatibilidad: una línea de la gramática como `AccionControl`, o `null` (prosa o línea inválida). */
export function parsearOrden(orden: string): AccionControl | null {
  const p = parsearLinea(orden);
  return p && p.tipo === "orden" ? accionDeOrden(p) : null;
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

/**
 * Lo que recibe el decisor: el cuadro actual (captura y tabla de elementos) y, aparte, la petición.
 * `pantalla` es el cuadro en texto; antes llevaba por error el texto de la petición.
 */
export interface ContextoDecisor {
  pantalla: string;
  peticion?: string;
  cuadro?: CuadroDecisor | null;
}

export type DecisorFn = (orden: AccionControl, contexto: ContextoDecisor) => Promise<DecisionDecisor>;

export type CompuertaFn = (accion: AccionControl, ctx: ContextoCompuerta) => Promise<{
  ejecutar: boolean;
  modo: ModoCompuerta;
  requiereConfirmacion: boolean;
  motivo?: string;
  riesgo?: "alto" | "bajo";
}>;

export type EjecutorFn = (accion: AccionControl) => Promise<{ ok: boolean; tiempos?: TiemposAccion }>;

export interface Planificador {
  /** Texto del plan en trozos (como llega de un modelo en flujo). */
  generar(peticion: string): AsyncGenerator<string, void, unknown>;
  /** Cada trozo es una línea entera aunque no lleve salto de línea (planificadores con guion). */
  porLineas?: boolean;
}

export interface PlanificadorFalso extends Planificador {
  ordenesPredefinidas: string[];
}

export function crearPlanificadorFalso(ordenes: string[]): PlanificadorFalso {
  return {
    ordenesPredefinidas: ordenes,
    porLineas: true,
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
  /** Cuadro de pantalla (píxeles) donde caen las coordenadas; `puntero`, el de la persona si se sabe. */
  cuadro?: { ancho: number; alto: number; puntero?: [number, number] | null };
  /** Cómo escribe coordenadas el planificador (por defecto, píxeles). */
  espacioCoordenadas?: EspacioCoordenadas;
  /** Tabla de elementos numerados que vio el planificador este turno (`#N`). */
  elementos?: TablaElementos | null;
  /** Sistema del destino (zoom, atajos y la tecla Delete). */
  plataforma?: Plataforma;
  /** App que recibe la entrada. Sin ella: «StarSeed OS» si el destino es el propio OS; si no, desconocida. */
  app?: string | null;
  /** Funciones del historial universal del dock (atrás, adelante, deshacer, rehacer) para el reflejo dentro de StarSeed. */
  funcionesDock?: (accion: AccionDockReflejo) => Promise<{ ok: boolean }>;
  /** Reloj en ms (por defecto `performance.now()`), para medir el reflejo y la ventana de «otra vez». */
  reloj?: () => number;
  /** El cuadro actual para el decisor (captura + tabla de elementos); ver `decisor.ts`. */
  observar?: () => CuadroDecisor | null | Promise<CuadroDecisor | null>;
}

export type EstadoSesion = "iniciada" | "ejecutando" | "pausada" | "detenida" | "completada" | "error";

export interface OrdenEjecucion {
  orden: string;
  accion: AccionControl;
  /** De dónde salió: del reflejo (sin modelo) o del planificador. */
  origen?: "reflejo" | "planificador";
  /** La orden tipada de la gramática. */
  linea?: Orden;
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
  /** El reflejo de esta petición: qué reconoció (o `null`) y cuánto tardó (objetivo < 5 ms). */
  reflejo?: { intencion: Intencion | null; ms: number };
  /** Líneas del planificador que no valían (`bad_command`), con su motivo para el planificador. */
  rechazos: Rechazo[];
  /** Líneas que no corrieron porque iban detrás de una línea rechazada o de `done`. */
  omitidas: string[];
  /** Prosa que escribió el planificador entre las órdenes (se ignora). */
  prosa: string[];
}

export class SesionControl {
  private config: ConfiguracionSesion;
  private ejecutor: EjecutorFn;
  private estado: EstadoSesion = "iniciada";
  private ordenesEjecutadas: OrdenEjecucion[] = [];
  private tiemposPorOrden: TiemposAccion[] = [];
  private motivoDetencion?: string;
  private error?: string;
  private reflejoPeticion?: { intencion: Intencion | null; ms: number };
  private rechazos: Rechazo[] = [];
  private omitidas: string[] = [];
  private prosa: string[] = [];
  /** El último scroll que corrió: «otra vez» y «un poco más» lo repiten durante 15 s. */
  private ultimoScroll: UltimoScroll | null = null;

  constructor(config: ConfiguracionSesion) {
    this.config = config;
    this.ejecutor = config.ejecutor ?? ejecutorDeSesion({
      ...(config.destino ?? { destino: "os" }),
      modo: config.modo,
      nivelDestino: config.nivelDestino,
      confirmacionPorDestino: config.confirmacionPorDestino,
      dobleEscActivo: config.dobleEscActivo,
      entradaUsuarioActiva: config.entradaUsuarioActiva,
      cuadro: config.cuadro ? { ancho: config.cuadro.ancho, alto: config.cuadro.alto } : null,
    });
  }

  private ahora(): number {
    if (this.config.reloj) return this.config.reloj();
    return typeof performance !== "undefined" ? performance.now() : Date.now();
  }

  /** La app que recibe la entrada: la configurada; si el destino es el propio OS, StarSeed. */
  private app(): string | null {
    if (this.config.app !== undefined) return this.config.app;
    const destino = this.config.destino?.destino ?? (this.config.ejecutor ? null : "os");
    return destino === "os" ? APP_STARSEED : null;
  }

  async iniciar(peticion: string): Promise<ResultadoSesion> {
    this.estado = "ejecutando";
    this.ordenesEjecutadas = [];
    this.tiemposPorOrden = [];
    this.motivoDetencion = undefined;
    this.error = undefined;
    this.reflejoPeticion = undefined;
    this.rechazos = [];
    this.omitidas = [];
    this.prosa = [];

    try {
      const atendida = await this.intentarReflejo(peticion);
      if (!atendida) {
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

  /**
   * Reflejo: una frase instantánea se resuelve sin modelo y sus líneas pasan por el decisor, la
   * compuerta y el ejecutor como las de un planificador. Devuelve `true` si atendió la petición.
   */
  private async intentarReflejo(peticion: string): Promise<boolean> {
    const r = reflejo(
      peticion,
      { ultimoScroll: this.ultimoScroll, ahora: this.ahora(), plataforma: this.config.plataforma, app: this.app() },
      () => this.ahora(),
    );
    this.reflejoPeticion = r;
    const intencion = r.intencion;
    if (!intencion) return false;

    if (intencion.tipo === "dock") {
      const accion: AccionControl = { tipo: "dock", objetivo: intencion.accion, reversible: true };
      await this.ejecutarOrden(accion, peticion, undefined, "reflejo");
      return true;
    }
    const cuadro = this.config.cuadro;
    const necesitaCuadro = intencion.tipo === "scroll" || intencion.tipo === "repeat" || intencion.tipo === "click";
    if (necesitaCuadro && !cuadro) {
      this.estado = "detenida";
      this.motivoDetencion = "Reflejo: todavía no hay cuadro de pantalla; no se hizo nada.";
      return true;
    }
    const ancho = cuadro?.ancho ?? 1;
    const alto = cuadro?.alto ?? 1;
    const plan = planificarReflejo(intencion, ancho, alto, cuadro?.puntero ?? null);
    if (plan.tipo === "error") {
      this.estado = "detenida";
      this.motivoDetencion = `Reflejo: ${plan.motivo}`;
      return true;
    }
    if (plan.tipo === "dock") return false;
    for (const p of parsearTodo(plan.lineas.join("\n"), { ancho: cuadro?.ancho, alto: cuadro?.alto, plataforma: this.config.plataforma })) {
      if (this.estado !== "ejecutando") break;
      if (p.tipo === "bad_command") {
        this.rechazos.push(p);
        this.estado = "detenida";
        this.motivoDetencion = `Reflejo: línea rechazada (${p.motivo})`;
        break;
      }
      await this.ejecutarOrden(accionDeOrden(p), peticion, p, "reflejo");
    }
    return true;
  }

  private async ejecutarPlanificador(peticion: string): Promise<void> {
    const cuadro = this.config.cuadro;
    const parser = new ParserLineas({
      ancho: cuadro?.ancho ?? null,
      alto: cuadro?.alto ?? null,
      espacio: this.config.espacioCoordenadas ?? "pixels",
      elementos: this.config.elementos ?? null,
      plataforma: this.config.plataforma,
    });
    const turno = { rechazada: false, hecho: false };
    const porLineas = this.config.planificador.porLineas === true;

    for await (const trozo of this.config.planificador.generar(peticion)) {
      if (this.estado !== "ejecutando") break;
      const texto = porLineas && !trozo.endsWith("\n") ? trozo + "\n" : trozo;
      await this.procesarLineas(parser.alimentar(texto), peticion, turno);
      if (this.estado !== "ejecutando") break;
    }
    if (this.estado === "ejecutando") await this.procesarLineas(parser.cerrar(), peticion, turno);
    this.prosa.push(...parser.prosa);
  }

  private async procesarLineas(lineas: Parseado[], peticion: string, turno: { rechazada: boolean; hecho: boolean }): Promise<void> {
    for (const p of lineas) {
      if (this.estado !== "ejecutando") return;
      if (turno.hecho || turno.rechazada) {
        // `done` cierra el turno, y tras una línea rechazada el resto no corre (como en Freefall).
        this.omitidas.push(p.raw);
        continue;
      }
      if (p.tipo === "bad_command") {
        this.rechazos.push(p);
        turno.rechazada = true;
        continue;
      }
      await this.ejecutarOrden(accionDeOrden(p), peticion, p, "planificador");
      if (p.verbo === "done") turno.hecho = true;
    }
  }

  private async ejecutarOrden(
    accion: AccionControl,
    peticionOriginal: string,
    linea?: Orden,
    origen: "reflejo" | "planificador" = "planificador",
  ): Promise<void> {
    const cuadroDecisor = this.config.observar ? await this.config.observar() : null;
    const decision = await this.config.decisor(accion, {
      pantalla: textoDelCuadro(cuadroDecisor),
      peticion: peticionOriginal,
      cuadro: cuadroDecisor,
    });
    this.ordenesEjecutadas.push({
      orden: linea ? linea.raw : `${accion.tipo} ${accion.objetivo} ${accion.texto ?? ""}`.trim(),
      accion,
      origen,
      linea,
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
      const resultado: { ok: boolean; tiempos?: TiemposAccion } =
        accion.tipo === "dock" && this.config.funcionesDock
          ? await this.config.funcionesDock(accion.objetivo as AccionDockReflejo)
          : await this.ejecutor(accion);
      if (accion.tipo === "dock" && !resultado.ok) {
        this.ordenesEjecutadas[indiceOrden].error = `El dock no pudo hacer «${accion.objetivo}»`;
        return;
      }
      this.ordenesEjecutadas[indiceOrden].ejecutada = true;
      if (linea && linea.verbo === "scroll") {
        this.ultimoScroll = { t: this.ahora(), dx: linea.args.dx, dy: linea.args.dy };
      }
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
      reflejo: this.reflejoPeticion,
      rechazos: this.rechazos,
      omitidas: this.omitidas,
      prosa: this.prosa,
    };
  }
}