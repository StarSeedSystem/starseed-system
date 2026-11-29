"use client";

/**
 * CTL1128 · TarjetaAparato: la misma tarjeta para cada aparato / neurona / cerebro.
 *
 * CTLD1129 · Estructura: punto de color · nombre COMPLETO (salta de línea, nunca «…») · estado con TEXTO en su propia línea
 * (no le quita ancho al nombre) · sistema · última vez · detalle opcional · acciones principales + menú «Más».
 * La altura es la del contenido; en una rejilla las tarjetas de una fila se igualan y las acciones quedan abajo.
 * Las acciones peligrosas piden confirmación dentro de la propia tarjeta antes de hacer nada.
 * `MenuMas` también se usa suelto (filas de listas); su lista sale por un portal (Radix), así que nunca la recorta el contenedor.
 */

import { useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { textoVisto } from "@/lib/organizar/listas";

export type TonoEstado = "bien" | "vivo" | "aviso" | "apagado";

export interface AccionTarjeta {
    id: string;
    texto: string;
    onSelect: () => void;
    /** Pide confirmación con este texto antes de hacer nada. */
    confirmar?: string;
    /** Texto del botón que confirma (por defecto «Sí, {texto}»). */
    textoConfirmar?: string;
    peligrosa?: boolean;
    deshabilitada?: boolean;
    /** Nombre accesible si el texto visible no basta. */
    etiqueta?: string;
    testId?: string;
    /** Estilo de las principales: «primaria» destaca. */
    variante?: "primaria" | "secundaria";
    /** Para botones que alternan (p. ej. elegir): `aria-pressed`. */
    pulsada?: boolean;
}

const TONO: Record<TonoEstado, string> = {
    bien: "border-emerald-400/40 bg-emerald-400/10 text-emerald-200",
    vivo: "border-rose-400/50 bg-rose-500/15 text-rose-100",
    aviso: "border-amber-400/40 bg-amber-400/10 text-amber-100",
    apagado: "border-white/20 bg-white/[0.06] text-white/75",
};

export function EtiquetaEstado({ texto, tono }: { texto: string; tono: TonoEstado }) {
    return (
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium leading-5", TONO[tono])} data-tono={tono}>
            <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", tono === "bien" ? "bg-emerald-400" : tono === "vivo" ? "bg-rose-400" : tono === "aviso" ? "bg-amber-400" : "bg-white/40")} />
            {texto}
        </span>
    );
}

/** Botón de una acción con su confirmación en línea (si la pide). */
export function BotonAccion({ accion, className, confirmandoAlInicio = false, alCancelar }: { accion: AccionTarjeta; className?: string; confirmandoAlInicio?: boolean; alCancelar?: () => void }) {
    const [confirmando, setConfirmando] = useState(confirmandoAlInicio);
    const clase = cn(
        "min-h-11 cursor-pointer rounded-lg px-4 text-[13px] font-medium leading-snug transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0e14] disabled:cursor-not-allowed disabled:opacity-50 whitespace-normal",
        accion.peligrosa ? "bg-rose-600/80 text-white hover:bg-rose-600" : accion.variante === "primaria" ? "bg-sky-500 text-black hover:bg-sky-400" : "bg-white/10 text-white/90 hover:bg-white/20",
        accion.pulsada && "ring-2 ring-[#FFBF00]/80",
        className,
    );
    if (confirmando && accion.confirmar) {
        return (
            <span role="group" aria-label={accion.confirmar} className="flex w-full flex-wrap items-center gap-2 rounded-lg border border-rose-400/40 bg-rose-500/10 p-2.5 text-[13px] leading-snug text-rose-100">
                <span className="min-w-0 flex-1">{accion.confirmar}</span>
                <button
                    type="button"
                    autoFocus
                    onClick={() => {
                        setConfirmando(false);
                        accion.onSelect();
                    }}
                    className="min-h-11 cursor-pointer rounded-md bg-rose-600 px-3 font-medium text-white hover:bg-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/80"
                >
                    {accion.textoConfirmar ?? `Sí, ${accion.texto.toLowerCase()}`}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setConfirmando(false);
                        alCancelar?.();
                    }}
                    className="min-h-11 cursor-pointer rounded-md bg-white/10 px-3 text-white/90 hover:bg-white/20 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80">
                    Cancelar
                </button>
            </span>
        );
    }
    return (
        <button
            type="button"
            disabled={accion.deshabilitada}
            aria-label={accion.etiqueta}
            aria-pressed={accion.pulsada === undefined ? undefined : accion.pulsada}
            data-testid={accion.testId}
            onClick={() => (accion.confirmar ? setConfirmando(true) : accion.onSelect())}
            className={clase}
        >
            {accion.texto}
        </button>
    );
}

/**
 * Menú «Más» (DropdownMenu de Radix, en un portal): siempre entero y por encima de todo, se cierra con Escape y clic fuera,
 * se maneja con flechas / Inicio / Fin y nunca se sale de la ventana (se recoloca solo).
 * Una acción con `confirmar` cierra el menú y pide la confirmación en su lugar, antes de hacer nada.
 */
export function MenuMas({ acciones, etiqueta = "Más acciones", className }: { acciones: readonly AccionTarjeta[]; etiqueta?: string; className?: string }) {
    const [pendiente, setPendiente] = useState<AccionTarjeta | null>(null);
    if (!acciones.length) return null;
    return (
        <div className={cn("relative inline-flex", pendiente ? "w-full" : "shrink-0", className)}>
            {pendiente ? (
                <BotonAccion
                    key={`c-${pendiente.id}`}
                    confirmandoAlInicio
                    alCancelar={() => setPendiente(null)}
                    accion={{
                        ...pendiente,
                        onSelect: () => {
                            setPendiente(null);
                            pendiente.onSelect();
                        },
                    }}
                />
            ) : (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <button
                            type="button"
                            aria-label={etiqueta}
                            title={etiqueta}
                            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-white/80 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0b0e14] data-[state=open]:bg-white/15 data-[state=open]:text-white"
                        >
                            <MoreHorizontal className="h-5 w-5" aria-hidden />
                        </button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent
                        align="end"
                        side="bottom"
                        sideOffset={6}
                        collisionPadding={12}
                        aria-label={etiqueta}
                        className="z-[2147483100] w-max min-w-56 max-w-[min(22rem,calc(100vw-1.5rem))] !border-white/15 [&.liquid-glass-panel]:!bg-[#10131a] [&.liquid-glass-panel]:![background-image:none] !backdrop-filter-none p-1.5 text-white/90 shadow-2xl"
                    >
                        {acciones.map((a) => (
                            <DropdownMenuItem
                                key={a.id}
                                disabled={a.deshabilitada}
                                data-testid={a.testId}
                                onSelect={() => {
                                    if (a.confirmar) setPendiente(a);
                                    else a.onSelect();
                                }}
                                className={cn(
                                    "min-h-11 cursor-pointer whitespace-normal rounded-md px-3 py-2.5 text-left text-[13px] leading-snug",
                                    a.peligrosa ? "text-rose-200 focus:bg-rose-500/20 focus:text-rose-100" : "text-white/90 focus:bg-white/10 focus:text-white",
                                )}
                            >
                                {a.texto}
                            </DropdownMenuItem>
                        ))}
                    </DropdownMenuContent>
                </DropdownMenu>
            )}
        </div>
    );
}

export interface PropsTarjetaAparato {
    color: string;
    nombre: string;
    sistema?: string;
    estado: { texto: string; tono: TonoEstado };
    /** Epoch ms de la última vez; o un texto ya hecho. */
    visto?: number | string;
    /** Línea pequeña extra (código, id…). */
    subtitulo?: ReactNode;
    /** Contenido propio entre la cabecera y las acciones (aparatos, avisos…). */
    detalle?: ReactNode;
    acciones?: readonly AccionTarjeta[];
    masAcciones?: readonly AccionTarjeta[];
    seleccionada?: boolean;
    /** Nombre accesible extra (por ejemplo, una frase completa para el lector de pantalla). */
    etiquetaLector?: string;
    testId?: string;
    className?: string;
}

export function TarjetaAparato({ color, nombre, sistema, estado, visto, subtitulo, detalle, acciones = [], masAcciones = [], seleccionada, etiquetaLector, testId, className }: PropsTarjetaAparato) {
    const textoUltima = typeof visto === "string" ? visto : visto ? textoVisto(visto) : null;
    return (
        <article
            aria-label={etiquetaLector ?? nombre}
            data-testid={testId}
            data-seleccionada={seleccionada ? "si" : "no"}
            className={cn(
                "flex h-full min-w-0 flex-col gap-3.5 rounded-xl border bg-white/[0.04] p-4 transition-colors motion-reduce:transition-none",
                seleccionada ? "border-[#FFBF00]/80 bg-[#FFBF00]/[0.06]" : "border-white/10 hover:border-white/20",
                className,
            )}
        >
            <header className="flex items-start gap-3">
                <span
                    aria-hidden
                    data-testid="punto-color"
                    data-color={color}
                    className="mt-[5px] h-3 w-3 shrink-0 rounded-full ring-2 ring-white/15"
                    style={{ backgroundColor: color }}
                />
                <div className="min-w-0 flex-1">
                    <p className="text-[15px] font-semibold leading-snug text-white/95 [overflow-wrap:anywhere]" title={nombre}>
                        {nombre}
                    </p>
                    <div className="mt-2">
                        <EtiquetaEstado texto={estado.texto} tono={estado.tono} />
                    </div>
                    <p className="mt-2 text-[12px] leading-snug text-white/65">
                        <span className="whitespace-nowrap">{sistema || "Sistema sin datos"}</span>
                        {textoUltima ? (
                            <>
                                {" · "}
                                <span className="whitespace-nowrap">{textoUltima}</span>
                            </>
                        ) : null}
                    </p>
                    {subtitulo && <div className="mt-0.5 text-[12px] leading-snug text-white/60">{subtitulo}</div>}
                </div>
            </header>
            {detalle && <div className="min-w-0 border-t border-white/[0.07] pt-3 text-[12px] leading-snug text-white/70">{detalle}</div>}
            {(acciones.length > 0 || masAcciones.length > 0) && (
                <footer className="mt-auto flex flex-wrap items-center gap-2 pt-0.5">
                    {acciones.map((a) => (
                        <BotonAccion key={a.id} accion={a} className="flex-1 basis-32" />
                    ))}
                    {masAcciones.length > 0 && <MenuMas acciones={masAcciones} etiqueta={`Más acciones de ${nombre}`} />}
                </footer>
            )}
        </article>
    );
}

export default TarjetaAparato;
