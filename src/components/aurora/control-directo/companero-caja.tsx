"use client";

/**
 * La caja del control directo: pedir (escrito o dictado), el modo, el plan con su veredicto línea a
 * línea, la pastilla de confirmación, Parar / Reanudar, el aviso «qué sale de este aparato» y, tras el
 * primer ensayo, la elección del modo.
 *
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar):
 * `app/Sources/FreefallApp/PopoverView.swift` (cabecera con estado, campo «Ask Freefall to do
 * something», selector de modo con nota, tarea en curso con pasos y Stop, tarjeta de respuesta),
 * `BuddyViews.swift` (`ConfirmPill`: cuenta atrás visible, Cancel / Now, la cuenta se para con el
 * ratón encima, sin respuesta no se hace; los eventos sintéticos no aprueban) y `Disclosure.swift`.
 *
 * Superficie propia (`data-control-directo`): el ejecutor nunca actúa sobre ella.
 */

import { Check, ChevronDown, Mic, MousePointer2, Play, Repeat, Send, Settings2, ShieldAlert, ShieldCheck, Square, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, FormEvent, MouseEvent } from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { guardarRutina } from "@/lib/dock/funciones-basicas";
import { PALABRA_ESTADO, type ControladorControlUI, type EstadoControlUI, type LineaPlanUI } from "@/lib/control-directo/control-ui";
import {
  ETIQUETA_MODO,
  EVENTO_AJUSTES_CONTROL,
  NOTA_MODO,
  leerAjustesControl,
  receptoresSinConsentimiento,
  type AjustesControlDirecto,
  tipoDestinoDe,
} from "@/lib/control-directo/perfil";
import { NADA_SALE, queSeEnvia, type CapaUsada } from "@/lib/control-directo/privacidad";
import type { ModoCompuerta } from "@/lib/control-directo/compuerta";
import { colorDe } from "@/lib/neurons/color-publico";
import { TareasCaja } from "./tareas-caja";

const ETIQUETA_VEREDICTO: Record<LineaPlanUI["veredicto"], { texto: string; clase: string }> = {
  permitir: { texto: "haría", clase: "border-emerald-400/40 bg-emerald-500/15 text-emerald-100" },
  confirmar: { texto: "preguntaría", clase: "border-amber-400/40 bg-amber-500/15 text-amber-100" },
  denegar: { texto: "no", clase: "border-rose-400/40 bg-rose-500/15 text-rose-100" },
  rechazada: { texto: "no entendida", clase: "border-rose-400/40 bg-rose-500/10 text-rose-100" },
  omitida: { texto: "omitida", clase: "border-white/15 bg-white/5 text-white/60" },
  repetida: { texto: "repetida", clase: "border-white/15 bg-white/5 text-white/60" },
  replanificar: { texto: "replanea", clase: "border-sky-400/40 bg-sky-500/10 text-sky-100" },
};

function textoVeredicto(l: LineaPlanUI): string {
  if (l.ejecutada) return "hecha";
  if (!l.simulada && l.veredicto === "permitir") return "lista";
  return ETIQUETA_VEREDICTO[l.veredicto]?.texto ?? l.veredicto;
}

/** ¿Lo hizo una persona? Los eventos sintéticos (de otra app o del propio agente) no aprueban. */
export function esEntradaReal(e: { isTrusted?: boolean } | null | undefined, confiarSinteticos: boolean): boolean {
  return confiarSinteticos || !!e?.isTrusted;
}

/** Las capas que usa hoy una sesión de la caja (el anclaje visual todavía no entra). */
const CAPAS_SESION: readonly CapaUsada[] = [{ rol: "reflejo" }, { rol: "decisor" }, { rol: "planificador" }];
/** El micrófono de la caja usa el dictado del navegador, que puede mandar el audio a su proveedor. */
const DICTADO: CapaUsada = { rol: "oido", motor: "navegador" };

const MODOS_ELEGIBLES:Array<Exclude<ModoCompuerta, "ensayo">> = ["guia", "fondo", "conducir"];
const BOTON = "inline-flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-xl px-3 text-[12px] font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-45";

type Reconocedor = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string; isFinal: boolean }>> }) => void) | null;
  onend: (() => void) | null;
  onerror: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function crearReconocedor(): Reconocedor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: new () => Reconocedor; webkitSpeechRecognition?: new () => Reconocedor };
  const C = w.SpeechRecognition ?? w.webkitSpeechRecognition;
  if (!C) return null;
  try {
    return new C();
  } catch {
    return null;
  }
}

const OFERTA_MODELO = "Ahora mismo Astraura solo puede ensayar: instala BitNet o Laya desde la Librería";

/** ¿Este servidor local puede escribir el plan? Debe listar modelos; en Ollama, el que pide la cadena. */
async function sondearPlanificador(url: string): Promise<boolean> {
  try {
    const r = await fetch(`${url}/models`, { signal: AbortSignal.timeout(800) });
    if (!r.ok) return false;
    const { data } = (await r.json()) as { data?: Array<{ id?: string }> };
    const { MODELO_LOCAL_POR_DEFECTO } = await import("@/lib/control-directo/planificador");
    return !!data?.length && (!url.includes(":11434") || data.some((m) => m.id === MODELO_LOCAL_POR_DEFECTO));
  } catch {
    return false;
  }
}

/** La nube permitida cuenta solo con red; si no, se revisan los planificadores de esta neurona. */
async function hayPlanificadorReal(a: AjustesControlDirecto, sondear: (url: string) => Promise<boolean>): Promise<boolean> {
  const soloLocal = a.privacidad.soloLocal || a.capas.planificador === "local";
  if (!soloLocal && navigator.onLine) return true;
  const [{ ESPECS_LOCALES_POR_DEFECTO, resolverEspec }, { revisarCapas }] = await Promise.all([
    import("@/lib/control-directo/planificador"),
    import("@/lib/control-directo/diagnostico"),
  ]);
  const capas = ESPECS_LOCALES_POR_DEFECTO.flatMap((spec) => {
    const d = resolverEspec(spec).destino;
    return d.tipo === "local" ? [{ nombre: spec, url: d.baseUrl, objetivoMs: 800 }] : [];
  });
  const revision = await revisarCapas(capas, { transporte: { ping: (url: string) => sondear(url) }, reloj: () => Date.now() });
  return Object.values(revision).some((x) => x.responde);
}

export interface CompaneroCajaProps {
  estado: EstadoControlUI;
  controlador: ControladorControlUI;
  /** Pruebas: aceptar eventos sintéticos como de la persona. */
  confiarSinteticos?: boolean;
  /** Pruebas: cómo se comprueba que un planificador local responde. */
  sondear?: (url: string) => Promise<boolean>;
}

export function CompaneroCaja({ estado: s, controlador: c, confiarSinteticos = false, sondear = sondearPlanificador }: CompaneroCajaProps) {
  const [soloDemo, setSoloDemo] = useState(false);
  const [texto, setTexto] = useState("");
  const [escuchando, setEscuchando] = useState(false);
  /** La petición en curso entró por voz: su audio cuenta en «qué se envía». */
  const [dictada, setDictada] = useState(false);
  const [ajustes, setAjustes] = useState<AjustesControlDirecto | null>(null);
  const reconocedor = useRef<Reconocedor | null>(null);
  /** Reconocedor continuo durante la sesión corriendo (para parada por voz y confirmación por voz). */
  const reconocedorContinuo = useRef<Reconocedor | null>(null);
  /** Montaje de barge-in activo (interrupción por voz mientras Astraura habla). */
  const bargeInMontaje = useRef<{ soltar: () => void } | null>(null);
  const entrada = useRef<HTMLInputElement | null>(null);
  const [puedeDictar, setPuedeDictar] = useState(false);
  const [mostrandoSelector, setMostrandoSelector] = useState(false);
  const [neuronaSeleccionada, setNeuronaSeleccionada] = useState({ nombre: "", color: "#007fff" });
  const [destino, setDestino] = useState<string | null>(null);
  const [neuronaDestino, setNeuronaDestino] = useState<string | null>(null);

  useEffect(() => {
    setAjustes(leerAjustesControl());
    setPuedeDictar(crearReconocedor() !== null);
  }, [s.avisoSalida, s.eligiendoModo, s.abierta, s.corriendo]);

  useEffect(() => {
    if (s.abierta) entrada.current?.focus();
  }, [s.abierta]);

  useEffect(() => () => {
    reconocedor.current?.stop();
    reconocedorContinuo.current?.stop();
    bargeInMontaje.current?.soltar();
  }, []);

  // ── Escucha continua durante la sesión corriendo (parada por voz + confirmación por voz) ──
  useEffect(() => {
    if (!s.corriendo) {
      reconocedorContinuo.current?.stop();
      reconocedorContinuo.current = null;
      return;
    }
    const r = crearReconocedor();
    if (!r) return;
    reconocedorContinuo.current = r;
    r.lang = typeof navigator !== "undefined" && navigator.language ? navigator.language : "es-ES";
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (ev) => {
      const finalText = Array.from(ev.results)
        .filter((x) => x[0]?.isFinal)
        .map((x) => x[0]?.transcript ?? "")
        .join(" ")
        .trim();
      if (finalText) {
        const manejada = c.procesarTranscripcionVoz(finalText);
        if (!manejada) {
          // Si no fue parada ni confirmación, podríamos añadirla al campo de texto
          // pero en una sesión corriendo no se edita la petición inicial.
        }
      }
    };
    r.onend = () => {
      if (s.corriendo && reconocedorContinuo.current === r) {
        try { r.start(); } catch { /* se paró, no se reinicia */ }
      }
    };
    r.onerror = () => { /* error silencioso, el watchdog lo maneja */ };
    try {
      r.start();
    } catch {
      reconocedorContinuo.current = null;
    }
    return () => {
      reconocedorContinuo.current?.stop();
      reconocedorContinuo.current = null;
    };
  }, [s.corriendo, c]);

  // ── Barge-in: interrumpe la voz de Astraura si la persona habla encima ──
  useEffect(() => {
    if (s.dicho && s.corriendo && !bargeInMontaje.current) {
      // Astraura acaba de decir algo durante una sesión: monta barge-in (solo si no hay uno activo)
      void c.montarBargeIn({
        alInterrumpir: () => c.detener("Interrumpido por voz"),
      }).then((montaje) => {
        bargeInMontaje.current = montaje;
      });
    } else if ((!s.dicho || !s.corriendo) && bargeInMontaje.current) {
      // Astraura calló o la sesión terminó: suelta el barge-in
      bargeInMontaje.current.soltar();
      bargeInMontaje.current = null;
    }
  }, [s.dicho, s.corriendo, c]);

  // Sin planificador real se dice siempre. Se revisa al abrir, al acabar, al volver y al cambiar ajustes o red.
  useEffect(() => {
    if (!s.abierta || s.corriendo) return;
    let vivo = true;
    const revisar = () =>
      void hayPlanificadorReal(leerAjustesControl(), sondear).then((hay) => {
        if (vivo) setSoloDemo(!hay);
      });
    revisar();
    const eventos = ["focus", "online", "offline", EVENTO_AJUSTES_CONTROL];
    eventos.forEach((e) => window.addEventListener(e, revisar));
    return () => {
      vivo = false;
      eventos.forEach((e) => window.removeEventListener(e, revisar));
    };
  }, [s.abierta, s.corriendo, sondear]);

  const enviar = (e?: FormEvent) => {
    e?.preventDefault();
    const t = texto.trim();
    if (!t || s.corriendo) return;
    setDictada(false);
    void c.pedir(t, { neuronaDestino: neuronaDestino ?? undefined });
  };

  const dictar = () => {
    if (escuchando) {
      reconocedor.current?.stop();
      return;
    }
    const r = crearReconocedor();
    if (!r) return;
    reconocedor.current = r;
    r.lang = typeof navigator !== "undefined" && navigator.language ? navigator.language : "es-ES";
    r.interimResults = false;
    r.onresult = (ev) => {
      const dicho = Array.from(ev.results).map((x) => x[0]?.transcript ?? "").join(" ").trim();
      if (dicho) {
        setTexto(dicho);
        void c.pedir(dicho, { neuronaDestino: neuronaDestino ?? undefined });
      }
    };
    r.onend = () => setEscuchando(false);
    r.onerror = () => setEscuchando(false);
    try {
      r.start();
      setEscuchando(true);
      setDictada(true);
    } catch {
      setEscuchando(false);
    }
  };

  /** Graba lo que hizo esta sesión con el nombre de la petición; aparece en el editor del dock (FTA1221G). */
  const guardarComoRutina = async () => {
    try {
      // Arrastra el motor: se carga solo al pulsar.
      const { rutinaDeSesion } = await import("@/lib/control-directo/rutinas");
      const rutina = rutinaDeSesion(s, s.peticion);
      if (rutina.pasos.length === 0 || !guardarRutina(rutina)) throw new Error("sin guardar");
      const fuera = s.plan.filter((l) => l.ejecutada).length - rutina.pasos.length;
      const aviso = fuera > 0 ? ` Pasos que no se guardaron: ${fuera} (llevan una clave o pasan de 40).` : "";
      toast.success(`Rutina «${rutina.nombre}» guardada en esta neurona. Fíjala desde el editor del dock.${aviso}`);
    } catch {
      toast.error("No se pudo guardar la rutina.");
    }
  };

  const activa = s.corriendo || s.pendiente !== null;
  const sePuedeGrabar = !activa && (s.final === "done" || s.final === "unverified") && s.plan.some((l) => l.ejecutada);
  const conducirPermitido = ajustes?.conducirPermitido ?? false;
  const receptores = ajustes ? receptoresSinConsentimiento(ajustes) : [];
  const capasEnUso = [...(escuchando || dictada ? [DICTADO] : []), ...(activa ? CAPAS_SESION : [])];
  const fraseSalida = ajustes && capasEnUso.length > 0 ? queSeEnvia(ajustes, capasEnUso).frase : null;
  const nadaSale = fraseSalida === NADA_SALE;

  return (
    <section
      data-control-directo=""
      role="dialog"
      aria-modal="false"
      aria-label="Control directo de Astraura"
      className="fixed bottom-24 right-4 z-[85] flex max-h-[min(36rem,calc(100vh-8rem))] w-[23rem] max-w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-[22px] border border-white/12 bg-zinc-950/75 text-white shadow-2xl shadow-black/50 backdrop-blur-2xl"
    >
      {/* Filo Trinity (azul · rojo · verde · ámbar). */}
      <div aria-hidden className="h-[2px] w-full shrink-0 bg-gradient-to-r from-[#007FFF] via-[#39FF14] to-[#FFBF00] opacity-80" />

      {/* Cabecera: estado, neurona que actúa, ajustes, cerrar. */}
      <header className="flex items-center gap-2 px-3.5 pt-3">
        <span aria-hidden className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: neuronaSeleccionada.color || s.neurona.color, boxShadow: `0 0 10px ${neuronaSeleccionada.color || s.neurona.color}` }} />
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-semibold leading-tight">Control directo · Astraura</h2>
          <p className="truncate text-[11px] text-white/60">
            <span data-testid="estado-companero">{PALABRA_ESTADO[s.estado]}</span> · en             <span style={{ color: neuronaSeleccionada.color || s.neurona.color }}>{neuronaSeleccionada.nombre || s.neurona.nombre}</span> · {ETIQUETA_MODO[s.modo]}
          </p>
        </div>
        <button
          type="button"
          className={cn(BOTON, "px-0 text-white/60 hover:bg-white/10 hover:text-white")}
          aria-label="Ajustes del control directo"
          title="Ajustes › Astraura › Control directo"
          onClick={() => {
            try {
              window.dispatchEvent(new CustomEvent("starseed:open-astraura-config", { detail: { section: "control" } }));
            } catch {
              /* noop */
            }
          }}
        >
          <Settings2 className="h-4 w-4" />
        </button>
        <button type="button" className={cn(BOTON, "px-0 text-white/60 hover:bg-white/10 hover:text-white")} aria-label="Cerrar el control directo" onClick={() => c.cerrar()}>
          <X className="h-4 w-4" />
        </button>
      </header>

      {/* Anuncios para lectores de pantalla (máx. uno por segundo). */}
      <p className="sr-only" role="status" aria-live="polite">
        {s.anuncio}
      </p>

      {s.avisoAtajo && (
        <div className="space-y-1.5 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-[11.5px] leading-snug" role="status" aria-label="Aviso">
          <p className="font-semibold text-amber-50">Aviso</p>
          <p className="text-amber-50/85">{s.avisoAtajo}</p>
          <button
            type="button"
            className="text-amber-50 underline hover:text-amber-400"
            aria-label="Cerrar aviso"
            onClick={() => {
              c.limpiarAvisos();
            }}
          >
            Cerrar
          </button>
        </div>
      )}

      {s.avisoActualizacion && !s.avisoAtajo && (
        <div role="status" className="space-y-1.5 rounded-xl border border-sky-400/40 bg-sky-500/10 p-2.5 text-[11.5px] leading-snug" aria-label="Actualización disponible">
          <p className="font-semibold text-sky-50">Actualización</p>
          <p className="text-sky-50/85">{s.avisoActualizacion}</p>
          <a
            href="https://starseed-os.vercel.app/library"
            target="_blank"
            rel="noopener noreferrer"
            className="text-sky-50 underline hover:text-sky-400"
          >
            Ver en la Librería
          </a>
        </div>
      )}

      <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto px-3.5 pb-3.5 pt-2.5">
        {soloDemo && (
          <div role="region" aria-label="Oferta de modelo real" className="space-y-2 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-[11.5px] leading-snug">
            <p className="break-words font-semibold text-amber-50">{OFERTA_MODELO}</p>
            <p className="break-words text-amber-50/80">Laya solo decide: el plan lo escribe un modelo como BitNet.</p>
            <div className="flex flex-wrap gap-1.5">
              <Link href="/library?q=BitNet" className={cn(BOTON, "flex-1 cursor-pointer bg-amber-500/80 text-zinc-950 hover:bg-amber-400 motion-reduce:transition-none")}>
                Instalar BitNet
              </Link>
              <Link href="/library?q=laya" className={cn(BOTON, "flex-1 cursor-pointer border border-white/15 text-white/85 hover:bg-white/10 motion-reduce:transition-none")}>
                Instalar Laya
              </Link>
            </div>
          </div>
        )}

        {s.primerEnsayo && (
          <p className="rounded-xl border border-sky-400/30 bg-sky-500/10 px-2.5 py-2 text-[11.5px] leading-snug text-sky-50">
            Primer uso: <strong>ensayo</strong>. Te enseño dónde actuaría sin tocar nada; después eliges cómo quieres que actúe.
          </p>
        )}

        {/* Selector de modo (tras el primer uso). */}
        {!s.primerEnsayo && !s.eligiendoModo && (
          <div role="radiogroup" aria-label="Modo" className="grid grid-cols-4 gap-1">
            {(["ensayo", "guia", "fondo", "conducir"] as ModoCompuerta[]).map((m) => {
              const deshabilitado = s.corriendo || (m === "conducir" && !conducirPermitido);
              return (
                <button
                  key={m}
                  type="button"
                  role="radio"
                  aria-checked={s.modo === m}
                  disabled={deshabilitado}
                  title={m === "conducir" && !conducirPermitido ? "Permite conducir en Ajustes › Astraura › Control directo" : NOTA_MODO[m]}
                  onClick={() => c.cambiarModo(m)}
                  className={cn(
                    BOTON,
                    "px-1 text-[11px]",
                    s.modo === m ? "border border-cyan-300/50 bg-cyan-500/20 text-cyan-50" : "border border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/10",
                  )}
                >
                  {ETIQUETA_MODO[m]}
                </button>
              );
            })}
          </div>
        )}

        {/* Pedir: escrito o dictado. */}

        {/* Selector de destino: "Actuar en: Esta neurona ▾" */}
        {!s.primerEnsayo && !s.eligiendoModo && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setMostrandoSelector(!s.mostrandoSelector)}
              className={cn(
                "flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10 px-2.5 py-1.5",
              )}
              aria-label="Selector de destino">
              <span className="text-[11px]">{s.neurona.nombre}</span>
              <ChevronDown className="h-3.5 w-3.5 text-white/50" />
            </button>
            {s.mostrandoSelector && (
              <div role="menu" aria-label="Actuar en" className="absolute right-0 mt-1 w-48 max-h-[200px] overflow-y-auto rounded-lg border border-white/15 bg-zinc-950/80 text-white shadow-md shadow-black/20 z-40">
                <div className="px-1 py-1 text-[10px] text-white/60">Neuronas de la cuenta</div>
                {(s.neuronasCuenta ?? []).map((neurona: { id: string; nombre: string; color: string }) => {
                  const esEsta = neurona.nombre === s.neurona.nombre;
                  return (
                    <button
                      key={neurona.id}
                      type="button"
                      role="menuitem"
                      className={cn(
                        "w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-[11px] hover:bg-white/10",
                        esEsta ? "bg-cyan-500/15 text-cyan-400" : "text-white/70 hover:text-white",
                      )}
                      onClick={() => {
                        setNeuronaSeleccionada(neurona);
                        setMostrandoSelector(false);
                        setDestino("otra-neurona");
                        setNeuronaDestino(neurona.nombre);
                      }}
                    >
                      <span className="w-3 h-3 rounded-full shrink-0" style={{ background: neurona.color }} />
                      <span>{neurona.nombre}</span>
                    </button>
                  );
                })}
                {s.neuronasCuenta?.length === 0 && (
                  <div className="px-1 py-1 text-[10px] text-white/50">No hay neuronas de la cuenta disponibles</div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Pedir: escrito o dictado. */}
        <form onSubmit={enviar} className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={dictar}
            disabled={!puedeDictar || s.corriendo}
            aria-pressed={escuchando}
            aria-label={escuchando ? "Dejar de escuchar" : "Mantén para hablar"}
            title={puedeDictar ? "Dictar la petición" : "Este navegador no deja dictar aquí: escribe la petición"}
            className={cn(BOTON, "px-0", escuchando ? "bg-[#007FFF]/30 text-white" : "border border-white/10 bg-white/[0.04] text-white/75 hover:bg-white/10")}
          >
            <Mic className="h-4 w-4" />
          </button>
          <label className="sr-only" htmlFor="control-directo-peticion">
            Pide a Astraura que haga algo
          </label>
          <input
            id="control-directo-peticion"
            ref={entrada}
            value={texto}
            onChange={(e) => setTexto(e.target.value)}
            placeholder="Pide a Astraura que haga algo…"
            autoComplete="off"
            disabled={s.corriendo}
            className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-white/10 bg-white/[0.05] px-3 text-[13px] text-white placeholder:text-white/40 focus:border-cyan-300/50 focus:outline-none"
          />
          <button type="submit" disabled={!texto.trim() || s.corriendo} aria-label="Pedir" className={cn(BOTON, "px-0 bg-[#007FFF]/80 text-white hover:bg-[#007FFF]")}>
            <Send className="h-4 w-4" />
          </button>
        </form>

        {/* Qué se envía y a quién, mientras escucha o corre la sesión. */}
        {(activa || escuchando) && fraseSalida && (
          <p className={cn("flex items-start gap-1.5 text-[11.5px] leading-snug", nadaSale ? "text-emerald-100" : "text-amber-100")}>
            {nadaSale ? <ShieldCheck aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" /> : <ShieldAlert aria-hidden className="mt-px h-3.5 w-3.5 shrink-0" />}
            <span data-testid="que-se-envia" className="min-w-0 break-words">{fraseSalida}</span>
          </p>
        )}

        {/* Qué sale de este aparato, antes del primer uso de un modelo externo. */}
        {s.avisoSalida && (
          <div role="alertdialog" aria-label="Qué sale de este aparato" className="space-y-2 rounded-xl border border-amber-400/40 bg-amber-500/10 p-2.5 text-[11.5px] leading-snug">
            <p className="font-semibold text-amber-50">Antes de seguir: esto saldría de este aparato</p>
            <ul className="space-y-1 text-amber-50/85">
              {receptores.map((r) => (
                <li key={r.id}>
                  <strong>{r.quien}</strong>: {r.que}
                </li>
              ))}
            </ul>
            <div className="flex gap-1.5">
              <button
                type="button"
                className={cn(BOTON, "flex-1 bg-amber-500/80 text-zinc-950 hover:bg-amber-400")}
                onClick={() => {
                  c.aceptarSalida();
                  if (s.peticion) void c.pedir(s.peticion);
                }}
              >
                Aceptar y seguir
              </button>
              <button type="button" className={cn(BOTON, "flex-1 border border-white/15 text-white/80 hover:bg-white/10")} onClick={() => c.rechazarSalida()}>
                No enviar
              </button>
            </div>
          </div>
        )}

        {/* Pastilla de confirmación. */}
        {s.pendiente && (
          <PastillaConfirmacion
            linea={s.pendiente.linea}
            razon={s.pendiente.razon}
            segundos={s.cuentaAtras}
            confiarSinteticos={confiarSinteticos}
            onResponder={(ok) => void c.confirmar(ok)}
          />
        )}

        {/* Lo que dijo el planificador. */}
        {s.dicho && (
          <p className="rounded-xl border border-fuchsia-400/25 bg-fuchsia-500/10 px-2.5 py-2 text-[12px] leading-snug text-fuchsia-50" aria-label="Astraura dice">
            {s.dicho}
          </p>
        )}

        {/* El plan: cada línea con su veredicto (en ensayo, el plan visible). */}
        {s.plan.length > 0 && (
          <div>
            <h3 className="mb-1 text-[10.5px] font-semibold uppercase tracking-wide text-white/50">{s.modo === "ensayo" ? "Ensayo: lo que haría" : "Pasos"}</h3>
            <ol aria-label="Plan" className="space-y-1">
              {s.plan.map((l) => (
                <li key={`${l.indice}-${l.linea}`} className="flex items-start gap-2 rounded-lg border border-white/8 bg-white/[0.03] px-2 py-1.5">
                  <span className="mt-0.5 w-5 shrink-0 text-right font-mono text-[10px] text-white/40">{l.indice}</span>
                  <code className="min-w-0 flex-1 break-words font-mono text-[11.5px] text-white/90">{l.linea}</code>
                  <span className={cn("shrink-0 rounded-full border px-1.5 py-px text-[10px]", l.ejecutada ? ETIQUETA_VEREDICTO.permitir.clase : ETIQUETA_VEREDICTO[l.veredicto]?.clase)} title={l.motivo}>
                    {textoVeredicto(l)}
                  </span>
                  {l.objetivo && (
                    <button
                      type="button"
                      className="-my-1 inline-flex min-h-[32px] min-w-[32px] items-center justify-center rounded-md text-white/55 hover:bg-white/10 hover:text-white"
                      aria-label={`Ver dónde: ${l.linea}`}
                      title="Ver dónde"
                      onClick={() => c.senalar(l.objetivo)}
                    >
                      <MousePointer2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </li>
              ))}
            </ol>
          </div>
        )}

        {/* Tareas de esta neurona y notas de la app. */}
        <TareasCaja />

        {/* Tras el primer ensayo: elegir modo. */}
        {s.eligiendoModo && !activa && (
          <div role="group" aria-label="Elige cómo actúa Astraura" className="space-y-1.5 rounded-xl border border-cyan-300/30 bg-cyan-500/10 p-2.5">
            <p className="text-[12px] font-semibold text-cyan-50">¿Cómo quieres que actúe a partir de ahora?</p>
            {MODOS_ELEGIBLES.map((m) => {
              const no = m === "conducir" && !conducirPermitido;
              return (
                <button
                  key={m}
                  type="button"
                  disabled={no}
                  onClick={() => c.elegirModo(m)}
                  className={cn(BOTON, "w-full flex-col items-start justify-center border border-white/10 bg-white/[0.05] py-1.5 text-left hover:bg-white/10")}
                  title={no ? "Antes hay que permitir conducir en Ajustes › Astraura › Control directo" : undefined}
                >
                  <span className="text-[12px] text-white">{ETIQUETA_MODO[m]}</span>
                  <span className="text-[10.5px] font-normal text-white/60">{no ? "Permítelo antes en Ajustes." : NOTA_MODO[m]}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Mensaje final y controles. */}
        {s.mensaje && !s.corriendo && <p className="text-[11.5px] text-white/70">{s.mensaje}</p>}
        <div className="flex gap-1.5">
          {(activa || s.estado === "pausado") && (
            <button type="button" onClick={() => c.detener()} className={cn(BOTON, "flex-1 border border-rose-400/40 bg-rose-500/15 text-rose-50 hover:bg-rose-500/25")}>
              <Square className="h-3.5 w-3.5" /> Parar
            </button>
          )}
          {s.final === "paused" && !s.corriendo && s.estado === "pausado" && (
            <button type="button" onClick={() => void c.reanudar()} className={cn(BOTON, "flex-1 border border-emerald-400/40 bg-emerald-500/15 text-emerald-50 hover:bg-emerald-500/25")}>
              <Play className="h-3.5 w-3.5" /> Reanudar
            </button>
          )}
          {sePuedeGrabar && (
            <button type="button" onClick={() => void guardarComoRutina()} className={cn(BOTON, "flex-1 cursor-pointer border border-white/15 text-white/85 hover:bg-white/10")}>
              <Repeat className="h-3.5 w-3.5" /> Guardar como rutina
            </button>
          )}
        </div>
        <p className="text-[10.5px] text-white/40">Esc dos veces lo para todo, siempre. Si tocas el teclado o el ratón, Astraura se aparta.</p>
      </div>
    </section>
  );
}

interface PastillaProps {
  linea: string;
  razon?: string;
  segundos: number;
  confiarSinteticos: boolean;
  onResponder: (aceptada: boolean) => void;
}

/** `ConfirmPill`: cuenta atrás visible (se para con el ratón encima); sin respuesta, no se hace. */
function PastillaConfirmacion({ linea, razon, segundos, confiarSinteticos, onResponder }: PastillaProps) {
  const [quedan, setQuedan] = useState(Math.max(1, Math.min(10, segundos)));
  const [encima, setEncima] = useState(false);
  const respondida = useRef(false);
  const no = useRef<HTMLButtonElement | null>(null);
  const si = useRef<HTMLButtonElement | null>(null);
  const alResponder = useRef(onResponder);
  alResponder.current = onResponder;

  useEffect(() => {
    no.current?.focus();
  }, []);

  useEffect(() => {
    if (encima || respondida.current) return;
    if (quedan <= 0) {
      respondida.current = true;
      alResponder.current(false);
      return;
    }
    const t = setTimeout(() => setQuedan((q) => q - 1), 1000);
    return () => clearTimeout(t);
  }, [quedan, encima]);

  const responder = (ok: boolean) => (e: MouseEvent<HTMLButtonElement>) => {
    if (respondida.current || !esEntradaReal(e.nativeEvent, confiarSinteticos)) return;
    respondida.current = true;
    alResponder.current(ok);
  };

  return (
    <div
      role="alertdialog"
      aria-label="Confirmar acción"
      className="space-y-2 rounded-2xl border border-amber-300/50 bg-amber-500/15 p-2.5"
      onMouseEnter={() => setEncima(true)}
      onMouseLeave={() => setEncima(false)}
    >
      <p className="text-[12px] font-semibold text-amber-50">¿Lo hago?</p>
      <code className="block break-words font-mono text-[11.5px] text-white">{linea}</code>
      {razon && <p className="text-[11px] text-amber-50/80">{razon}</p>}
      <p className="text-[10.5px] text-amber-50/70" aria-live="off">
        Sin respuesta en {quedan} s, no se hace.
      </p>
      <div className="flex gap-1.5">
        <button ref={si} type="button" onClick={responder(true)} className={cn(BOTON, "flex-1 bg-emerald-500/85 text-zinc-950 hover:bg-emerald-400")} tabIndex={-1}>
          <Check className="h-4 w-4" /> Aceptar
        </button>
        <button ref={no} type="button" onClick={responder(false)} className={cn(BOTON, "flex-1 border border-white/20 text-white hover:bg-white/10")} tabIndex={-1}>
          <X className="h-4 w-4" /> No
        </button>
      </div>
    </div>
  );
}
