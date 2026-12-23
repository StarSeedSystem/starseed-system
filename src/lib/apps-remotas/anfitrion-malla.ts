// (AUD1117 · F5) Servidor de la malla para la ventana transmitida (§9): atiende
// `ventana.pedir` de otra neurona de la MISMA cuenta, abre la app con la sesión
// nativa de préstamo que la persona consiente (diálogo de la app) y transmite los
// fotogramas al cliente que ya existe (cliente.ts / ventana-remota.tsx).
// Sin petición no hace nada. Puro: el canal (mesh) y la captura llegan inyectados.
import { crearSesion, type Sesion } from "../recursos/sesion-prestamo";
import {
  crearAnfitrion,
  type Anfitrion,
  type Calidad,
  type FotogramaAnfitrion,
  type OrdenVentana,
  type PistaAnfitriona,
  type RespuestaVentana,
} from "./anfitrion";
import type { MensajeVentana } from "./cliente";
import { partirMensaje } from "./trozos";
import type { MeshHandle } from "@/lib/network/webrtc-mesh";

/** Lo que el anfitrión escucha por la malla (JSON): pedir, cortar y las entradas del cliente. */
export type MensajeAnfitrionMalla =
  | { t: "ventana.pedir"; sesion: string; app: string }
  | { t: "ventana.cortar"; sesion: string }
  | MensajeVentana;

/** Lo que contesta el anfitrión: SOLO al peer que pidió. */
export type MensajeServidorVentana =
  | { t: "ventana.aceptada"; sesion: string; app: string }
  | { t: "ventana.cuadro"; sesion: string; fotograma: FotogramaAnfitrion; calidad: Calidad }
  | { t: "ventana.denegado"; sesion: string; motivo: string }
  | { t: "ventana.aviso"; sesion: string; motivo: string }
  | { t: "ventana.cerrada"; sesion: string; motivo: string };

/** Configuración de captura que devuelve `abrir` (sesión nativa ya consentida). */
export type ConfigAnfitrion = {
  ventana?: string;
  duracionMs?: number;
  capturar: (orden: OrdenVentana) => RespuestaVentana | Promise<RespuestaVentana>;
  crearPista: (fps: number) => PistaAnfitriona;
  sesionNativa?: () => boolean;
  /** Cierra la sesión nativa: se llama siempre que la transmisión acaba, o si no llega a empezar. */
  soltar?: () => void;
};

export type DepsAnfitrionMalla = {
  cuentaActual: () => string | null;
  cuentaDe: (de: string) => string | null;
  abrir: (pedido: { de: string; app: string }) => Promise<ConfigAnfitrion | null>;
  enviar: (de: string, mensaje: MensajeServidorVentana) => void;
  /** (UNI1223A) ¿Marcó la persona esta app como utilizable desde sus otras neuronas? Sin la función, todas. */
  prestable?: (app: string) => boolean;
  /** ¿Cabe otro fotograma en el canal? Con la cola llena se espera en vez de acumular retraso. */
  hayHueco?: (de: string) => boolean;
  /** Explica un fallo del aparato en palabras para quien usa la ventana. */
  explicar?: (error: unknown) => string;
  fps: number;
  anchoMax: number;
  anchoBanda?: () => number;
  reloj?: () => number;
  alEmpezar?: () => void;
  alTerminar?: () => void;
};

export type EstadoAnfitrionMalla = { activo: boolean; de: string | null; sesion: string | null; app: string | null; cuadros: number };

export type AnfitrionMalla = {
  atender(de: string, mensaje: unknown): Promise<boolean>;
  tic(ahora?: number): Promise<boolean>;
  estado(): EstadoAnfitrionMalla;
  cortar(motivo?: string): void;
  /** La neurona `de` se desconectó: cierra lo que usaba o cancela lo que esperaba. */
  seFue(de: string): void;
};

const DURACION_MS = 120_000;
/** Capturas seguidas que pueden fallar antes de cerrar la transmisión. */
const FALLOS_MAX = 5;
/** Bytes en cola a partir de los que no se manda otro fotograma. */
const COLA_MAX = 512 * 1024;

const explicarError = (e: unknown): string =>
  (typeof e === "string" ? e : e instanceof Error ? e.message : "").replace(/^prestamo:[a-z-]+ · /, "") || "El otro aparato no pudo hacerlo.";

function texto(v: unknown): string | null {
  return typeof v === "string" && v ? v : null;
}

/** Lee un mensaje del canal (texto JSON u objeto ya listo); `null` si no vale. */
export function parseMensajeAnfitrion(dato: unknown): MensajeAnfitrionMalla | null {
  let m: unknown = dato;
  if (typeof m === "string") {
    try { m = JSON.parse(m) as unknown; } catch { return null; }
  }
  if (typeof m !== "object" || m === null) return null;
  const o = m as Record<string, unknown>;
  const sesion = texto(o.sesion);
  if (!sesion) return null;
  if (o.t === "ventana.pedir") {
    const app = texto(o.app);
    return app ? { t: "ventana.pedir", sesion, app } : null;
  }
  if (o.t === "ventana.cortar") return { t: "ventana.cortar", sesion };
  if (o.t === "ventana.entrada" && typeof o.entrada === "object" && o.entrada !== null) return m as MensajeVentana;
  return null;
}

/** Crea el servidor de ventanas de esta neurona. Nada corre hasta que llegue `ventana.pedir`. */
export function crearAnfitrionMalla(deps: DepsAnfitrionMalla): AnfitrionMalla {
  const reloj = deps.reloj ?? (() => Date.now());
  const explicar = deps.explicar ?? explicarError;
  let vivo: { de: string; app: string; sesionId: string; anfitrion: Anfitrion; soltar?: () => void; fallos: number } | null = null;
  /** Petición que espera el diálogo de la persona; `cancelada` si quien pidió se fue mientras tanto. */
  let pendiente: { de: string; sesion: string; cancelada: boolean } | null = null;
  let ocupado = false;

  function cerrar(motivo: string): void {
    const era = vivo;
    if (!era) return;
    vivo = null;
    era.anfitrion.parar();
    era.soltar?.();
    deps.enviar(era.de, { t: "ventana.cerrada", sesion: era.sesionId, motivo });
    deps.alTerminar?.();
  }

  async function atender(de: string, mensaje: unknown): Promise<boolean> {
    const m = parseMensajeAnfitrion(mensaje);
    if (!m) return false;
    if (m.t === "ventana.entrada") {
      if (!vivo || vivo.de !== de || vivo.sesionId !== m.sesion) return false;
      const era = vivo;
      try {
        if (!(await era.anfitrion.entrada(m.entrada, reloj())) && vivo === era) cerrar("La sesión de préstamo terminó.");
      } catch (e) {
        // La ventana tapada, sin foco o con una contraseña delante: la sesión sigue y se dice por qué no.
        if (vivo === era) deps.enviar(de, { t: "ventana.aviso", sesion: era.sesionId, motivo: explicar(e) });
      }
      return true;
    }
    if (m.t === "ventana.cortar") {
      if (pendiente && pendiente.de === de && pendiente.sesion === m.sesion) {
        pendiente.cancelada = true;
        return true;
      }
      if (!vivo || vivo.de !== de || vivo.sesionId !== m.sesion) return false;
      cerrar("Cortada por quien la usaba.");
      return true;
    }
    return pedir(de, m);
  }

  async function pedir(de: string, m: { sesion: string; app: string }): Promise<boolean> {
    const cuenta = deps.cuentaActual();
    const denegar = (motivo: string): boolean => {
      deps.enviar(de, { t: "ventana.denegado", sesion: m.sesion, motivo });
      return true;
    };
    if (!cuenta || deps.cuentaDe(de) !== cuenta) return denegar("Solo una neurona de tu cuenta puede pedir esta ventana.");
    if (deps.prestable && !deps.prestable(m.app)) return denegar(`«${m.app}» no está marcada para usarse desde otras neuronas en ese aparato.`);
    if (vivo) return denegar("Ya se está transmitiendo una ventana.");
    if (pendiente) return denegar("Ya hay una petición esperando respuesta en ese aparato.");
    const turno = { de, sesion: m.sesion, cancelada: false };
    pendiente = turno;
    let cfg: ConfigAnfitrion | null;
    try {
      cfg = await deps.abrir({ de, app: m.app });
    } catch (e) {
      return denegar(explicar(e));
    } finally {
      pendiente = null;
    }
    if (!cfg) return denegar("La ventana no se abrió: la persona no prestó la sesión.");
    if (turno.cancelada) {
      cfg.soltar?.();
      return true;
    }
    const ahora = reloj();
    const sesion: Sesion = crearSesion(
      { anfitrion: de, invitado: de, alcance: { tipo: "app", id: m.app }, duracionMs: cfg.duracionMs ?? DURACION_MS, ahora },
      () => m.sesion
    );
    const anfitrion = crearAnfitrion({
      ventana: cfg.ventana ?? m.app,
      capturar: cfg.capturar,
      crearPista: cfg.crearPista,
      sesion: () => sesion,
      sesionNativa: cfg.sesionNativa,
      fps: deps.fps,
      anchoMax: deps.anchoMax,
      medirAnchoBanda: deps.anchoBanda,
      reloj,
      dibujar: (fotograma, calidad) => {
        deps.enviar(de, { t: "ventana.cuadro", sesion: m.sesion, fotograma, calidad });
      },
    });
    if (!anfitrion.arrancar(ahora).transmitiendo) {
      anfitrion.parar();
      cfg.soltar?.();
      return denegar("La transmisión no se pudo arrancar.");
    }
    vivo = { de, app: m.app, sesionId: m.sesion, anfitrion, soltar: cfg.soltar, fallos: 0 };
    deps.enviar(de, { t: "ventana.aceptada", sesion: m.sesion, app: m.app });
    deps.alEmpezar?.();
    return true;
  }

  return {
    atender,
    async tic(ahora = reloj()): Promise<boolean> {
      const era = vivo;
      if (!era) return false;
      // Una captura a la vez, y ninguna mientras el canal no haya vaciado la anterior.
      if (ocupado || (deps.hayHueco && !deps.hayHueco(era.de))) return true;
      ocupado = true;
      try {
        const ok = await era.anfitrion.paso(ahora);
        if (!ok && vivo === era) cerrar("La transmisión terminó.");
        era.fallos = 0;
        return ok;
      } catch (e) {
        era.fallos += 1;
        if (era.fallos >= FALLOS_MAX && vivo === era) cerrar(explicar(e));
        return vivo === era;
      } finally {
        ocupado = false;
      }
    },
    estado(): EstadoAnfitrionMalla {
      if (!vivo) return { activo: false, de: null, sesion: null, app: null, cuadros: 0 };
      return { activo: true, de: vivo.de, sesion: vivo.sesionId, app: vivo.app, cuadros: vivo.anfitrion.estado(reloj()).cuadros };
    },
    cortar(motivo = "Cortada desde esta neurona."): void {
      cerrar(motivo);
    },
    seFue(de): void {
      if (pendiente?.de === de) pendiente.cancelada = true;
      if (vivo?.de === de) cerrar("Se perdió la neurona que usaba la ventana.");
    },
  };
}

/** Conecta el servidor al mesh compartido: escucha `ventana.*` y contesta SOLO al peer que pidió. */
export function adjuntarAnfitrionMalla(mesh: MeshHandle, deps: Omit<DepsAnfitrionMalla, "enviar">): { servidor: AnfitrionMalla; parar: () => void } {
  let mensajes = 0;
  /** Último fotograma entregado: una ventana quieta no gasta red. */
  let entregado: { sesion: string; datos: unknown } | null = null;
  const servidor = crearAnfitrionMalla({
    hayHueco: (de) => (mesh.bufferedAmount?.(de) ?? 0) < COLA_MAX,
    ...deps,
    enviar: (de, m) => {
      const datos = m.t === "ventana.cuadro" ? m.fotograma.datos : undefined;
      if (datos !== undefined && entregado?.sesion === m.sesion && entregado.datos === datos) return;
      const partes = partirMensaje(JSON.stringify(m), m.sesion, (mensajes += 1));
      const llego = partes.length > 0 && partes.every((parte) => mesh.sendToPeer(de, parte));
      if (datos !== undefined && llego) entregado = { sesion: m.sesion, datos };
    },
  });
  const baja = mesh.onPeer({
    onMessage: (de, data) => {
      void servidor.atender(de, parseMensajeAnfitrion(data));
    },
    onState: (p) => {
      if (p.state === "connected") return;
      servidor.seFue(p.deviceId);
    },
  });
  return { servidor, parar: baja };
}
