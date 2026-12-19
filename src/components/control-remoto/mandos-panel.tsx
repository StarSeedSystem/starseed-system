"use client";

import { useState, useCallback } from "react";
import { type Mando, type Via, viaPreferida } from "@/lib/control-remoto/mando-modelo";

export type MandosPanelProps = {
    mandos: Mando[];
    activoId: string | null;
    onElegir: (id: string) => void;
    onPulsar: (mandoId: string, botonId: string) => void;
    viasDisponibles: Via[];
    vibrar?: boolean;
};

function useVibrar() {
    const [initialized, setInitialized] = useState(false);
    useEffect(() => {
        if (initialized) return;
        setInitialized(true);
    }, [initialized]);
    return typeof navigator !== "undefined" && typeof (navigator as any).vibrate === "function";
}

export function MandosPanel({
    mandos,
    activoId,
    onElegir,
    onPulsar,
    viasDisponibles,
    vibrar = false,
}: MandosPanelProps) {
    const doesVibrate = vibrar && useVibrar();

    const handleVibrate = useCallback(() => {
        if (doesVibrate) {
            try {
                (navigator as any).vibrate(10);
            } catch {
                // navigator.vibrate may fail in some environments
            }
        }
    }, [doesVibrate]);

    if (mandos.length === 0) {
        return (
            <p className="min-h-11 min-w-11 text-center text-neutral-500">
                Aún no hay mandos. Crea uno desde una plantilla.
            </p>
        );
    }

    const mandoSeleccionado = mandos.find((m) => m.id === activoId);

    // Determinar si el mando activo tiene vía disponible
    const tieneViaDisponible = mandoSeleccionado
        ? viaPreferida(mandoSeleccionado, viasDisponibles) !== null
        : false;

    // Obtener botones del mando activo
    const botones = mandoSeleccionado?.botones ?? [];

    // Clase base para botones/inputs (mínimo 44px táctil)
    const baseClass = "min-h-11 min-w-11 cursor-pointer focus-visible:outline-none focus-visible:ring-2";

    return (
        <div className="space-y-4">
            {/* Selector de mando */}
            <select
                aria-label="Mando"
                value={activoId ?? ""}
                onChange={(e) => onElegir(e.target.value)}
                className="min-h-11 min-w-11"
            >
                <option value="">--- Seleccionar mando ---</option>
                {mandos.map((mando) => (
                    <option
                        key={mando.id}
                        value={mando.id}
                        selected={activoId === mando.id}
                    >
                        {mando.nombre}
                    </option>
                ))}
            </select>

            {/* Área de botones del mando activo */}
            {mandos.length > 0 && (
                <div className="grid gap-3">
                    {tieneViaDisponible ? (
                        <>{botones.map((boton, idx) => {
                            if (boton.accion.tipo === "eje") {
                                const { eje, min, max } = boton.accion;
                                return (
                                    <div
                                        key={boton.id}
                                        className="flex items-center gap-2"
                                    >
                                        <input
                                            type="range"
                                            min={min.toString()}
                                            max={max.toString()}
                                            value={0}
                                            onChange={() => {
                                                handleVibrate();
                                                onPulsar(mandoSeleccionado!.id, boton.id);
                                            }}
                                            aria-label={boton.etiqueta}
                                            className={baseClass}
                                        />
                                        <span
                                            className="text-[11px] opacity-70"
                                            aria-hidden="true"
                                        >
                                            {eje}
                                        </span>
                                    </div>
                                );
                            }

                            return (
                                <button
                                    key={boton.id}
                                    className={baseClass}
                                    aria-label={boton.etiqueta + " en " + (mandoSeleccionado?.nombre ?? "")}
                                    data-boton-id={boton.id}
                                    onClick={() => {
                                        handleVibrate();
                                        onPulsar(mandoSeleccionado!.id, boton.id);
                                    }}
                                >
                                    {boton.etiqueta}
                                </button>
                            );
                        })}</>
                    ) : (
                        <div role="status" className="min-h-11 min-w-11 text-center text-neutral-500">
                            Este mando no tiene un medio disponible ahora.
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}