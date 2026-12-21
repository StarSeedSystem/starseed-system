/**
 * Captura PROPIA del control directo (FFS1221-08): el cliente de TypeScript de
 * `native/src-tauri/src/control_captura_propia.rs`. Astraura mira ESTA neurona para actuar sobre ella.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `capture/ring.py` (anillo con número y hora), `capture/capturer.py` (`verified_t`, aviso de pérdida),
 * `server/session.py` (`frames_held`, `fresh`, `stale_target`) y `privacy.py` (`FrameGuard`).
 *
 *   · `refrescar()` trae el último cuadro (JPEG en base64 + meta) si es más nuevo que el que ya tiene,
 *     y siempre el estado: retenida, perdida, edad del último cuadro.
 *   · `observar()` lo convierte en la `ObservacionSesion` del turno y devuelve el `cuadro` (píxeles) y la
 *     `pantalla` (geometría del sistema) que el ejecutor usa para su `Mapeo` (`ejecutor.ts cuadroEfectivo`).
 *   · `vigente(id)` niega actuar sobre un cuadro viejo, que salió del anillo, tras el que la pantalla
 *     cambió, o con los cuadros retenidos (FF-CAP-22..23). `guardiaEjecutor` lo aplica a cada orden.
 *   · Nada se guarda: la imagen vive en memoria lo que dura el cuadro. La puerta que deja capturar es el
 *     ajuste LOCAL nativo `control_puerta_propia`; aquí no se puede encender.
 *
 * Sin efectos al importar; el invocador de Tauri y el reloj son inyectables.
 */

import type { EjecutorFn, ObservacionSesion, ResultadoEjecutorSesion } from "./sesion";
import type { GeometriaPantalla } from "./mapeo";
import { CAPTURA_PROPIA_DEFECTO, normalizarCapturaPropia, opcionesNativasCaptura, type AjustesCapturaPropia } from "./perfil";

export const COMANDO_CAPTURA_INICIAR = "control_captura_propia_iniciar";
export const COMANDO_CAPTURA_PARAR = "control_captura_propia_parar";
export const COMANDO_CAPTURA_CUADRO = "control_captura_propia_cuadro";
export const COMANDO_CAPTURA_PANTALLAS = "control_captura_propia_pantallas";

export type InvocarFn = (comando: string, args?: Record<string, unknown>) => Promise<unknown>;

/** Una pantalla del sistema (unidades del sistema: puntos en macOS, píxeles en Windows y Linux). */
export interface PantallaSistema {
  id: number;
  nombre: string;
  x: number;
  y: number;
  ancho: number;
  alto: number;
  escala: number;
  principal: boolean;
}

export interface MetaCuadroPropio {
  id: number;
  ancho: number;
  alto: number;
  pantalla: number;
  origenX: number;
  origenY: number;
  anchoPt: number;
  altoPt: number;
  escala: number;
  cambiado: boolean;
  latido: boolean;
  diferencia: number;
  /** `completa` | `excluidas` | `solo_app` | `negro`. */
  privacidad: string;
  motivoNegro: string | null;
  /** El sistema localizó (y tapó) los campos de contraseña. `false`: no se pudo saber, puede verse alguno. */
  contrasenasTapadas: boolean;
  camposTapados: number;
  motivoContrasenas: string | null;
  /** Hay un campo de contraseña con el foco (solo se mira cuando no se pudieron tapar). `null`: no se sabe. */
  focoContrasena: boolean | null;
}

export interface CuadroPropio {
  id: number;
  ancho: number;
  alto: number;
  /** URL de datos `image/jpeg`. */
  imagen: string;
  meta: MetaCuadroPropio;
  /** Cuándo llegó (reloj local, ms). */
  recibidoEn: number;
  /** La última vez que la pantalla se vio igual a este cuadro (reloj local, ms). */
  vistoEn: number;
}

export interface EstadoCapturaPropia {
  activa: boolean;
  retenida: boolean;
  /** Motivo del último «cuadro perdido» (fallos seguidos de captura), si lo hay. */
  perdida: string | null;
  /** Por qué no está activa (`puerta_apagada`, `parada`, `sin-soporte`…). */
  motivo: string | null;
  ultimoId: number | null;
}

export type CodigoCuadro = "no_frames" | "frame_not_in_ring" | "stale_target" | "frame_stale" | "frames_held";
export type VeredictoCuadro = { ok: true } | { ok: false; codigo: CodigoCuadro; motivo: string };

export const MOTIVO_CUADRO: Readonly<Record<CodigoCuadro, string>> = {
  no_frames: "todavía no hay ningún cuadro de esta neurona; no se hizo nada",
  frame_not_in_ring: "el cuadro que vio el modelo ya no está; hay que volver a mirar",
  stale_target: "la pantalla cambió después del cuadro que vio el modelo; inténtalo otra vez",
  frame_stale: "el cuadro es viejo: la pantalla no se ha vuelto a confirmar",
  frames_held: "la captura no está mandando la pantalla; espera a que vuelva",
};

interface MetaNativa {
  id: number;
  ancho: number;
  alto: number;
  pantalla: number;
  origen_x: number;
  origen_y: number;
  ancho_pt: number;
  alto_pt: number;
  escala: number;
  cambiado: boolean;
  latido: boolean;
  diferencia: number;
  privacidad: string;
  motivo_negro?: string | null;
  contrasenas_tapadas: boolean;
  campos_tapados: number;
  motivo_contrasenas?: string | null;
  foco_contrasena?: boolean | null;
}

interface RespuestaCuadro {
  ok: boolean;
  motivo?: string | null;
  estado?: { activa?: boolean; retenida?: boolean; perdida?: string | null; ultimo_id?: number | null; edad_ms?: number | null; ids?: number[] };
  cuadro?: { meta: MetaNativa; edad_ms: number; jpeg: string } | null;
}

const esObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const n = (v: unknown, d = 0): number => (typeof v === "number" && Number.isFinite(v) ? v : d);

function metaDe(m: MetaNativa): MetaCuadroPropio {
  return {
    id: n(m.id),
    ancho: n(m.ancho),
    alto: n(m.alto),
    pantalla: n(m.pantalla),
    origenX: n(m.origen_x),
    origenY: n(m.origen_y),
    anchoPt: n(m.ancho_pt),
    altoPt: n(m.alto_pt),
    escala: n(m.escala, 1) || 1,
    cambiado: m.cambiado === true,
    latido: m.latido === true,
    diferencia: n(m.diferencia),
    privacidad: typeof m.privacidad === "string" ? m.privacidad : "negro",
    motivoNegro: typeof m.motivo_negro === "string" ? m.motivo_negro : null,
    // Solo un `true` literal cuenta: lo demás es «no se sabe».
    contrasenasTapadas: m.contrasenas_tapadas === true,
    camposTapados: n(m.campos_tapados),
    motivoContrasenas: typeof m.motivo_contrasenas === "string" ? m.motivo_contrasenas : null,
    focoContrasena: typeof m.foco_contrasena === "boolean" ? m.foco_contrasena : null,
  };
}

/** La geometría de la pantalla del cuadro para el `Mapeo` del ejecutor (cuadro → puntos del sistema). */
export function geometriaDe(c: CuadroPropio): GeometriaPantalla {
  const m = c.meta;
  return { id: m.pantalla, x: m.origenX, y: m.origenY, anchoPt: m.anchoPt, altoPt: m.altoPt, escala: m.escala };
}

/** El invocador de Tauri si hay (ventana de la app); fuera de la app, `null`. */
export function invocadorTauri(): InvocarFn | null {
  const t = (globalThis as { __TAURI__?: { core?: { invoke?: InvocarFn } } }).__TAURI__;
  const inv = t?.core?.invoke;
  return typeof inv === "function" ? inv : null;
}

function ahoraPorDefecto(): number {
  return typeof performance !== "undefined" ? performance.now() : Date.now();
}

export interface DepsCapturaPropia {
  invocar: InvocarFn | null;
  reloj?: () => number;
  /** Espera entre preguntas mientras llega el primer cuadro (por defecto, `setTimeout`). */
  dormir?: (ms: number) => Promise<void>;
  ajustes?: Partial<AjustesCapturaPropia>;
}

interface Visto {
  id: number;
  cambiado: boolean;
  vistoEn: number;
}

export class CapturaPropia {
  readonly ajustes: AjustesCapturaPropia;
  private readonly invocar: InvocarFn | null;
  private readonly reloj: () => number;
  private readonly dormir: (ms: number) => Promise<void>;
  /** Id del último cuadro que mostró un CAMBIO (los latidos no cuentan): es la firma de la pantalla. */
  private ultimoCambio: number | null = null;
  private _ultimo: CuadroPropio | null = null;
  /** Lo visto del anillo nativo, en orden (solo ids, si cambió y cuándo se vio igual). */
  private vistos: Visto[] = [];
  private _estado: EstadoCapturaPropia = { activa: false, retenida: true, perdida: null, motivo: "parada", ultimoId: null };
  /** Última respuesta buena del lado nativo (reloj local). */
  private respuestaEn: number | null = null;
  private _observado: number | null = null;
  private _pantallaCambiada = false;

  constructor(deps: DepsCapturaPropia) {
    this.invocar = deps.invocar;
    this.reloj = deps.reloj ?? ahoraPorDefecto;
    this.dormir = deps.dormir ?? ((ms) => new Promise<void>((r) => setTimeout(r, ms)));
    this.ajustes = normalizarCapturaPropia({ ...CAPTURA_PROPIA_DEFECTO, ...(deps.ajustes ?? {}) });
  }

  get ultimo(): CuadroPropio | null {
    return this._ultimo;
  }

  get estado(): Readonly<EstadoCapturaPropia> {
    return this._estado;
  }

  /** Id del cuadro de la última `observar()` (el que ve el modelo en este turno). */
  get observado(): number | null {
    return this._observado;
  }

  /** La pantalla guardada ya no existía y se miró la principal. */
  get pantallaCambiada(): boolean {
    return this._pantallaCambiada;
  }

  private olvidar(motivo: string): void {
    this._ultimo = null;
    this.vistos = [];
    this._observado = null;
    this.ultimoCambio = null;
    this._estado = { activa: false, retenida: true, perdida: null, motivo, ultimoId: null };
  }

  /** Arranca la captura nativa con los ajustes de esta neurona. Sin puerta propia: `puerta_apagada`. */
  async iniciar(): Promise<{ ok: boolean; motivo?: string; pantalla?: PantallaSistema }> {
    if (!this.invocar) {
      this.olvidar("sin-soporte");
      return { ok: false, motivo: "sin-soporte" };
    }
    const pedir = async (o: Record<string, unknown>) => {
      try {
        return (await this.invocar!(COMANDO_CAPTURA_INICIAR, { opciones: o })) as { ok?: boolean; motivo?: string; pantalla?: PantallaSistema } | null;
      } catch (e) {
        return { ok: false, motivo: e instanceof Error ? e.message : "fallo_nativo" };
      }
    };
    const opciones = opcionesNativasCaptura(this.ajustes);
    let r = await pedir(opciones);
    this._pantallaCambiada = false;
    // La pantalla guardada ya no está (se desconectó): se mira la principal y se dice.
    if (r && r.ok !== true && r.motivo === "pantalla_desconocida" && this.ajustes.pantalla !== null) {
      r = await pedir({ ...opciones, pantalla: null });
      this._pantallaCambiada = r?.ok === true;
    }
    if (!r || r.ok !== true) {
      const motivo = r?.motivo ?? "fallo_nativo";
      this.olvidar(motivo);
      return { ok: false, motivo };
    }
    this.vistos = [];
    this._ultimo = null;
    this._estado = { activa: true, retenida: true, perdida: null, motivo: null, ultimoId: null };
    return { ok: true, ...(r.pantalla ? { pantalla: r.pantalla } : {}) };
  }

  async parar(): Promise<void> {
    this.olvidar("parada");
    if (!this.invocar) return;
    try {
      await this.invocar(COMANDO_CAPTURA_PARAR);
    } catch {
      /* ya parada */
    }
  }

  async pantallas(): Promise<PantallaSistema[]> {
    if (!this.invocar) return [];
    try {
      const r = (await this.invocar(COMANDO_CAPTURA_PANTALLAS)) as { ok?: boolean; pantallas?: PantallaSistema[] } | null;
      return r?.ok === true && Array.isArray(r.pantallas) ? r.pantallas : [];
    } catch {
      return [];
    }
  }

  /** Pregunta por el último cuadro (solo lo trae si es nuevo) y actualiza el estado. */
  async refrescar(): Promise<CuadroPropio | null> {
    if (!this.invocar) {
      this.olvidar("sin-soporte");
      return null;
    }
    let r: RespuestaCuadro | null;
    try {
      r = (await this.invocar(COMANDO_CAPTURA_CUADRO, { desde_id: this._ultimo?.id ?? null })) as RespuestaCuadro | null;
    } catch {
      r = null;
    }
    const ahora = this.reloj();
    if (!esObj(r) || r.ok !== true) {
      // Apagada, parada o sin soporte: no queda ninguna imagen en memoria.
      this.olvidar(esObj(r) && typeof r.motivo === "string" ? r.motivo : "fallo_nativo");
      return null;
    }
    this.respuestaEn = ahora;
    const e = esObj(r.estado) ? r.estado : {};
    const ids = Array.isArray(e.ids) ? e.ids.filter((x): x is number => typeof x === "number") : null;
    if (esObj(r.cuadro) && esObj(r.cuadro.meta) && typeof r.cuadro.jpeg === "string") {
      const meta = metaDe(r.cuadro.meta);
      const vistoEn = ahora - Math.max(0, n(r.cuadro.edad_ms));
      // Un salto de ids (cuadros que no llegamos a ver) puede esconder un cambio: se anota como cambio.
      const previo = this.vistos[this.vistos.length - 1];
      const hueco = !!previo && meta.id !== previo.id + 1;
      this.vistos.push({ id: meta.id, cambiado: meta.cambiado || hueco, vistoEn });
      if (meta.cambiado || hueco || this.ultimoCambio === null) this.ultimoCambio = meta.id;
      this._ultimo = { id: meta.id, ancho: meta.ancho, alto: meta.alto, imagen: `data:image/jpeg;base64,${r.cuadro.jpeg}`, meta, recibidoEn: ahora, vistoEn };
    } else if (this._ultimo && e.ultimo_id === this._ultimo.id && typeof e.edad_ms === "number") {
      // Sin cuadro nuevo: la pantalla sigue igual al último.
      const vistoEn = ahora - Math.max(0, e.edad_ms);
      this._ultimo = { ...this._ultimo, vistoEn };
      const v = this.vistos[this.vistos.length - 1];
      if (v && v.id === this._ultimo.id) v.vistoEn = Math.max(v.vistoEn, vistoEn);
    }
    // Lo que salió del anillo nativo, sale de aquí.
    if (ids) this.vistos = this.vistos.filter((v) => ids.includes(v.id));
    if (this.vistos.length > this.ajustes.anillo) this.vistos = this.vistos.slice(-this.ajustes.anillo);
    this._estado = {
      activa: e.activa !== false,
      retenida: e.retenida === true,
      perdida: typeof e.perdida === "string" ? e.perdida : null,
      motivo: null,
      ultimoId: typeof e.ultimo_id === "number" ? e.ultimo_id : (this._ultimo?.id ?? null),
    };
    return this._ultimo;
  }

  /** ¿Se puede actuar sobre el cuadro `id` ahora? (Las mismas reglas que `cuadro_vigente` en Rust.) */
  vigente(id: number | null, ahora: number = this.reloj()): VeredictoCuadro {
    const no = (codigo: CodigoCuadro): VeredictoCuadro => ({ ok: false, codigo, motivo: MOTIVO_CUADRO[codigo] });
    const sinRespuesta = this.respuestaEn === null || ahora - this.respuestaEn > this.ajustes.retenidoMs;
    if (!this._estado.activa || this._estado.retenida || this._estado.perdida || sinRespuesta) return no("frames_held");
    if (!this.vistos.length) return no("no_frames");
    const i = id === null ? -1 : this.vistos.findIndex((v) => v.id === id);
    if (i < 0) return no("frame_not_in_ring");
    if (this.vistos.slice(i + 1).some((v) => v.cambiado)) return no("stale_target");
    const visto = Math.max(...this.vistos.slice(i).map((v) => v.vistoEn));
    if (ahora - visto > this.ajustes.vigenciaMs) return no("frame_stale");
    return { ok: true };
  }

  /** La captura está viva y su último cuadro es reciente (para órdenes tras una acción propia del mismo turno). */
  viva(ahora: number = this.reloj()): VeredictoCuadro {
    const u = this._ultimo;
    return u ? this.vigente(u.id, ahora) : this.vigente(null, ahora);
  }

  /**
   * El cuadro del turno para la sesión. Sin cuadro (apagada, retenida al empezar, sin soporte) devuelve
   * `null` y la sesión dice que no hay cuadro. Con la captura en negro por privacidad, el cuadro va en
   * negro y lo dice en `texto`.
   */
  async observar(): Promise<{ obs: ObservacionSesion; cuadro: { ancho: number; alto: number }; pantalla: GeometriaPantalla; privacidad: string } | null> {
    let c = await this.refrescar();
    // Recién arrancada, el primer cuadro tarda un poco: se espera como mucho la ventana de retenido.
    const limite = this.reloj() + this.ajustes.retenidoMs;
    while (!c && this._estado.activa && this.reloj() < limite) {
      await this.dormir(100);
      c = await this.refrescar();
    }
    if (!c) {
      this._observado = null;
      return null;
    }
    this._observado = c.id;
    const avisos: string[] = [];
    if (c.meta.motivoNegro) avisos.push(`La pantalla se ve en negro por privacidad (${c.meta.motivoNegro}).`);
    else if (c.meta.privacidad === "solo_app" && this.ajustes.soloApp) avisos.push(`Solo se ve la app «${this.ajustes.soloApp}».`);
    else if (c.meta.privacidad === "excluidas") avisos.push("Algunas apps excluidas se ven en negro.");
    // FF1221NR: si el sistema no pudo tapar las contraseñas, el turno lo dice; y con una contraseña con el foco, la
    // imagen no sale de aquí (podría verse lo que se escribe o su largo).
    const sinTapar = !c.meta.contrasenasTapadas;
    const sinImagen = sinTapar && c.meta.focoContrasena === true;
    if (sinImagen) avisos.push("Hay un campo de contraseña con el foco y no se pudo tapar: no se manda la imagen de este cuadro.");
    else if (sinTapar)
      avisos.push(`Aviso: no se pudieron tapar los campos de contraseña${c.meta.motivoContrasenas ? ` (${c.meta.motivoContrasenas})` : ""}; puede verse alguno.`);
    const obs: ObservacionSesion = {
      ancho: c.ancho,
      alto: c.alto,
      t: c.vistoEn,
      imagen: sinImagen ? null : c.imagen,
      ...(avisos.length ? { texto: avisos.join(" ") } : {}),
      // Los latidos repiten la misma pantalla: la firma solo cambia con un cuadro que cambió.
      firma: `propia:${this.ultimoCambio ?? c.id}`,
      puntero: null,
    };
    return { obs, cuadro: { ancho: c.ancho, alto: c.alto }, pantalla: geometriaDe(c), privacidad: c.meta.privacidad };
  }
}

/**
 * Envuelve el ejecutor de la neurona propia: ninguna orden sale con los cuadros retenidos, y una orden
 * sobre un cuadro viejo, fuera del anillo o tras el que la pantalla cambió se rechaza con su código
 * (vuelve al modelo). Tras una orden propia que ya corrió en este turno, el cambio de pantalla es
 * nuestro: entonces basta con que la captura esté viva y fresca.
 */
export function guardiaEjecutor(ejecutor: EjecutorFn, captura: CapturaPropia): EjecutorFn {
  let observado: number | null = null;
  let propiasDesdeObservar = 0;
  return async (accion, opciones) => {
    // Las líneas sin entrada (say, done, note…) no miran la pantalla.
    if (!accion.orden || ["say", "done", "note", "task", "point", "wait"].includes(accion.orden.verbo)) return ejecutor(accion, opciones);
    if (captura.observado !== observado) {
      observado = captura.observado;
      propiasDesdeObservar = 0;
    }
    // Se pregunta otra vez justo antes de actuar: lo que vio el modelo puede haber cambiado desde el turno.
    await captura.refrescar();
    const v = propiasDesdeObservar > 0 ? captura.viva() : captura.vigente(observado);
    if (!v.ok) {
      const r: ResultadoEjecutorSesion = { ok: false, codigo: v.codigo, motivo: v.motivo };
      return r;
    }
    const r = await ejecutor(accion, opciones);
    if (r.ok) propiasDesdeObservar += 1;
    return r;
  };
}
