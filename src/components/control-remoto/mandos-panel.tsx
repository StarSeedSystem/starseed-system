"use client";

/**
 * Mando universal · panel de mandos (CRU1214F). Presentacional: sin red ni almacenamiento.
 * Muestra un selector de mandos y, del mando activo, una cuadrícula de botones. Los botones de tipo
 * «eje» se dibujan como deslizadores; el valor lo gestiona otro módulo.
 */

import type { ChangeEvent } from "react";
import type { Boton, Mando, Via } from "@/lib/control-remoto/mando-modelo";
import { viaPreferida } from "@/lib/control-remoto/mando-modelo";

export interface MandosPanelProps {
    mandos: Mando[];
    activoId: string | null;
    onElegir: (id: string) => void;
    onPulsar: (mandoId: string, botonId: string) => void;
    viasDisponibles: Via[];
    vibrar?: boolean;
}

const CLASE_FOCO = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400";

function vibrarSiPuede(): void {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
        navigator.vibrate(10);
    }
}

export function MandosPanel({ mandos, activoId, onElegir, onPulsar, viasDisponibles, vibrar }: MandosPanelProps) {
    if (mandos.length === 0) {
        return <p role="status" className="text-sm text-muted-foreground">Aún no hay mandos. Crea uno desde una plantilla.</p>;
    }
    const activo = mandos.find((m) => m.id === activoId) ?? null;
    const sinVia = activo !== null && viaPreferida(activo, viasDisponibles) === null;

    const pulsar = (mando: Mando, boton: Boton) => {
        if (vibrar) vibrarSiPuede();
        onPulsar(mando.id, boton.id);
    };

    return (
        <section aria-label="Panel de mandos" className="flex flex-col gap-3">
            <select
                aria-label="Mando"
                value={activo?.id ?? ""}
                onChange={(e: ChangeEvent<HTMLSelectElement>) => onElegir(e.target.value)}
                className={`min-h-11 cursor-pointer rounded-md border border-white/20 bg-black/30 px-3 text-sm ${CLASE_FOCO}`}
            >
                {activo === null && <option value="" disabled>Elige un mando</option>}
                {mandos.map((m) => (
                    <option key={m.id} value={m.id}>{m.nombre}</option>
                ))}
            </select>
            {sinVia && (
                <p role="status" className="text-sm text-amber-300">Este mando no tiene un medio disponible ahora.</p>
            )}
            {activo !== null && (
                /* Tres columnas en todos los anchos, como un mando real: 3 × 44 px + huecos caben de sobra en 320 px,
                   y los deslizadores ocupan la fila entera (col-span-3). */
                <div className="grid grid-cols-3 sm:grid-cols-3 gap-2">
                    {activo.botones.map((b) => {
                        if (b.accion.tipo === "eje") {
                            const min = b.accion.min ?? 0;
                            const max = b.accion.max ?? 100;
                            return (
                                <input
                                    key={b.id}
                                    type="range"
                                    data-boton-id={b.id}
                                    aria-label={b.etiqueta}
                                    min={min}
                                    max={max}
                                    defaultValue={(min + max) / 2}
                                    disabled={sinVia}
                                    onChange={() => pulsar(activo, b)}
                                    className={`col-span-3 min-h-11 min-w-11 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 ${CLASE_FOCO}`}
                                />
                            );
                        }
                        return (
                            <button
                                key={b.id}
                                type="button"
                                data-boton-id={b.id}
                                aria-label={`${b.etiqueta} en ${activo.nombre}`}
                                disabled={sinVia}
                                onClick={() => pulsar(activo, b)}
                                className={`min-h-11 min-w-11 cursor-pointer rounded-md border border-white/20 bg-white/10 px-2 text-sm transition-colors duration-150 hover:bg-white/20 disabled:cursor-not-allowed disabled:opacity-50 ${CLASE_FOCO}`}
                            >
                                {b.etiqueta}
                            </button>
                        );
                    })}
                </div>
            )}
        </section>
    );
}
