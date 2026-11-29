"use client";

/**
 * ════════════════════════════════════════════════════════════════════════════
 * (ACT1129) La ventana «Hay una versión nueva», rediseñada, y su puerta de cola.
 *
 * · `PuertaModal`: UNA sola ventana a la vez. Si hay otro diálogo modal abierto (la bienvenida…), la
 *   ventana de versión espera su turno y se monta cuando ese se cierra (`lib/actualizaciones/cola-modal.ts`).
 * · `VentanaVersion`: solo presenta (la lógica de comprobar/instalar sigue en `aviso-actualizacion.tsx`).
 *   Jerarquía: título → «Tienes X → Nueva Y» → qué trae (1–3 líneas para personas) → acciones.
 *   Panel opaco (nada de detrás se mezcla con el texto), botones enteros (apilados, nunca cortados),
 *   «Actualizar ahora» destacada, «Más tarde» secundaria, «Ver en la Librería» como enlace, blancos ≥ 44 px.
 * ════════════════════════════════════════════════════════════════════════════
 */

import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Check, ChevronDown, Download, ExternalLink, RotateCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { ATRIBUTO_PROPIO, decidirMuestra, hayOtroModal } from "@/lib/actualizaciones/cola-modal";
import { detallesTecnicos, notasParaPersonas } from "@/lib/actualizaciones/notas-personas";
import { etiquetaCanal } from "@/lib/actualizaciones/canal-pruebas";

/** «2026-11-29» → «29 nov 2026». Si no es una fecha, el texto tal cual. Pura. */
export function fechaLegible(f: string | null | undefined): string {
  const t = String(f ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (!m) return t;
  const meses = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const mes = meses[Number(m[2]) - 1];
  return mes ? `${Number(m[3])} ${mes} ${m[1]}` : t;
}

/**
 * Deja pasar a sus hijos solo cuando ningún otro modal está abierto (y, una vez mostrados, ya no los retira).
 * `asentarMs`: el hueco libre debe durar ese tiempo antes de mostrar (un modal que se monta en el mismo
 * instante, como la bienvenida con su portal, aún no está en el documento al primer vistazo).
 */
export function PuertaModal({ children, cadaMs = 800, asentarMs = 400 }: { children: ReactNode; cadaMs?: number; asentarMs?: number }) {
  const [mostrada, setMostrada] = useState(false);
  const latch = useRef(false);

  useEffect(() => {
    if (latch.current) return;
    let obs: MutationObserver | null = null;
    let reloj: ReturnType<typeof setInterval> | null = null;
    let espera: ReturnType<typeof setTimeout> | null = null;
    const parar = () => {
      obs?.disconnect();
      if (reloj) clearInterval(reloj);
      if (espera) clearTimeout(espera);
    };
    const mirar = () => decidirMuestra({ hayOtroModal: hayOtroModal(document), yaMostrada: false });
    const evaluar = () => {
      if (latch.current) return;
      if (mirar() === "esperar") {
        if (espera) clearTimeout(espera);
        espera = null;
        return;
      }
      if (espera) return; // ya hay un hueco libre en cuenta
      espera = setTimeout(() => {
        espera = null;
        if (latch.current || mirar() !== "mostrar") return;
        latch.current = true;
        parar();
        setMostrada(true);
      }, asentarMs);
    };
    evaluar();
    try {
      obs = new MutationObserver(evaluar);
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["data-state", "aria-hidden", "aria-modal", "role", "hidden"] });
    } catch {
      /* sin MutationObserver: queda el reloj */
    }
    reloj = setInterval(evaluar, cadaMs);
    return parar;
  }, [cadaMs, asentarMs]);

  return mostrada ? <>{children}</> : null;
}

export type IconoAccion = "descargar" | "reiniciar" | "hecho";

export interface PropsVentanaVersion {
  version: string;
  instalada: string;
  fecha: string;
  /** Notas CRUDAS del manifiesto: aquí se convierten en notas para personas + detalle técnico. */
  notas: string;
  esPruebas: boolean;
  pedidaPor?: string | null;
  mensaje?: string;
  mensajeEsError?: boolean;
  textoBoton: string;
  icono: IconoAccion;
  trabajando?: boolean;
  /** Texto extra (Android). */
  pie?: string | null;
  onCerrar: () => void;
  onLibreria: () => void;
  onActualizar: () => void;
  /** Solo pruebas del banco visual: abre «Detalles técnicos» de entrada. */
  detallesAbiertos?: boolean;
}

export function VentanaVersion(p: PropsVentanaVersion) {
  const personas = notasParaPersonas(p.notas);
  const tecnicos = detallesTecnicos(p.notas);
  const canal = p.esPruebas ? (etiquetaCanal(p.version) ?? `Canal de pruebas · ${p.version}`) : null;
  const detalles = [...(canal && !tecnicos.some((t) => t.includes(p.version)) ? [canal] : []), ...tecnicos];
  const fecha = fechaLegible(p.fecha);
  const principal = useRef<HTMLButtonElement>(null);
  const Icono = p.icono === "reiniciar" ? RotateCw : p.icono === "hecho" ? Check : Download;

  return (
    <Dialog open onOpenChange={(abierto) => !abierto && p.onCerrar()}>
      <DialogContent
        {...{ [ATRIBUTO_PROPIO]: "" }}
        onOpenAutoFocus={(e) => {
          // El foco empieza en la acción principal, no en «Detalles técnicos».
          e.preventDefault();
          principal.current?.focus();
        }}
        className="max-w-[30rem] gap-0 !bg-[hsl(224_30%_8%)] p-5 sm:p-7 border-white/10 text-slate-100 shadow-[0_24px_80px_-12px_rgba(0,0,0,0.85)] sm:rounded-3xl"
      >
        <DialogHeader className="gap-3 space-y-0 text-left">
          <div className="flex items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sky-400/15 text-sky-300 ring-1 ring-sky-300/25" aria-hidden>
              <Sparkles className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-sky-300/90">
                Actualización
              </p>
              <DialogTitle className="text-xl">Hay una versión nueva</DialogTitle>
            </div>
          </div>
          <DialogDescription className="text-sm leading-relaxed text-slate-300">
            {p.esPruebas ? <span className="mr-1.5 inline-block rounded-full bg-amber-300/15 px-2 py-0.5 text-[11px] font-medium text-amber-200">Canal de pruebas</span> : null}
            {fecha ? `Disponible desde el ${fecha}.` : "Lista para instalar."}
            {p.pedidaPor ? ` Te lo pide «${p.pedidaPor}»: tú decides si se instala.` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] p-3 sm:gap-3 sm:p-4" data-version-comparacion="">
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wide text-slate-400">Tienes</p>
            <p className="break-words font-mono text-sm text-slate-200">{p.instalada}</p>
          </div>
          <ArrowRight className="h-4 w-4 shrink-0 text-sky-300" aria-hidden />
          <div className="min-w-0">
            <p className="text-[11px] font-medium uppercase tracking-wide text-sky-300">Nueva</p>
            <p className="break-words font-mono text-sm font-semibold text-white" data-version-nueva="">
              {p.version}
            </p>
          </div>
        </div>

        <section className="mt-4" aria-label="Qué trae esta versión">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-400">Qué trae</h3>
          <ul className="mt-1.5 space-y-1.5 text-sm leading-relaxed text-slate-200" data-notas-personas={personas.origen}>
            {personas.lineas.map((l) => (
              <li key={l} className="flex gap-2">
                <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-sky-300/80" aria-hidden />
                <span>{l}</span>
              </li>
            ))}
          </ul>
        </section>

        {detalles.length > 0 && (
          <details className="group mt-3 rounded-xl border border-white/10 bg-black/20 text-xs text-slate-400" open={p.detallesAbiertos} data-detalles-tecnicos="">
            <summary className="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-2 rounded-xl px-3 text-sm font-medium text-slate-300 outline-none focus-visible:ring-2 focus-visible:ring-sky-300 [&::-webkit-details-marker]:hidden">
              Detalles técnicos
              <ChevronDown className="h-4 w-4 transition-transform group-open:rotate-180" aria-hidden />
            </summary>
            <ul className="space-y-1 px-3 pb-3 font-mono text-[11px] leading-relaxed break-words">
              {detalles.map((d) => (
                <li key={d}>{d}</li>
              ))}
            </ul>
          </details>
        )}

        {p.mensaje && (
          <p role="status" aria-live="polite" className={`mt-3 text-sm ${p.mensajeEsError ? "text-red-400" : "text-slate-200"}`}>
            {p.mensaje}
          </p>
        )}
        {p.pie && <p className="mt-3 text-xs leading-relaxed text-slate-400">{p.pie}</p>}

        <div className="mt-5 flex flex-col gap-2">
          <Button ref={principal} size="default" className="h-12 w-full !bg-sky-400 text-base font-semibold !text-slate-950 hover:!bg-sky-300 focus-visible:!ring-sky-200" onClick={p.onActualizar} disabled={p.trabajando}>
            <Icono className="h-4 w-4" aria-hidden />
            {p.textoBoton}
          </Button>
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <Button variant="ghost" className="min-h-[44px] px-4 !bg-transparent text-slate-300 hover:!bg-white/10 hover:text-white" onClick={p.onCerrar}>
              Más tarde
            </Button>
            <Button variant="link" className="min-h-[44px] px-3 !bg-transparent text-sky-300 hover:!bg-white/10" onClick={p.onLibreria}>
              Ver en la Librería
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
