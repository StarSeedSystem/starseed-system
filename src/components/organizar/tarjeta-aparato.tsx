"use client";

/**
 * CTL1128 · TarjetaAparato: la misma tarjeta para cada aparato / neurona / cerebro.
 *
 * Estructura fija (mismo tamaño en la rejilla): punto de color · nombre · sistema · estado con TEXTO (no solo color) ·
 * última vez · detalle opcional · acciones principales visibles · el resto en el menú «Más».
 * Las acciones peligrosas piden confirmación dentro de la propia tarjeta antes de hacer nada.
 * `MenuMas` también se usa suelto (filas de listas).
 */

import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { cn } from "@/lib/utils";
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
    apagado: "border-white/15 bg-white/5 text-white/60",
};

export function EtiquetaEstado({ texto, tono }: { texto: string; tono: TonoEstado }) {
    return (
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-[11px] font-medium", TONO[tono])} data-tono={tono}>
            <span aria-hidden className={cn("h-1.5 w-1.5 rounded-full", tono === "bien" ? "bg-emerald-400" : tono === "vivo" ? "bg-rose-400" : tono === "aviso" ? "bg-amber-400" : "bg-white/40")} />
            {texto}
        </span>
    );
}

/** Botón de una acción con su confirmación en línea (si la pide). */
export function BotonAccion({ accion, className, confirmandoAlInicio = false, alCancelar }: { accion: AccionTarjeta; className?: string; confirmandoAlInicio?: boolean; alCancelar?: () => void }) {
    const [confirmando, setConfirmando] = useState(confirmandoAlInicio);
    const clase = cn(
        "min-h-9 cursor-pointer rounded-lg px-3 text-[12px] font-medium transition-colors motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 disabled:cursor-not-allowed disabled:opacity-50 whitespace-normal [@media(pointer:coarse)]:min-h-11",
        accion.peligrosa ? "bg-rose-600/80 text-white hover:bg-rose-600" : accion.variante === "primaria" ? "bg-sky-500/80 text-black hover:bg-sky-400" : "bg-white/10 text-white/85 hover:bg-white/20",
        accion.pulsada && "ring-2 ring-[#FFBF00]/80",
        className,
    );
    if (confirmando && accion.confirmar) {
        return (
            <span role="group" aria-label={accion.confirmar} className="flex flex-wrap items-center gap-2 rounded-lg border border-rose-400/40 bg-rose-500/10 px-2 py-1.5 text-[12px] text-rose-100">
                <span className="min-w-0 flex-1">{accion.confirmar}</span>
                <button
                    type="button"
                    autoFocus
                    onClick={() => {
                        setConfirmando(false);
                        accion.onSelect();
                    }}
                    className="min-h-9 cursor-pointer rounded-md bg-rose-600 px-3 font-medium text-white hover:bg-rose-500 [@media(pointer:coarse)]:min-h-11"
                >
                    {accion.textoConfirmar ?? `Sí, ${accion.texto.toLowerCase()}`}
                </button>
                <button
                    type="button"
                    onClick={() => {
                        setConfirmando(false);
                        alCancelar?.();
                    }}
                    className="min-h-9 cursor-pointer rounded-md bg-white/10 px-3 text-white/85 hover:bg-white/20 [@media(pointer:coarse)]:min-h-11">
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
 * Menú «Más» accesible: botón con aria-haspopup/aria-expanded, lista role="menu" con flechas, Escape y clic fuera.
 * Una acción con `confirmar` cierra el menú y pide la confirmación en su lugar, antes de hacer nada.
 */
export function MenuMas({ acciones, etiqueta = "Más acciones", className }: { acciones: readonly AccionTarjeta[]; etiqueta?: string; className?: string }) {
    const id = useId();
    const [abierto, setAbierto] = useState(false);
    const [pendiente, setPendiente] = useState<AccionTarjeta | null>(null);
    const caja = useRef<HTMLDivElement>(null);
    const lista = useRef<HTMLDivElement>(null);
    const boton = useRef<HTMLButtonElement>(null);

    useEffect(() => {
        if (!abierto) return;
        const fuera = (e: MouseEvent | TouchEvent) => {
            if (caja.current && !caja.current.contains(e.target as Node)) setAbierto(false);
        };
        document.addEventListener("mousedown", fuera);
        document.addEventListener("touchstart", fuera);
        const primero = lista.current?.querySelector<HTMLButtonElement>("[role='menuitem']:not([disabled])");
        primero?.focus();
        return () => {
            document.removeEventListener("mousedown", fuera);
            document.removeEventListener("touchstart", fuera);
        };
    }, [abierto]);

    if (!acciones.length) return null;

    const items = () => Array.from(lista.current?.querySelectorAll<HTMLButtonElement>("[role='menuitem']:not([disabled])") ?? []);
    const tecla = (e: KeyboardEvent<HTMLDivElement>) => {
        const todos = items();
        const i = todos.indexOf(document.activeElement as HTMLButtonElement);
        if (e.key === "Escape") {
            e.preventDefault();
            setAbierto(false);
            boton.current?.focus();
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            todos[(i + 1) % todos.length]?.focus();
        } else if (e.key === "ArrowUp") {
            e.preventDefault();
            todos[(i - 1 + todos.length) % todos.length]?.focus();
        } else if (e.key === "Home") {
            e.preventDefault();
            todos[0]?.focus();
        } else if (e.key === "End") {
            e.preventDefault();
            todos[todos.length - 1]?.focus();
        } else if (e.key === "Tab") {
            setAbierto(false);
        }
    };

    return (
        <div ref={caja} className={cn("relative inline-flex", className)}>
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
                <button
                    ref={boton}
                    type="button"
                    aria-haspopup="menu"
                    aria-expanded={abierto}
                    aria-controls={abierto ? `${id}-menu` : undefined}
                    aria-label={etiqueta}
                    title={etiqueta}
                    onClick={() => setAbierto((v) => !v)}
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-lg text-white/65 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11"
                >
                    <MoreHorizontal className="h-4 w-4" aria-hidden />
                </button>
            )}
            {abierto && (
                <div
                    ref={lista}
                    id={`${id}-menu`}
                    role="menu"
                    aria-label={etiqueta}
                    onKeyDown={tecla}
                    className="absolute right-0 top-full z-50 mt-1 min-w-52 max-w-[calc(100vw-2rem)] rounded-lg border border-white/15 bg-[#10131a] p-1 shadow-xl"
                >
                    {acciones.map((a) => (
                        <button
                            key={a.id}
                            type="button"
                            role="menuitem"
                            tabIndex={-1}
                            disabled={a.deshabilitada}
                            data-testid={a.testId}
                            onClick={() => {
                                setAbierto(false);
                                if (a.confirmar) setPendiente(a);
                                else a.onSelect();
                            }}
                            className={cn(
                                "flex min-h-10 w-full cursor-pointer items-center rounded-md px-3 py-2 text-left text-[13px] focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 [@media(pointer:coarse)]:min-h-11",
                                a.peligrosa ? "text-rose-200 hover:bg-rose-500/20 focus:bg-rose-500/20" : "text-white/85 hover:bg-white/10 focus:bg-white/10",
                            )}
                        >
                            {a.texto}
                        </button>
                    ))}
                </div>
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
                "flex h-full min-h-[148px] flex-col gap-3 rounded-xl border bg-white/[0.04] p-3.5 transition-colors motion-reduce:transition-none",
                seleccionada ? "border-[#FFBF00]/80 bg-[#FFBF00]/[0.06]" : "border-white/10 hover:border-white/20",
                className,
            )}
        >
            <header className="flex items-start gap-3">
                <span
                    aria-hidden
                    data-testid="punto-color"
                    data-color={color}
                    className="mt-1 h-3 w-3 shrink-0 rounded-full ring-2 ring-white/15"
                    style={{ backgroundColor: color }}
                />
                <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-semibold text-white/95" title={nombre}>
                        {nombre}
                    </p>
                    <p className="mt-0.5 truncate text-[12px] text-white/55">
                        {sistema || "Sistema sin datos"}
                        {textoUltima ? ` · ${textoUltima}` : ""}
                    </p>
                    {subtitulo && <div className="mt-0.5 text-[11px] text-white/45">{subtitulo}</div>}
                </div>
                <EtiquetaEstado texto={estado.texto} tono={estado.tono} />
            </header>
            {detalle && <div className="min-w-0 text-[12px] text-white/70">{detalle}</div>}
            {(acciones.length > 0 || masAcciones.length > 0) && (
                <footer className="mt-auto flex flex-wrap items-center gap-2">
                    {acciones.map((a) => (
                        <BotonAccion key={a.id} accion={a} />
                    ))}
                    {masAcciones.length > 0 && <MenuMas acciones={masAcciones} etiqueta={`Más acciones de ${nombre}`} className="ml-auto" />}
                </footer>
            )}
        </article>
    );
}

export default TarjetaAparato;
