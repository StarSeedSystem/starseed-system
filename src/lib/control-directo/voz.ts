/* Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar) */
import { ventanaEcoMs } from "@/lib/aurora/anti-bucle-voz";
import { montarInterrupcionPorVoz } from "@/lib/aurora/interrumpir-por-voz";
import { speakWithConfiguredEngine } from "@/lib/aurora/tts-oss/speak-router";
import { isMobileDevice } from "@/lib/aurora/voice-autonomy";
import { respuestaSiNo } from "./confirmacion-voz";
import type { AjustesVozControl } from "./perfil";
import { detenerRespuestaActual, hablarRespuesta } from "./voz-respuesta";
import { esPalabraDeParada, limpiarTranscripcion } from "./voz-texto";

export function escucharPeticion(transcripcion: string): string {
  if (!transcripcion?.trim()) return "";
  let t = transcripcion.trim().toLowerCase();
  // Quita prefijos tipo "[ruido]" al inicio (corchetes y contenido)
  t = t.replace(/^\[[^\]]*\]\s*/, "").trim();
  // Quita cualquier otro corchete suelto restante
  t = t.replace(/[\[\]]/g, "").trim();
  // Reemplaza corridos de puntuación por espacio para no fusionar palabras
  t = t.replace(/[.,;!?]/g, " ").trim();
  return t;
}

export type OpcionesEscucha = {
  motor?: boolean;
  fuenteAudio?: string;
  alParcial?: (texto: string) => void;
  alFinal?: (texto: string) => void;
};

export function esComandoConocido(texto: string): boolean {
  const t = texto.trim().toLowerCase();
  const primerPalabra = t.split(/\s/)[0];
  const conocidos = new Set(["alta", "baja", "detener", "reanudar", "confirmar", "cancelar", "silencio", "empezar", "parar", "voz"]);
  return conocidos.has(primerPalabra);
}

// ── Parar por voz, contestar la pastilla y hablar encima (FVO1221F) ───────────

export type OrdenVoz = "parar" | "si" | "no";

/** Un «sí» por voz solo vale si TODA la frase afirma: «claro que no» o «si lo haces…» no aprueban. */
const AFIRMA = new Set("sí si vale adelante hazlo claro ok yes go ahead do it de acuerdo por supuesto favor naturalmente please".split(" "));

/** Qué ordena una transcripción con la sesión viva (`activa`: corre, está en pausa o espera la pastilla). */
export function decidirVoz(texto: string, s: { activa: boolean; pendiente: boolean; enEco?: boolean }): OrdenVoz | null {
  if (!s.activa) return null;
  if (esPalabraDeParada(texto)) return "parar";
  if (!s.pendiente) return null;
  const palabras = limpiarTranscripcion(texto).toLowerCase().replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean);
  const respuesta = respuestaSiNo(palabras.join(" "));
  // La propia voz de Astraura en el micrófono nunca aprueba.
  if (respuesta === "si") return !s.enEco && palabras.every((p) => AFIRMA.has(p)) ? "si" : null;
  return respuesta === "no" && palabras[0] !== "para" ? "no" : null; // «para qué sirve» no contesta
}

type Montaje = { soltar: () => void };

export interface DepsVozControl {
  hablar?: typeof speakWithConfiguredEngine;
  callar?: () => Promise<void>;
  montarCorte?: typeof montarInterrupcionPorVoz;
  abrirOido?: (alTexto: (texto: string) => void, idioma?: string) => Promise<Montaje | null>;
  /** Reloj de pared en ms: el mismo que usa el detector de interrupción. */
  reloj?: () => number;
}

/**
 * Oído de ESTA neurona (Whisper en el navegador): el audio nunca sale, con `soloLocal` o sin él. Solo se
 * abre si el modelo está cargado o la persona lo activó, y si nadie más usa ese oído (el orbe manda).
 */
async function abrirOidoLocal(alTexto: (texto: string) => void, idioma?: string): Promise<Montaje | null> {
  const { isModelReady, isOssSttEnabled, isOssSttListening, startOssStt } = await import("@/lib/aurora/stt-oss");
  if (isOssSttListening() || !(isModelReady() || isOssSttEnabled())) return null;
  const sesion = await startOssStt({ onResult: alTexto, lang: idioma });
  return sesion.isActive() ? { soltar: sesion.stop } : null;
}

/** Un micrófono que no se queda suelto: si se cierra antes de terminar de abrirse, se suelta al llegar. */
function crearMicro() {
  let actual: { montaje: Montaje | null } | null = null;
  return {
    abrir(pedir: () => Promise<Montaje | null>): void {
      if (actual) return;
      const turno: { montaje: Montaje | null } = { montaje: null };
      actual = turno;
      void pedir().then((m) => {
        if (actual === turno) turno.montaje = m;
        else m?.soltar();
      }).catch(() => { /* sin micrófono quedan Parar y Esc Esc */ });
    },
    cerrar(): void {
      const montaje = actual?.montaje;
      actual = null;
      montaje?.soltar();
    },
  };
}

/** Tope del micrófono de corte, por si un motor de voz no avisa de que acabó. */
const TOPE_CORTE_MS = 60_000;
/** Lo que tarda el oído en entregar un tramo: el eco llega tarde. */
const RETRASO_OIDO_MS = 1_500;

export type VozControl = ReturnType<typeof crearVozControl>;

/** La voz de una sesión: habla, se corta si la persona habla encima y oye las órdenes. */
export function crearVozControl(deps: DepsVozControl = {}) {
  const ahora = deps.reloj ?? (() => Date.now());
  const corte = crearMicro();
  const oido = crearMicro();
  let habla: symbol | null = null; // la respuesta que suena ahora
  let finHabla = -Infinity;
  let tope: ReturnType<typeof setTimeout> | undefined;

  const acabar = (cual = habla): void => {
    if (!cual || cual !== habla) return; // el fin tardío de una respuesta vieja no toca la nueva
    clearTimeout(tope);
    habla = null;
    finHabla = ahora();
    corte.cerrar();
  };
  const callar = (): Promise<void> => {
    acabar();
    return (deps.callar ?? detenerRespuestaActual)();
  };

  return {
    callar,
    /** Dice una respuesta; mientras suena, hablar encima la corta (la sesión sigue). */
    async hablar(texto: string, voz: AjustesVozControl): Promise<void> {
      const esta = Symbol("respuesta");
      const alEmpezar = (): void => {
        if (habla === esta) return;
        acabar();
        habla = esta;
        tope = setTimeout(() => acabar(esta), TOPE_CORTE_MS);
        corte.abrir(() => (deps.montarCorte ?? montarInterrupcionPorVoz)({ alInterrumpir: () => void callar(), movil: isMobileDevice(), inicioHabla: ahora() }));
      };
      const sono = await hablarRespuesta(texto, { voz }, (t, o) =>
        (deps.hablar ?? speakWithConfiguredEngine)(t, { ...o, onStart: alEmpezar, onEnd: () => { o?.onEnd?.(); acabar(esta); } }));
      if (!sono) acabar(esta);
    },
    /** ¿Lo oído ahora puede ser la propia voz de Astraura? */
    enEco: (): boolean => habla !== null || ahora() - finHabla < ventanaEcoMs({ movil: isMobileDevice() }) + RETRASO_OIDO_MS,
    escuchar: (alTexto: (texto: string) => void, idioma?: string): void => oido.abrir(() => (deps.abrirOido ?? abrirOidoLocal)(alTexto, idioma)),
    dejarDeEscuchar: (): void => oido.cerrar(),
  };
}