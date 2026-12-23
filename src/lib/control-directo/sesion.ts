/**
 * Sesión de control directo de Astraura: el bucle de Freefall dentro de StarSeed OS.
 *
 * Por turno: observar (cuadro + tabla de elementos `#N` del DOM o de la neurona, y el foco) → reflejo
 * (frases instantáneas, sin modelo, solo sobre la petición) → planificador en flujo (cada línea pasa por
 * `ParserLineas` y corre en cuanto se cierra, mientras el modelo sigue escribiendo) → decisor (riesgo y
 * «¿cambió la pantalla?») → compuerta (con el contexto completo: foco, objetivos, app, plataforma,
 * destino, permisos, agente prestado y el riesgo del decisor) → ejecutor → el resultado de cada línea
 * vuelve al modelo el turno siguiente («Confirmed commands» y «Feedback»).
 *
 * Termina en un estado tipado (`EstadoFinal`): done, asked, stuck, stopped, paused, needs_confirmation,
 * error o budget. Límites de turnos, segundos y tokens; un reintento del turno si el modelo falla antes
 * de que corra ninguna línea; `stuck` tras tres turnos en los que todo se rechazó; detector de
 * repetición; un solo agente por neurona («otro agente está actuando»); confirmación reanudable desde la
 * línea pendiente; ensayo visible (cada línea con su veredicto); seis relojes por acción; Esc dos veces
 * para y «tu entrada gana» pausa.
 *
 * Puro (sin `node:*`), todo inyectable, nunca lanza: los fallos acaban en un estado final.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `brain/loop.py`
 * (`Brain.run`, `_turn`, `_dispatch`), `clock.py`, `safety/acting.py` y `providers/fake.py`.
 */

import { limitesAnclaje, MOTIVO_ANCLAJE, TurnoAnclaje, type AjustesAnclaje, type MotorAnclaje } from "./anclaje";
import { ejecutarAnclajeGesto, esAnclajeVisual, esModoGuia } from "./anclaje-gestos";
import type { CapturaAnclaje, TablaAnclaje } from "./anclaje-privacidad";
import type { ModoCompuerta, NivelDestino, AccionControl, ContextoCompuerta, ParadaEmergencia, EntradaUsuario, VeredictoCompuerta } from "./compuerta";
import { textoDelCuadro } from "./decisor";
import type { CuadroDecisor } from "./decisor-motores";
import { ejecutorDeSesion, type ContextoEjecucion } from "./ejecutor";
import {
  MAX_CARACTERES_ETIQUETA,
  MUTANTES,
  ParserLineas,
  crearOrden,
  entrecomillar,
  parsearLinea,
  parsearTodo,
  verboVisible,
  type ElementoTabla,
  type EspacioCoordenadas,
  type Orden,
  type Parseado,
  type Rechazo,
  type TablaElementos,
} from "./gramatica";
import { comoSeEscribio } from "./gramatica-tipos";
import type { Plataforma } from "./gramatica-teclas";
import {
  planificarReflejo,
  reconocerFrase,
  reflejo,
  type AccionDockReflejo,
  type Intencion,
  type UltimoScroll,
} from "./instantaneas";
import type { EntradaPlan } from "./planificador";
import { construirContexto, notaLlana, promptSistema } from "./prompt-control";
import { FocoPrevisto, type PlanLinea } from "./foco-previsto";
import { pareceClave } from "./campo-seguro";
import { memoriaParaControl, type FuenteHechos } from "./memoria-control";
import { ALMACEN, agregarNota, limpiarNota } from "./notas-app";
import { leerAjustesControl } from "./perfil";
import type { InfoElemento } from "./tabla-elementos";
import { TAREAS_NEURONA, type AlmacenTareas } from "./tareas";
import { BLOQUEOS_NEURONA, MENSAJE_OTRO_AGENTE, MENSAJE_OTRO_AGENTE_EN, modoActua, type RegistroBloqueos, type SoltarBloqueo } from "./bloqueo-agente";
import {
  AVISO_CORTADA,
  AVISO_TRUNCADA,
  DetectorRepeticion,
  FINALES_REANUDABLES,
  FaltaClave,
  RespuestaTruncada,
  MENSAJES_FINAL,
  MENSAJES_LIMITE,
  codigoDeMotivo,
  estimarTokens,
  limitesEfectivos,
  lineaParaRegistro,
  marcasVacias,
  mensajeFaltaClave,
  pistaRecuperacion,
  relojes,
  type EstadoFinal,
  type LimiteAgotado,
  type LimitesSesion,
  type MarcasLinea,
  type RelojesAccion,
} from "./sesion-turnos";

export type { EstadoFinal, LimiteAgotado, LimitesSesion, RelojesAccion } from "./sesion-turnos";
export { RespuestaTruncada } from "./sesion-turnos";

/** Plazo por defecto para contestar a una confirmación pendiente (ms). Pasado, la línea no corre. */
export const CADUCIDAD_CONFIRMACION_MS = 60_000;

/** Lo que contesta la sesión a una petición nueva mientras corre otra. */
export const MENSAJE_SESION_OCUPADA = "Ya hay una tarea en marcha: espera a que termine o párala (Esc dos veces o Parar) antes de pedir otra.";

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

// ── Tipos públicos ────────────────────────────────────────────────────────────

/**
 * Los seis relojes de una acción en ms (`clock.py`): observación, transporte, inferencia, envío,
 * respuesta y retorno. `null` cuando no se puede saber (p. ej. la pantalla no cambió).
 */
export interface TiemposAccion {
  observacion: number | null;
  transporte: number | null;
  inferencia: number | null;
  envio: number | null;
  respuesta: number | null;
  retorno: number | null;
  linea?: number | null;
  total?: number | null;
}

export interface DecisionDecisor {
  esParaMi: boolean;
  yaHecho: boolean;
  esRiesgoso: boolean;
  planViejo: boolean;
  /** Riesgo 0..1 del decisor (`decisorParaSesion`), o `null` si no dio uno usable. La compuerta lo usa. */
  riesgo?: number | null;
}

/**
 * Lo que recibe el decisor: el cuadro actual (captura y tabla de elementos) y, aparte, la petición.
 * `pantalla` es el cuadro en texto.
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
  veredicto?: VeredictoCompuerta;
  enVivoSeria?: VeredictoCompuerta;
  detener?: boolean;
  pausar?: boolean;
  saltarTurno?: boolean;
}>;

/** Lo que la sesión pasa al ejecutor con cada acción. */
export interface OpcionesEjecutorSesion {
  /** La persona aceptó ESTA línea (le preguntó la sesión). Solo entonces; nunca por defecto. */
  confirmado?: boolean;
  /**
   * La compuerta de la sesión ya evaluó la línea (con el decisor) y la dejó pasar. El ejecutor no
   * vuelve a pedir lo que la sesión ya evaluó, pero sí la confirmación del Mausbot y la del foco real
   * cuando no es el previsto.
   */
  permitidaPorSesion?: boolean;
  /** Id único de la línea (el ejecutor no la ejecuta dos veces). */
  id?: string;
  /** El contexto de la compuerta de esta línea (foco, objetivos, app…) para la compuerta del ejecutor. */
  compuerta?: Partial<ContextoCompuerta>;
  dobleEscActivo?: boolean;
  entradaUsuarioActiva?: boolean;
}

export interface ResultadoEjecutorSesion {
  ok: boolean;
  tiempos?: Partial<TiemposAccion>;
  /** Código de Freefall o de StarSeed si no salió («stale_target», «off_target_window»…). */
  codigo?: string;
  motivo?: string;
  resultado?: unknown;
}

/** Un ejecutor de la sesión. Un `ok: false` es un fallo de la línea (vuelve al modelo); lanzar es un error de la sesión. */
export type EjecutorFn = (accion: AccionControl, opciones?: OpcionesEjecutorSesion) => Promise<ResultadoEjecutorSesion>;

export interface Planificador {
  /** Texto del plan en trozos (como llega de un modelo en flujo). Sin `turno`, la sesión le da un solo turno. */
  generar(peticion: string): AsyncGenerator<string, void, unknown>;
  /** Cada trozo es una línea entera aunque no lleve salto de línea (planificadores con guion). */
  porLineas?: boolean;
  /**
   * Un turno del bucle con su prompt del sistema, su contexto (tarea, cuadro, tabla, órdenes
   * confirmadas, avisos) y la imagen. Con él la sesión hace varios turnos y devuelve el resultado de
   * cada línea al modelo. `senal` se aborta al parar (Parar, Esc dos veces, tu entrada): el modelo deja
   * de escribir. Si el modelo paró por su límite de tokens, el flujo lanza `RespuestaTruncada`.
   */
  turno?(entrada: EntradaPlan, numero: number, senal?: AbortSignal): AsyncIterable<string>;
}

export interface PlanificadorFalso extends Planificador {
  ordenesPredefinidas: string[];
  /** Guion por turnos (el último se repite, como el proveedor `fake` de Freefall). */
  turnos?: string[][];
  /** Las entradas que recibió cada turno (para comprobar el retorno). */
  llamadas: EntradaPlan[];
}

/**
 * Planificador de guion (proveedor `fake` de Freefall). Con una lista plana, un solo turno (como
 * antes). Con una lista de listas, un guion por turno: el último se repite; con `trozo`, el texto
 * sale en trozos de ese tamaño, como un modelo en flujo.
 */
export function crearPlanificadorFalso(guion: string[] | string[][], opciones: { trozo?: number } = {}): PlanificadorFalso {
  const porTurnos = guion.length > 0 && Array.isArray(guion[0]);
  const turnos = porTurnos ? (guion as string[][]) : undefined;
  const plano = porTurnos ? (guion as string[][]).flat() : (guion as string[]);
  const llamadas: EntradaPlan[] = [];
  const trozo = opciones.trozo && opciones.trozo > 0 ? Math.floor(opciones.trozo) : 0;
  async function* trozos(lineas: string[], porLinea: boolean): AsyncGenerator<string> {
    if (!trozo) {
      for (const l of lineas) yield porLinea ? l : `${l}\n`;
      return;
    }
    const texto = lineas.map((l) => `${l}\n`).join("");
    for (let i = 0; i < texto.length; i += trozo) yield texto.slice(i, i + trozo);
  }
  const falso: PlanificadorFalso = {
    ordenesPredefinidas: plano,
    llamadas,
    porLineas: !trozo,
    async* generar(_peticion: string) {
      yield* trozos(plano, !trozo);
    },
  };
  if (turnos) {
    falso.turnos = turnos;
    falso.porLineas = false;
    falso.turno = async function* (entrada: EntradaPlan) {
      llamadas.push(entrada);
      const i = Math.min(llamadas.length - 1, turnos.length - 1);
      yield* trozos(turnos[i] ?? [], false);
    };
  }
  return falso;
}

/** Lo que se observa al empezar cada turno: el cuadro, su tabla de elementos y el foco. */
export interface ObservacionSesion extends CuadroDecisor {
  /** Tabla para el parser (`#N`). */
  tabla?: TablaElementos | null;
  /** Los elementos con su rectángulo en píxeles del cuadro (para saber qué hay bajo un clic). */
  infos?: ElementoTabla[];
  /** La tabla se cortó (hay más elementos de los listados). */
  recortada?: boolean;
  /** El elemento con el foco del teclado; `null` si no se sabe. */
  foco?: ElementoTabla | null;
  /** Cambia cuando cambia la pantalla (para la repetición y el reloj de respuesta). */
  firma?: string;
  puntero?: [number, number] | null;
}

/** Una línea planificada con su veredicto: el plan visible del ensayo y el rastro de la sesión. */
export interface LineaPlan {
  turno: number;
  /** Posición en la sesión (desde 1). */
  indice: number;
  linea: string;
  origen: "reflejo" | "planificador";
  /** Lo que dijo la compuerta (en ensayo, lo que habría dicho en vivo), o por qué no llegó a ella. */
  veredicto: VeredictoCompuerta | "rechazada" | "omitida" | "repetida" | "replanificar";
  motivo?: string;
  /** Llegó al destino. */
  ejecutada: boolean;
  /** Se planeó sin ejecutarse (ensayo). */
  simulada: boolean;
  /** Código del fallo si el destino no la hizo. */
  codigo?: string;
  relojes?: RelojesAccion;
}

/** Una línea que espera a la persona (confirmación) o a que deje de usar el teclado (pausa). */
export interface PendienteSesion {
  motivo: "confirmacion" | "pausa";
  linea: string;
  orden?: Orden;
  accion: AccionControl;
  origen: "reflejo" | "planificador";
  turno: number;
  /** Lo que dijo la compuerta. */
  razon?: string;
  /** Líneas del mismo turno ya escritas detrás de la pendiente: corren tras ella al reanudar. */
  resto: Parseado[];
  /** La firma de la pantalla cuando se preguntó: si cambia, la línea no corre al aceptar tarde. */
  firma?: string;
  /** Cuándo se preguntó (reloj de la sesión, ms): pasada la caducidad, la línea no corre. */
  creada?: number;
  /** Quién pidió la confirmación: la compuerta de la sesión o el destino (Mausbot, enlace externo). */
  de?: "compuerta" | "ejecutor";
}

export type EventoSesion =
  | { tipo: "turno"; turno: number }
  | { tipo: "linea"; linea: LineaPlan }
  | { tipo: "confirmacion"; pendiente: PendienteSesion }
  | { tipo: "final"; final: EstadoFinal; mensaje: string; motivo?: string };

/** Las notas por app que usa la sesión. */
export interface NotasApp {
  agregar(app: string, texto: string): void;
  leer(app: string): readonly string[];
}

/** Las notas de esta neurona. No lee con `paraPrompt`: cada lectura suya guarda una nota vacía y expulsa las reales. */
const NOTAS_NEURONA: NotasApp = {
  agregar: (app, texto) => void agregarNota(app, texto),
  leer: (app) => ALMACEN.get(app) ?? [],
};

/** Donde se guardan las notas si no se sabe qué app recibe la entrada. */
const APP_DESCONOCIDA = "App desconocida";

/** Una nota sin órdenes coladas ni palabras con forma de clave; vacía si no queda nada. */
function notaSegura(texto: string): string {
  return limpiarNota(texto).split(/\s+/).filter((p) => p && !pareceClave(p)).join(" ");
}

/** Lo que usa `point "instrucción"` además de la tabla del turno. Sin motores, solo busca en la tabla. */
export interface AnclajeSesion {
  motores?: readonly MotorAnclaje[];
  /** Captura de AHORA para los motores, con las contraseñas ya tapadas. */
  capturar?: () => Promise<CapturaAnclaje | null>;
  /** Topes y permisos (por defecto, los ajustes de esta neurona). */
  ajustes?: () => AjustesAnclaje;
}

/** Lo que se deja reaccionar a la pantalla antes de dar una pulsación por fallida, si no hay `esperarPantalla`. */
const ESPERA_REACCION_MS = 400;

export interface ConfiguracionSesion {
  /** Anclaje visual de la orden `point "instrucción"`. */
  anclaje?: AnclajeSesion;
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
  /** Tabla de elementos numerados fija (`#N`), si no hay `observar` que la dé cada turno. */
  elementos?: TablaElementos | null;
  /** Sistema del destino (zoom, atajos y la tecla Delete). */
  plataforma?: Plataforma;
  /** App que recibe la entrada. Sin ella: «StarSeed OS» si el destino es el propio OS; si no, desconocida. */
  app?: string | null;
  /** Funciones del historial universal del dock (atrás, adelante, deshacer, rehacer) para el reflejo dentro de StarSeed. */
  funcionesDock?: (accion: AccionDockReflejo) => Promise<{ ok: boolean }>;
  /** Reloj en ms (por defecto `performance.now()`). */
  reloj?: () => number;
  /** Observa el cuadro de cada turno (captura + tabla de elementos + foco). */
  observar?: () => ObservacionSesion | CuadroDecisor | null | Promise<ObservacionSesion | CuadroDecisor | null>;
  /** El resto del contexto de la compuerta: permiso por función, destino, agente prestado, contenedor aislado… */
  contextoCompuerta?: Partial<Omit<ContextoCompuerta, "modo" | "nivelDestino">>;
  /** Límites del bucle (turnos, segundos, tokens) y reintentos. */
  limites?: LimitesSesion;
  /** Idioma de la persona para el prompt (ISO 639-1; por defecto «es»). */
  idioma?: string;
  /** Esc dos veces: la parada de emergencia compartida. */
  parada?: ParadaEmergencia;
  /** «Tu entrada gana»: la actividad de la persona pausa la sesión. */
  entradaUsuario?: EntradaUsuario;
  /** Registro de cerrojos por neurona (por defecto, el de esta pestaña) y la neurona de esta sesión. */
  bloqueos?: RegistroBloqueos;
  neurona?: string;
  idSesion?: string;
  /** Tareas que cambia `task` y que ve el modelo (por defecto, las de esta neurona). */
  tareas?: AlmacenTareas;
  /** Notas por app que añade `note` y que ve el modelo (por defecto, las de esta neurona: las que enseña la caja). */
  notas?: NotasApp;
  /**
   * Lo que la persona pidió recordar; se lee una vez por petición. Sin ella, no va nada. Quien la pasa
   * responde del consentimiento: el contexto llega al planificador, que puede ser externo.
   */
  memoria?: FuenteHechos;
  /** Pregunta a la persona en el momento (pastilla, voz). Sin ella, la sesión se para en `needs_confirmation` y se reanuda con `confirmar()`. */
  confirmar?: (pendiente: PendienteSesion) => Promise<boolean>;
  /** La compuerta anota lo que deja una línea aceptada por la persona (teclas retenidas, línea tecleada). */
  anotarAceptada?: (accion: AccionControl) => void;
  /**
   * La compuerta anota lo que deja una línea que CORRIÓ de verdad (teclas retenidas, línea tecleada).
   * Con ella, una línea denegada, parada o que el destino no hizo no deja nada anotado.
   */
  anotarEjecutada?: (accion: AccionControl) => void;
  /** Plazo para contestar a una confirmación pendiente (ms; por defecto 60 s). */
  caducidadConfirmacionMs?: number;
  /**
   * `verify_done` de Freefall: tras un `done`, ¿se ve hecho en la pantalla? Devuelve la probabilidad
   * (0..1), sí/no, o `null` si no hay veredicto. Sin ella, `done` se acepta tal cual.
   */
  verificarHecho?: (resumen: string, cuadro: ObservacionSesion) => Promise<number | boolean | null>;
  /** Por debajo de esto, `done` no se acepta (Freefall `done_threshold`: 0,5). */
  umbralHecho?: number;
  /** Pasa el riesgo del decisor de esta línea a la compuerta (ver `riesgoCompartido`). */
  fijarRiesgo?: (riesgo: number | null | undefined) => void;
  /** Suelta teclas y botones mantenidos al terminar o parar. */
  soltarTodo?: () => void;
  /** Espera a que la pantalla reaccione tras un turno que actuó (Freefall `_settle`). */
  esperarPantalla?: () => Promise<void>;
  /** Avisos para la interfaz (turnos, líneas con veredicto, confirmación, final). */
  alEvento?: (e: EventoSesion) => void;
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
  turno?: number;
}

export interface ResultadoSesion {
  estado: EstadoSesion;
  /** Cómo terminó (tipado), y su mensaje corto en español. */
  final: EstadoFinal;
  mensaje: string;
  /** El límite que se agotó, si `final` es `budget`. */
  limite?: LimiteAgotado;
  /** Código del motivo («agent_acting», «planner_failed», «stuck»…), si lo hay. */
  codigo?: string;
  /** Resumen de `done`, o lo último que dijo el modelo en `asked`. */
  resumen?: string;
  turnos: number;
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
  /** Cada línea planificada con su veredicto (en ensayo: el plan visible). */
  plan: LineaPlan[];
  /** La línea que espera (confirmación o pausa), si la sesión se puede reanudar. */
  pendiente: PendienteSesion | null;
  /** Lo que verá el modelo el turno siguiente: órdenes confirmadas y avisos. */
  confirmadas: string[];
  avisos: string[];
  /** Lo que dijo el modelo (`say`). */
  dicho: string[];
  /** Tokens que escribió el planificador (estimados). */
  tokens: number;
  /** El modelo que falló, si `final` es `error` por el planificador. */
  modeloFallido?: string;
}

const ESTADO_DE_FINAL: Readonly<Record<EstadoFinal, EstadoSesion>> = {
  done: "completada",
  asked: "completada",
  stuck: "detenida",
  stopped: "detenida",
  budget: "detenida",
  paused: "pausada",
  needs_confirmation: "pausada",
  error: "error",
  unverified: "completada",
};

/** El resultado de una petición rechazada porque ya corre otra (no toca la sesión en marcha). */
export function resultadoOcupada(): ResultadoSesion {
  return {
    estado: "error",
    final: "error",
    mensaje: MENSAJE_SESION_OCUPADA,
    codigo: "session_busy",
    motivoDetencion: MENSAJE_SESION_OCUPADA,
    error: MENSAJE_SESION_OCUPADA,
    turnos: 0,
    ordenesEjecutadas: [],
    tiemposPorOrden: [],
    rechazos: [],
    omitidas: [],
    prosa: [],
    plan: [],
    pendiente: null,
    confirmadas: [],
    avisos: [],
    dicho: [],
    tokens: 0,
  };
}

/** Lo que resuelve la promesa de parada de un turno (Parar, Esc dos veces, tu entrada). */
const PARADO: unique symbol = Symbol("parado");

/** Verbos que no tocan la pantalla: no preguntan al decisor. */
const VERBOS_SIN_DECISOR: ReadonlySet<string> = new Set(["say", "done", "note", "task", "wait"]);

const PARADA_ESC = "Parada de emergencia: doble Esc activado";
const PAUSA_ENTRADA = "Tu entrada gana: pausa por actividad del usuario";

interface EstadoTurno {
  numero: number;
  hecho: boolean;
  rechazada: boolean;
  /** El turno se corta (stop, pausa, confirmación, replan, presupuesto). */
  cortar: boolean;
  saltadas: string[];
  /** Líneas rechazadas por el parser, denegadas o saltadas por un plan viejo. */
  rechazos: number;
  /** Alguna línea corrió (en el destino o simulada en ensayo). */
  corrio: boolean;
  /** Alguna línea que cambia algo corrió. */
  muto: boolean;
  verbos: Set<string>;
  lineas: number;
  firma0?: string;
  marcas: { peticion: number | null; cabeceras: number | null; cuadro: number | null };
  inicioLinea: number | null;
}

let contadorSesiones = 0;

class ErrorPlanificador extends Error {
  constructor(
    mensaje: string,
    readonly lineas: number,
    /** El proveedor cuya clave falta, si el fallo es ese. */
    readonly sinClaveDe?: string,
  ) {
    super(mensaje);
  }
}

export class SesionControl {
  private config: ConfiguracionSesion;
  private ejecutor: EjecutorFn;
  readonly id: string;
  private estado: EstadoSesion = "iniciada";
  private final: EstadoFinal | null = null;
  private limite?: LimiteAgotado;
  private codigo?: string;
  private resumen?: string;
  private modeloFallido?: string;
  private ordenesEjecutadas: OrdenEjecucion[] = [];
  private tiemposPorOrden: TiemposAccion[] = [];
  private motivoDetencion?: string;
  private error?: string;
  private reflejoPeticion?: { intencion: Intencion | null; ms: number };
  private rechazos: Rechazo[] = [];
  private omitidas: string[] = [];
  private prosa: string[] = [];
  private plan: LineaPlan[] = [];
  private confirmadas: string[] = [];
  private avisos: string[] = [];
  private dicho: string[] = [];
  /** La memoria de la persona de esta petición; `null` si aún no se ha leído. */
  private memoria: string | null = null;
  private pendiente: PendienteSesion | null = null;
  private peticion = "";
  private turno = 0;
  private t0 = 0;
  private tokens = 0;
  private pistasSeguidas = 0;
  private detector = new DetectorRepeticion();
  private soltarBloqueo: SoltarBloqueo | null = null;
  private obs: ObservacionSesion = { ancho: 0, alto: 0 };
  private obsT = 0;
  /** Observación hecha tras un turno: la usa el turno siguiente. */
  private obsSiguiente: { obs: ObservacionSesion; t: number } | null = null;
  /** Líneas que cambiaron algo y esperan ver la pantalla cambiada (relojes respuesta y retorno). */
  private esperandoRespuesta: Array<{ marcas: MarcasLinea; entrada: LineaPlan; tiempos: TiemposAccion; firma?: string }> = [];
  private paradaManual: string | null = null;
  /** El último scroll que corrió: «otra vez» y «un poco más» lo repiten durante 15 s. */
  private ultimoScroll: UltimoScroll | null = null;
  /** Un bucle corre ahora (iniciar, confirmar o reanudar no han devuelto). */
  private corriendo = false;
  /** Corta el flujo del modelo del turno en curso (MEDIA-4). */
  private abortoTurno: AbortController | null = null;
  private avisarParada: (() => void) | null = null;
  /** Foco, puntero, teclas y app previstos del turno, línea a línea (Freefall `_plan`). */
  private previsto: FocoPrevisto = new FocoPrevisto();

  constructor(config: ConfiguracionSesion) {
    this.config = config;
    contadorSesiones += 1;
    this.id = config.idSesion ?? `sesion-${contadorSesiones}`;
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

  // ── Utilidades ──────────────────────────────────────────────────────────────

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

  private parado(): boolean {
    return this.paradaManual !== null || this.config.dobleEscActivo === true || this.config.parada?.activa === true;
  }

  private motivoParada(): string {
    return this.paradaManual ?? PARADA_ESC;
  }

  private entradaActiva(): boolean {
    return this.config.entradaUsuarioActiva === true || this.config.entradaUsuario?.pausada(this.ahora()) === true;
  }

  private emitir(e: EventoSesion): void {
    try {
      this.config.alEvento?.(e);
    } catch {
      /* la interfaz nunca tumba la sesión */
    }
  }

  private terminar(final: EstadoFinal, motivo?: string, extra: { codigo?: string; limite?: LimiteAgotado; error?: string } = {}): void {
    if (this.final) return;
    this.final = final;
    this.estado = ESTADO_DE_FINAL[final];
    if (motivo !== undefined) this.motivoDetencion = motivo;
    if (extra.codigo) this.codigo = extra.codigo;
    if (extra.limite) this.limite = extra.limite;
    if (final === "error") this.error = extra.error ?? motivo;
  }

  /** ¿Corre un bucle ahora? Mientras, una petición nueva se rechaza (no rearma la parada). */
  get enCurso(): boolean {
    return this.corriendo;
  }

  /** Corta el flujo del modelo del turno en curso y despierta al bucle que lo espera. */
  private cortarTurno(): void {
    try {
      this.abortoTurno?.abort();
    } catch {
      /* noop */
    }
    this.avisarParada?.();
  }

  /** Sin bucle en marcha, una sesión que espera (confirmación o pausa) queda parada aquí mismo. */
  private pararEnEspera(motivo: string): void {
    if (this.corriendo || !this.final || !FINALES_REANUDABLES.has(this.final)) return;
    this.final = null;
    this.pendiente = null;
    this.terminar("stopped", motivo);
    this.soltarMantenidas();
  }

  /**
   * Detiene la sesión desde fuera (botón Parar). La línea en curso termina; no sale ninguna más; el
   * flujo del modelo se corta y el cerrojo se suelta en cuanto el bucle lo ve.
   */
  detener(motivo = "Parada pedida por la persona"): void {
    this.paradaManual = motivo;
    this.cortarTurno();
    this.pararEnEspera(motivo);
  }

  /** Registra un Esc de la persona; dos en menos de un segundo paran (con la parada compartida). */
  registrarEsc(ahoraMs: number = this.ahora()): boolean {
    const p = this.config.parada;
    if (!p) return false;
    const disparada = p.registrarEsc(ahoraMs);
    if (disparada) {
      this.paradaManual = PARADA_ESC;
      this.cortarTurno();
      this.pararEnEspera(PARADA_ESC);
    }
    return disparada;
  }

  /** Registra actividad de la persona (tecla, ratón): pausa la sesión («tu entrada gana»). */
  registrarEntradaUsuario(ahoraMs: number = this.ahora()): void {
    this.config.entradaUsuario?.registrar(ahoraMs);
    if (this.corriendo && this.entradaActiva()) this.cortarTurno();
  }

  /** El resultado tal como está ahora (también a mitad de sesión). */
  get resultado(): ResultadoSesion {
    return this.construirResultado();
  }

  private tomarBloqueo(): boolean {
    if (!modoActua(this.config.modo)) return true;
    if (this.soltarBloqueo) return true;
    const registro = this.config.bloqueos ?? BLOQUEOS_NEURONA;
    const neurona = this.config.neurona ?? this.config.destino?.neuronaDestino ?? this.config.destino?.dispositivoId ?? "esta-neurona";
    this.soltarBloqueo = registro.tomar(neurona, this.id);
    return this.soltarBloqueo !== null;
  }

  private soltarElBloqueo(): void {
    this.soltarBloqueo?.();
    this.soltarBloqueo = null;
  }

  private soltarMantenidas(): void {
    try {
      this.config.soltarTodo?.();
    } catch {
      /* noop */
    }
  }

  private rechazarPorOtroAgente(): void {
    this.terminar("error", MENSAJE_OTRO_AGENTE, { codigo: "agent_acting", error: `${MENSAJE_OTRO_AGENTE} (${MENSAJE_OTRO_AGENTE_EN})` });
  }

  // ── Entrada pública ─────────────────────────────────────────────────────────

  async iniciar(peticion: string): Promise<ResultadoSesion> {
    // Una petición nueva no toca la que corre: ni rearma la parada ni reinicia el estado (ALTA-3).
    if (this.corriendo) return resultadoOcupada();
    this.corriendo = true;
    this.reiniciar(peticion);
    if (this.parado()) {
      this.terminar("stopped", this.motivoParada());
      return this.cerrar();
    }
    if (this.entradaActiva()) {
      this.terminar("paused", PAUSA_ENTRADA);
      return this.cerrar();
    }
    if (!this.tomarBloqueo()) {
      this.rechazarPorOtroAgente();
      return this.cerrar();
    }
    try {
      const atendida = await this.intentarReflejo(peticion);
      if (!atendida && !this.final) await this.bucle();
      if (!this.final) this.terminar("done");
    } catch (e) {
      this.terminar("error", e instanceof Error ? e.message : "Error desconocido");
    }
    return this.cerrar();
  }

  /**
   * La persona contestó a la línea pendiente. Aceptada: corre desde esa línea (sin volver a preguntar;
   * las denegaciones siguen en pie), luego el resto de su turno y los turnos siguientes. Rechazada: la
   * línea se anota como denegada, el resto de su turno no corre y el bucle sigue con ese aviso.
   */
  async confirmar(aceptada: boolean): Promise<ResultadoSesion> {
    if (this.corriendo) return resultadoOcupada();
    const p = this.pendiente;
    if (!p || p.motivo !== "confirmacion" || this.final !== "needs_confirmation") return this.construirResultado();
    this.corriendo = true;
    return this.reanudarCon(p, aceptada);
  }

  /** Reanuda una sesión en pausa («tu entrada gana»): la línea pendiente vuelve a pasar por la compuerta. */
  async reanudar(): Promise<ResultadoSesion> {
    if (this.corriendo) return resultadoOcupada();
    if (this.final !== "paused" || this.entradaActiva()) return this.construirResultado();
    this.corriendo = true;
    const p = this.pendiente;
    if (p) return this.reanudarCon(p, null);
    this.final = null;
    this.estado = "ejecutando";
    this.motivoDetencion = undefined;
    if (!this.tomarBloqueo()) {
      this.rechazarPorOtroAgente();
      return this.cerrar();
    }
    try {
      if (this.turno === 0) {
        const atendida = await this.intentarReflejo(this.peticion);
        if (!atendida && !this.final) await this.bucle();
      } else await this.bucle();
      if (!this.final) this.terminar("done");
    } catch (e) {
      this.terminar("error", e instanceof Error ? e.message : "Error desconocido");
    }
    return this.cerrar();
  }

  /** `aceptada`: true/false contesta una confirmación; null reanuda una pausa. */
  private async reanudarCon(p: PendienteSesion, aceptada: boolean | null): Promise<ResultadoSesion> {
    this.final = null;
    this.estado = "ejecutando";
    this.motivoDetencion = undefined;
    this.codigo = undefined;
    this.pendiente = null;
    if (this.parado()) {
      this.terminar("stopped", this.motivoParada());
      return this.cerrar();
    }
    if (this.entradaActiva()) {
      this.pendiente = p;
      this.terminar("paused", PAUSA_ENTRADA);
      return this.cerrar();
    }
    if (!this.tomarBloqueo()) {
      this.pendiente = p;
      this.rechazarPorOtroAgente();
      return this.cerrar();
    }
    // La pantalla de ahora, no la de cuando se preguntó (MEDIA-3): se vuelve a observar y a planear el foco.
    this.obsSiguiente = null;
    await this.observarTurno();
    this.previsto = this.nuevoPrevisto();
    const turno = this.nuevoEstadoTurno(p.turno);
    try {
      const caducidad = this.config.caducidadConfirmacionMs ?? CADUCIDAD_CONFIRMACION_MS;
      const caducada = aceptada === true && p.creada !== undefined && caducidad > 0 && this.ahora() - p.creada > caducidad;
      const cambio = aceptada === true && p.firma !== undefined && this.obs.firma !== undefined && this.obs.firma !== p.firma;
      if (caducada || cambio) {
        // Aceptada tarde o sobre otra pantalla: la línea no corre. Con un planificador de turnos se
        // replanifica sobre la pantalla nueva; si no, se vuelve a preguntar.
        const porque = caducada ? "the confirmation expired" : "the screen changed";
        const linea = p.orden ? comoSeEscribio(p.orden) : p.linea;
        const motivo = caducada ? "La confirmación caducó antes de que contestaras" : "La pantalla cambió mientras esperaba tu confirmación";
        if (p.origen === "planificador" && this.config.planificador.turno) {
          this.confirmadas.push(`${linea} (skipped: ${porque} before the user confirmed)`);
          this.avisos.push(`The user confirmed '${linea}' too late (${porque}), so it did not run. Look at the new screenshot and plan from there.`);
          this.anotarPlan({ turno: p.turno, linea: p.linea, origen: p.origen, veredicto: "replanificar", motivo, ejecutada: false, simulada: false });
          for (const r of p.resto) this.omitir(r.raw, turno);
          turno.saltadas = [];
          await this.bucle();
        } else {
          await this.procesarLinea(p.accion, p.orden, p.origen, turno, { reanudada: true, resto: p.resto });
          if (!this.final) await this.procesarLineas(p.resto, turno, p.origen);
        }
        if (!this.final) this.terminar("done");
        return this.cerrar();
      }
      if (aceptada === false) {
        const linea = p.orden ? comoSeEscribio(p.orden) : p.linea;
        this.confirmadas.push(`${linea} (denied: not confirmed by the user)`);
        this.anotarPlan({ turno: p.turno, linea: p.linea, origen: p.origen, veredicto: "denegar", motivo: "La persona no lo confirmó", ejecutada: false, simulada: false });
        turno.rechazos += 1;
        turno.rechazada = true;
        for (const r of p.resto) this.omitir(r.raw, turno);
        this.avisarSaltadas(turno);
      } else {
        if (aceptada === true) {
          try {
            this.config.anotarAceptada?.(p.accion);
          } catch {
            /* noop */
          }
        }
        await this.procesarLinea(p.accion, p.orden, p.origen, turno, { aceptada: aceptada === true, reanudada: true, resto: p.resto });
        if (!this.final) await this.procesarLineas(p.resto, turno, p.origen);
        this.avisarSaltadas(turno);
      }
      if (!this.final && p.origen === "planificador") await this.trasTurno(turno);
      if (!this.final && p.origen === "planificador") await this.bucle();
      if (!this.final) this.terminar("done");
    } catch (e) {
      this.terminar("error", e instanceof Error ? e.message : "Error desconocido");
    }
    return this.cerrar();
  }

  private reiniciar(peticion: string): void {
    this.estado = "ejecutando";
    this.final = null;
    this.limite = undefined;
    this.codigo = undefined;
    this.resumen = undefined;
    this.modeloFallido = undefined;
    this.ordenesEjecutadas = [];
    this.tiemposPorOrden = [];
    this.motivoDetencion = undefined;
    this.error = undefined;
    this.reflejoPeticion = undefined;
    this.rechazos = [];
    this.omitidas = [];
    this.prosa = [];
    this.plan = [];
    this.confirmadas = [];
    this.avisos = [];
    this.dicho = [];
    this.memoria = null;
    this.pendiente = null;
    this.peticion = peticion;
    this.turno = 0;
    this.t0 = this.ahora();
    this.tokens = 0;
    this.pistasSeguidas = 0;
    this.detector = new DetectorRepeticion();
    this.esperandoRespuesta = [];
    this.obsSiguiente = null;
    this.paradaManual = null;
    this.obs = { ancho: this.config.cuadro?.ancho ?? 0, alto: this.config.cuadro?.alto ?? 0 };
    this.obsT = this.t0;
  }

  private cerrar(): ResultadoSesion {
    const f = this.final ?? "done";
    if (!FINALES_REANUDABLES.has(f)) {
      this.soltarMantenidas();
      this.pendiente = null;
    }
    this.soltarElBloqueo();
    this.corriendo = false;
    this.abortoTurno = null;
    this.avisarParada = null;
    const r = this.construirResultado();
    this.emitir({ tipo: "final", final: r.final, mensaje: r.mensaje, motivo: r.motivoDetencion });
    return r;
  }

  // ── Observación ─────────────────────────────────────────────────────────────

  private async observar(): Promise<{ obs: ObservacionSesion; t: number }> {
    const t = this.ahora();
    const base: ObservacionSesion = {
      ancho: this.config.cuadro?.ancho ?? 0,
      alto: this.config.cuadro?.alto ?? 0,
      puntero: this.config.cuadro?.puntero ?? null,
      tabla: this.config.elementos ?? null,
    };
    if (!this.config.observar) return { obs: base, t };
    let o: ObservacionSesion | CuadroDecisor | null = null;
    try {
      o = await this.config.observar();
    } catch {
      o = null;
    }
    if (!o) return { obs: base, t };
    let obs = o as ObservacionSesion;
    // Sin tamaño propio, el del cuadro configurado (copia: no se toca lo que dio el observador).
    if (!(obs.ancho > 0 && obs.alto > 0) && base.ancho > 0) obs = { ...obs, ancho: base.ancho, alto: base.alto };
    if (obs.tabla === undefined && base.tabla) obs = { ...obs, tabla: base.tabla };
    return { obs, t: typeof obs.t === "number" ? obs.t : t };
  }

  private async observarTurno(): Promise<void> {
    const o = this.obsSiguiente ?? (await this.observar());
    this.obsSiguiente = null;
    this.obs = o.obs;
    this.obsT = o.t;
  }

  /** Los elementos de la tabla bajo el punto de un clic (el más pequeño). */
  private objetivosDe(o: Orden | undefined): ElementoTabla[] {
    const infos = this.obs.infos;
    if (!o || !infos?.length) return [];
    let x: number;
    let y: number;
    if (o.verbo === "click" || o.verbo === "double" || o.verbo === "move" || o.verbo === "scroll") {
      x = o.args.x;
      y = o.args.y;
    } else if (o.verbo === "drag") {
      x = o.args.x1;
      y = o.args.y1;
    } else return [];
    const area = (e: ElementoTabla) => Number(e.w) * Number(e.h);
    const bajo = infos.filter((e) => {
      const [ex, ey, ew, eh] = [Number(e.x), Number(e.y), Number(e.w), Number(e.h)];
      return [ex, ey, ew, eh].every(Number.isFinite) && x >= ex && x < ex + ew && y >= ey && y < ey + eh;
    });
    bajo.sort((a, b) => area(a) - area(b));
    return bajo.slice(0, 1);
  }

  /** El destino de la entrada: el propio OS, esta neurona por la puerta nativa, otra neurona, o no se sabe. */
  private destinoEntrada(): ContextoEjecucion["destino"] | null {
    return this.config.destino?.destino ?? (this.config.ejecutor ? null : "os");
  }

  /** El foco que informó la observación de este turno (o el del contexto fijo), `null` si no se sabe. */
  private focoObservado(): ElementoTabla | null {
    const extra = this.config.contextoCompuerta ?? {};
    return this.obs.foco !== undefined ? this.obs.foco : (extra.foco ?? null);
  }

  /** Estado previsto nuevo para un turno, desde su observación. */
  private nuevoPrevisto(): FocoPrevisto {
    const extra = this.config.contextoCompuerta ?? {};
    return new FocoPrevisto({
      infos: this.obs.infos ?? [],
      foco: this.focoObservado(),
      puntero: this.obs.puntero ?? this.config.cuadro?.puntero ?? null,
      app: this.obs.app ?? extra.app ?? this.app(),
      clicsMantienenApp: this.destinoEntrada() === "os",
    });
  }

  /**
   * El contexto de la compuerta para una línea, con el foco, los objetivos, las teclas retenidas y la
   * app PREVISTOS por las líneas anteriores del turno (ALTA-1), nunca el foco del principio del turno.
   */
  private contextoCompuerta(accion: AccionControl, o: Orden | undefined, plan: PlanLinea | null): ContextoCompuerta {
    const obs = this.obs;
    const extra = this.config.contextoCompuerta ?? {};
    const appObservada = obs.app ?? extra.app ?? this.app();
    const destino = this.destinoEntrada();
    return {
      ...extra,
      modo: this.config.modo,
      nivelDestino: this.config.nivelDestino,
      confirmacionPorDestino: this.config.confirmacionPorDestino ?? extra.confirmacionPorDestino,
      dobleEscActivo: this.parado(),
      entradaUsuarioActiva: this.entradaActiva(),
      plataforma: this.config.plataforma ?? extra.plataforma,
      app: plan ? plan.app : appObservada,
      appObservada,
      foco: plan ? plan.foco : this.focoObservado(),
      objetivos: plan ? (plan.objetivos.length || !(o ?? accion.orden) ? plan.objetivos : this.objetivosDe(o ?? accion.orden)) : this.objetivosDe(o ?? accion.orden),
      // Un clic solo trae texto si sale de `point "…"`: la compuerta ve también lo que se pidió pulsar.
      bajo: o?.verbo === "click" && accion.texto ? accion.texto : extra.bajo,
      ...(plan && plan.retenidas.length ? { retenidas: plan.retenidas } : {}),
      ...(destino === "otra-neurona" || destino === "neurona-propia" ? { focoRemoto: true } : {}),
      contexto: `Task: ${this.peticion}\nRecent: ${this.confirmadas.slice(-4).join("; ")}`,
      ...(obs.imagen ? { cuadro: obs.imagen } : {}),
    };
  }

  // ── Reflejo ─────────────────────────────────────────────────────────────────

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
    await this.observarTurno();
    this.previsto = this.nuevoPrevisto();
    const turno = this.nuevoEstadoTurno(0);

    if (intencion.tipo === "dock") {
      const accion: AccionControl = { tipo: "dock", objetivo: intencion.accion, reversible: true };
      await this.procesarLinea(accion, undefined, "reflejo", turno);
      return true;
    }
    const cuadro = this.obs.ancho > 0 ? this.obs : null;
    const necesitaCuadro = intencion.tipo === "scroll" || intencion.tipo === "repeat" || intencion.tipo === "click";
    if (necesitaCuadro && !cuadro) {
      this.terminar("stuck", "Reflejo: todavía no hay cuadro de pantalla; no se hizo nada.");
      return true;
    }
    const plan = planificarReflejo(intencion, cuadro?.ancho ?? 1, cuadro?.alto ?? 1, this.obs.puntero ?? this.config.cuadro?.puntero ?? null);
    if (plan.tipo === "error") {
      this.terminar("stuck", `Reflejo: ${plan.motivo}`);
      return true;
    }
    if (plan.tipo === "dock") return false;
    const parseadas = parsearTodo(plan.lineas.join("\n"), { ancho: cuadro?.ancho, alto: cuadro?.alto, plataforma: this.config.plataforma });
    for (let i = 0; i < parseadas.length && !this.final; i++) {
      const p = parseadas[i];
      if (p.tipo === "bad_command") {
        this.rechazos.push(p);
        this.terminar("stuck", `Reflejo: línea rechazada (${p.motivo})`);
        break;
      }
      await this.procesarLinea(accionDeOrden(p), p, "reflejo", turno, { resto: parseadas.slice(i + 1) });
    }
    return true;
  }

  // ── Bucle (`Brain._run`) ────────────────────────────────────────────────────

  private async bucle(): Promise<void> {
    const limites = limitesEfectivos(this.config.limites);
    const unSoloTurno = !this.config.planificador.turno;
    if (this.config.memoria && this.memoria === null) this.memoria = await memoriaParaControl(this.config.memoria);
    while (!this.final) {
      if (this.parado()) {
        this.terminar("stopped", this.motivoParada());
        break;
      }
      if (this.entradaActiva()) {
        this.soltarMantenidas();
        this.avisos.push("The user interrupted; re-check the screen before acting.");
        this.terminar("paused", PAUSA_ENTRADA);
        break;
      }
      if ((this.ahora() - this.t0) / 1000 > limites.segundos) {
        this.terminar("budget", `${MENSAJES_LIMITE.segundos.es} (${limites.segundos} s)`, { limite: "segundos" });
        break;
      }
      if (this.tokens >= limites.tokens) {
        this.terminar("budget", `${MENSAJES_LIMITE.tokens.es} (${limites.tokens})`, { limite: "tokens" });
        break;
      }
      if (this.turno >= (unSoloTurno ? 1 : limites.turnos)) {
        // Un planificador sin `turno` no recibe el retorno: se le da un solo turno.
        if (unSoloTurno) this.terminar("done", this.resumen ? undefined : "Plan de un solo turno terminado (este planificador no recibe el retorno)");
        else this.terminar("budget", `${MENSAJES_LIMITE.turnos.es} (${limites.turnos})`, { limite: "turnos" });
        break;
      }
      this.turno += 1;
      const turno = await this.turnoConReintento(this.turno, limites.reintentos);
      if (this.final) break;
      await this.trasTurno(turno);
    }
  }

  /** Después de cada turno: done, asked, atascado, repetición y espera de la pantalla (`_after_repeat`). */
  private async trasTurno(turno: EstadoTurno): Promise<void> {
    if (turno.hecho) {
      if (this.config.verificarHecho && this.config.modo !== "ensayo" && (await this.hechoSinVerificar(turno))) return;
      this.terminar("done");
      return;
    }
    if (turno.verbos.has("say") && [...turno.verbos].every((v) => v === "say" || v === "note" || v === "task")) {
      // El modelo necesita a la persona: otro turno solo volvería a preguntar en la misma pantalla.
      this.resumen = this.dicho[this.dicho.length - 1];
      this.terminar("asked", "El modelo necesita una respuesta de la persona");
      return;
    }
    if (turno.muto && this.config.esperarPantalla) {
      try {
        await this.config.esperarPantalla();
      } catch {
        /* noop */
      }
    }
    let movio = false;
    if (this.config.observar) {
      this.obsSiguiente = await this.observar();
      const f = this.obsSiguiente.obs.firma;
      movio = turno.firma0 !== undefined && f !== undefined && f !== turno.firma0;
    }
    const r = this.detector.cerrarTurno({ rechazado: turno.rechazos > 0, corrioAlgo: turno.corrio, movio, guia: this.config.modo === "guia" });
    if (r.atascado) {
      this.terminar("stuck", r.atascado, { codigo: "stuck" });
      return;
    }
    if (r.aviso) this.avisos.push(r.aviso);
    if (!turno.lineas && !turno.rechazos && !turno.cortar) {
      this.avisos.push("Your last reply had no valid command lines. Reply with commands only.");
    }
  }

  /**
   * `verify_done` de Freefall antes de aceptar `done` (`loop.py`, #624): si la última acción del turno
   * no cambió nada en pantalla, `done` no vale; luego `step_done` sobre el cuadro nuevo. Devuelve
   * `true` si `done` no se acepta (la sesión sigue otro turno o termina en `unverified`).
   */
  private async hechoSinVerificar(turno: EstadoTurno): Promise<boolean> {
    const verificar = this.config.verificarHecho;
    if (!verificar) return false;
    const resumen = this.resumen ?? "done";
    const limites = limitesEfectivos(this.config.limites);
    const quedanTurnos = !!this.config.planificador.turno && this.turno < limites.turnos;
    const seguir = (aviso: string, motivo: string): boolean => {
      if (quedanTurnos) {
        this.avisos.push(aviso);
        this.resumen = undefined;
        return true;
      }
      this.terminar("unverified", motivo, { codigo: "unverified" });
      return true;
    };
    let cuadro: ObservacionSesion = this.obs;
    if (this.config.observar) {
      if (turno.muto && this.config.esperarPantalla) {
        try {
          await this.config.esperarPantalla();
        } catch {
          /* noop */
        }
      }
      this.obsSiguiente = await this.observar();
      cuadro = this.obsSiguiente.obs;
      const f = cuadro.firma;
      if (turno.muto && turno.firma0 !== undefined && f !== undefined && f === turno.firma0) {
        return seguir(
          "You wrote done, but your last action changed nothing on screen, so it did not take effect. If the task was already complete before it, reply with done alone; otherwise try another way.",
          "El modelo dijo «done» pero su última acción no cambió nada en pantalla (no quedaban turnos)",
        );
      }
    }
    let p: number | null = null;
    try {
      const v = await verificar(resumen, cuadro);
      p = typeof v === "boolean" ? (v ? 1 : 0) : typeof v === "number" && Number.isFinite(v) ? v : null;
    } catch {
      p = null;
    }
    if (p === null) {
      // La acción pudo salir bien: sin veredicto no se repite, se informa sin verificar.
      this.terminar("unverified", "El modelo dijo «done» pero step_done no dio veredicto", { codigo: "unverified" });
      return true;
    }
    const umbral = this.config.umbralHecho ?? 0.5;
    if (p < umbral) {
      return seguir(
        `Verifier thinks the task is not done yet (p=${p.toFixed(2)}). Check the screen and continue.`,
        `El modelo dijo «done» pero step_done p=${p.toFixed(2)} < ${umbral} (no quedaban turnos)`,
      );
    }
    return false;
  }

  private nuevoEstadoTurno(numero: number): EstadoTurno {
    return {
      numero,
      hecho: false,
      rechazada: false,
      cortar: false,
      saltadas: [],
      rechazos: 0,
      corrio: false,
      muto: false,
      verbos: new Set(),
      lineas: 0,
      firma0: this.obs.firma,
      marcas: { peticion: null, cabeceras: null, cuadro: this.obsT },
      inicioLinea: null,
    };
  }

  /** Un turno, y otro intento si el modelo falló antes de que corriera ninguna línea (`blip_retried`). */
  private async turnoConReintento(numero: number, reintentos: number): Promise<EstadoTurno> {
    let intentos = 0;
    const avisosAntes = [...this.avisos];
    for (;;) {
      try {
        return await this.unTurno(numero);
      } catch (e) {
        if (!(e instanceof ErrorPlanificador)) throw e;
        if (e.sinClaveDe) {
          // Repetir el turno no pone la clave: se termina ya, con el aviso.
          const aviso = mensajeFaltaClave(e.sinClaveDe);
          this.terminar("error", aviso.es, { codigo: "missing_key", error: `${aviso.es} (${aviso.en})` });
          return this.nuevoEstadoTurno(numero);
        }
        if (e.lineas === 0 && intentos < reintentos && !this.parado() && !this.final) {
          intentos += 1;
          // El intento fallido se llevó los avisos del turno anterior: el mismo turno los recibe otra vez.
          this.avisos = [...avisosAntes, ...this.avisos.filter((a) => !avisosAntes.includes(a))];
          continue;
        }
        const modelo = this.nombreModelo();
        if (modelo) this.modeloFallido = modelo;
        const tras = intentos ? " tras un reintento" : "";
        this.terminar("error", `El planificador falló${tras}: ${e.message}`, { codigo: "planner_failed" });
        return this.nuevoEstadoTurno(numero);
      }
    }
  }

  private nombreModelo(): string | undefined {
    const intentos = (this.config.planificador as { intentos?: Array<{ spec: string; fuenteReal?: string }> }).intentos;
    if (!intentos?.length) return undefined;
    const ultimo = intentos[intentos.length - 1];
    return (ultimo.fuenteReal ?? ultimo.spec).slice(0, 80);
  }

  /** La entrada del planificador para este turno: prompt del sistema y contexto (`build_context`). */
  private entradaTurno(numero: number): EntradaPlan {
    const obs = this.obs;
    const destino = this.config.destino?.destino ?? (this.config.ejecutor ? null : "os");
    const espacio = this.config.espacioCoordenadas ?? "pixels";
    const sistema = promptSistema({
      espacio,
      elementos: !!obs.elementos?.length,
      puntero: !!this.config.anclaje?.motores?.length,
      modo: this.config.modo,
      plataforma: this.config.plataforma,
      idioma: this.config.idioma,
      dentroDeStarseed: destino === "os",
    });
    const tareas = this.config.tareas ?? TAREAS_NEURONA;
    const activa = tareas.activa();
    const pendientes = [...(activa ? [activa] : []), ...tareas.enCola()];
    const contexto = construirContexto({
      tarea: this.peticion,
      tareas: pendientes.map((t) => `${t.id} (${t.estado === "activa" ? "active" : "queued"}) ${notaLlana(t.texto)}`).join("\n"),
      notas: (this.config.notas ?? NOTAS_NEURONA).leer(this.appDeNotas()).map(notaSegura),
      ...(this.memoria ? { memoria: this.memoria } : {}),
      cuadro: { ancho: obs.ancho, alto: obs.alto, t: (this.obsT - this.t0) / 1000 },
      turno: numero,
      maxTurnos: limitesEfectivos(this.config.limites).turnos,
      confirmadas: this.confirmadas,
      avisos: this.avisos,
      puntero: obs.puntero ?? null,
      modo: this.config.modo,
      espacio,
      elementos: obs.elementos,
      elementosCortados: obs.recortada,
      app: obs.app ?? this.app(),
    });
    return { sistema, contexto, imagen: obs.imagen ?? null };
  }

  private appDeNotas(): string {
    return this.obs.app ?? this.app() ?? APP_DESCONOCIDA;
  }

  /**
   * `task` y `note`: la libreta de la sesión, no entrada a la pantalla. Se aplican también en ensayo y en
   * guía. Devuelve el acuse para el modelo, el fallo, o `null` si la orden no es de la libreta.
   */
  private aplicarLibreta(o: Orden | undefined): { acuse: string } | { codigo: string; motivo: string } | null {
    if (o?.verbo === "note") {
      const nota = notaSegura(o.args.text);
      if (!nota) return { codigo: "empty_note", motivo: "la nota no tiene nada que se pueda guardar (vacía, una clave o una orden)" };
      (this.config.notas ?? NOTAS_NEURONA).agregar(this.appDeNotas(), nota);
      return { acuse: "note saved" };
    }
    if (o?.verbo !== "task") return null;
    const tareas = this.config.tareas ?? TAREAS_NEURONA;
    const a = o.args;
    if (a.op === "add") {
      const nueva = tareas.agregar(a.text);
      return nueva ? { acuse: `task ${nueva.id} added` } : { codigo: "empty_task", motivo: "la tarea no tiene texto" };
    }
    const hecha = a.op === "activate" ? tareas.activar(a.id) : tareas.terminar(a.id);
    if (!hecha) return { codigo: "unknown_task", motivo: "no hay ninguna tarea pendiente con ese id" };
    return { acuse: `task ${a.id} ${a.op === "activate" ? "activated" : "done"}` };
  }

  /** Relojes de respuesta y retorno de lo que corrió el turno anterior. */
  private cerrarRelojesPendientes(peticionT: number): void {
    for (const e of this.esperandoRespuesta) {
      if (e.firma !== undefined && this.obs.firma !== undefined && this.obs.firma !== e.firma) {
        e.marcas.respuesta = this.obsT;
        e.marcas.retorno = peticionT;
        const r = relojes(e.marcas);
        e.entrada.relojes = r;
        e.tiempos.respuesta = r.respuesta;
        e.tiempos.retorno = r.retorno;
      }
    }
    this.esperandoRespuesta = [];
  }

  /** Un turno del planificador en flujo (`Brain._turn`). */
  private async unTurno(numero: number): Promise<EstadoTurno> {
    this.emitir({ tipo: "turno", turno: numero });
    await this.observarTurno();
    this.previsto = this.nuevoPrevisto();
    const peticionT = this.ahora();
    this.cerrarRelojesPendientes(peticionT);
    const turno = this.nuevoEstadoTurno(numero);
    turno.marcas.peticion = peticionT;
    this.detector.nuevoTurno();
    const entrada = this.entradaTurno(numero);
    const avisosUsados = this.avisos;
    this.avisos = [];

    const parser = new ParserLineas({
      ancho: this.obs.ancho > 0 ? this.obs.ancho : null,
      alto: this.obs.alto > 0 ? this.obs.alto : null,
      espacio: this.config.espacioCoordenadas ?? "pixels",
      elementos: this.obs.tabla ?? null,
      plataforma: this.config.plataforma,
    });
    const plan = this.config.planificador;
    const porLineas = plan.porLineas === true;
    const limites = limitesEfectivos(this.config.limites);
    const fallo = (e: unknown, lineas: number): ErrorPlanificador => {
      if (lineas === 0) this.avisos = [...avisosUsados, ...this.avisos];
      return new ErrorPlanificador(e instanceof Error ? e.message : String(e), lineas, e instanceof FaltaClave ? e.proveedor : undefined);
    };
    // Parar, Esc dos veces y tu entrada cortan el flujo del modelo (MEDIA-4): la señal aborta su
    // petición y la espera del siguiente trozo compite con la parada.
    const aborto = new AbortController();
    this.abortoTurno = aborto;
    let avisar: () => void = () => {};
    const parada = new Promise<typeof PARADO>((r) => {
      avisar = () => r(PARADO);
    });
    this.avisarParada = avisar;
    if (this.parado() || this.entradaActiva()) avisar();
    let abandonado = false;
    const siguiente = async (it: AsyncIterator<string>): Promise<IteratorResult<string> | typeof PARADO> => {
      const p = it.next();
      p.catch(() => {
        /* si gana la parada, el fallo del flujo abortado no se trata */
      });
      return Promise.race([p, parada]);
    };
    let iterador: AsyncIterator<string>;
    try {
      const flujo = plan.turno ? plan.turno(entrada, numero, aborto.signal) : plan.generar(this.peticion);
      iterador = flujo[Symbol.asyncIterator]();
    } catch (e) {
      throw fallo(e, 0);
    }
    const tokensAntes = this.tokens;
    let texto = "";
    let terminado = false;
    let truncada = false;
    try {
      for (;;) {
        let paso: IteratorResult<string> | typeof PARADO;
        try {
          paso = await siguiente(iterador);
        } catch (e) {
          terminado = true;
          if (e instanceof RespuestaTruncada) {
            // Límite de tokens del modelo: la línea a medias no corre (Freefall `truncated`).
            truncada = true;
            break;
          }
          if (this.parado() || this.entradaActiva() || aborto.signal.aborted) {
            turno.cortar = true;
            break;
          }
          // Un fallo a mitad de flujo: lo que quedaba en el búfer es una línea cortada y nunca corre (ALTA-2).
          if (parser.buffer.trim()) this.avisos.push(AVISO_CORTADA);
          throw fallo(e, turno.lineas);
        }
        if (paso === PARADO) {
          abandonado = true;
          turno.cortar = true;
          break;
        }
        if (paso.done) {
          terminado = true;
          break;
        }
        const ahora = this.ahora();
        if (turno.marcas.cabeceras === null) turno.marcas.cabeceras = ahora;
        if (this.parado() || this.entradaActiva() || this.final) {
          turno.cortar = true;
          break;
        }
        const trozo = typeof paso.value === "string" ? paso.value : "";
        texto += trozo;
        this.tokens = tokensAntes + estimarTokens(texto);
        const t = porLineas && !trozo.endsWith("\n") ? trozo + "\n" : trozo;
        if (turno.inicioLinea === null && t.trim()) turno.inicioLinea = ahora;
        const listas = parser.alimentar(t);
        if (listas.length) {
          await this.procesarLineas(listas, turno, "planificador");
          turno.inicioLinea = parser.buffer.trim() ? this.ahora() : null;
        }
        if (turno.cortar || this.final) break;
        if (this.tokens >= limites.tokens) {
          this.avisos.push("Your reply was cut off at the token budget; the line it was writing did not run.");
          this.terminar("budget", `${MENSAJES_LIMITE.tokens.es} (${limites.tokens})`, { limite: "tokens" });
          break;
        }
      }
      if (truncada) {
        // Lo que quedaba en el búfer es la línea a medias: se descarta y se le dice al modelo.
        this.avisos.push(AVISO_TRUNCADA);
      } else if (!turno.cortar && !this.final) await this.procesarLineas(parser.cerrar(), turno, "planificador");
      if (this.final === "needs_confirmation" && this.pendiente?.motivo === "confirmacion") {
        // El modelo escribió su respuesta suponiendo que la línea corre: se lee entera (sin ejecutar
        // nada) y lo que venga detrás corre tras la línea si la persona la acepta.
        const resto: Parseado[] = [];
        let leidoEntero = true;
        while (!terminado && this.tokens < limites.tokens) {
          let paso: IteratorResult<string> | typeof PARADO;
          try {
            paso = await siguiente(iterador);
          } catch {
            terminado = true;
            leidoEntero = false;
            break;
          }
          if (paso === PARADO) {
            abandonado = true;
            leidoEntero = false;
            break;
          }
          if (paso.done) {
            terminado = true;
            break;
          }
          const trozo = typeof paso.value === "string" ? paso.value : "";
          texto += trozo;
          this.tokens = tokensAntes + estimarTokens(texto);
          resto.push(...parser.alimentar(porLineas && !trozo.endsWith("\n") ? trozo + "\n" : trozo));
        }
        // Una respuesta que no llegó entera deja su última línea a medias: no corre.
        if (leidoEntero) resto.push(...parser.cerrar());
        this.pendiente.resto.push(...resto);
      }
    } finally {
      this.avisarParada = null;
      if (!terminado) {
        // El modelo deja de escribir: nada más de este turno se va a leer.
        aborto.abort();
        if (abandonado) {
          // El trozo pendiente sigue en vuelo: no se espera (cerrar el flujo esperaría a que llegue).
          void Promise.resolve()
            .then(() => iterador.return?.())
            .catch(() => {
              /* noop */
            });
        } else {
          try {
            await iterador.return?.();
          } catch {
            /* noop */
          }
        }
      }
      if (this.abortoTurno === aborto) this.abortoTurno = null;
    }
    this.prosa.push(...parser.prosa);
    if (!texto.trim() && !turno.cortar && !this.final && plan.turno) {
      // Un turno sin texto: el modelo no contestó (no gasta el turno con el aviso de «sin órdenes»).
      throw fallo(new Error("el planificador no devolvió texto"), 0);
    }
    this.avisarSaltadas(turno);
    if (this.parado() && !this.final) this.terminar("stopped", this.motivoParada());
    if (this.entradaActiva() && !this.final) {
      // «Tu entrada gana»: lo que el modelo no llegó a escribir se descarta; el turno siguiente replanifica.
      this.soltarMantenidas();
      this.avisos.push("The user interrupted; re-check the screen before acting.");
      this.terminar("paused", PAUSA_ENTRADA);
    }
    return turno;
  }

  private avisarSaltadas(turno: EstadoTurno): void {
    const n = turno.saltadas.length;
    if (!n) return;
    const vistas = turno.saltadas.slice(0, 5).map((r) => `'${r.slice(0, 80)}'`).join("; ") + (n > 5 ? "; ..." : "");
    this.avisos.push(`The ${n} line(s) after the rejected line did not run: ${vistas}. Look at the new screenshot and plan from there.`);
    turno.saltadas = [];
  }

  private omitir(raw: string, turno: EstadoTurno, tras: "done" | "rechazo" = "rechazo", origen: "reflejo" | "planificador" = "planificador"): void {
    this.omitidas.push(raw);
    if (tras === "rechazo") turno.saltadas.push(raw);
    this.anotarPlan({ turno: turno.numero, linea: raw, origen, veredicto: "omitida", motivo: tras === "done" ? "after done" : "after a rejected line", ejecutada: false, simulada: false });
  }

  /** Las líneas recién cerradas de un turno, en orden. */
  private async procesarLineas(lineas: Parseado[], turno: EstadoTurno, origen: "reflejo" | "planificador"): Promise<void> {
    for (let i = 0; i < lineas.length; i++) {
      const p = lineas[i];
      if (this.final || turno.cortar) return;
      if (turno.hecho) {
        // `done` cierra el turno: lo que el modelo escribió después nunca corre.
        this.omitir(p.raw, turno, "done", origen);
        continue;
      }
      if (turno.rechazada) {
        // Tras una línea rechazada el resto de la respuesta no corre: se escribió suponiendo que sí.
        this.omitir(p.raw, turno, "rechazo", origen);
        continue;
      }
      if (p.tipo === "bad_command") {
        this.rechazos.push(p);
        this.avisos.push(`rejected '${p.raw}': ${p.motivo}`);
        this.anotarPlan({ turno: turno.numero, linea: p.raw, origen, veredicto: "rechazada", motivo: p.motivo, ejecutada: false, simulada: false, codigo: "bad_command" });
        turno.rechazada = true;
        turno.rechazos += 1;
        continue;
      }
      turno.lineas += 1;
      await this.procesarLinea(accionDeOrden(p), p, origen, turno, { resto: lineas.slice(i + 1) });
      if (this.final === "needs_confirmation" || this.final === "paused") {
        turno.cortar = true;
        return;
      }
    }
  }

  private anotarPlan(e: Omit<LineaPlan, "indice">): LineaPlan {
    const entrada: LineaPlan = { ...e, indice: this.plan.length + 1 };
    this.plan.push(entrada);
    this.emitir({ tipo: "linea", linea: entrada });
    return entrada;
  }

  /**
   * Pregunta a la persona por una línea: en el momento (`confirmar`) o dejando la sesión en
   * `needs_confirmation` con la línea pendiente. «parada» si se paró mientras preguntaba.
   */
  private async preguntar(pendiente: PendienteSesion, anotar: () => void): Promise<"si" | "no" | "espera" | "parada"> {
    pendiente.firma = this.obs.firma;
    pendiente.creada = this.ahora();
    if (!this.config.confirmar) {
      this.pendiente = pendiente;
      anotar();
      this.emitir({ tipo: "confirmacion", pendiente });
      this.terminar("needs_confirmation", pendiente.razon ?? "Requiere confirmación", { codigo: "needs_confirmation" });
      return "espera";
    }
    let si = false;
    try {
      si = (await this.config.confirmar(pendiente)) === true;
    } catch {
      si = false;
    }
    if (this.parado()) {
      this.terminar("stopped", this.motivoParada());
      return "parada";
    }
    // Una respuesta que llega pasada la caducidad no vale: la pantalla ya no es la que se enseñó.
    const caducidad = this.config.caducidadConfirmacionMs ?? CADUCIDAD_CONFIRMACION_MS;
    if (si && caducidad > 0 && this.ahora() - (pendiente.creada ?? 0) > caducidad) si = false;
    return si ? "si" : "no";
  }

  /** Una línea: repetición → decisor → compuerta → (confirmación) → ejecutor → retorno (`_dispatch`). */
  private async procesarLinea(
    accion: AccionControl,
    o: Orden | undefined,
    origen: "reflejo" | "planificador",
    turno: EstadoTurno,
    op: { aceptada?: boolean; reanudada?: boolean; resto?: Parseado[] } = {},
  ): Promise<void> {
    const aceptada = op.aceptada === true;
    const finLinea = this.ahora();
    const marcas: MarcasLinea = {
      ...marcasVacias(),
      cuadro: turno.marcas.cuadro,
      peticion: turno.marcas.peticion,
      cabeceras: turno.marcas.cabeceras,
      inicioLinea: turno.inicioLinea ?? finLinea,
      finLinea,
    };
    const escrita = o ? comoSeEscribio(o) : `${accion.tipo} ${accion.objetivo}`.trim();
    const textoOrden = o ? o.raw : `${accion.tipo} ${accion.objetivo} ${accion.texto ?? ""}`.trim();
    if (o) turno.verbos.add(o.verbo);
    const registro: OrdenEjecucion = { orden: textoOrden, accion, origen, linea: o, ejecutada: false, turno: turno.numero };
    this.ordenesEjecutadas.push(registro);
    const ensayo = this.config.modo === "ensayo";
    const mutante = !!o && MUTANTES.has(o.verbo);
    const plan = (e: Omit<LineaPlan, "indice" | "turno" | "linea" | "origen">) => this.anotarPlan({ turno: turno.numero, linea: textoOrden, origen, ...e });
    // El foco, el puntero, las teclas y la app que dejan las líneas anteriores del turno (`_plan`):
    // se planea una vez por línea, en su orden, corra o no.
    const planLinea = o ? this.previsto.planificar(o) : null;

    if (this.parado()) {
      this.confirmadas.push(`${escrita} (skipped: interrupted)`);
      this.terminar("stopped", this.motivoParada());
      return;
    }

    // Repetición: el tercer intento de las mismas acciones no corre (solo en turnos del planificador).
    if (!op.reanudada && origen === "planificador" && mutante && o && this.detector.repite(escrita)) {
      this.detector.bloquear(lineaParaRegistro(o.verbo, escrita, o.verbo === "el_type" ? o.args.el : undefined));
      this.confirmadas.push(`${escrita} (skipped: the same action already ran in the last two turns)`);
      registro.error = "repeated";
      plan({ veredicto: "repetida", motivo: "the same action already ran in the last two turns", ejecutada: false, simulada: false });
      return;
    }

    // Decisor: riesgo y «¿cambió la pantalla?» (solo para lo que toca la pantalla). Si el decisor
    // falla, la compuerta usa su respaldo local (Freefall cae al decisor local).
    let decision: DecisionDecisor | undefined;
    if (!aceptada && !(o && VERBOS_SIN_DECISOR.has(o.verbo))) {
      try {
        decision = await this.config.decisor(accion, { pantalla: textoDelCuadro(this.obs), peticion: this.peticion, cuadro: this.obs });
      } catch {
        decision = undefined;
      }
      registro.decision = decision;
      if (decision?.yaHecho) {
        this.resumen = "La tarea ya estaba hecha";
        this.terminar("done", "Decisor: ya hecho");
        return;
      }
      if (decision?.planViejo) {
        this.avisos.push("The screen changed before this line ran, so it did not run. Look at the new screenshot and plan from there.");
        this.confirmadas.push(`${escrita} (skipped: the screen changed)`);
        plan({ veredicto: "replanificar", motivo: "Decisor: plan viejo (la pantalla cambió)", ejecutada: false, simulada: false });
        turno.rechazos += 1;
        turno.cortar = true;
        if (!this.config.planificador.turno) this.terminar("stuck", "Decisor: plan viejo (la pantalla cambió y este planificador no puede replanificar)");
        return;
      }
      if (decision && !decision.esParaMi) {
        plan({ veredicto: "omitida", motivo: "no iba dirigida al agente", ejecutada: false, simulada: false });
        return;
      }
    }

    // Compuerta con el contexto completo (foco previsto) y el riesgo del decisor.
    const ctx = this.contextoCompuerta(accion, o, planLinea);
    try {
      this.config.fijarRiesgo?.(decision ? (decision.riesgo === undefined ? undefined : decision.riesgo) : undefined);
    } catch {
      /* noop */
    }
    const d = await this.config.compuerta(accion, ctx);
    registro.compuerta = { ejecutar: d.ejecutar, motivo: d.motivo, requiereConfirmacion: d.requiereConfirmacion };

    if (d.detener || this.parado()) {
      this.confirmadas.push(`${escrita} (skipped: stopped)`);
      plan({ veredicto: "denegar", motivo: d.motivo, ejecutada: false, simulada: false, codigo: "stopped" });
      this.soltarMantenidas();
      this.terminar("stopped", d.motivo ?? this.motivoParada());
      return;
    }
    if (d.pausar || this.entradaActiva()) {
      this.soltarMantenidas();
      this.pendiente = { motivo: "pausa", linea: textoOrden, orden: o, accion, origen, turno: turno.numero, razon: d.motivo, resto: op.resto ?? [] };
      plan({ veredicto: "denegar", motivo: d.motivo ?? PAUSA_ENTRADA, ejecutada: false, simulada: false, codigo: "input_nack" });
      this.terminar("paused", d.motivo ?? PAUSA_ENTRADA);
      return;
    }

    const enEnsayo = ensayo || d.modo === "ensayo";
    let veredicto: VeredictoCompuerta;
    if (enEnsayo) {
      veredicto = d.enVivoSeria ?? (d.requiereConfirmacion ? "confirmar" : d.ejecutar || d.veredicto === "permitir" || /^modo ensayo/i.test(d.motivo ?? "") ? "permitir" : "denegar");
    } else {
      veredicto = d.ejecutar ? "permitir" : d.requiereConfirmacion ? "confirmar" : "denegar";
    }
    const pendienteDe = (razon: string | undefined, de: "compuerta" | "ejecutor"): PendienteSesion => ({
      motivo: "confirmacion",
      linea: textoOrden,
      orden: o,
      accion,
      origen,
      turno: turno.numero,
      razon,
      resto: op.resto ?? [],
      de,
    });

    // En vivo, una confirmación: se pregunta en el momento, o la sesión espera con la línea pendiente.
    // `confirmada` solo es cierta si la persona aceptó ESTA línea (MEDIA-1).
    // Aceptada al reanudar: vale para esta línea mientras la compuerta no la deniegue ahora.
    let confirmada = !enEnsayo && aceptada && veredicto !== "denegar";
    if (!enEnsayo && veredicto === "confirmar" && !confirmada) {
      {
        const r = await this.preguntar(pendienteDe(d.motivo, "compuerta"), () =>
          plan({ veredicto: "confirmar", motivo: d.motivo, ejecutada: false, simulada: false, codigo: "needs_confirmation" }),
        );
        if (r === "espera" || r === "parada") return;
        if (r === "no") {
          this.confirmadas.push(`${escrita} (denied: ${d.motivo ?? "needs confirmation"} (not confirmed))`);
          plan({ veredicto: "denegar", motivo: `${d.motivo ?? "Requiere confirmación"} (no confirmada)`, ejecutada: false, simulada: false });
          turno.rechazos += 1;
          return;
        }
        try {
          this.config.anotarAceptada?.(accion);
        } catch {
          /* noop */
        }
        confirmada = true;
      }
    }

    // Denegada: nada sale al destino.
    if (veredicto === "denegar" || (!enEnsayo && !d.ejecutar && !confirmada)) {
      this.confirmadas.push(`${escrita} (denied: ${d.motivo ?? "denied"})`);
      registro.error = d.motivo;
      plan({ veredicto: "denegar", motivo: d.motivo, ejecutada: false, simulada: enEnsayo, codigo: codigoDeMotivo(d.motivo) ?? undefined });
      turno.rechazos += 1;
      if (d.saltarTurno) turno.rechazada = true;
      if (origen === "reflejo") this.terminar("stuck", d.motivo ?? "Denegada por la compuerta");
      return;
    }

    // Los verbos que atiende la propia sesión.
    if (o?.verbo === "done") {
      turno.hecho = true;
      this.resumen = o.args.text || "done";
    } else if (o?.verbo === "say") {
      this.dicho.push(o.args.text);
    }
    const libreta = this.aplicarLibreta(o);
    if (libreta && "codigo" in libreta) {
      const { codigo, motivo } = libreta;
      this.confirmadas.push(`${escrita} (error: ${codigo})`);
      this.avisos.push(`${escrita} failed: ${motivo}`);
      plan({ veredicto, motivo, ejecutada: false, simulada: enEnsayo, codigo });
      turno.corrio = true;
      return;
    }

    // Ensayo: se planea y se enseña, nada sale.
    if (enEnsayo) {
      const preguntaria = veredicto === "confirmar" ? ", would ask user" : "";
      this.confirmadas.push(libreta ? `${escrita} (ok: ${libreta.acuse})` : `${escrita} (ok, simulated${preguntaria})`);
      marcas.enviada = this.ahora();
      plan({ veredicto, motivo: d.motivo, ejecutada: false, simulada: true, relojes: relojes(marcas) });
      turno.corrio = true;
      return;
    }

    // Ejecutar. El destino puede pedir confirmación él mismo (Mausbot en segundo plano, enlace externo
    // con «pedir»): entonces se pregunta a la persona y, si acepta, la línea sale con `confirmado`.
    let resultado: ResultadoEjecutorSesion;
    for (;;) {
      const opciones: OpcionesEjecutorSesion = {
        ...(confirmada ? { confirmado: true } : {}),
        permitidaPorSesion: true,
        id: `${this.id}:${this.plan.length + 1}:${confirmada ? "c" : "p"}`,
        compuerta: ctx,
        dobleEscActivo: this.parado(),
        entradaUsuarioActiva: this.entradaActiva(),
      };
      if (libreta) {
        resultado = { ok: true }; // ya está aplicada: no hay nada que mandar al destino
      } else if (accion.tipo === "dock" && this.config.funcionesDock) {
        const r = await this.config.funcionesDock(accion.objetivo as AccionDockReflejo);
        resultado = r.ok ? { ok: true } : { ok: false, codigo: "dock_failed", motivo: `El dock no pudo hacer «${accion.objetivo}»` };
      } else if (o && esAnclajeVisual(o)) {
        const r = await this.anclar(o, origen, turno, op.resto ?? []);
        if (!r) return; // la sesión ya quedó esperando, en pausa o parada
        resultado = r;
      } else {
        resultado = await this.ejecutor(accion, opciones); // lanzar es un error de la sesión
      }
      if (resultado.codigo !== "needs_confirmation" || confirmada) break;
      const motivo = resultado.motivo ?? "El destino pide confirmación";
      registro.compuerta = { ejecutar: false, motivo, requiereConfirmacion: true };
      const r = await this.preguntar(pendienteDe(motivo, "ejecutor"), () =>
        plan({ veredicto: "confirmar", motivo, ejecutada: false, simulada: false, codigo: "needs_confirmation" }),
      );
      if (r === "espera" || r === "parada") return;
      if (r === "no") {
        this.confirmadas.push(`${escrita} (denied: ${motivo} (not confirmed))`);
        plan({ veredicto: "denegar", motivo: `${motivo} (no confirmada)`, ejecutada: false, simulada: false });
        turno.rechazos += 1;
        return;
      }
      confirmada = true;
      veredicto = "confirmar";
    }
    marcas.enviada = this.ahora();
    const r = relojes(marcas);
    const tiempos: TiemposAccion = { ...r, ...(resultado.tiempos ?? {}) };
    registro.tiempos = tiempos;
    this.tiemposPorOrden.push(tiempos);

    if (!resultado.ok) {
      turno.corrio = true;
      const codigo = resultado.codigo ?? codigoDeMotivo(resultado.motivo) ?? "bad_command";
      const motivo = resultado.motivo ?? codigo;
      registro.error = motivo.startsWith(`${codigo}:`) ? motivo : `${codigo}: ${motivo}`;
      this.confirmadas.push(`${escrita} (error: ${codigo})`);
      this.avisos.push(`${escrita} failed: ${registro.error}`);
      const pista = pistaRecuperacion(codigo);
      if (pista && this.pistasSeguidas < 2) {
        this.avisos.push(pista);
        this.pistasSeguidas += 1;
      }
      plan({ veredicto, motivo, ejecutada: false, simulada: false, codigo, relojes: r });
      if (origen === "reflejo") this.terminar("stuck", registro.error);
      return;
    }

    // `ok` sin efecto (MEDIA-5): lo que el destino no hizo no se da por hecho. Un `noop` previsto
    // (say, done, una tecla ya mantenida) y una orden repetida por id sí son normales.
    const det = resultado.resultado && typeof resultado.resultado === "object" ? (resultado.resultado as { ejecutado?: unknown; via?: unknown; repetida?: unknown; motivo?: unknown; codigo?: unknown }) : null;
    if (det && det.ejecutado === false && det.via !== "noop" && det.via !== "dry-run" && det.repetida !== true) {
      turno.corrio = true;
      const codigo = typeof det.codigo === "string" ? det.codigo : "not_run";
      const motivo = typeof det.motivo === "string" ? det.motivo : "el destino no la hizo";
      registro.error = `${codigo}: ${motivo}`;
      this.confirmadas.push(`${escrita} (did not run: ${codigo})`);
      this.avisos.push(`${escrita} did not run: ${motivo}`);
      plan({ veredicto, motivo, ejecutada: false, simulada: false, codigo, relojes: r });
      if (origen === "reflejo") this.terminar("stuck", registro.error);
      return;
    }

    turno.corrio = true;
    this.pistasSeguidas = 0;
    registro.ejecutada = true;
    try {
      this.config.anotarEjecutada?.(accion);
    } catch {
      /* noop */
    }
    this.confirmadas.push(libreta ? `${escrita} (ok: ${libreta.acuse})` : `${escrita} (ok)`);
    const entrada = plan({ veredicto, motivo: d.motivo, ejecutada: true, simulada: false, relojes: r });
    if (mutante) {
      turno.muto = true;
      this.esperandoRespuesta.push({ marcas, entrada, tiempos, firma: this.obs.firma });
    }
    if (o?.verbo === "scroll") this.ultimoScroll = { t: this.ahora(), dx: o.args.dx, dy: o.args.dy };
  }

  /**
   * `point "instrucción"` (FFV1222B): encuentra el punto, lo señala y lo pulsa con una línea `click X Y` que pasa
   * por `procesarLinea` (decisor, compuerta, confirmación y ejecutor), como si la hubiera escrito el modelo. En
   * guía solo señala. `null`: la sesión ya quedó esperando, en pausa o parada.
   */
  private async anclar(
    o: Extract<Orden, { verbo: "point" }>,
    origen: "reflejo" | "planificador",
    turno: EstadoTurno,
    resto: Parseado[],
  ): Promise<ResultadoEjecutorSesion | null> {
    const { motores = [], capturar, ajustes: leer = leerAjustesControl } = this.config.anclaje ?? {};
    const texto = o.args.text;
    const parado = () => this.parado();
    const entradaActiva = () => this.entradaActiva();
    // Tu entrada y la parada abortan esta señal (`cortarTurno`): la búsqueda se corta en el acto.
    const corte = (this.abortoTurno ??= new AbortController());
    const ajustes = leer();
    const limites = new TurnoAnclaje(limitesAnclaje(ajustes));
    // Las líneas anteriores del turno pueden haber cambiado la pantalla: se busca y se juzga sobre la de ahora.
    const cambio = async (): Promise<boolean> => {
      const antes = this.obs.firma;
      this.obsSiguiente = null;
      await this.observarTurno();
      this.previsto = this.nuevoPrevisto();
      return this.obs.firma !== antes;
    };
    await cambio();
    const { infos, ancho, alto, recortada } = this.obs;
    const tabla: TablaAnclaje | null = infos ? { entradas: infos.map((info) => ({ info: info as InfoElemento })), recortada: recortada === true, cuadro: { ancho, alto } } : null;
    const captura = motores.length && capturar ? await capturar().catch(() => null) : null;

    let pulsadas = 0;
    const correr = async (orden: Orden): Promise<{ ok: boolean; motivo?: string }> => {
      const accion = accionDeOrden(orden);
      if (esModoGuia(orden)) {
        // Señalar no cambia nada: va directo al destino, que repite la compuerta.
        return this.ejecutor(accion, { permitidaPorSesion: true, compuerta: this.contextoCompuerta(accion, orden, null), dobleEscActivo: parado(), entradaUsuarioActiva: entradaActiva() });
      }
      const desde = this.plan.length;
      await this.procesarLinea({ ...accion, texto }, orden, origen, turno, { resto });
      const linea = this.plan[desde];
      if (linea?.ejecutada) pulsadas += 1;
      return { ok: linea?.ejecutada === true, motivo: linea?.motivo };
    };
    const etiqueta = Array.from(texto).slice(0, MAX_CARACTERES_ETIQUETA).join("");

    const r = await ejecutarAnclajeGesto({
      instruccion: texto,
      tabla,
      captura,
      motores,
      ajustes,
      senal: corte.signal,
      turno: limites,
      ctxEjecucion: {
        get dobleEscActivo() { return parado(); },
        get entradaUsuarioActiva() { return entradaActiva(); },
      },
      soloSenalar: this.config.modo === "guia",
      senalar: ({ x, y }) => correr(crearOrden("point_at", { x, y, label: etiqueta }, `point ${x} ${y} ${entrecomillar(etiqueta)}`, o.indice)),
      pulsar: async ({ x, y }) => {
        // Buscar tarda: si mientras tanto cambió la pantalla, ese punto ya no es de fiar.
        if (await cambio()) return { ok: false, motivo: "target_changed" };
        return correr(crearOrden("click", { x, y, button: "left", count: 1 }, `click ${x} ${y}`, o.indice));
      },
      pantallaCambio: async () => {
        await (this.config.esperarPantalla?.() ?? new Promise<void>((listo) => setTimeout(listo, ESPERA_REACCION_MS))).catch(() => undefined);
        // Sin firma no se puede comparar: no se pulsa otra vez a ciegas.
        return (await cambio()) || this.obs.firma === undefined;
      },
    });

    const interrumpida = r.motivo === "interrumpido" || r.motivo === "cancelado";
    if (!this.final && parado()) {
      this.anotarPlan({ turno: turno.numero, linea: o.raw, origen, veredicto: "denegar", motivo: this.motivoParada(), ejecutada: false, simulada: false, codigo: "stopped" });
      this.terminar("stopped", this.motivoParada());
    } else if (!this.final && interrumpida) {
      this.soltarMantenidas();
      this.anotarPlan({ turno: turno.numero, linea: o.raw, origen, veredicto: "denegar", motivo: PAUSA_ENTRADA, ejecutada: false, simulada: false, codigo: "input_nack" });
      this.terminar("paused", PAUSA_ENTRADA);
    }
    if (this.final === "paused") {
      // Al reanudar se vuelve a buscar: el punto de antes puede no valer. Si ya se pulsó, no se repite.
      this.pendiente = pulsadas ? null : { motivo: "pausa", linea: o.raw, orden: o, accion: accionDeOrden(o), origen, turno: turno.numero, razon: PAUSA_ENTRADA, resto };
    }
    if (this.final) return null;
    if (r.ok) return { ok: true };
    // El motivo es un código del anclaje, o la frase con la que la compuerta o la persona dijeron que no.
    const motivo = r.motivo ?? "not_run";
    return { ok: false, codigo: /^[a-z_]+$/.test(motivo) ? motivo : "not_run", motivo: MOTIVO_ANCLAJE[motivo as keyof typeof MOTIVO_ANCLAJE] ?? motivo };
  }

  private construirResultado(): ResultadoSesion {
    const final = this.final ?? "done";
    // Falta una clave: el aviso dice de quién y dónde se pone, en vez del error genérico.
    const aviso = this.codigo === "missing_key" ? this.motivoDetencion : undefined;
    return {
      estado: this.estado,
      final,
      mensaje: aviso ?? (this.limite ? MENSAJES_LIMITE[this.limite].es : MENSAJES_FINAL[final].es),
      ...(this.limite ? { limite: this.limite } : {}),
      ...(this.codigo ? { codigo: this.codigo } : {}),
      ...(this.resumen !== undefined ? { resumen: this.resumen } : {}),
      turnos: this.turno,
      ordenesEjecutadas: this.ordenesEjecutadas,
      tiemposPorOrden: this.tiemposPorOrden,
      motivoDetencion: this.motivoDetencion,
      error: this.error,
      reflejo: this.reflejoPeticion,
      rechazos: this.rechazos,
      omitidas: this.omitidas,
      prosa: this.prosa,
      plan: this.plan,
      pendiente: this.pendiente,
      confirmadas: [...this.confirmadas],
      avisos: [...this.avisos],
      dicho: [...this.dicho],
      tokens: this.tokens,
      ...(this.modeloFallido ? { modeloFallido: this.modeloFallido } : {}),
    };
  }
}
