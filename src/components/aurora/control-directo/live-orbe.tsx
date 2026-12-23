"use client";

/**
 * «Hablar y mirar»: el interruptor de la conversación hablada en la caja del control directo (FFL1222C, FF-APP-25).
 * Dice qué hace Astraura, la última frase entendida y por dónde va la voz. El micrófono, solo con este gesto.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar): el interruptor Live de
 * `app/Sources/FreefallApp/PopoverView.swift`. Escrito desde el encargo: falta cotejarlo con el original.
 */

import { AudioLines, Brain, Ear, Loader2, MousePointer2, Pause, ShieldAlert, ShieldCheck, Square, Volume2, type LucideIcon } from "lucide-react";
import { useEffect, type MouseEvent } from "react";
import { cn } from "@/lib/utils";
import { admiteEntrada, type ControladorControlUI, type EstadoControlUI, type VistaLive } from "@/lib/control-directo/control-ui";
import type { OidoLive } from "@/lib/control-directo/live";
import { leerAjustesControl } from "@/lib/control-directo/perfil";

const VISTA: Readonly<Record<Exclude<VistaLive["estado"], "cerrado">, { texto: string; Icono: LucideIcon; anima?: string }>> = {
  abriendo: { texto: "Abriendo el micrófono", Icono: Loader2, anima: "motion-safe:animate-spin" },
  escuchando: { texto: "Escuchando", Icono: Ear, anima: "motion-safe:animate-pulse" },
  pensando: { texto: "Pensando", Icono: Brain, anima: "motion-safe:animate-pulse" },
  hablando: { texto: "Hablando", Icono: Volume2, anima: "motion-safe:animate-pulse" },
  actuando: { texto: "Actuando", Icono: MousePointer2, anima: "motion-safe:animate-pulse" },
  "en-pausa": { texto: "En pausa", Icono: Pause },
};

const sinOido = (motivo: string): Error => Object.assign(new Error(motivo), { name: "SinOido" });

/** Lo que se guarda de antes de hablar, para no perder la primera sílaba (bloques de unos 40 ms). */
const BLOQUES_PREVIOS = 8;
const SILENCIO_FIN_MS = 700;

/**
 * El oído de esta neurona: un solo micrófono que da los bloques a Live (para cortar al hablar encima) y, al acabar
 * cada frase, su texto con Whisper en el navegador. El audio no sale de aquí. `alCaer`: el micrófono desapareció.
 */
function oidoDeEstaNeurona(alCaer: () => void): OidoLive {
  return {
    async abrir({ audio, texto }) {
      const [stt, { isOssSttEnabled }, { crearDetectorHabla }] = await Promise.all([
        import("@/lib/aurora/stt-oss/oss-stt"), import("@/lib/aurora/stt-oss/opt-in"), import("@/lib/control-directo/voz-vad"),
      ]);
      if (stt.isOssSttListening()) throw sinOido("El orbe ya está escuchando. Apaga su micrófono y vuelve a pulsar.");
      // La descarga la decide la persona: sin el modelo activado no se baja nada.
      if (!stt.isModelReady() && !isOssSttEnabled()) throw sinOido("Falta el oído de este aparato. Actívalo en la configuración de Aurora, en Sentidos › Escucha: «Transcribir en local con Whisper OSS». Después, vuelve a pulsar.");
      if (!(await stt.loadModel())) throw sinOido("No he podido cargar el oído de este aparato. Mira la conexión y vuelve a pulsar.");
      const flujo = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      const soltarFlujo = (): void => flujo.getTracks().forEach((p) => { p.onended = null; p.stop(); });
      try {
        const ctx = new AudioContext();
        const hz = ctx.sampleRate;
        const nodo = ctx.createScriptProcessor(hz > 41_000 ? 2048 : 512, 1, 1); // 50 ms como mucho
        const bloqueMs = ((hz > 41_000 ? 2048 : 512) / hz) * 1000;
        const detector = crearDetectorHabla({ umbralDb: -45, bloqueMs, bloquesSilencioConsecutivos: Math.ceil(SILENCIO_FIN_MS / bloqueMs), topeMs: 30_000 });
        const { idioma } = leerAjustesControl().voz;
        let tramo: Float32Array[] = [];
        let abierto = true;
        let cola = Promise.resolve();
        const transcribir = (partes: Float32Array[]) => async (): Promise<void> => {
          const pcm = new Float32Array(partes.reduce((n, p) => n + p.length, 0));
          partes.reduce((n, p) => (pcm.set(p, n), n + p.length), 0);
          const dicho = abierto ? await stt.transcribirTramo(pcm, hz, idioma === "auto" ? undefined : idioma) : null;
          if (dicho && abierto) texto({ texto: dicho, confianza: 1, timestamp: Date.now(), esFinal: true });
        };
        nodo.onaudioprocess = (ev) => {
          const m = new Float32Array(ev.inputBuffer.getChannelData(0)); // el navegador reutiliza el suyo
          audio(m, hz);
          const v = detector.procesarBloque(m, hz);
          tramo.push(m);
          if (v.finDetectado) {
            cola = cola.then(transcribir(tramo));
            tramo = [];
            detector.reiniciar();
          } else if (!v.hablando) tramo = tramo.slice(-BLOQUES_PREVIOS);
        };
        ctx.createMediaStreamSource(flujo).connect(nodo);
        nodo.connect(ctx.destination); // sin destino no corre; no escribe nada, así que no suena
        if (ctx.state === "suspended") void ctx.resume();
        flujo.getTracks().forEach((p) => { p.onended = alCaer; });
        return { soltar: () => { abierto = false; nodo.onaudioprocess = null; nodo.disconnect(); soltarFlujo(); void ctx.close().catch(() => {}); } };
      } catch (e) {
        soltarFlujo();
        throw e;
      }
    },
  };
}

export interface LiveOrbeProps {
  estado: EstadoControlUI;
  controlador: ControladorControlUI;
  /** Por defecto, el oído de esta neurona. */
  oido?: OidoLive;
  /** Pruebas: aceptar eventos sintéticos como de la persona. */
  confiarSinteticos?: boolean;
}

/** Un solo botón, que cambia de papel: así el foco no se pierde al encender ni al parar. */
export function LiveOrbe({ estado: s, controlador: c, oido, confiarSinteticos = false }: LiveOrbeProps) {
  const live = s.live;
  const vista = live && live.estado !== "cerrado" ? VISTA[live.estado] : null;
  const ocupada = !vista && (admiteEntrada(s) || s.pendiente !== null);

  // Sin este panel a la vista no hay micrófono abierto.
  useEffect(() => () => void c.apagarLive(), [c]);

  const pulsar = (e: MouseEvent<HTMLButtonElement>) => {
    if (vista) return c.detener();
    // Ni el agente ni otro programa pueden encender el micrófono: hace falta la mano de la persona.
    if (!confiarSinteticos && !e.nativeEvent.isTrusted) return;
    void c.encenderLive(oido ?? oidoDeEstaNeurona(() => c.apagarLive("El micrófono se ha desconectado. He cerrado la conversación.")));
  };
  const Via = live?.empresa || live?.salida ? ShieldAlert : ShieldCheck;

  return (
    <section aria-label="Hablar y mirar" className={cn("rounded-xl", vista && "space-y-2 border border-cyan-300/30 bg-cyan-500/10 p-2")}>
      <div className="flex flex-wrap items-center gap-2">
        <p role="status" className="flex min-w-0 flex-1 basis-32 items-center gap-2 text-[13px] font-medium text-cyan-50 empty:sr-only">
          {vista && <vista.Icono aria-hidden className={cn("h-4 w-4 shrink-0", vista.anima)} />}
          {vista && <span data-testid="estado-live">{vista.texto}</span>}
        </p>
        <button
          type="button"
          onClick={pulsar}
          disabled={ocupada}
          aria-label={vista ? "Parar la conversación" : undefined}
          className={cn(
            "inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-[13px] font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-60 motion-reduce:transition-none",
            vista ? "border-rose-400/50 bg-rose-500/20 text-rose-50 hover:bg-rose-500/30" : "w-full border-cyan-300/40 bg-cyan-500/15 text-cyan-50 hover:bg-cyan-500/25",
          )}
        >
          {vista ? <Square aria-hidden className="h-4 w-4 shrink-0" /> : <AudioLines aria-hidden className="h-4 w-4 shrink-0" />}
          {vista ? "Parar" : "Hablar y mirar"}
        </button>
      </div>
      {ocupada && <p className="mt-1 text-[12px] leading-snug text-white/70">Podrás hablar cuando acabe o pares lo que está en marcha.</p>}
      {vista && live?.entendida && (
        <p className="break-words text-[13px] leading-snug text-white">
          <span className="text-white/70">He entendido: </span>
          <q>{live.entendida}</q>
        </p>
      )}
      {vista && live && live.estado !== "abriendo" && (
        <p className="flex items-start gap-1.5 text-[12px] leading-snug text-white/80">
          <Via aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">
            {live.empresa ? `Tu voz va a ${live.empresa}.` : "Tu voz no sale de este aparato."} {live.salida}
          </span>
        </p>
      )}
      <p role="status" className="break-words text-[12px] leading-snug text-amber-100 [&:not(:empty)]:mt-1.5">{live?.aviso}</p>
    </section>
  );
}
