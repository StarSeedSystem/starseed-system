"use client";

/**
 * PasoInteractivo — lo que la persona DECIDE dentro de la guía de introducción (INT1222):
 *   · `internet-gratuito` — aceptar los ajustes automáticos para toda la cuenta, o configurar cada nodo y neurona;
 *   · `servidores-starseed` — qué capas opcionales harían falta en cada caso; no contrata nada;
 *   · `terminos`          — leer los términos por áreas y aceptarlos.
 * Lo carga a demanda `DecisionPaso` (`guia-completa-ui.tsx`), igual en la ventana de acceso y en el recorrido de
 * Aurora. Nada viene marcado de antemano.
 */
import { useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { ChevronDown } from "lucide-react";
import { AVISO_TERMINOS_RED, FECHA_TERMINOS_RED, SECCIONES_TERMINOS } from "@/lib/legal/terminos-red";
import { TERMINOS } from "@/lib/malla/internet-gratuito/ajustes";
import { AVISO_AUTOMATICO, aceptarAutomatico, aplicarEleccion, retirarAutomatico } from "@/lib/malla/internet-gratuito/eleccion-cuenta";
import { marcarAviso, olvidarAviso, useAviso } from "@/lib/sync/avisos-cuenta";
import type { PasoConDecision } from "@/lib/onboarding/guia-completa";
import { cn } from "@/lib/utils";

const cargando = () => <p role="status" className="py-3 text-xs text-white/70">Cargando los ajustes…</p>;
const TarjetaInternetGratuito = dynamic(() => import("@/components/mesh/mapa-senales/internet/tarjeta-internet-gratuito").then((m) => m.TarjetaInternetGratuito), { ssr: false, loading: cargando });
const SugerenciasAntenas = dynamic(() => import("@/components/mesh/mapa-senales/internet/sugerencias-antenas").then((m) => m.SugerenciasAntenas), { ssr: false, loading: cargando });

const CasosServidores = dynamic(() => import("@/components/servidores-starseed/casos-servidores").then((m) => m.CasosServidores), { ssr: false, loading: cargando });

const FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300";
const BOTON = `inline-flex min-h-[44px] cursor-pointer items-center justify-center rounded-xl border border-white/15 bg-white/[0.04] px-3 text-[13px] font-medium text-white transition-colors duration-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50 ${FOCO}`;
const CAJA = "space-y-2.5 rounded-xl border border-white/12 bg-white/[0.03] p-3 text-left";
const LISTA = "list-disc space-y-1.5 pl-4 text-[12.5px] leading-snug text-white/80";

export function PasoInteractivo({ id, className }: { id: PasoConDecision; className?: string }) {
  // `data-sin-arrastre`: aquí se leen listas largas y se marcan casillas; las flechas no cambian de paso.
  return (
    <div className={className} data-sin-arrastre data-testid={`paso-interactivo-${id}`}>
      {id === "terminos" ? <AceptarTerminos /> : id === "servidores-starseed" ? <CasosServidores compacto /> : <ElegirInternetGratuito />}
    </div>
  );
}

function Casilla({ marcada, onCambio, children }: { marcada: boolean; onCambio: (v: boolean) => void; children: ReactNode }) {
  return (
    <label className="flex min-h-[44px] cursor-pointer items-start gap-2.5 py-1.5 text-[13px] leading-snug text-white">
      <input type="checkbox" checked={marcada} onChange={(e) => onCambio(e.target.checked)} className={`mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-emerald-400 ${FOCO}`} />
      <span>{children}</span>
    </label>
  );
}

function ElegirInternetGratuito() {
  const aceptado = useAviso(AVISO_AUTOMATICO).estado === "hecho";
  const [modo, setModo] = useState<"auto" | "manual" | null>(null);
  const [acepto, setAcepto] = useState(false);

  const cambiar = (on: boolean) => {
    if (on) aceptarAutomatico();
    else retirarAutomatico();
    setAcepto(false);
    // Este aparato no espera al servicio; los demás lo aplican al recibirlo de la cuenta.
    void aplicarEleccion().catch(() => undefined);
  };
  const opcion = (valor: "auto" | "manual", titulo: string, texto: string) => (
    <button
      type="button"
      aria-expanded={modo === valor}
      onClick={() => setModo(modo === valor ? null : valor)}
      className={cn("min-h-[44px] flex-1 cursor-pointer rounded-xl border p-3 text-left transition-colors duration-200", FOCO, modo === valor ? "border-emerald-400/50 bg-emerald-500/15" : "border-white/15 bg-white/[0.04] hover:bg-white/10")}
    >
      <span className="block text-[13px] font-semibold text-white">{titulo}</span>
      <span className="mt-0.5 block text-xs leading-snug text-white/70">{texto}</span>
    </button>
  );

  return (
    <div className="space-y-2.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        {opcion("auto", aceptado ? "Ajustes automáticos: aceptados" : "Ajustes automáticos", "La malla reparte sola en todos tus aparatos.")}
        {opcion("manual", "Configurar cada nodo y neurona", "Límite por antena, datos móviles, cable o antena.")}
      </div>

      {modo === "auto" && (
        <section aria-label="Ajustes automáticos" className={CAJA}>
          <ul className={LISTA}>{TERMINOS.map((t) => <li key={t}>{t}</li>)}</ul>
          {aceptado ? (
            <>
              <p role="status" className="text-[12.5px] text-emerald-200">Aceptado. Se enciende solo en cada aparato de tu cuenta con la app instalada, y te avisa allí. Lo que cambies a mano en un aparato se respeta.</p>
              <button type="button" onClick={() => cambiar(false)} className={BOTON}>Retirar y apagar</button>
            </>
          ) : (
            <>
              <Casilla marcada={acepto} onCambio={setAcepto}>Acepto estos términos para este aparato y los demás de mi cuenta.</Casilla>
              <button type="button" disabled={!acepto} onClick={() => cambiar(true)} className={cn(BOTON, "border-emerald-400/50 bg-emerald-500/25 hover:bg-emerald-500/35")}>Aceptar los ajustes automáticos</button>
              <p className="text-xs leading-snug text-white/65">El navegador no puede hacer de router: actúa en la app instalada.</p>
            </>
          )}
        </section>
      )}
      {modo === "manual" && (
        <div className="space-y-2.5">
          <TarjetaInternetGratuito />
          <SugerenciasAntenas />
        </div>
      )}
      {modo === null && !aceptado && <p className="text-xs leading-snug text-white/65">Si sigues sin elegir, queda apagado. Puedes encenderlo después en Red mesh.</p>}
    </div>
  );
}

function AceptarTerminos() {
  const aceptados = useAviso(AVISO_TERMINOS_RED).estado === "hecho";
  return (
    <div className="space-y-2.5">
      <div className="divide-y divide-white/10 rounded-xl border border-white/12 bg-white/[0.03]">
        {SECCIONES_TERMINOS.map((s) => (
          <details key={s.id} className="group px-3">
            <summary className={`flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 text-left text-[13px] font-medium text-white [&::-webkit-details-marker]:hidden ${FOCO}`}>
              {s.titulo}
              <ChevronDown aria-hidden className="h-4 w-4 shrink-0 text-white/60 transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
            </summary>
            <ul className={cn(LISTA, "pb-3 text-left")}>{s.puntos.map((p) => <li key={p}>{p}</li>)}</ul>
          </details>
        ))}
      </div>
      <Casilla marcada={aceptados} onCambio={(v) => (v ? marcarAviso(AVISO_TERMINOS_RED, "hecho") : olvidarAviso(AVISO_TERMINOS_RED))}>
        He leído y acepto los términos de uso y las políticas de StarSeed OS.
      </Casilla>
      <p className="text-left text-xs leading-snug text-white/65">
        Vigentes desde el {FECHA_TERMINOS_RED.texto}.{" "}
        <a href="/terminos" target="_blank" rel="noopener noreferrer" className={`cursor-pointer text-cyan-200 underline underline-offset-2 hover:text-white ${FOCO}`}>Leerlos en su página</a>
      </p>
    </div>
  );
}
