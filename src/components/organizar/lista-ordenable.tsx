"use client";

/**
 * CTL1128 · ListaOrdenable: lista (o rejilla) con criterio de orden elegible, filtro de texto y agrupación de repetidos.
 *
 * · Con más de `umbralControles` elementos aparecen el buscador y el selector de orden (con pocos, sobran).
 * · Los repetidos (mismo nombre, o la clave que se dé) se agrupan: el más reciente se ve y el resto queda plegado
 *   tras «N más con el mismo nombre».
 * · El criterio elegido se recuerda por aparato si se da `clave`.
 * · Sin elementos, o sin coincidencias, enseña un estado vacío con su explicación.
 */

import { Fragment, useEffect, useId, useMemo, useState, type ReactNode } from "react";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { prepararLista, TEXTO_CRITERIO, type CriterioOrden, type ElementoOrdenable, type GrupoRepetidos } from "@/lib/organizar/listas";

export interface PropsListaOrdenable<T extends ElementoOrdenable> {
    elementos: readonly T[];
    /** Criterios que se ofrecen (el primero es el de por defecto si no se da `criterioInicial`). */
    criterios?: readonly CriterioOrden[];
    criterioInicial?: CriterioOrden;
    /** Textos propios de los criterios (p. ej. «Aceptado desde» en vez de «Última vez»). */
    textosCriterio?: Partial<Record<CriterioOrden, string>>;
    /** Agrupar repetidos: `true` por nombre, o una función que da la clave. */
    agrupar?: boolean | ((e: T) => string);
    /** Pinta un elemento. `repetidos` son los plegados de su grupo (para que la tarjeta los enseñe si quiere). */
    pintar: (e: T, info: { repetidos: T[] }) => ReactNode;
    /** Nombre de la lista para el lector de pantalla. */
    etiqueta: string;
    /** «lista» una columna; «rejilla» auto-ajustada (mínimo ~260 px por tarjeta): una columna en teléfono, dos en tableta, tres o cuatro en escritorio. */
    como?: "lista" | "rejilla";
    /** A partir de cuántos elementos salen el buscador y el orden. */
    umbralControles?: number;
    /** Estado vacío (sin elementos). */
    vacio?: ReactNode;
    /** Recordar el criterio por aparato bajo esta clave. */
    clave?: string;
    testId?: string;
    className?: string;
}

function leerCriterio(clave: string | undefined): CriterioOrden | null {
    if (!clave) return null;
    try {
        const v = window.localStorage.getItem(clave);
        return v === "nombre" || v === "estado" || v === "visto" || v === "sistema" ? v : null;
    } catch {
        return null;
    }
}

function guardarCriterio(clave: string | undefined, c: CriterioOrden): void {
    if (!clave) return;
    try {
        window.localStorage.setItem(clave, c);
    } catch {
        /* sin almacenamiento: vale para esta visita */
    }
}

export function ListaOrdenable<T extends ElementoOrdenable>({
    elementos,
    criterios = ["nombre", "estado", "visto", "sistema"],
    criterioInicial,
    textosCriterio,
    agrupar,
    pintar,
    etiqueta,
    como = "lista",
    umbralControles = 4,
    vacio,
    clave,
    testId,
    className,
}: PropsListaOrdenable<T>) {
    const base = useId();
    const [criterio, setCriterio] = useState<CriterioOrden>(criterioInicial ?? criterios[0] ?? "nombre");
    const [filtro, setFiltro] = useState("");
    const [desplegados, setDesplegados] = useState<Record<string, boolean>>({});

    useEffect(() => {
        const g = leerCriterio(clave);
        if (g && criterios.includes(g)) setCriterio(g);
    }, [clave]); // eslint-disable-line react-hooks/exhaustive-deps

    const conControles = elementos.length > umbralControles;
    const grupos: GrupoRepetidos<T>[] = useMemo(
        () => prepararLista(elementos, { criterio, filtro: conControles ? filtro : "", agrupar }),
        [elementos, criterio, filtro, conControles, agrupar],
    );

    if (elementos.length === 0) {
        return (
            <div className={cn("rounded-lg border border-dashed border-white/15 px-4 py-6 text-center text-[12px] text-white/55", className)} data-testid={testId}>
                {vacio ?? "No hay nada aquí todavía."}
            </div>
        );
    }

    const contenedor = como === "rejilla" ? "grid grid-cols-[repeat(auto-fill,minmax(min(100%,16.25rem),1fr))] gap-3 [&>li:has([data-seleccionada=si])]:col-span-full" : "flex flex-col gap-2";

    return (
        <div className={cn("space-y-3", className)}>
            {conControles && (
                <div className="flex flex-wrap items-center gap-2">
                    <label className="relative min-w-0 flex-1 basis-48">
                        <span className="sr-only">Buscar en {etiqueta}</span>
                        <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/40" aria-hidden />
                        <input
                            type="search"
                            value={filtro}
                            onChange={(e) => setFiltro(e.target.value)}
                            placeholder="Buscar…"
                            className="min-h-10 w-full rounded-lg border border-white/15 bg-black/30 py-1.5 pl-8 pr-8 text-[13px] text-white placeholder:text-white/35 focus:border-sky-400/70 focus:outline-none [@media(pointer:coarse)]:min-h-11"
                        />
                        {filtro && (
                            <button
                                type="button"
                                aria-label="Borrar la búsqueda"
                                onClick={() => setFiltro("")}
                                className="absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-white/50 hover:bg-white/10 hover:text-white"
                            >
                                <X className="h-3.5 w-3.5" aria-hidden />
                            </button>
                        )}
                    </label>
                    {criterios.length > 1 && (
                        <label className="flex items-center gap-2 text-[12px] text-white/60">
                            <span id={`${base}-orden`}>Ordenar por</span>
                            <select
                                aria-labelledby={`${base}-orden`}
                                value={criterio}
                                onChange={(e) => {
                                    const c = e.target.value as CriterioOrden;
                                    setCriterio(c);
                                    guardarCriterio(clave, c);
                                }}
                                className="min-h-10 cursor-pointer rounded-lg border border-white/15 bg-black/30 px-2 text-[13px] text-white focus:border-sky-400/70 focus:outline-none [@media(pointer:coarse)]:min-h-11"
                            >
                                {criterios.map((c) => (
                                    <option key={c} value={c}>
                                        {textosCriterio?.[c] ?? TEXTO_CRITERIO[c]}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                </div>
            )}
            {grupos.length === 0 ? (
                <div className="rounded-lg border border-dashed border-white/15 px-4 py-6 text-center text-[12px] text-white/55">
                    Nada coincide con «{filtro}».{" "}
                    <button type="button" onClick={() => setFiltro("")} className="cursor-pointer text-sky-300 underline-offset-2 hover:underline">
                        Ver todo
                    </button>
                </div>
            ) : (
                <ul aria-label={etiqueta} className={contenedor} data-testid={testId}>
                    {grupos.map((g) => {
                        const abierto = !!desplegados[g.clave];
                        return (
                            <Fragment key={g.clave}>
                                <li className="flex min-w-0 flex-col [&>article]:flex-1" data-grupo={g.clave}>
                                    {pintar(g.principal, { repetidos: g.repetidos })}
                                    {g.repetidos.length > 0 && (
                                        <button
                                            type="button"
                                            aria-expanded={abierto}
                                            onClick={() => setDesplegados((m) => ({ ...m, [g.clave]: !abierto }))}
                                            className="mt-1 min-h-11 cursor-pointer self-start rounded-md px-2.5 text-[12px] text-white/65 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80"
                                        >
                                            {abierto ? "Ocultar repetidos" : `${g.repetidos.length} más con el mismo nombre`}
                                        </button>
                                    )}
                                </li>
                                {abierto &&
                                    g.repetidos.map((r) => (
                                        <li key={r.id} className="min-w-0 opacity-80" data-repetido-de={g.clave}>
                                            {pintar(r, { repetidos: [] })}
                                        </li>
                                    ))}
                            </Fragment>
                        );
                    })}
                </ul>
            )}
        </div>
    );
}

export default ListaOrdenable;
