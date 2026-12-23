"use client";

/**
 * Tarjeta «Cuenta de tareas» (POT1223B · 2026-12-23)
 * ─────────────────────────────────────────────────────────────────────────────
 * Solo pinta: recibe el JSON del recuento y la hora por props, sin pedir nada a la red.
 * Qué es válido y qué se dice lo decide `leerCuentaTareas`. La conecta POT1223C.
 */

import {
    AlertTriangle,
    Ban,
    CircleDashed,
    CircleDot,
    CircleHelp,
    CloudUpload,
    FileText,
    GitCommitHorizontal,
    Laptop,
    ListChecks,
    Replace,
    type LucideIcon,
} from "lucide-react";

import { EXPLICACION_PUBLICADA, leerCuentaTareas, type ClaseTarea } from "@/lib/mando/cuenta-tareas";

const ICONOS: Record<ClaseTarea, LucideIcon> = {
    publicada: CloudUpload,
    solo_en_la_mac: Laptop,
    integrada_sin_sha: GitCommitHorizontal,
    informe: FileText,
    sustituida: Replace,
    no_aplicada: Ban,
    abierta: CircleDot,
    sin_clasificar: CircleHelp,
};

interface Props {
    /** El JSON del recuento tal como llega; `null` si aún no existe. */
    dato: unknown;
    /** La hora de quien pinta, para decir la edad del dato. */
    ahoraMs: number;
}

export function TarjetaCuentaTareas({ dato, ahoraMs }: Props) {
    const cuenta = leerCuentaTareas(dato, ahoraMs);
    return (
        <article data-testid="cuenta-tareas" className="rounded-xl border border-white/10 bg-black/30 p-4 text-sm text-white/80">
            <header className="flex flex-wrap items-center gap-2">
                <ListChecks className="h-4 w-4 shrink-0 text-white/60" aria-hidden />
                <h3 className="font-medium text-white">Cuenta de tareas</h3>
                {cuenta.medida && (
                    <span className={`ml-auto text-xs ${cuenta.viejo ? "text-amber-200" : "text-white/60"}`}>
                        {cuenta.viejo ? "Dato antiguo · medido" : "Medido"} {cuenta.edad}
                    </span>
                )}
            </header>
            {cuenta.medida ? (
                <>
                    <p className="mt-2 text-white">{cuenta.total} {cuenta.total === 1 ? "tarea" : "tareas"} en total</p>
                    <ul className="mt-2 grid gap-1 sm:grid-cols-2">
                        {cuenta.filas.map((fila) => {
                            const Icono = ICONOS[fila.clase];
                            return (
                                <li key={fila.clase} className="flex items-center gap-2">
                                    <Icono className="h-4 w-4 shrink-0 text-white/50" aria-hidden />
                                    <span className={fila.cifra === null ? "text-amber-200" : undefined}>{fila.texto}</span>
                                </li>
                            );
                        })}
                    </ul>
                    {cuenta.avisos.map((aviso) => (
                        <p key={aviso} className="mt-2 flex items-start gap-2 text-xs text-amber-200">
                            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />
                            <span>{aviso}</span>
                        </p>
                    ))}
                    <p className="mt-3 text-xs text-white/60">{EXPLICACION_PUBLICADA}</p>
                </>
            ) : (
                <p className="mt-2 flex items-start gap-2 text-white/60">
                    <CircleDashed className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                    <span>{cuenta.texto} · {cuenta.motivo}</span>
                </p>
            )}
        </article>
    );
}
