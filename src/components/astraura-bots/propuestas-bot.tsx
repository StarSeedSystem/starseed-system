"use client";

/**
 * Tarjeta de lo que tus bots proponen y de lo que acaban de hacer (BOT0102 · architecture/astraura-bots.md §5.3 y §6.2).
 * Enseña ENTERO lo que se va a aplicar, y solo actúa si la persona pulsa «Confirmar». Lo aplicado ofrece «Deshacer».
 */
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Check, Loader2, Undo2, X } from "lucide-react";
import { useAppearance } from "@/context/appearance-context";
import {
  cerrarPropuesta, confirmarPropuesta, deshacerPropuesta, propuestasBot, rechazarPropuesta, registrarApariencia,
  suscribirPropuestas, type PropuestaBot,
} from "@/lib/astraura-bots/adaptadores/despacho-bot";

/** Lo ya hecho se aparta solo; lo que espera tu respuesta no se va nunca por su cuenta. */
const AUTOCIERRE_MS = 20_000;
const NINGUNA: readonly PropuestaBot[] = [];
const BOTON = "inline-flex min-h-9 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-3 text-xs font-medium transition-colors duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cyan-300";
const RIESGO = { bajo: "text-emerald-300", medio: "text-amber-300", alto: "text-red-300" } as const;
const ESTADO = { esperando: "propone", actuando: "está en ello", aplicada: "hizo esto", fallo: "no pudo" } as const;

function Tarjeta({ p }: { p: PropuestaBot }) {
  const espera = p.fase === "esperando";
  const [encima, setEncima] = useState(false);
  const acabada = p.fase === "aplicada" || p.fase === "fallo";
  useEffect(() => {
    if (!acabada || encima) return;
    const t = setTimeout(() => cerrarPropuesta(p.id), AUTOCIERRE_MS);
    return () => clearTimeout(t);
  }, [acabada, encima, p.id, p.motivo]);
  return (
    <article onPointerEnter={() => setEncima(true)} onPointerLeave={() => setEncima(false)} onFocus={() => setEncima(true)} onBlur={() => setEncima(false)}
      aria-label={`${p.nombreBot} ${ESTADO[p.fase]}: ${p.descripcion.titulo}`} className="rounded-2xl border border-white/20 bg-zinc-950/90 p-3 text-white shadow-xl backdrop-blur-md">
      <header className="flex items-start justify-between gap-2">
        <p className="text-[11px] text-white/70">
          {p.nombreBot} {ESTADO[p.fase]}{espera ? <> · <span className={RIESGO[p.riesgo]}>riesgo {p.riesgo}</span></> : null}
        </p>
        {espera || p.fase === "actuando" ? null : (
          <button type="button" aria-label="Cerrar" onClick={() => cerrarPropuesta(p.id)} className="cursor-pointer rounded-md p-1 text-white/70 transition-colors duration-200 hover:bg-white/10 hover:text-white">
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        )}
      </header>
      <p className="mt-1 break-words text-sm font-medium">{p.descripcion.titulo}</p>
      {p.descripcion.detalle.length ? (
        <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto overscroll-contain rounded-lg bg-white/5 p-2 text-xs text-white/85">
          {p.descripcion.detalle.map((d, i) => <li key={i} className="whitespace-pre-wrap break-words">{d}</li>)}
        </ul>
      ) : null}
      {p.motivo ? <p className="mt-1.5 break-words text-[11px] text-white/65">{p.motivo}</p> : null}
      {espera ? (
        <div className="mt-2.5 flex gap-2">
          <button type="button" onClick={() => rechazarPropuesta(p.id)} className={`${BOTON} border-white/25 hover:bg-white/10`}><X className="h-3.5 w-3.5" aria-hidden />Rechazar</button>
          <button type="button" onClick={() => void confirmarPropuesta(p.id)} className={`${BOTON} border-cyan-300/60 bg-cyan-500/25 hover:bg-cyan-500/40`}><Check className="h-3.5 w-3.5" aria-hidden />Confirmar</button>
        </div>
      ) : null}
      {p.fase === "actuando" ? <p className="mt-2 flex items-center gap-1.5 text-xs text-white/80"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />Un momento…</p> : null}
      {p.fase === "aplicada" && p.reversible ? (
        <button type="button" onClick={() => void deshacerPropuesta(p.id)} className={`${BOTON} mt-2.5 w-full border-white/25 hover:bg-white/10`}><Undo2 className="h-3.5 w-3.5" aria-hidden />Deshacer</button>
      ) : null}
    </article>
  );
}

export function PropuestasBot() {
  const lista = useSyncExternalStore(suscribirPropuestas, propuestasBot, () => NINGUNA);
  const { config, updateConfig } = useAppearance();
  const ref = useRef({ config, updateConfig });
  ref.current = { config, updateConfig };
  useEffect(() => registrarApariencia(() => ({
    actual: ref.current.config,
    aplicar: (siguiente) => ref.current.updateConfig(siguiente),
  })), []);
  if (!lista.length) return null;
  return (
    <section data-aurora-exclude="" aria-label="Propuestas de tus bots" aria-live="polite"
      className="fixed bottom-24 left-4 z-[310] flex max-h-[70vh] w-80 max-w-[calc(100vw-2rem)] flex-col gap-2 overflow-y-auto overscroll-contain">
      {[...lista].reverse().map((p) => <Tarjeta key={p.id} p={p} />)}
    </section>
  );
}
