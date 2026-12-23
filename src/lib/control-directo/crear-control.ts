/**
 * `crearControlDirecto`: arma una sesión de control directo de Astraura con las piezas reales por
 * defecto y todo inyectable.
 *
 *   observar  → la tabla `#N` del DOM de StarSeed (`publicarTabla`) y el foco real (solo dentro del OS;
 *               en otra neurona hace falta inyectar la observación: sin ella no hay cuadro y se dice).
 *   planificar → la cadena por capas (`crearPlanificador`: locales instantáneas → enrutador de Astraura).
 *   decidir   → la cadena de decisores (`crearDecisor` + `decisorParaSesion`: BitNet, Needle, local…).
 *   compuerta → la de Freefall (`crearCompuerta`), con el riesgo del decisor de cada línea.
 *   ejecutar  → `EjecutorControl` hacia el destino (DOM, puerta nativa propia o canal remoto).
 *   capturaPropia → en «neurona-propia», la captura nativa de esta neurona (FFS1221-08): da el cuadro de
 *               cada turno, fija el `cuadro` y la `pantalla` del ejecutor y niega órdenes sobre cuadros
 *               viejos o con la captura retenida. Corre mientras hay una tarea y se para al acabar.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): `brain/loop.py`
 * (cómo `Brain` recibe proveedor, decisor, compuerta y ejecutor) y `safety/gate.py`.
 * Sin efectos al importar.
 */

import { BLOQUEOS_NEURONA, type RegistroBloqueos } from "./bloqueo-agente";
import {
  crearCompuerta,
  ordenDeAccion,
  EntradaUsuario,
  ParadaEmergencia,
  type CompuertaSesion,
  type ContextoCompuerta,
  type ModoCompuerta,
  type NivelDestino,
  type OpcionesCompuerta,
} from "./compuerta";
import { DecisionMalformada, type DecisorRiesgo } from "./compuerta-riesgo";
import { comprobarPaso, crearDecisor, decisorParaSesion, type OpcionesCadena, type OpcionesDecisorSesion } from "./decisor";
import { EjecutorControl, ejecutorSesionDe, puertosReales, type ContextoEjecucion, type DestinoEjecucion, type PoliticaEnlaces, type PuertosEjecucion } from "./ejecutor";
import type { EspacioCoordenadas } from "./gramatica";
import type { Plataforma } from "./gramatica-teclas";
import type { AccionDockReflejo } from "./instantaneas";
import { crearPlanificador, type OpcionesPlanificador } from "./planificador";
import {
  APP_STARSEED,
  SesionControl,
  resultadoOcupada,
  type AnclajeSesion,
  type CompuertaFn,
  type DecisorFn,
  type EjecutorFn,
  type EventoSesion,
  type LimitesSesion,
  type ObservacionSesion,
  type PendienteSesion,
  type Planificador,
  type ResultadoSesion,
} from "./sesion";
import { focoDom } from "./tabla-elementos";
import type { GeometriaPantalla } from "./mapeo";
import { crearPuertoNativo, invocadorTauri, leerTablaPropia, publicarTablaNativa, type Invocar } from "./puerta-propia";
import { CapturaPropia, guardiaEjecutor } from "./captura-propia";
import { leerCapturaPropia } from "./perfil";

export interface OpcionesControlDirecto {
  /** Por defecto «ensayo»: nada sale hasta que la persona elige otro modo. */
  modo?: ModoCompuerta;
  /** Por defecto «controlar». */
  nivelDestino?: NivelDestino;
  /** Por defecto «os» (dentro de StarSeed OS). */
  destino?: DestinoEjecucion;
  neuronaDestino?: string;
  dispositivoId?: string;
  /** Cuadro en el que escribe el modelo (píxeles). Dentro del OS, sin él, el viewport. */
  cuadro?: { ancho: number; alto: number; puntero?: [number, number] | null };
  espacio?: EspacioCoordenadas;
  /** Neurona propia: la pantalla destino en puntos globales (para mapear el cuadro y la tabla nativa). */
  pantalla?: GeometriaPantalla | null;
  /**
   * Neurona propia: el `invoke` de Tauri (por defecto, el de la app nativa si existe). Con él, el ejecutor usa la puerta
   * nativa propia (`crearPuertoNativo`) y la sesión observa la tabla nativa `#N` (`observarNeuronaPropia`).
   */
  invocarNativo?: Invocar | null;
  plataforma?: Plataforma;
  app?: string | null;
  idioma?: string;
  limites?: LimitesSesion;
  confirmacionPorDestino?: boolean;
  /** Permiso por función, agente prestado, contenedor aislado, propietario… */
  contextoCompuerta?: Partial<Omit<ContextoCompuerta, "modo" | "nivelDestino">>;
  /** Pregunta a la persona en el momento. Sin ella la sesión se para en `needs_confirmation` y se sigue con `confirmar()`. */
  confirmar?: (pendiente: PendienteSesion) => Promise<boolean>;
  /** Plazo para contestar a una confirmación (ms; por defecto 60 s). Pasado, la línea no corre. */
  caducidadConfirmacionMs?: number;
  /** Qué hacer con un `open` de un enlace externo dentro del OS: abrir, pedir confirmación o nunca. */
  politicaEnlaces?: PoliticaEnlaces;
  /**
   * `verify_done`: antes de aceptar `done`, ¿se ve hecho? Por defecto, con el decisor real se pregunta
   * `step_done` (`comprobarPaso`); con un decisor inyectado, no (salvo que se pase una función).
   * `false` lo apaga.
   */
  verificarHecho?: boolean | ((resumen: string, cuadro: ObservacionSesion) => Promise<number | boolean | null>);
  umbralHecho?: number;
  alEvento?: (e: EventoSesion) => void;

  /** Piezas: cada una sustituye a la real. */
  planificador?: Planificador;
  opcionesPlanificador?: OpcionesPlanificador;
  decisor?: DecisorFn;
  opcionesDecisor?: OpcionesCadena;
  opcionesDecisorSesion?: OpcionesDecisorSesion;
  compuerta?: CompuertaFn;
  opcionesCompuerta?: Omit<OpcionesCompuerta, "decisor">;
  ejecutor?: EjecutorFn;
  puertos?: PuertosEjecucion;
  observar?: () => ObservacionSesion | null | Promise<ObservacionSesion | null>;
  /** Captura del cuadro como URL de datos, si hay una (sin ella el cuadro va sin imagen, solo con la tabla). */
  capturar?: () => string | null | Promise<string | null>;
  /**
   * Destino «neurona-propia»: la captura nativa de esta neurona. Sin ella se crea una con el invocador de
   * Tauri (si hay) y los ajustes de captura de esta neurona; `false` la apaga. Se ignora si hay `observar`.
   */
  capturaPropia?: CapturaPropia | false;
  funcionesDock?: (accion: AccionDockReflejo) => Promise<{ ok: boolean }>;
  esperarPantalla?: () => Promise<void>;
  /** Visión y topes de `point "instrucción"`. Sin ella, busca solo en la tabla de elementos. */
  anclaje?: AnclajeSesion;
  parada?: ParadaEmergencia;
  entradaUsuario?: EntradaUsuario;
  bloqueos?: RegistroBloqueos;
  neurona?: string;
  idSesion?: string;
  reloj?: () => number;
}

export interface ControlDirecto {
  readonly sesion: SesionControl;
  /** El ejecutor real del destino (tabla del DOM, foco, lo mantenido). */
  readonly ejecutor: EjecutorControl;
  /** La compuerta real, si no se inyectó otra. */
  readonly compuerta: CompuertaSesion | null;
  /** La captura propia (destino «neurona-propia»), si la hay. */
  readonly captura: CapturaPropia | null;
  readonly parada: ParadaEmergencia;
  readonly entradaUsuario: EntradaUsuario;
  /** El resultado tal como está ahora (también a mitad de sesión). */
  readonly resultado: ResultadoSesion;
  /**
   * Empieza una tarea nueva: rearma la parada (solo la persona lo hace, al pedir otra cosa) y corre el
   * bucle. Mientras corre otra, se rechaza (`codigo: "session_busy"`) sin tocar la parada.
   */
  ejecutar(peticion: string): Promise<ResultadoSesion>;
  /** ¿Corre un bucle ahora? */
  readonly enCurso: boolean;
  /** Contesta a la línea que espera confirmación (`final: "needs_confirmation"`). */
  confirmar(aceptada: boolean): Promise<ResultadoSesion>;
  /** Sigue tras una pausa por «tu entrada gana» (`final: "paused"`). */
  reanudar(): Promise<ResultadoSesion>;
  /** Botón Parar: la línea en curso termina y no sale ninguna más. */
  detener(motivo?: string): void;
  /** Un Esc de la persona; dos en menos de un segundo paran. Devuelve `true` si paró. */
  registrarEsc(ahoraMs?: number): boolean;
  /** Tecla o ratón de la persona: pausa la sesión hasta 1,5 s quieto. */
  registrarEntradaUsuario(ahoraMs?: number): void;
}

/**
 * El riesgo del decisor de la sesión, compartido con la compuerta: la sesión lo fija antes de cada
 * línea y la compuerta lo lee como su `DecisorRiesgo`. Un número se convierte a la escala de la
 * pregunta; `null` (el decisor contestó sin nada usable) hace que la compuerta pregunte; sin valor,
 * la compuerta usa su respaldo local.
 */
export function riesgoCompartido(): { decisor: DecisorRiesgo; fijar: (riesgo: number | null | undefined) => void } {
  let actual: number | null | undefined;
  const decisor: DecisorRiesgo = {
    nombre: "decisor-sesion",
    async decidir(preguntas) {
      const p = preguntas.find((q) => q.nombre === "risk");
      const niveles = p?.niveles ?? 5;
      if (actual === null) throw new DecisionMalformada("el decisor de la sesión no dio un riesgo usable");
      if (actual === undefined || !Number.isFinite(actual)) throw new Error("sin riesgo del decisor para esta línea");
      const r = Math.min(1, Math.max(0, actual));
      return [{ nombre: "risk", puntuacion: Math.round(r * (niveles - 1)) }];
    },
  };
  return {
    decisor,
    fijar: (riesgo) => {
      actual = riesgo;
    },
  };
}

/**
 * FF1221N1 · Observación de la neurona propia: la tabla nativa `#N` de la app al frente (nunca el valor de una
 * contraseña). El cuadro es el que se pasó, o la pantalla en puntos, o lo que ocupan las filas. Sin puerta encendida
 * (o sin permiso, o con la pantalla bloqueada) no hay observación: `null`, y la sesión lo dice.
 */
export async function observarNeuronaPropia(
  invocar: Invocar,
  opciones: { cuadro?: { ancho: number; alto: number; puntero?: [number, number] | null } | null; pantalla?: GeometriaPantalla | null; espacio?: EspacioCoordenadas; t?: number; imagen?: string | null },
): Promise<ObservacionSesion | null> {
  const r = await leerTablaPropia(invocar);
  if (!r.ok) return null;
  const t = r.tabla;
  const cuadro = opciones.cuadro
    ? { ancho: opciones.cuadro.ancho, alto: opciones.cuadro.alto }
    : opciones.pantalla
      ? { ancho: opciones.pantalla.anchoPt, alto: opciones.pantalla.altoPt }
      : { ancho: Math.max(1, ...t.filas.map((f) => Math.ceil(f.x + f.w))), alto: Math.max(1, ...t.filas.map((f) => Math.ceil(f.y + f.h))) };
  const pub = publicarTablaNativa(t, cuadro, opciones.pantalla ?? null, opciones.espacio === "norm1000" ? "norm1000" : "pixels");
  return {
    ancho: cuadro.ancho,
    alto: cuadro.alto,
    t: opciones.t,
    imagen: opciones.imagen ?? null,
    app: t.app ?? null,
    elementos: pub.lineas,
    tabla: pub.gramatica,
    infos: pub.infos,
    recortada: t.recortada,
    foco: null,
    firma: `${t.app ?? "-"}|${pub.lineas.join("\n")}`,
    puntero: opciones.cuadro?.puntero ?? null,
  };
}

function ahoraPorDefecto(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export function crearControlDirecto(opciones: OpcionesControlDirecto = {}): ControlDirecto {
  const modo = opciones.modo ?? "ensayo";
  const nivelDestino = opciones.nivelDestino ?? "controlar";
  const destino = opciones.destino ?? "os";
  const reloj = opciones.reloj ?? ahoraPorDefecto;
  const parada = opciones.parada ?? new ParadaEmergencia();
  const entradaUsuario = opciones.entradaUsuario ?? new EntradaUsuario();

  const ctx: ContextoEjecucion = {
    destino,
    neuronaDestino: opciones.neuronaDestino,
    dispositivoId: opciones.dispositivoId,
    modo,
    nivelDestino,
    confirmacionPorDestino: opciones.confirmacionPorDestino,
    cuadro: opciones.cuadro ? { ancho: opciones.cuadro.ancho, alto: opciones.cuadro.alto } : null,
    espacio: opciones.espacio,
    ...(opciones.pantalla ? { pantalla: opciones.pantalla } : {}),
    ...(opciones.politicaEnlaces ? { politicaEnlaces: opciones.politicaEnlaces } : {}),
  };
  // FF1221N1: en esta neurona y dentro de la app nativa, la puerta nativa propia real (Rust decide; aquí solo se llama).
  const invocarNativo = opciones.invocarNativo === undefined ? invocadorTauri() : opciones.invocarNativo;
  const puertos = opciones.puertos ?? (destino === "neurona-propia" && invocarNativo ? { ...puertosReales(), nativo: crearPuertoNativo(invocarNativo) } : undefined);
  const ejecutorControl = new EjecutorControl(ctx, puertos);

  // FF1221Nd: neurona propia: la captura nativa de esta neurona da el cuadro, la geometría y la guardia de cuadros.
  let captura: CapturaPropia | null = null;
  if (destino === "neurona-propia" && !opciones.observar && opciones.capturaPropia !== false) {
    if (opciones.capturaPropia) captura = opciones.capturaPropia;
    else if (invocarNativo) captura = new CapturaPropia({ invocar: invocarNativo, reloj, ajustes: leerCapturaPropia() });
  }
  const ejecutorBase = opciones.ejecutor ?? ejecutorSesionDe(ejecutorControl);
  const ejecutor = captura && !opciones.ejecutor ? guardiaEjecutor(ejecutorBase, captura) : ejecutorBase;

  // Observación real dentro del OS: la tabla `#N` del DOM y el foco. Fuera, solo si se inyecta.
  const observarOS = async (): Promise<ObservacionSesion> => {
    const t = reloj();
    const pub = ejecutorControl.publicarTabla();
    const foco = focoDom().info;
    let imagen: string | null = null;
    if (opciones.capturar) {
      try {
        imagen = (await opciones.capturar()) ?? null;
      } catch {
        imagen = null;
      }
    }
    const firmaFoco = foco ? `${foco.role}:${foco.x},${foco.y}:${String(foco.value ?? "")}` : "-";
    return {
      ancho: pub.dom.cuadro.ancho,
      alto: pub.dom.cuadro.alto,
      t,
      imagen,
      app: opciones.app ?? APP_STARSEED,
      elementos: pub.lineas,
      tabla: pub.gramatica,
      infos: pub.dom.entradas.map((e) => e.info),
      recortada: pub.dom.recortada,
      foco,
      firma: `${pub.lineas.join("\n")}|${firmaFoco}`,
      puntero: opciones.cuadro?.puntero ?? null,
    };
  };
  // Neurona propia: el cuadro de la captura propia (si la hay) + la tabla nativa `#N` de la puerta propia (si la hay).
  const cap = captura;
  const observarPropia = async (): Promise<ObservacionSesion | null> => {
    const o = cap ? await cap.observar() : null;
    if (o) ejecutorControl.actualizarContexto({ cuadro: o.cuadro, pantalla: o.pantalla });
    let imagen: string | null = o?.obs.imagen ?? null;
    if (!o && opciones.capturar) {
      try {
        imagen = (await opciones.capturar()) ?? null;
      } catch {
        imagen = null;
      }
    }
    // FF1221NI: si la captura tapa algo por privacidad (solo una app, apps excluidas, en negro), la tabla nativa de la app
    // al frente podría nombrar justo lo tapado: no se lee. Sin captura (o completa), sí.
    const privada = o !== null && o.privacidad !== "completa";
    const conTabla = invocarNativo && !privada
      ? await observarNeuronaPropia(invocarNativo, {
          cuadro: o?.cuadro ?? opciones.cuadro ?? null,
          pantalla: o?.pantalla ?? opciones.pantalla ?? null,
          espacio: opciones.espacio,
          t: o?.obs.t ?? reloj(),
          imagen,
        })
      : null;
    if (conTabla) return { ...conTabla, ...(o ? { firma: `${o.obs.firma}|${conTabla.firma}`, ...(o.obs.texto ? { texto: o.obs.texto } : {}) } : {}) };
    return o ? { ...o.obs, app: opciones.app ?? null } : null;
  };
  const observar =
    opciones.observar ??
    (destino === "os" && !opciones.ejecutor ? observarOS : destino === "neurona-propia" && (cap || (invocarNativo && !opciones.ejecutor)) ? observarPropia : undefined);

  // Decisor y compuerta reales, unidos por el riesgo de cada línea.
  const cadena = opciones.decisor ? null : crearDecisor(opciones.opcionesDecisor);
  const decisor = opciones.decisor ?? decisorParaSesion(cadena!, opciones.opcionesDecisorSesion);
  // `verify_done` (MEDIA-6): `step_done` sobre el cuadro de después de actuar.
  let verificarHecho: ((resumen: string, cuadro: ObservacionSesion) => Promise<number | boolean | null>) | undefined;
  if (typeof opciones.verificarHecho === "function") verificarHecho = opciones.verificarHecho;
  else if (opciones.verificarHecho !== false && cadena) {
    verificarHecho = async (resumen, cuadro) => (await comprobarPaso(cadena, resumen, cuadro)).hecho;
  }
  let compuertaReal: CompuertaSesion | null = null;
  let fijarRiesgo: ((r: number | null | undefined) => void) | undefined;
  let compuerta: CompuertaFn;
  if (opciones.compuerta) {
    compuerta = opciones.compuerta;
  } else {
    const riesgo = riesgoCompartido();
    fijarRiesgo = riesgo.fijar;
    // La sesión pregunta a la persona (en línea o reanudable): la compuerta informa «confirmar» tal cual
    // y ya anota lo que deja una línea que no se deniega (teclas retenidas y línea tecleada).
    // Las teclas retenidas y la línea tecleada se anotan solo cuando la línea corre (BAJA-1).
    compuertaReal = crearCompuerta({ plataforma: opciones.plataforma, ...(opciones.opcionesCompuerta ?? {}), decisor: riesgo.decisor, enVivo: false, anotarAlEvaluar: false });
    const real = compuertaReal;
    compuerta = (accion, c) => real.evaluar(accion, c);
  }

  const planificador = opciones.planificador ?? crearPlanificador(opciones.opcionesPlanificador);

  const sesion = new SesionControl({
    planificador,
    decisor,
    compuerta,
    ejecutor,
    destino: { destino, neuronaDestino: opciones.neuronaDestino, dispositivoId: opciones.dispositivoId },
    modo,
    nivelDestino,
    confirmacionPorDestino: opciones.confirmacionPorDestino,
    cuadro: opciones.cuadro,
    espacioCoordenadas: opciones.espacio,
    plataforma: opciones.plataforma,
    app: opciones.app,
    idioma: opciones.idioma,
    limites: opciones.limites,
    contextoCompuerta: opciones.contextoCompuerta,
    funcionesDock: opciones.funcionesDock,
    reloj,
    observar,
    parada,
    entradaUsuario,
    bloqueos: opciones.bloqueos ?? BLOQUEOS_NEURONA,
    neurona: opciones.neurona,
    idSesion: opciones.idSesion,
    confirmar: opciones.confirmar,
    fijarRiesgo,
    ...(compuertaReal
      ? {
          anotarEjecutada: (accion) => {
            const real = compuertaReal;
            const o = real ? ordenDeAccion(accion, real.nucleo.plataforma) : null;
            if (real && o) real.nucleo.anotar(o);
          },
        }
      : {}),
    caducidadConfirmacionMs: opciones.caducidadConfirmacionMs,
    verificarHecho,
    umbralHecho: opciones.umbralHecho,
    soltarTodo: () => {
      ejecutorControl.soltarTodo();
    },
    esperarPantalla: opciones.esperarPantalla,
    anclaje: opciones.anclaje,
    alEvento: opciones.alEvento,
  });

  // La captura corre mientras hay una tarea (también esperando una confirmación o tras una pausa) y se
  // para al acabar: fuera de una tarea, esta neurona no se mira.
  const FINALES_ABIERTOS = new Set(["needs_confirmation", "paused"]);
  const conCaptura = async (correr: () => Promise<ResultadoSesion>): Promise<ResultadoSesion> => {
    if (!cap) return correr();
    if (!cap.estado.activa) await cap.iniciar();
    try {
      const r = await correr();
      if (!FINALES_ABIERTOS.has(r.final)) await cap.parar();
      return r;
    } catch (e) {
      await cap.parar();
      throw e;
    }
  };

  return {
    sesion,
    ejecutor: ejecutorControl,
    compuerta: compuertaReal,
    captura: cap,
    parada,
    entradaUsuario,
    get resultado() {
      return sesion.resultado;
    },
    get enCurso() {
      return sesion.enCurso;
    },
    ejecutar(peticion: string) {
      // Con un bucle vivo (ALTA-3), la petición nueva no rearma Esc×2 ni reinicia nada: se rechaza.
      if (sesion.enCurso) return Promise.resolve(resultadoOcupada());
      parada.rearmar();
      ejecutorControl.reiniciar();
      return conCaptura(() => sesion.iniciar(peticion));
    },
    confirmar: (aceptada: boolean) => conCaptura(() => sesion.confirmar(aceptada)),
    reanudar: () => conCaptura(() => sesion.reanudar()),
    detener: (motivo?: string) => {
      sesion.detener(motivo);
      if (cap) void cap.parar();
    },
    registrarEsc: (ahoraMs?: number) => sesion.registrarEsc(ahoraMs ?? reloj()),
    registrarEntradaUsuario: (ahoraMs?: number) => sesion.registrarEntradaUsuario(ahoraMs ?? reloj()),
  };
}
