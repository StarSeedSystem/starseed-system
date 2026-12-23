/**
 * Estado de la interfaz del control directo (orbe, dock, compañero): una sola sesión visible a la vez,
 * con su caja de petición, su plan, la pastilla de confirmación, Parar, Esc Esc y «tu entrada gana».
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/AppState.swift` (ask, modo, tarea en curso, respuesta), `PopoverView.swift`
 * (caja de petición) y `app/Sources/FreefallClient/UI/BuddyModel.swift` + `ViewState.swift` (estados
 * del compañero con su palabra; anuncios de lector de pantalla como máximo uno por segundo).
 *
 * Sin React: lo usan el orbe, el dock y el compañero por `useSyncExternalStore`. El motor
 * (`crearControlDirecto`) se carga al primer uso; nada pesado al importar. Nunca lanza.
 */

import { EntradaUsuario, ParadaEmergencia, type ModoCompuerta } from "./compuerta";
import type { ControlDirecto, OpcionesControlDirecto } from "./crear-control";
import type { DepsLive, EstadoLive, EventoLive, Live, OidoLive } from "./live";
import { canalRemotoReal, ejecutorSesionDe, publicarTablaDom, type EjecutorControl, type PuertoCanalRemoto, type PuertoMausbot, type PuertosEjecucion } from "./ejecutor";
import { mapeoViewport } from "./mapeo";
import type { RectViewport } from "./objetivo-linea";
import { colorDe } from "@/lib/neurons/color-publico";
import { destinosDeLaCuenta } from "./destinos-cuenta";
import {
  guardarAjustesControl,
  leerAjustesControl,
  modoEfectivo,
  receptoresSinConsentimiento,
  tipoDestinoDe,
  type AjustesControlDirecto,
  type AjustesHistorialControl,
  type ParcheAjustesControl,
} from "./perfil";
import { comprobarPreparacionPedir, type ComprobacionPrevia, type DestinoEjecucion } from "./preparacion-pedir";
import { leerRegistro, registroDeEventos } from "./registro";
import { AlmacenRegistro, type BackendRegistro } from "./registro-almacen";
import type { EstadoFinal, EventoSesion, LineaPlan, ResultadoEjecutorSesion, ResultadoSesion } from "./sesion";
import { esSuperficiePropia, focoDom, raizDeSeccion } from "./tabla-elementos";
import { CapaTinta } from "./tinta";
import type { ArgsDibujo, Orden } from "./gramatica-tipos";
import type { ResultadoTinta } from "./tinta";
import { crearVozControl, decidirVoz, type DepsVozControl, type OrdenVoz, type VozControl } from "./voz";

export type EstadoCompanero =
  | "inactivo"
  | "escuchando"
  | "pensando"
  | "apuntando"
  | "actuando"
  | "esperando"
  | "pausado"
  | "parado"
  | "hecho"
  | "error";

/** La palabra de estado (`LabelPill`), máx. 40 caracteres. */
export const PALABRA_ESTADO: Readonly<Record<EstadoCompanero, string>> = {
  inactivo: "Listo",
  escuchando: "Escuchando",
  pensando: "Pensando",
  apuntando: "Apuntando",
  actuando: "Actuando",
  esperando: "Esperando confirmación",
  pausado: "Pausado: tu entrada gana",
  parado: "Parado",
  hecho: "Hecho",
  error: "Error",
};

export type OrigenControl = "orbe" | "dock" | "programa";

export interface LineaPlanUI extends LineaPlan {
  /** Dónde actuaría (viewport); `null` si la línea no señala un sitio. */
  objetivo: RectViewport | null;
}

/** La conversación hablada, tal como la enseña la caja (FFL1222C). */
export interface VistaLive {
  /** El de la máquina de `live.ts`, más el rato en que se abre el micrófono. */
  estado: EstadoLive | "abriendo";
  /** La última frase entendida. */
  entendida: string | null;
  /** La empresa que está recibiendo la voz AHORA (medido, no lo elegido); `null`: la voz no sale de aquí. */
  empresa: string | null;
  /** Qué más puede salir al pensar, según los ajustes; `null`: nada. */
  salida: string | null;
  /** Por qué no se abrió o por qué se cerró. */
  aviso: string | null;
}

export interface EstadoControlUI {
  /** Ausente hasta que se usa por primera vez. */
  live?: VistaLive;
  abierta: boolean;
  origen: OrigenControl | null;
  estado: EstadoCompanero;
  peticion: string;
  /** Modo de la sesión en curso (o el que tendrá la siguiente). */
  modo: ModoCompuerta;
  /** Esta sesión es el ensayo obligatorio del primer uso. */
  primerEnsayo: boolean;
  /** Tras el primer ensayo: la persona elige guía, segundo plano o conducir. */
  eligiendoModo: boolean;
  /** Antes de usar un modelo externo: «qué sale de este aparato». */
  avisoSalida: boolean;
  /** Sesión corriendo (el bucle no ha devuelto). */
  corriendo: boolean;
  plan: LineaPlanUI[];
  pendiente: { linea: string; razon?: string; objetivo: RectViewport | null } | null;
  /** Lo último que dijo el planificador (`say`) o el resumen de `done`. */
  dicho: string | null;
  final: EstadoFinal | null;
  mensaje: string;
  /** Adónde vuela el compañero. */
  objetivo: RectViewport | null;
  neurona: { nombre: string; color: string };
  /** Texto para lectores de pantalla (máx. uno por segundo). */
  anuncio: string;
  /** Cuenta atrás de la pastilla de confirmación, en segundos. */
  cuentaAtras: number;
  mostrarCompanero: boolean;
  neuronasCuenta: Array<{ id: string; nombre: string; color: string }> | undefined;
  mostrandoSelector: boolean;
  /** Aviso de atajo ocupado (FF-APP-23). */
  avisoAtajo: string | null;
  /** Aviso de actualización disponible (FF-APP-24). */
  avisoActualizacion: string | null;
}

export interface DependenciasControlUI {
  /** Fábrica de la sesión (por defecto, `crearControlDirecto` cargado al usarse). */
  crear?: (opciones: OpcionesControlDirecto) => ControlDirecto | Promise<ControlDirecto>;
  /** Piezas inyectadas en cada sesión (planificador falso, ejecutor, decisor…), por encima de los ajustes. */
  extra?: Partial<OpcionesControlDirecto>;
  leerAjustes?: () => AjustesControlDirecto;
  guardarAjustes?: (p: ParcheAjustesControl) => AjustesControlDirecto;
  /** Resuelve el sitio de una línea (por defecto, `objetivoDeLinea`). */
  objetivo?: (linea: string) => RectViewport | null;
  neurona?: () => { nombre: string; color: string };
  /** Reloj en ms (para Esc Esc y la pausa). */
  reloj?: () => number;
  /** Dónde se guarda el registro cifrado (por defecto, IndexedDB). */
  backendRegistro?: BackendRegistro;
  /** Intervalo mínimo entre anuncios (ms). Freefall: 1,5 s; StarSeed: 1 s. */
  intervaloAnuncioMs?: number;
  /** Oído, voz y corte de voz (por defecto, los de esta neurona). */
  voz?: DepsVozControl;
  /** Piezas de la conversación hablada, por encima de las de esta neurona. */
  live?: Partial<Pick<DepsLive, "voz" | "juicio" | "planificador" | "externo">>;
}

/** Lo que decide `preparar` para una sesión. `privado`: solo se comparte una sección del OS. */
interface Preparada {
  modo: ModoCompuerta;
  primerEnsayo: boolean;
  privado: boolean;
}

/** Una conversación encendida. `esc` cuenta los Escape también mientras aún se abre. */
interface ConversacionLive {
  live: Live | null;
  control: ControlDirecto | null;
  esc: ParadaEmergencia;
}

/** Por qué no se pudo abrir el oído, con lo que la persona puede hacer. */
function porQueNoOye(e: unknown): string {
  const { name, message } = e instanceof Error || e instanceof DOMException ? e : { name: "", message: "" };
  if (name === "NotAllowedError" || name === "SecurityError") return "No has dado permiso para usar el micrófono. Permítelo en los ajustes de esta página, en el navegador o en el sistema, y vuelve a pulsar.";
  if (name === "NotFoundError") return "No encuentro ningún micrófono en este aparato. Conecta uno y vuelve a pulsar.";
  return name === "SinOido" ? message : "No he podido abrir el micrófono de este aparato. Mira si lo está usando otro programa.";
}

const ESTADO_DE_FINAL: Readonly<Record<EstadoFinal, EstadoCompanero>> = {
  done: "hecho",
  unverified: "hecho", // terminó, pero sin comprobar en pantalla: el mensaje lo dice
  asked: "hecho",
  stuck: "parado",
  stopped: "parado",
  budget: "parado",
  paused: "pausado",
  needs_confirmation: "esperando",
  error: "error",
};

const AVISO_QUIETO = "En pausa: sigues tú. Continúo cuando dejes el ratón 1,5 s";

/** La entrada de la persona cuenta mientras corre y en pausa (ahí reinicia la espera). */
export function admiteEntrada(s: Pick<EstadoControlUI, "corriendo" | "final" | "live">): boolean {
  return s.corriendo || s.final === "paused" || s.live?.estado === "actuando";
}

function relojPorDefecto(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

/** Clave del id de esta neurona (`device-registry.ts`); se lee sin cargar el registro entero. */
const CLAVE_ID_NEURONA = "starseed.device.id";

/** Esta neurona con su color público (el mismo que ven las demás en el control remoto). */
function neuronaPorDefecto(): { nombre: string; color: string } {
  let id = "";
  try {
    if (typeof window !== "undefined") id = window.localStorage?.getItem(CLAVE_ID_NEURONA) ?? "";
  } catch {
    id = "";
  }
  return { nombre: "esta neurona", color: id ? colorDe(id) : "#007fff" };
}

type Oyente = () => void;

export class ControladorControlUI {
  private estado: EstadoControlUI;
  private oyentes = new Set<Oyente>();
  private control: ControlDirecto | null = null;
  private deps: DependenciasControlUI;
  private ultimoAnuncio = -Infinity;
  private anuncioPendiente: string | null = null;
  private temporizadorAnuncio: ReturnType<typeof setTimeout> | null = null;
  private resolverObjetivo: ((linea: string) => RectViewport | null) | null = null;
  /** Número de la sesión actual: los resultados de una sesión vieja no pisan la nueva. */
  private generacion = 0;
  /** Última entrada de la persona aún sin reanudación automática, y la espera en marcha. */
  private entradaEn: number | null = null;
  private temporizadorQuieto: ReturnType<typeof setTimeout> | null = null;
  /** Motivo por el que no se pudo guardar el registro (`null`: guardado o nada que guardar). */
  private guardado: Promise<string | null> = Promise.resolve(null);
  private voz: VozControl;
  private conversacion: ConversacionLive | null = null;
  /** Registro local de las sesiones del orbe y del dock: nunca se envía; al cerrar se guarda cifrado. */
  readonly registro = registroDeEventos({ tokens: () => this.control?.resultado?.tokens ?? NaN });

  constructor(deps: DependenciasControlUI = {}) {
    this.deps = deps;
    this.voz = crearVozControl(deps.voz);
    const a = this.ajustes();
    this.estado = {
      abierta: false,
      origen: null,
      estado: "inactivo",
      peticion: "",
      modo: modoEfectivo(a),
      primerEnsayo: a.primerUso === "pendiente",
      eligiendoModo: a.primerUso === "ensayado",
      avisoSalida: false,
      corriendo: false,
      plan: [],
      pendiente: null,
      dicho: null,
      final: null,
      mensaje: "",
      objetivo: null,
      neurona: (deps.neurona ?? neuronaPorDefecto)(),
      anuncio: "",
      cuentaAtras: a.cuentaAtras,
      mostrarCompanero: a.companero.mostrar,
      neuronasCuenta: undefined,
      mostrandoSelector: false,
      avisoAtajo: null,
      avisoActualizacion: null,
    };
  }

  // ── Almacén externo ─────────────────────────────────────────────────────────

  subscribe = (fn: Oyente): (() => void) => {
    this.oyentes.add(fn);
    return () => {
      this.oyentes.delete(fn);
    };
  };

  getSnapshot = (): EstadoControlUI => this.estado;

  private poner(parche: Partial<EstadoControlUI>): void {
    this.estado = { ...this.estado, ...parche };
    if (!this.viva()) this.voz.dejarDeEscuchar();
    for (const fn of [...this.oyentes]) {
      try {
        fn();
      } catch {
        /* un oyente roto no para a los demás */
      }
    }
  }

  /** La sesión corre, está en pausa o espera la pastilla. */
  private viva(): boolean {
    return admiteEntrada(this.estado) || this.estado.pendiente !== null;
  }

  private ajustes(): AjustesControlDirecto {
    try {
      return (this.deps.leerAjustes ?? leerAjustesControl)();
    } catch {
      return leerAjustesControl();
    }
  }

  private ahora(): number {
    return (this.deps.reloj ?? relojPorDefecto)();
  }

  /** Anuncio para lectores de pantalla, como mucho uno por intervalo; el último gana. */
  private anunciar(texto: string): void {
    const t = this.ahora();
    const intervalo = this.deps.intervaloAnuncioMs ?? 1000;
    if (t - this.ultimoAnuncio >= intervalo) {
      this.ultimoAnuncio = t;
      this.anuncioPendiente = null;
      this.poner({ anuncio: texto });
      return;
    }
    this.anuncioPendiente = texto;
    if (this.temporizadorAnuncio) return;
    this.temporizadorAnuncio = setTimeout(() => {
      this.temporizadorAnuncio = null;
      const p = this.anuncioPendiente;
      this.anuncioPendiente = null;
      if (p) {
        this.ultimoAnuncio = this.ahora();
        this.poner({ anuncio: p });
      }
    }, Math.max(0, intervalo - (t - this.ultimoAnuncio)));
  }

  // ── Abrir y cerrar ──────────────────────────────────────────────────────────

  /** Abre la caja (orbe o dock). Siempre la misma sesión visible. */
  abrir(origen: OrigenControl = "orbe"): void {
    const a = this.ajustes();
    const enCurso = this.estado.corriendo || this.estado.pendiente !== null;
    this.poner({
      abierta: true,
      origen,
      modo: enCurso ? this.estado.modo : modoEfectivo(a),
      primerEnsayo: enCurso ? this.estado.primerEnsayo : a.primerUso === "pendiente",
      eligiendoModo: enCurso ? this.estado.eligiendoModo : a.primerUso === "ensayado",
      cuentaAtras: a.cuentaAtras,
      mostrarCompanero: a.companero.mostrar,
      estado: enCurso ? this.estado.estado : this.estado.estado === "inactivo" ? "escuchando" : this.estado.estado,
    });

    // Carga los destinos de la cuenta en segundo plano y actualiza neuronasCuenta cuando estén listos
    void (async () => {
      try {
        const destinos = await destinosDeLaCuenta();
        const neuronasCuenta = destinos.map((d) => ({ id: d.id, nombre: d.nombre, color: d.color }));
        this.poner({ neuronasCuenta });
      } catch {
        // Silencioso: si falla, la lista queda vacía y el UI lo maneja
      }
    })();
  }

  /** Cierra la caja. Si algo corre, lo para antes (nada sigue actuando sin estar a la vista). */
  cerrar(): void {
    this.olvidarEspera();
    this.apagarLive();
    if (this.viva()) this.detener("Cerrada la caja del control directo");
    this.poner({ abierta: false, origen: null, objetivo: null, estado: "inactivo", avisoSalida: false });
  }

  /** Cambia el modo de la siguiente petición (sin tocar el guardado). */
  cambiarModo(modo: ModoCompuerta): void {
    if (this.estado.corriendo) return;
    // La conversación actúa con el modo con que se encendió: nunca se enseña otro.
    this.apagarLive("Has cambiado el modo. Vuelve a pulsar para seguir hablando.");
    const a = this.ajustes();
    this.poner({ modo: modoEfectivo(a, { pedido: modo }) });
  }

  /** «Ver dónde»: el compañero vuela al sitio de una línea (sin actuar). */
  senalar(objetivo: RectViewport | null): void {
    if (objetivo) this.poner({ objetivo: { ...objetivo } });
  }

  /** Tras el primer ensayo: la persona elige el modo y queda guardado. */
  elegirModo(modo: Exclude<ModoCompuerta, "ensayo">): void {
    const guardar = this.deps.guardarAjustes ?? guardarAjustesControl;
    const a = guardar({ modo, primerUso: "elegido" });
    this.poner({ eligiendoModo: false, primerEnsayo: false, modo: modoEfectivo(a, { pedido: modo }) });
  }

  /** La persona aceptó «qué sale de este aparato». */
  aceptarSalida(): void {
    const a = this.ajustes();
    const guardar = this.deps.guardarAjustes ?? guardarAjustesControl;
    const ids = receptoresSinConsentimiento(a).map((r) => r.id);
    guardar({ consentimiento: { receptores: [...new Set([...a.consentimiento.receptores, ...ids])], aceptadoEn: new Date().toISOString() } });
    this.poner({ avisoSalida: false });
  }

  rechazarSalida(): void {
    this.poner({ avisoSalida: false, estado: "parado", mensaje: "No se envió nada: el aviso de salida no se aceptó." });
  }

  // ── Pedir ───────────────────────────────────────────────────────────────────

  private async cargarMotor(): Promise<{
    crear: (o: OpcionesControlDirecto) => ControlDirecto | Promise<ControlDirecto>;
    opcionesPorAjustes: (a: AjustesControlDirecto) => Promise<Partial<OpcionesControlDirecto>>;
  }> {
    if (!this.resolverObjetivo) {
      if (this.deps.objetivo) this.resolverObjetivo = this.deps.objetivo;
      else {
        const m = await import("./objetivo-linea");
        this.resolverObjetivo = (l) => m.objetivoDeLinea(l);
      }
    }
    const crear = this.deps.crear ?? (await import("./crear-control")).crearControlDirecto;
    return { crear, opcionesPorAjustes: opcionesDeAjustes };
  }

  private objetivoDe(linea: string): RectViewport | null {
    try {
      return this.resolverObjetivo ? this.resolverObjetivo(linea) : null;
    } catch {
      return null;
    }
  }

  /** Lo que se mira antes de empezar, escrito o hablado. `null`: no se empieza, y la caja dice por qué. */
  private async preparar(a: AjustesControlDirecto, peticion: string, porVoz: boolean): Promise<Preparada | null> {
    if (receptoresSinConsentimiento(a).length > 0) {
      this.poner({ abierta: true, avisoSalida: true, peticion });
      return null;
    }
    // Compartir solo una sección (dentro del OS). Sin ella delante no se empieza: nunca se abre a toda la pantalla.
    const privado = a.privacidad.compartir === "seccion" && (this.deps.extra?.destino ?? "os") === "os";
    const seccion = a.privacidad.seccion;
    if (privado && !raizDeSeccion(seccion)) {
      const mensaje = seccion
        ? `Solo compartes la sección «${seccion}» y no está en esta página. Ábrela, o cambia lo que compartes en Ajustes.`
        : "Has elegido compartir solo una sección, pero falta decir cuál. Elígela en Ajustes.";
      this.poner({ abierta: true, peticion, estado: "error", mensaje });
      this.anunciar(mensaje);
      return null;
    }
    const primerEnsayo = a.primerUso === "pendiente";
    const modo = primerEnsayo ? "ensayo" : modoEfectivo(a, { pedido: this.estado.modo });
    const destino = (this.deps.extra?.destino ?? "os") as DestinoEjecucion;
    const comprobacion = await comprobarPreparacionPedir({ modo, destino, porVoz });
    if (!comprobacion.ok) {
      const mensaje = comprobacion.mensaje ?? "No se pudo empezar la petición.";
      this.poner({ abierta: true, peticion, estado: "error", mensaje });
      this.anunciar(mensaje);
      return null;
    }
    return { modo, primerEnsayo, privado };
  }

  /** Las opciones de una sesión, escrita o hablada: mismos límites, compuerta, sección compartida e historial. */
  private opcionesSesion(
    a: AjustesControlDirecto,
    base: Partial<OpcionesControlDirecto>,
    { modo, privado }: Preparada,
    propio: () => ControlDirecto | null,
    vigente: () => boolean,
    alEvento: (e: EventoSesion) => void,
  ): OpcionesControlDirecto {
    const inyectado = this.deps.extra ?? {};
    const extra = privado ? { ...inyectado, ...soloSeccion(a.privacidad.seccion, inyectado, propio) } : inyectado;
    return {
      ...base,
      ...extra,
      modo,
      reloj: this.deps.reloj ?? extra.reloj,
      alEvento: (e) => {
        if (vigente()) alEvento(e);
        if (a.historial.guardar) {
          this.registro.alEvento(e);
          if (e.tipo === "final") this.guardarSesion(a.historial);
        }
        try {
          extra.alEvento?.(e);
        } catch {
          /* noop */
        }
      },
      puertos: puertosConCompanero(extra.puertos, modo, (acc) => {
        if (!vigente()) return;
        this.poner({ objetivo: { ...acc.rect }, estado: "apuntando" });
        this.anunciar(`Apuntando a ${acc.etiqueta}`);
      }),
    };
  }

  /**
   * Empieza una tarea (escrita o dictada). En el primer uso, siempre en ensayo. Con `porVoz` (o sin
   * «pulsar para hablar») el oído local sigue atento a «para», «sí» y «no» mientras la sesión viva.
   */
  async pedir(texto: string, opciones?: { neuronaDestino?: string; porVoz?: boolean }): Promise<ResultadoSesion | null> {
    const peticion = (texto ?? "").trim();
    const neuronaDestino = opciones?.neuronaDestino;
    if (!peticion || this.estado.corriendo) return null;
    this.apagarLive("He cerrado la conversación para hacer lo que has pedido en la caja.");
    await this.voz.callar();
    const a = this.ajustes();
    const lista = await this.preparar(a, peticion, opciones?.porVoz ?? !a.voz.pulsarParaHablar);
    if (!lista) return null;
    const { modo, primerEnsayo } = lista;
    const gen = ++this.generacion;
    this.olvidarEspera();
    this.poner({
      abierta: true,
      peticion,
      modo,
      primerEnsayo,
      eligiendoModo: false,
      corriendo: true,
      plan: [],
      pendiente: null,
      dicho: null,
      final: null,
      mensaje: "",
      estado: "pensando",
      objetivo: null,
      cuentaAtras: a.cuentaAtras,
      mostrarCompanero: a.companero.mostrar,
    });
    if (opciones?.porVoz ?? !a.voz.pulsarParaHablar) {
      this.voz.escuchar((t) => void this.procesarTranscripcion(t), a.voz.idioma === "auto" ? undefined : a.voz.idioma);
    } else this.voz.dejarDeEscuchar();
    this.guardado = Promise.resolve(null);
    this.anunciar(primerEnsayo ? "Primer uso: ensayo. Te enseño dónde actuaría sin tocar nada." : `Pensando: ${peticion}`);
    let resultado: ResultadoSesion | null = null;
    try {
      const motor = await this.cargarMotor();
      const base = await motor.opcionesPorAjustes(a);
      let propio: ControlDirecto | null = null;
      const vigente = (): boolean => gen === this.generacion;
      const opciones = { ...this.opcionesSesion(a, base, lista, () => propio, vigente, (e) => this.alEvento(e)), neuronaDestino };
      this.control = propio = await motor.crear(opciones);
      resultado = await this.control.ejecutar(peticion);
      if (gen === this.generacion) this.aplicarResultado(resultado);
    } catch (e) {
      if (gen === this.generacion) {
        const motivo = e instanceof Error ? e.message : String(e);
        this.poner({ corriendo: false, estado: "error", mensaje: `No se pudo empezar: ${motivo}` });
        this.anunciar("Error al empezar el control directo");
      }
    }
    return resultado;
  }

  /** Cifra en esta neurona la sesión recién cerrada. Solo esa: lo que la persona borró no reaparece. */
  private guardarSesion(historial: AjustesHistorialControl): void {
    const sesion = leerRegistro(this.registro.lineas[this.registro.lineas.length - 1] ?? "")[0]?.sesion;
    const lineas = this.registro.lineas.filter((l) => leerRegistro(l)[0]?.sesion === sesion);
    const almacen = new AlmacenRegistro({ historial, backend: this.deps.backendRegistro });
    this.guardado = this.guardado.then(async () => {
      const r = await almacen.guardar(lineas);
      return r.ok ? null : r.motivo;
    });
  }

  private alEvento(e: EventoSesion): void {
    switch (e.tipo) {
      case "turno":
        this.poner({ estado: "pensando" });
        return;
      case "linea": {
        const l: LineaPlanUI = { ...e.linea, objetivo: this.objetivoDe(e.linea.linea) };
        const plan = [...this.estado.plan.filter((x) => x.indice !== l.indice), l].sort((x, y) => x.indice - y.indice);
        const parche: Partial<EstadoControlUI> = { plan };
        if (l.objetivo && (l.simulada || l.ejecutada)) parche.objetivo = l.objetivo;
        if (l.ejecutada) parche.estado = "actuando";
        else if (l.simulada && l.objetivo) parche.estado = "apuntando";
        this.poner(parche);
        this.anunciar(`${l.simulada ? "Ensayo" : l.ejecutada ? "Hecho" : "Línea"}: ${l.linea}`);
        // Hablar respuestas: si la línea es un `say`, reproducir el texto con la voz configurada
        const lineaTexto = e.linea.linea.trim();
        if (lineaTexto.startsWith("say ")) {
          const texto = lineaTexto.slice(4).trim().replace(/^"|"$/g, "");
          if (texto) {
            void this.voz.hablar(texto, this.ajustes().voz);
          }
        }
        return;
      }
      case "confirmacion": {
        const objetivo = this.objetivoDe(e.pendiente.linea);
        this.poner({ estado: "esperando", pendiente: { linea: e.pendiente.linea, razon: e.pendiente.razon, objetivo }, objetivo: objetivo ?? this.estado.objetivo });
        this.anunciar(`Necesito tu confirmación: ${e.pendiente.linea}`);
        return;
      }
      case "final":
        return;
    }
  }

  private aplicarResultado(r: ResultadoSesion): void {
    const plan: LineaPlanUI[] = r.plan.map((l) => {
      const previa = this.estado.plan.find((x) => x.indice === l.indice && x.linea === l.linea);
      return { ...l, objetivo: previa?.objetivo ?? this.objetivoDe(l.linea) };
    });
    const pendiente = r.pendiente ? { linea: r.pendiente.linea, razon: r.pendiente.razon, objetivo: this.objetivoDe(r.pendiente.linea) } : null;
    const ultimoSay = r.dicho.length ? r.dicho[r.dicho.length - 1] : null;
    const resumen = r.resumen && r.resumen !== "done" ? r.resumen : null;
    const dicho = ultimoSay ?? resumen ?? null;
    const estado = ESTADO_DE_FINAL[r.final] ?? "hecho";
    const parche: Partial<EstadoControlUI> = {
      corriendo: false,
      plan,
      pendiente,
      dicho,
      final: r.final,
      mensaje: r.mensaje,
      estado,
      objetivo: pendiente?.objetivo ?? this.estado.objetivo,
    };
    // Primer uso: tras el ensayo (terminado de verdad, no en pausa) la persona elige el modo.
    if (this.estado.primerEnsayo && r.final !== "paused" && r.final !== "needs_confirmation") {
      const guardar = this.deps.guardarAjustes ?? guardarAjustesControl;
      guardar({ primerUso: "ensayado" });
      parche.eligiendoModo = true;
    }
    // Pausa por entrada de la persona: se sigue sola al quedarse quieta.
    let mensaje = r.mensaje;
    if (r.final === "paused" && this.entradaEn !== null) {
      mensaje = parche.mensaje = AVISO_QUIETO;
      this.esperarQuieto();
    } else this.olvidarEspera();
    this.poner(parche);
    this.anunciar(`${PALABRA_ESTADO[estado]}. ${mensaje}`);
    // Hablar respuesta final: si hay un resumen distinto del último say, reproducirlo
    if (resumen && resumen !== ultimoSay) {
      void this.voz.hablar(resumen, this.ajustes().voz);
    }
    const gen = this.generacion;
    void this.guardado.then((motivo) => {
      if (motivo && gen === this.generacion) this.poner({ mensaje: `${mensaje} ${motivo}`.trim() });
    });
  }

  // ── Hablar y mirar (FFL1222C) ───────────────────────────────────────────────

  private ponerLive(parche: Partial<VistaLive>): void {
    const antes = this.estado.live ?? { estado: "cerrado", entendida: null, empresa: null, salida: null, aviso: null };
    this.poner({ live: { ...antes, ...parche } });
  }

  /**
   * Enciende la conversación hablada; llámalo solo con el gesto de la persona. `true` con el micrófono abierto
   * de verdad. Lo que haga va por las herramientas de Live: la misma sesión y la misma compuerta que lo escrito.
   */
  async encenderLive(oido: OidoLive): Promise<boolean> {
    if (this.conversacion || this.viva()) return false;
    const yo: ConversacionLive = { live: null, control: null, esc: new ParadaEmergencia() };
    this.conversacion = yo;
    const sigue = (): boolean => this.conversacion === yo;
    this.ponerLive({ estado: "abriendo", entendida: null, empresa: null, salida: null, aviso: null });
    try {
      const a = this.ajustes();
      const lista = await this.preparar(a, "", true);
      if (!sigue()) return false;
      if (!lista) {
        this.apagarLive(this.estado.avisoSalida ? "Mira antes qué saldría de este aparato. Después, vuelve a pulsar." : null);
        return false;
      }
      let fallo: unknown = null;
      const live = await this.montarLive(yo, a, lista, { abrir: (x) => oido.abrir(x).catch((e: unknown) => ((fallo = e), null)) });
      if (!sigue()) return false;
      this.poner({ plan: [], pendiente: null, dicho: null, final: null, mensaje: "", modo: lista.modo, primerEnsayo: lista.primerEnsayo });
      yo.live = live;
      if (await live.iniciar()) return sigue();
      if (sigue()) this.apagarLive(porQueNoOye(fallo));
    } catch {
      if (sigue()) this.apagarLive("No he podido encender la conversación. Mira la conexión y vuelve a pulsar.");
    }
    return false;
  }

  /** Arma Live con las piezas de esta neurona. Todo se carga aquí, al pulsar: nada pesa en el arranque. */
  private async montarLive(yo: ConversacionLive, a: AjustesControlDirecto, lista: Preparada, oido: OidoLive): Promise<Live> {
    const [motor, { crearLive, vozDeSiempre }, { crearHerramientasLive }, { crearDecisor }, { crearPlanificador }, { NADA_SALE, queSeEnvia }] = await Promise.all([
      this.cargarMotor(), import("./live"), import("./live-herramientas"), import("./decisor"), import("./planificador"), import("./privacidad"),
    ]);
    const base = await motor.opcionesPorAjustes(a);
    const sigue = (): boolean => this.conversacion === yo;
    const leer = (): AjustesControlDirecto => this.ajustes();
    const contarSalida = (ahora: AjustesControlDirecto): void => {
      const { frase } = queSeEnvia(ahora, [{ rol: "decisor" }, { rol: "planificador" }]);
      this.ponerLive({ salida: frase === NADA_SALE ? null : frase });
    };
    const { externo, ...piezas } = this.deps.live ?? {};
    const herramientas = crearHerramientasLive({
      control: this.opcionesSesion(a, base, lista, () => yo.control, sigue, (e) => this.alEventoSesionLive(e)),
      ajustes: leer,
      mostrar: (dicho) => { if (sigue()) this.poner({ dicho }); },
    });
    yo.control = herramientas.control;
    const live = crearLive({
      oido,
      voz: vozDeSiempre(() => leer().voz),
      juicio: crearDecisor(base.opcionesDecisor),
      planificador: {
        // Los ajustes se releen en cada turno: retirar un permiso a media conversación vale desde el siguiente.
        turno: async function* (...args) {
          const ahora = leer();
          contarSalida(ahora);
          if (receptoresSinConsentimiento(ahora).length > 0) return;
          yield* crearPlanificador((await motor.opcionesPorAjustes(ahora)).opcionesPlanificador).turno(...args);
        },
      },
      ...piezas,
      herramientas,
      ajustes: leer,
      externo: externo && {
        receptor: externo.receptor,
        nombre: externo.nombre,
        abrir: async (x) => {
          const s = await externo.abrir(x);
          return { audio: (m, f) => { if (sigue()) this.vozVaA(externo.nombre); s.audio(m, f); }, callar: () => s.callar(), soltar: () => s.soltar() };
        },
      },
      avisar: (e) => {
        if (this.conversacion && !sigue()) return; // de una conversación anterior
        if (live.motor === "local") this.vozVaA(null);
        this.alEventoLive(e);
      },
    });
    if (sigue()) contarSalida(a);
    return live;
  }

  private vozVaA(empresa: string | null): void {
    if ((this.estado.live?.empresa ?? null) !== empresa) this.ponerLive({ empresa });
  }

  private alEventoLive(e: EventoLive): void {
    if (e.tipo === "aviso") return this.ponerLive({ aviso: e.texto });
    if (e.tipo === "texto") {
      if (e.quien === "astraura") this.poner({ dicho: e.texto });
      else if (e.final) this.ponerLive({ entendida: e.texto, aviso: null });
    }
    if (e.tipo !== "estado") return;
    if (e.estado === "cerrado") return void this.apagarLive(); // se cerró sola, por silencio
    this.ponerLive({ estado: e.estado });
    if (e.estado === "actuando") this.poner({ pendiente: null }); // contestó «sí» de viva voz
    // El compañero no tiene «hablando»: mientras Astraura habla, el micrófono sigue escuchando.
    if (!this.estado.pendiente) this.poner({ estado: e.estado === "pensando" || e.estado === "actuando" ? e.estado : "escuchando" });
  }

  /** Lo que pasa en la sesión que mueve Live: sus pasos y su pastilla, en la caja de siempre. */
  private alEventoSesionLive(e: EventoSesion): void {
    if (e.tipo === "turno") {
      if (e.turno === 1) this.poner({ plan: [] });
    } else if (e.tipo !== "final") this.alEvento(e);
    else if (e.final !== "needs_confirmation") this.poner({ pendiente: null, mensaje: e.final === "done" ? "" : e.mensaje });
  }

  /** Para lo que haga, suelta el micrófono y cierra la conversación. `false`: no había ninguna. */
  apagarLive(aviso: string | null = null): boolean {
    const yo = this.conversacion;
    if (!yo) return false;
    this.conversacion = null;
    yo.live?.cerrar();
    this.ponerLive({ estado: "cerrado", empresa: null, aviso });
    if (yo.live) this.poner({ pendiente: null, corriendo: false, objetivo: null, estado: "inactivo" });
    return true;
  }

  // ── Confirmar, parar, pausar ────────────────────────────────────────────────

  /** Pastilla de confirmación: Aceptar (`true`) o No (`false`). */
  async confirmar(aceptada: boolean): Promise<ResultadoSesion | null> {
    const hablada = this.conversacion?.control;
    if (hablada) {
      if (!this.estado.pendiente) return null;
      this.poner({ corriendo: true, pendiente: null, estado: aceptada ? "actuando" : "pensando" });
      this.anunciar(aceptada ? "Aceptado" : "No: no se hace");
      const r = await hablada.confirmar(aceptada).catch(() => null);
      if (this.conversacion?.control === hablada) this.poner({ corriendo: false, ...(this.estado.pendiente ? {} : { estado: "escuchando" as const }) });
      return r;
    }
    const c = this.control;
    if (!c || !this.estado.pendiente || this.estado.corriendo) return null;
    const gen = this.generacion;
    this.poner({ corriendo: true, pendiente: null, estado: aceptada ? "actuando" : "pensando" });
    this.anunciar(aceptada ? "Aceptado" : "No: no se hace");
    try {
      const r = await c.confirmar(aceptada);
      if (gen === this.generacion) this.aplicarResultado(r);
      return r;
    } catch (e) {
      if (gen === this.generacion) this.poner({ corriendo: false, estado: "error", mensaje: e instanceof Error ? e.message : String(e) });
      return null;
    }
  }

  /** Reanudar tras «tu entrada gana». */
  async reanudar(): Promise<ResultadoSesion | null> {
    const c = this.control;
    if (!c || this.estado.final !== "paused" || this.estado.corriendo) return null;
    const gen = this.generacion;
    this.poner({ corriendo: true, pendiente: null, estado: "pensando" });
    this.anunciar("Reanudando");
    try {
      const r = await c.reanudar();
      if (gen === this.generacion) this.aplicarResultado(r);
      return r;
    } catch (e) {
      if (gen === this.generacion) this.poner({ corriendo: false, estado: "error", mensaje: e instanceof Error ? e.message : String(e) });
      return null;
    }
  }

  private olvidarEspera(): void {
    if (this.temporizadorQuieto) clearTimeout(this.temporizadorQuieto);
    this.temporizadorQuieto = null;
    this.entradaEn = null;
  }

  /** (Re)programa la comprobación para cuando se cumplan 1,5 s desde la última entrada. */
  private esperarQuieto(): void {
    if (this.temporizadorQuieto) clearTimeout(this.temporizadorQuieto);
    const falta = EntradaUsuario.QUIETO_MS - (this.ahora() - (this.entradaEn ?? 0));
    this.temporizadorQuieto = setTimeout(() => {
      this.temporizadorQuieto = null;
      const { abierta, corriendo, final } = this.estado;
      if (this.entradaEn === null || !abierta || corriendo || final !== "paused" || this.control?.parada?.activa) return;
      if (this.ahora() - this.entradaEn < EntradaUsuario.QUIETO_MS) return this.esperarQuieto();
      this.entradaEn = null; // una sola vez por pausa
      void this.reanudar();
    }, Math.max(0, falta));
  }

  /** Botón Parar: la línea en curso termina y no sale ninguna más. */
  detener(motivo = "Parada pedida por la persona"): void {
    if (this.apagarLive("He parado y he cerrado la conversación. El micrófono está apagado.")) return;
    const c = this.control;
    this.olvidarEspera();
    void this.voz.callar();
    if (c) c.detener(motivo);
    if (!this.estado.corriendo) {
      // Sin bucle en marcha (pendiente o en pausa): la sesión queda parada aquí mismo.
      this.generacion += 1;
      this.poner({ estado: "parado", pendiente: null, final: c ? "stopped" : this.estado.final, mensaje: motivo });
    } else {
      this.poner({ estado: "parado" });
    }
    this.anunciar("Parado");
  }

  /** Lo que oye el micrófono con la sesión viva: «para» la detiene; «sí» y «no» contestan la pastilla. */
  procesarTranscripcion(texto: string): OrdenVoz | null {
    const orden = decidirVoz(texto, { activa: this.viva(), pendiente: this.estado.pendiente !== null, enEco: this.voz.enEco() });
    if (orden === "parar") this.detener("Parada por voz");
    else if (orden) void this.confirmar(orden === "si");
    return orden;
  }

  /** Un Esc de la persona; dos en menos de un segundo paran. Siempre activo, en cualquier modo. */
  registrarEsc(ahoraMs?: number): boolean {
    if (this.conversacion) {
      if (!this.conversacion.esc.registrarEsc(ahoraMs ?? this.ahora())) return false;
      return this.apagarLive("He parado con Esc dos veces. El micrófono está apagado.");
    }
    const c = this.control;
    if (!c) return false;
    const t = ahoraMs ?? this.ahora();
    const paro = c.registrarEsc(t);
    if (!paro && this.temporizadorQuieto) {
      // Un Esc suelto también es entrada: reinicia la espera.
      this.entradaEn = t;
      this.esperarQuieto();
    }
    if (paro) {
      this.olvidarEspera();
      void this.voz.callar();
      if (!this.estado.corriendo) {
        this.generacion += 1;
        this.poner({ estado: "parado", pendiente: null, final: "stopped", mensaje: "Parado con Esc dos veces." });
      } else {
        this.poner({ estado: "parado" });
      }
      this.anunciar("Parado con Esc dos veces");
    }
    return paro;
  }

  /** Tecla o ratón de la persona (no del agente): pausa la sesión hasta 1,5 s quieta. */
  registrarEntradaUsuario(ahoraMs?: number): void {
    const hablada = this.conversacion?.control;
    if (hablada?.enCurso) hablada.registrarEntradaUsuario(ahoraMs ?? this.ahora());
    if (this.conversacion) return;
    const c = this.control;
    if (!c || !admiteEntrada(this.estado)) return;
    const t = ahoraMs ?? this.ahora();
    this.entradaEn = t;
    c.registrarEntradaUsuario(t);
    if (!this.estado.corriendo) this.esperarQuieto();
  }

  /** Para pruebas y desmontaje. */
  destruir(): void {
    this.apagarLive();
    this.olvidarEspera();
    this.voz.dejarDeEscuchar();
    void this.voz.callar();
    if (this.temporizadorAnuncio) clearTimeout(this.temporizadorAnuncio);
    this.temporizadorAnuncio = null;
    this.oyentes.clear();
  }

  /** Para pruebas: establecer avisos de atajo ocupado o actualización. */
  establecerAvisos(atajo: string | null, actualizacion: string | null): void {
    this.poner({ avisoAtajo: atajo, avisoActualizacion: actualizacion });
  }

  /** Para pruebas: limpiar avisos. */
  limpiarAvisos(): void {
    this.poner({ avisoAtajo: null, avisoActualizacion: null });
  }
}

/**
 * Opciones de la sesión según los ajustes: límites, confirmaciones por destino, umbral del decisor,
 * cadena del planificador y motores del decisor que deja la política de cada capa.
 */
export async function opcionesDeAjustes(a: AjustesControlDirecto, destino: OpcionesControlDirecto["destino"] = "os"): Promise<Partial<OpcionesControlDirecto>> {
  const { URL_BASE_POR_DEFECTO, fuentesPlanPermitidas, leerUrlsBase, motoresDecisorPermitidos, raizServidor, tipoDestinoDe } = await import("./perfil");
  const [{ CADENA_PLAN_POR_DEFECTO, urlBaseValida }, dec, { transporteVigilado }] = await Promise.all([import("./planificador"), import("./decisor"), import("./privacidad")]);
  const soloLocal = a.privacidad.soloLocal;
  const fuentes = new Set(fuentesPlanPermitidas(a.capas.planificador));
  // Direcciones de los servidores locales de ESTA neurona (FPV1221H).
  const urls = leerUrlsBase(urlBaseValida);
  // Salida de datos (FPR1221B): todo fetch de la sesión pasa por la lista de destinos. Un servidor de fuera solo
  // vale para el planificador, y si su capa admite externos: el decisor no los tiene, y `queSeEnvia` así lo dice.
  const salir: typeof fetch = (entrada, init) => fetch(entrada, init);
  const sinExternos: AjustesControlDirecto = { ...a, consentimiento: { ...a.consentimiento, receptores: [] } };
  const vigilado = transporteVigilado(salir, sinExternos);
  const vigiladoPlan = transporteVigilado(salir, fuentes.has("externo-gratis") ? a : sinExternos);
  const aLaya: typeof fetch = (_url, init) => vigilado(`${urls.laya || URL_BASE_POR_DEFECTO.laya}/systemone`, init);
  // El enrutador y la nube no pasan por `vigilado` de punta a punta: con «solo local» no entran.
  const cadena = CADENA_PLAN_POR_DEFECTO.filter((e) => fuentes.has(e.fuente) && (!soloLocal || e.fuente === "local"));
  const motores = motoresDecisorPermitidos(a.capas.decisor);
  const eslabones = motores
    .filter((m) => m !== "local" && !(soloLocal && m === "needle-nube"))
    .map((m) => {
      const motor =
        m === "bitnet"
          ? dec.motorBitNet({ url: raizServidor("bitnet", urls.bitnet), fetch: vigilado })
          : m === "needle-wasm"
            ? dec.motorNeedleWasm()
            : m === "needle-servidor"
              ? dec.motorNeedleServidor({ destino: "local", transporte: vigilado })
              : m === "needle-nube"
                ? dec.motorNeedleServidor({ destino: "nube", transporte: vigilado })
                : dec.motorJev({ fetch: aLaya });
      return { motor, plazoMs: dec.PLAZOS_DECISOR_MS[motor.nombre] };
    });
  const tipo = tipoDestinoDe(destino);
  const nivelDestino = a.destinos[tipo];

  return {
    destino,
    nivelDestino: nivelDestino === "ninguno" ? undefined : nivelDestino,
    limites: { turnos: a.limites.turnos, segundos: a.limites.segundos },
    confirmacionPorDestino: a.confirmaciones[tipo],
    opcionesPlanificador: { cadena, permitirPago: a.capas.planificador === "pago", fetch: vigiladoPlan, urls },
    opcionesDecisor: { eslabones },
    opcionesCompuerta: { umbral: a.umbralDecisor, confirmaciones: a.confirmaciones[tipo] },
  };
}

/**
 * Los puertos reales del ejecutor (Mausbot y canal remoto, cargados al usarse) más el aviso al compañero:
 * justo antes de actuar sobre un rectángulo, el compañero vuela ahí y el Mausbot sigue avisado.
 * Lo inyectado (pruebas) manda sobre lo real.
 * Incluye el puerto de tinta para el modo guía (conectado a CapaTinta).
 */
export function puertosConCompanero(
  inyectados: PuertosEjecucion | undefined,
  modo: ModoCompuerta,
  alApuntar: (acc: { tipo: "click" | "type" | "scroll" | "hover"; rect: RectViewport; etiqueta: string }) => void,
): PuertosEjecucion {
  const mausbot: PuertoMausbot = inyectados?.mausbot ?? {
    puedeActuar: async (p) => (await import("@/lib/mausbot/cursor-agente")).puedeActuar(p),
    anunciarAccion: (a) => void import("@/lib/mausbot/cursor-agente").then((m) => m.anunciarAccion(a)).catch(() => null),
  };
  const canalRemoto: PuertoCanalRemoto = inyectados?.canalRemoto ?? canalRemotoReal();
  const nivel = modo === "conducir" ? "aplicar" : modo === "fondo" ? "aplicar-bajo" : "proponer";

  // Capa de tinta para el modo guía: una instancia por sesión
  const capaTinta = new CapaTinta();

  return {
    ...(inyectados ?? {}),
    mausbot,
    canalRemoto,
    dom: {
      ...(inyectados?.dom ?? {}),
      anunciar: (acc) => {
        try {
          alApuntar(acc);
        } catch {
          /* noop */
        }
        try {
          inyectados?.dom?.anunciar?.(acc);
        } catch {
          /* noop */
        }
        try {
          mausbot.anunciarAccion({ tipo: acc.tipo, rect: acc.rect, etiqueta: acc.etiqueta, deviceId: "local", nivel });
        } catch {
          /* noop */
        }
      },
      tinta: {
        aplicar: (orden: Orden): ResultadoTinta => capaTinta.aplicar(orden),
      },
    },
  };
}

// ── Compartir solo una sección (FPR1221F) ─────────────────────────────────────

type PuntoEn = (x: number, y: number) => Element | null;

/** ¿Hay texto de fuera de la sección (flotando encima o detrás) dentro de esa región del viewport? */
function hayTextoAjeno(raiz: Element, x1: number, y1: number, x2: number, y2: number): boolean {
  return Array.from(document.body.querySelectorAll("*")).some((el) => {
    if (raiz.contains(el) || esSuperficiePropia(el)) return false; // el orbe y el compañero nunca se leen
    if (!el.matches("input, textarea") && !Array.from(el.childNodes).some((n) => n.nodeType === 3 && !!n.textContent?.trim())) return false;
    const r = el.getBoundingClientRect();
    const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
    return r.width > 0 && r.height > 0 && cx >= x1 && cx <= x2 && cy >= y1 && cy <= y2;
  });
}

/** Por qué una orden se sale de la sección compartida, o null si se queda dentro. */
function salidaDeSeccion(o: Orden, raiz: Element | null, ej: EjecutorControl, puntoEn: PuntoEn): ResultadoEjecutorSesion | null {
  const fuera = (codigo: "off_target_window" | "off_target_element", que: string): ResultadoEjecutorSesion => ({
    ok: false, codigo, motivo: `${codigo}: ${que} está fuera de la sección que compartes`,
  });
  const a = o.args as ArgsDibujo & { key?: string };
  const { cuadro, espacio } = ej.contexto;
  const m = mapeoViewport({ ancho: window.innerWidth || 1, alto: window.innerHeight || 1 }, espacio === "norm1000" ? { ancho: 1000, alto: 1000 } : cuadro);
  const puntos: number[][] = [...(a.pts ?? [])];
  if (a.x !== undefined && a.y !== undefined) {
    puntos.push([a.x, a.y]);
    if (a.w !== undefined && a.h !== undefined) puntos.push([a.x + a.w - 1, a.y + a.h - 1]);
  }
  if (a.x1 !== undefined && a.y1 !== undefined) puntos.push([a.x1, a.y1]);
  if (a.x2 !== undefined && a.y2 !== undefined) puntos.push([a.x2, a.y2]);
  const vista = puntos.map(([x, y]) => m.aGlobal(x, y));
  if (o.verbo === "hold" && a.key === "mouse") vista.push(ej.dom.ultimoPunto ?? { x: window.innerWidth / 2, y: window.innerHeight / 2 });
  if (vista.some((p) => !puntoEn(p.x, p.y))) return fuera("off_target_window", "ese punto");
  if (raiz && (o.verbo === "inspect" || o.verbo === "copy") && hayTextoAjeno(raiz, vista[0].x, vista[0].y, vista[1].x, vista[1].y)) {
    return fuera("off_target_window", "parte del texto de esa región");
  }
  if (a.el !== undefined) {
    const tabla = a.table ?? ej.dom.tablas.ultima;
    const entrada = tabla ? ej.dom.tablas.buscar(tabla, a.el) : null;
    if (entrada && !raiz?.contains(entrada.ref)) return fuera("off_target_element", `#${a.el}`);
  }
  // En ensayo nada se teclea, y el clic ensayado antes no movió el foco: no se juzga por él.
  const teclea = ej.contexto.modo !== "ensayo" && (o.verbo === "type" || o.verbo === "press" || (o.verbo === "hold" && a.key !== "mouse"));
  return teclea && !raiz?.contains(document.activeElement) ? fuera("off_target_element", "el foco del teclado") : null;
}

/**
 * Modo privado dentro del OS: el cuadro (tabla, foco y texto) sale solo de la sección, y toda orden que se
 * salga de ella se rechaza antes del ejecutor. La sección se busca cada vez: si desaparece, ni se ve ni se
 * toca nada. Va sin imagen (la captura recortada es nativa, FFS1221-08). `control` da la sesión ya creada.
 */
function soloSeccion(seccion: string | null, extra: Partial<OpcionesControlDirecto>, control: () => ControlDirecto | null): Partial<OpcionesControlDirecto> {
  const bajo: PuntoEn = extra.puertos?.dom?.elementoEn ?? ((x, y) => document.elementFromPoint?.(x, y) ?? null);
  const puntoEn: PuntoEn = (x, y) => {
    const el = bajo(x, y);
    return el && raizDeSeccion(seccion)?.contains(el) ? el : null;
  };
  return {
    puertos: { ...extra.puertos, dom: { ...extra.puertos?.dom, elementoEn: puntoEn } },
    observar: extra.observar ?? (async () => {
      const raiz = raizDeSeccion(seccion) ?? document.createDocumentFragment();
      const { dom, lineas, gramatica } = publicarTablaDom({ raiz, cuadro: extra.cuadro ?? null });
      const foco = focoDom(raiz).info;
      const { APP_STARSEED } = await import("./sesion");
      return {
        ancho: dom.cuadro.ancho, alto: dom.cuadro.alto, imagen: null, app: extra.app ?? APP_STARSEED,
        elementos: lineas, tabla: gramatica, infos: dom.entradas.map((e) => e.info), recortada: dom.recortada, foco,
        firma: `${lineas.join("\n")}|${foco ? `${foco.role}:${foco.x},${foco.y}:${foco.value ?? ""}` : "-"}`,
        puntero: extra.cuadro?.puntero ?? null,
      };
    }),
    ejecutor: async (accion, o) => {
      const ej = control()?.ejecutor;
      if (!ej) return { ok: false, codigo: "no_target_app", motivo: "la sesión todavía no está lista" };
      const salida = accion.orden ? salidaDeSeccion(accion.orden, raizDeSeccion(seccion), ej, puntoEn) : null;
      if (salida) ej.soltarTodo();
      return salida ?? (extra.ejecutor ?? ejecutorSesionDe(ej))(accion, o);
    },
  };
}

// ── Instancia de la interfaz ──────────────────────────────────────────────────

let instancia: ControladorControlUI | null = null;

/** El controlador único de la interfaz (orbe, dock y compañero comparten sesión). */
export function controlDirectoUI(): ControladorControlUI {
  if (!instancia) instancia = new ControladorControlUI();
  return instancia;
}

/** Orbe y dock: abren la misma caja del control directo. */
export function abrirControlDirecto(origen: OrigenControl = "orbe"): void {
  controlDirectoUI().abrir(origen);
}

/** Pruebas: sustituye el controlador (o vuelve al de fábrica con `null`). */
export function __fijarControlDirectoUI(c: ControladorControlUI | null): void {
  instancia?.destruir();
  instancia = c;
}
