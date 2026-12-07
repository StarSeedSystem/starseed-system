"use client";

/**
 * Chats de Genesis · cabecera plegable por canal (GEN1201V)
 * ─────────────────────────────────────────────────────────────────────────────
 * Sustituye la fila de fichas que se comía la pantalla: plegada enseña el nombre, el rol y
 * cuántas herramientas hay; al abrirla, cada herramienta es un botón de verdad. Las acciones
 * que gastan créditos o publican (`requiereConfirmacion`) piden un segundo toque explícito
 * antes de llamar a `onAccion`: nada se ejecuta por accidente.
 */

import { useState } from "react";
import { Check, ChevronDown, ShieldAlert, Wrench } from "lucide-react";

import { cn } from "@/lib/utils";

import type { AccionCanal } from "./herramientas-canal";

const TONOS = {
    violet: "border-violet-400/35 bg-violet-500/[0.08] text-violet-100",
    sky: "border-sky-400/35 bg-sky-500/[0.08] text-sky-100",
    emerald: "border-emerald-400/35 bg-emerald-500/[0.08] text-emerald-100",
    neutral: "border-white/12 bg-white/[0.04] text-white/85",
} as const;

export interface CabeceraCanalProps {
    titulo: string;
    resumen: string;
    acciones: readonly AccionCanal[];
    onAccion?: (accion: AccionCanal) => void;
    soloLectura?: boolean;
    tono?: keyof typeof TONOS;
    dataTestid?: string;
    inicialmenteAbierta?: boolean;
}

export function CabeceraCanal({
    titulo,
    resumen,
    acciones,
    onAccion,
    soloLectura = false,
    tono = "neutral",
    dataTestid = "cabecera-canal",
    inicialmenteAbierta = false,
}: CabeceraCanalProps) {
    const [abierta, setAbierta] = useState(inicialmenteAbierta);
    const [confirmando, setConfirmando] = useState<string | null>(null);
    const accionPendiente = acciones.find((a) => a.id === confirmando) ?? null;

    const pulsar = (accion: AccionCanal) => {
        if (accion.requiereConfirmacion) {
            setConfirmando(accion.id);
            return;
        }
        onAccion?.(accion);
    };

    return (
        <section
            data-testid={dataTestid}
            data-plegada={abierta ? "no" : "si"}
            className={cn("flex shrink-0 flex-col gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px]", TONOS[tono])}
        >
            <div className="flex min-w-0 items-start gap-2">
                <button
                    type="button"
                    aria-expanded={abierta}
                    aria-label={`${abierta ? "Plegar" : "Abrir"} herramientas de ${titulo}`}
                    onClick={() => setAbierta((v) => !v)}
                    className="flex min-h-8 min-w-0 flex-1 cursor-pointer items-start gap-1.5 text-left"
                >
                    <Wrench className="mt-0.5 size-3.5 shrink-0 opacity-80" aria-hidden />
                    <span className="min-w-0 flex-1">
                        <span className="block break-words font-medium [overflow-wrap:anywhere]">{titulo}</span>
                        <span className={cn("block break-words leading-snug opacity-70 [overflow-wrap:anywhere]", abierta ? "" : "line-clamp-1")}>{resumen}</span>
                    </span>
                    <span className="shrink-0 rounded-full border border-white/15 px-1.5 py-0.5 text-[10px] opacity-80">
                        {acciones.length}
                    </span>
                    <ChevronDown className={cn("mt-0.5 size-4 shrink-0 opacity-70 transition-transform duration-200", abierta ? "rotate-180" : "")} aria-hidden />
                </button>
                {soloLectura ? (
                    <span data-testid="canal-solo-lectura" className="shrink-0 rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-100">
                        solo lectura
                    </span>
                ) : null}
            </div>

            {abierta ? (
                acciones.length === 0 ? (
                    <p className="rounded-md border border-white/10 bg-black/20 px-2 py-1.5 leading-snug opacity-75">
                        Este canal no tiene herramientas que ejecutar. Solo se lee, con los filtros del hilo.
                    </p>
                ) : (
                    <div role="group" aria-label={`Herramientas de ${titulo}`} className="flex flex-wrap gap-1.5">
                        {acciones.map((a) => (
                            <button
                                key={a.id}
                                type="button"
                                data-testid={`accion-canal-${a.id}`}
                                title={a.descripcion}
                                onClick={() => pulsar(a)}
                                className="flex min-h-8 cursor-pointer items-center gap-1 rounded-md border border-white/15 bg-black/25 px-2 py-1 text-left text-[11px] transition-colors hover:border-white/30 hover:bg-black/40"
                            >
                                {a.requiereConfirmacion ? <ShieldAlert className="size-3 shrink-0 text-amber-200" aria-hidden /> : null}
                                {a.etiqueta}
                            </button>
                        ))}
                    </div>
                )
            ) : null}

            {accionPendiente ? (
                <div role="alertdialog" aria-label={`Confirmar ${accionPendiente.etiqueta}`} className="flex flex-col gap-1.5 rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-50">
                    <p className="leading-snug">{accionPendiente.descripcion}</p>
                    <div className="flex flex-wrap gap-1.5">
                        <button
                            type="button"
                            onClick={() => {
                                setConfirmando(null);
                                onAccion?.(accionPendiente);
                            }}
                            className="flex min-h-8 cursor-pointer items-center gap-1 rounded-md bg-amber-500/90 px-2.5 py-1 font-medium text-black transition-colors hover:bg-amber-400"
                        >
                            <Check className="size-3.5" aria-hidden /> Sí, con tu aprobación
                        </button>
                        <button
                            type="button"
                            onClick={() => setConfirmando(null)}
                            className="min-h-8 cursor-pointer rounded-md border border-white/20 px-2.5 py-1 text-white/80 transition-colors hover:bg-white/10"
                        >
                            Cancelar
                        </button>
                    </div>
                </div>
            ) : null}
        </section>
    );
}

export default CabeceraCanal;
