"use client";

/**
 * CTL1128 · FilaAjuste: una fila de ajuste con el rótulo y su explicación a la izquierda y el control a la derecha
 * (interruptor real, control segmentado, menú…). Todas con la misma altura base (56 px) y zonas táctiles de 44 px en
 * pantallas táctiles. En un teléfono estrecho el control baja debajo del texto si no cabe.
 *
 * También: `Interruptor` (el Switch del sistema de diseño, con nombre accesible) y `ControlSegmentado` (radiogroup).
 */

import { useId, type ReactNode } from "react";
import { Switch } from "@/components/ui/switch";
import { cn } from "@/lib/utils";

export interface PropsFilaAjuste {
    rotulo: ReactNode;
    descripcion?: ReactNode;
    /** El control de la derecha. Si se usa `interruptor`, no hace falta. */
    control?: ReactNode;
    /** Atajo: un interruptor real nombrado por el rótulo (o por `etiqueta`) y descrito por la descripción. */
    interruptor?: {
        marcado: boolean;
        onCambio: (v: boolean) => void;
        deshabilitado?: boolean;
        /** Nombre accesible si no basta con el rótulo. */
        etiqueta?: string;
        testId?: string;
    };
    /** Algo más debajo (aviso, detalle) que ocupa todo el ancho. */
    pie?: ReactNode;
    /** Ids externos para enlazar rótulo/descripción con un control propio. */
    idRotulo?: string;
    idDescripcion?: string;
    testId?: string;
    className?: string;
}

export function FilaAjuste({ rotulo, descripcion, control, interruptor, pie, idRotulo, idDescripcion, testId, className }: PropsFilaAjuste) {
    const base = useId();
    const idR = idRotulo ?? `${base}-r`;
    const idD = idDescripcion ?? `${base}-d`;
    return (
        <div className={cn("py-3", className)} data-testid={testId}>
            <div className="flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2">
                <div className="min-w-0 flex-1 basis-56">
                    <p id={idR} className="text-[13px] font-medium leading-snug text-white/90">
                        {rotulo}
                    </p>
                    {descripcion && (
                        <p id={idD} className="mt-0.5 text-[12px] leading-snug text-white/55">
                            {descripcion}
                        </p>
                    )}
                </div>
                <div className="flex shrink-0 items-center justify-end gap-2 max-sm:w-full max-sm:justify-start">
                    {interruptor ? (
                        <Interruptor
                            marcado={interruptor.marcado}
                            onCambio={interruptor.onCambio}
                            deshabilitado={interruptor.deshabilitado}
                            etiqueta={interruptor.etiqueta}
                            etiquetadoPor={interruptor.etiqueta ? undefined : idR}
                            descritoPor={descripcion ? idD : undefined}
                            testId={interruptor.testId}
                        />
                    ) : (
                        control
                    )}
                </div>
            </div>
            {pie && <div className="mt-2">{pie}</div>}
        </div>
    );
}

export interface PropsInterruptor {
    marcado: boolean;
    onCambio: (v: boolean) => void;
    deshabilitado?: boolean;
    /** Nombre accesible (aria-label). */
    etiqueta?: string;
    /** O el id del texto que lo nombra (aria-labelledby). */
    etiquetadoPor?: string;
    descritoPor?: string;
    testId?: string;
    /** Texto visible del estado junto al interruptor (p. ej. «Encendido»). */
    textoEstado?: ReactNode;
}

/** El interruptor real (role="switch", aria-checked) del sistema de diseño, con zona táctil de 44 px. */
export function Interruptor({ marcado, onCambio, deshabilitado, etiqueta, etiquetadoPor, descritoPor, testId, textoEstado }: PropsInterruptor) {
    return (
        <span className="inline-flex min-h-11 items-center gap-2">
            {textoEstado && (
                <span aria-hidden className={cn("text-[12px] font-medium", marcado ? "text-emerald-300" : "text-white/55")}>
                    {textoEstado}
                </span>
            )}
            <Switch
                checked={marcado}
                onCheckedChange={(v) => onCambio(v === true)}
                disabled={deshabilitado}
                aria-label={etiqueta}
                aria-labelledby={etiqueta ? undefined : etiquetadoPor}
                aria-describedby={descritoPor}
                data-testid={testId}
                className="data-[state=checked]:bg-emerald-500 data-[state=unchecked]:bg-white/20 focus-visible:ring-sky-400 focus-visible:ring-offset-0 [@media(pointer:coarse)]:scale-110"
            />
        </span>
    );
}

export interface OpcionSegmento<V extends string> {
    valor: V;
    texto: string;
    testId?: string;
}

export interface PropsControlSegmentado<V extends string> {
    opciones: readonly OpcionSegmento<V>[];
    /** `null`: ninguna marcada (p. ej. ajuste no disponible). */
    valor: V | null;
    onCambio: (v: V) => void;
    etiquetadoPor?: string;
    etiqueta?: string;
    descritoPor?: string;
    deshabilitado?: boolean;
    testId?: string;
}

/** Control segmentado accesible (radiogroup con flechas izquierda/derecha). */
export function ControlSegmentado<V extends string>({ opciones, valor, onCambio, etiquetadoPor, etiqueta, descritoPor, deshabilitado, testId }: PropsControlSegmentado<V>) {
    const mover = (desde: number, delta: number) => {
        if (deshabilitado || !opciones.length) return;
        const j = (desde + delta + opciones.length) % opciones.length;
        onCambio(opciones[j].valor);
    };
    return (
        <div
            role="radiogroup"
            aria-labelledby={etiqueta ? undefined : etiquetadoPor}
            aria-label={etiqueta}
            aria-describedby={descritoPor}
            data-testid={testId}
            className="inline-flex max-w-full flex-wrap rounded-lg border border-white/15 bg-black/30 p-0.5"
        >
            {opciones.map((o, i) => {
                const marcado = valor === o.valor;
                return (
                    <button
                        key={o.valor}
                        type="button"
                        role="radio"
                        aria-checked={marcado}
                        tabIndex={marcado || (valor === null && i === 0) ? 0 : -1}
                        disabled={deshabilitado}
                        data-testid={o.testId}
                        onClick={() => onCambio(o.valor)}
                        onKeyDown={(e) => {
                            if (e.key === "ArrowRight" || e.key === "ArrowDown") {
                                e.preventDefault();
                                mover(i, 1);
                            } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
                                e.preventDefault();
                                mover(i, -1);
                            }
                        }}
                        className={cn(
                            "min-h-9 cursor-pointer rounded-md px-3 text-[12px] font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-11",
                            marcado ? "bg-sky-500/25 text-white shadow-sm" : "text-white/65 hover:bg-white/10 hover:text-white",
                        )}
                    >
                        {o.texto}
                    </button>
                );
            })}
        </div>
    );
}

export default FilaAjuste;
