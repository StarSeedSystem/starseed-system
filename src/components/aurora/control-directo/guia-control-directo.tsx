"use client";

/**
 * Introducción al control directo de Astraura: pinta los pasos de `guia-estado.ts` (FGU1221C).
 * Adaptado de Freefall (github.com/walidboulanouar/freefall, MIT, Walid Boulanouar).
 * No escribe `primerUso`: quien la abre decide qué hacer al cerrar o terminar.
 * La primera mirada incluye una prueba de scroll en ensayo (FF-ONB-09).
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { REGLA_ENTRADA_GANA, REGLA_SEGURIDAD_ES, SIN_CONTRASEÑAS } from "@/components/onboarding/guia-completa-ui";
import { COMBOS_DE_FABRICA } from "@/lib/control-directo/atajos";
import { controlDirectoUI } from "@/lib/control-directo/control-ui";
import { GuiaControlDirecto, PASOS_GUIA, type EstadoGuiaControl, type InterfazGuardadoGuia, type PasoGuiaControl } from "@/lib/control-directo/guia-estado";
import { ETIQUETA_MODO,EVENTO_AJUSTES_CONTROL, MODOS_CONTROL, NOTA_MODO, guardarAjustesControl, leerAjustesControl, receptoresDe, receptoresSinConsentimiento } from "@/lib/control-directo/perfil";
import { AvisoPrevio } from "./aviso-previo";
import { PasoCapas } from "./paso-capas";

export interface GuiaIntroControlDirectoProps {
  alTerminar: (estado: EstadoGuiaControl) => void;
  alCerrar: (estado: EstadoGuiaControl) => void;
  /** Quien la abre debe cerrar la guía y abrir Diagnóstico. */
  alDiagnostico: (estado: EstadoGuiaControl) => void;
  estadoInicial?: Partial<EstadoGuiaControl>;
  guardado?: InterfazGuardadoGuia;
  /** Escenario de práctica (FGU1221D). */
  practica?: ReactNode;
}

const PASO: Record<PasoGuiaControl, readonly [titulo: string, texto: string]> = {
  bienvenida: ["Control directo", "Astraura puede actuar en tu pantalla cuando se lo pides."],
  "primera-mirada": ["Primera mirada", "El primer uso es un ensayo: enseña dónde actuaría y no toca nada."],
  capas: ["Capas", "Elige qué modelo trabaja en cada capa y hasta dónde puede salir."],
  modos: ["Modos", "Cuatro formas de ayudarte."],
  seguridad: ["Seguridad", "Reglas para que mandes tú."],
  privacidad: ["Privacidad", "Mira quién puede recibir datos y decide antes de seguir."],
  permisos: ["Permisos", "Cada sistema pide los suyos. En macOS: Accesibilidad, Grabación de pantalla y Micrófono. En Android: el servicio de accesibilidad. Fuera de StarSeed hace falta la app nativa."],
  voz: ["Voz", "Pulsa para hablar: el micrófono escucha solo cuando tú lo pides."],
  practica: ["Práctica", "Empieza con una petición pequeña, en modo Ensayo."],
  final: ["Listo", "Ajusta estas dos cosas y termina."],
};
const BOTON = "inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-white/30 px-3 text-sm text-white hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-40";
const BOTON_SECUNDARIO = "inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-white/20 px-3 text-sm text-white/80 hover:bg-white/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300 disabled:cursor-not-allowed disabled:opacity-40";

export function GuiaIntroControlDirecto({ alTerminar, alCerrar, alDiagnostico, estadoInicial, guardado, practica }: GuiaIntroControlDirectoProps) {
  const [guia] = useState(() => new GuiaControlDirecto(estadoInicial, guardado));
  const [e, setE] = useState(() => guia.obtenerEstado());
  const [a, setA] = useState(leerAjustesControl);
  const [pruebaScroll, setPruebaScroll] = useState<"inactiva" | "corriendo" | "hecha">("inactiva");
  const encabezado = useRef<HTMLHeadingElement>(null);
  const anterior = useRef(e.paso);
  useEffect(() => {
    const leer = () => setA(leerAjustesControl());
    window.addEventListener(EVENTO_AJUSTES_CONTROL, leer);
    return () => window.removeEventListener(EVENTO_AJUSTES_CONTROL, leer);
  }, []);
  // Al cambiar de paso el foco va al título: un lector de pantalla lo anuncia.
  useEffect(() => {
    if (anterior.current !== e.paso) encabezado.current?.focus();
    anterior.current = e.paso;
  }, [e.paso]);

  /** La guía cambia su estado al momento; si el guardado falla, se puede seguir igual. */
  const mover = (cambio: Promise<void>) => {
    setE(guia.obtenerEstado());
    cambio.catch((error) => console.warn("No se pudo guardar la introducción:", error));
  };
  const soloLocal = () => {
    guardarAjustesControl({ capas: { reflejo: "local", decisor: "local", anclaje: "local", planificador: "local" }, privacidad: { ...a.privacidad, soloLocal: true } });
    mover(guia.decidirPrivacidad(false, true));
  };

  const ejecutarPruebaScroll = async () => {
    if (pruebaScroll !== "inactiva") return;
    setPruebaScroll("corriendo");
    const controlador = controlDirectoUI();
    try {
      // Ejecutar "baja" (scroll down) en modo ensayo
      await controlador.pedir("baja", { neuronaDestino: undefined });
    } catch {
      // Silencioso: la prueba es solo demostrativa
    } finally {
      setPruebaScroll("hecha");
    }
  };

  const [titulo, texto] = PASO[e.paso];
  const pendientes = receptoresSinConsentimiento(a).length > 0;
  const puede = guia.puedeSeguir() && !(e.paso === "privacidad" && pendientes);
  const fuera = receptoresDe(a).filter((r) => r.id !== "esta-neurona").map((r) => r.quien);
  const interruptor = (nombre: string, activo: boolean, cambiar: (v: boolean) => void) => (
    <label className="flex min-h-[44px] cursor-pointer items-center justify-between gap-3">{nombre}<Switch aria-label={nombre} checked={activo} onCheckedChange={cambiar} /></label>
  );

  return (
    <Dialog open onOpenChange={(abierta) => { if (!abierta) alCerrar(guia.obtenerEstado()); }}>
      <DialogContent data-control-directo="">
        <DialogTitle ref={encabezado} tabIndex={-1} className="pr-12 outline-none">{titulo} · {PASOS_GUIA.indexOf(e.paso) + 1} de {PASOS_GUIA.length}</DialogTitle>
        <DialogDescription className="mt-2 text-white/80">{texto}</DialogDescription>
        <div className="mt-3 min-w-0 space-y-3 break-words text-sm text-white">
          {e.paso === "primera-mirada" && (
            <div className="space-y-3">
              <p>Probemos el primer uso con una orden sencilla: <kbd className="rounded border border-white/30 px-1.5 py-0.5 font-mono">baja</kbd> (scroll hacia abajo).</p>
              <p className="text-xs opacity-75">Esto corre en modo <strong>ensayo</strong>: verás el plan sin que toque nada.</p>
              <button
                type="button"
                className={pruebaScroll === "corriendo" ? `${BOTON} opacity-45 cursor-not-allowed` : pruebaScroll === "hecha" ? BOTON_SECUNDARIO : BOTON}
                disabled={pruebaScroll !== "inactiva"}
                onClick={ejecutarPruebaScroll}
              >
                {pruebaScroll === "corriendo" ? "Probando…" : pruebaScroll === "hecha" ? "Prueba realizada ✓" : "Probar: baja"}
              </button>
              {pruebaScroll === "hecha" && <p className="text-xs text-emerald-300">Se generó una línea <code>scroll</code> en el plan de ensayo.</p>}
            </div>
          )}
          {e.paso === "capas" && <>
            {fuera.length > 0 && <p>Con estos ajustes, algo puede salir de este aparato hacia: {fuera.join("; ")}.</p>}
            <PasoCapas ajustes={a} alCambiarPolitica={(capa, politica) => { guardarAjustesControl({ capas: { [capa]: politica } }); }} alProbar={() => alDiagnostico(guia.obtenerEstado())} alComprobarClave={async () => "sin-red"} />
          </>}
          {e.paso === "modos" && <dl className="space-y-2">{MODOS_CONTROL.map((m) => <div key={m}><dt className="font-semibold">{ETIQUETA_MODO[m]}</dt><dd className="text-white/80">{NOTA_MODO[m]}</dd></div>)}</dl>}
          {e.paso === "seguridad" && <ul className="list-disc space-y-1 pl-5">{[REGLA_SEGURIDAD_ES, REGLA_ENTRADA_GANA, "Antes de enviar, borrar o pagar, te pregunta (se ajusta por destino)", SIN_CONTRASEÑAS, "Cerrar y salir preguntan siempre"].map((r) => <li key={r}>{r}</li>)}</ul>}
          {e.paso === "privacidad" && <>
            <ul className="space-y-1">{receptoresDe(a).map((r) => <li key={r.id}><b>{r.quien}</b>. {r.que}</li>)}</ul>
            {pendientes
              ? <AvisoPrevio controlador={controlDirectoUI()} idioma="es" alAceptar={() => { mover(guia.decidirPrivacidad(true, false)); mover(guia.siguiente()); }} alSoloLocal={soloLocal} />
              : <div className="flex flex-wrap gap-2"><button type="button" className={BOTON} onClick={() => mover(guia.decidirPrivacidad(true, false))}>De acuerdo con estos ajustes</button><button type="button" className={BOTON} onClick={soloLocal}>Solo local</button></div>}
            {guia.puedeSeguir() && <p role="status">{e.soloLocal ? "Decidido: solo local." : "Decidido: sigues con estos ajustes."}</p>}
          </>}
          {e.paso === "permisos" && <div className="flex flex-wrap gap-2"><button type="button" className={BOTON} onClick={() => alDiagnostico(guia.obtenerEstado())}>Abrir Diagnóstico</button><button type="button" className={BOTON} onClick={() => mover(guia.saltar())}>Saltar por ahora</button></div>}
          {e.paso === "voz" && <p>{a.voz.soloLocal ? "La voz no sale de esta neurona." : "Tus ajustes permiten que la voz salga de esta neurona. Cámbialo en Ajustes › Control directo."}</p>}
          {e.paso === "practica" && practica}
          {e.paso === "final" && <>
            {interruptor("Mostrar el compañero", a.companero.mostrar, (mostrar) => { guardarAjustesControl({ companero: { ...a.companero, mostrar } }); })}
            {interruptor("Hablar las respuestas", a.voz.hablarRespuestas, (hablarRespuestas) => { guardarAjustesControl({ voz: { ...a.voz, hablarRespuestas } }); })}
            <p>Atajo para hablar: <kbd className="rounded border border-white/30 px-1.5 py-0.5">{COMBOS_DE_FABRICA[a.atajos.hablar] ?? a.atajos.hablar}</kbd></p>
          </>}
        </div>
        <div className="mt-4 flex justify-between gap-2">
          <button type="button" className={BOTON} disabled={!guia.getPasoAnterior()} onClick={() => mover(guia.atras())}>Atrás</button>
          {e.paso === "final"
            ? <button type="button" className={BOTON} onClick={() => alTerminar(guia.obtenerEstado())}>Terminar</button>
            : <button type="button" className={BOTON} disabled={!puede} onClick={() => mover(guia.siguiente())}>Seguir</button>}
        </div>
      </DialogContent>
    </Dialog>
  );
}
