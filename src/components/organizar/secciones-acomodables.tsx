"use client";

/**
 * CTL1128 · SeccionesAcomodables: secciones DESPLEGABLES y REORDENABLES.
 *
 * · Cada cabecera es un botón con `aria-expanded` / `aria-controls`; el contenido es una región con su título.
 * · El orden se cambia con «Subir» / «Bajar» (también Alt+↑ / Alt+↓ sobre la cabecera) o arrastrando el asa.
 * · Orden y abiertas se guardan por aparato bajo `clave` (localStorage con try/catch) y «Restablecer orden» lo deshace.
 * · El contenido plegado sigue montado con `hidden`: nada se pierde ni se vuelve a cargar al abrir. Las vistas pesadas
 *   (`montarAlAbrir`) no se montan hasta la primera vez que se abren. `abrir` abre una sección desde fuera.
 * La usan «Control entre mis neuronas» y «Cerebros».
 */

import { useCallback, useEffect, useId, useMemo, useState, type DragEvent, type KeyboardEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, FoldVertical, UnfoldVertical, GripVertical, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";
import { borrarOrganizacion, guardarOrganizacion, leerOrganizacion, moverA, moverEnOrden, normalizarOrden, ordenCambiado, type Almacen } from "@/lib/organizar/orden";

export interface SeccionAcomodable {
    id: string;
    titulo: string;
    /** Una línea bajo el título (qué hay dentro). */
    descripcion?: string;
    /** Un número o texto corto junto al título (p. ej. cuántos elementos). */
    contador?: ReactNode;
    icono?: ReactNode;
    /** Abierta la primera vez (por defecto, sí). */
    abiertaPorDefecto?: boolean;
    contenido: ReactNode;
    testId?: string;
    /** Montar el contenido solo la primera vez que se abre (vistas pesadas: 3D, listas grandes). Por defecto, siempre montado. */
    montarAlAbrir?: boolean;
}

export interface PropsSeccionesAcomodables {
    /** Clave de guardado por aparato (p. ej. "starseed.control-neuronas.secciones.v1"). */
    clave: string;
    secciones: readonly SeccionAcomodable[];
    /** Nombre del conjunto para el lector de pantalla. */
    etiqueta: string;
    className?: string;
    /** Para pruebas: un almacén propio. Por defecto, localStorage. */
    almacen?: Almacen | null;
    /** Nivel de los títulos de sección (por defecto h3). */
    nivel?: 2 | 3 | 4;
    /** Abre (y lleva a la vista) la sección `id` cada vez que cambia `n` (p. ej. al pedir los ajustes de una neurona). */
    abrir?: { id: string; n: number } | null;
}

/** Botón de icono de la cabecera: blanco táctil de 44 px, foco visible y contraste suficiente. */
const CONTROL =
    "h-11 w-11 cursor-pointer items-center justify-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/80 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-transparent flex";

export function SeccionesAcomodables({ clave, secciones, etiqueta, className, almacen, nivel = 3, abrir }: PropsSeccionesAcomodables) {
    const base = useId();
    const idsPorDefecto = useMemo(() => secciones.map((s) => s.id), [secciones]);
    const firmaIds = idsPorDefecto.join("|");
    const [ordenGuardado, setOrdenGuardado] = useState<string[] | null>(null);
    const [abiertas, setAbiertas] = useState<Record<string, boolean>>({});
    const [arrastrando, setArrastrando] = useState<string | null>(null);
    const [sobre, setSobre] = useState<string | null>(null);
    const [anuncio, setAnuncio] = useState("");
    // Secciones con `montarAlAbrir` que ya se abrieron alguna vez: se quedan montadas (no se recargan al plegar).
    const [montadas, setMontadas] = useState<Record<string, boolean>>({});
    const H = `h${nivel}` as "h2" | "h3" | "h4";

    // Se lee después de montar (así el servidor y el primer pintado coinciden). Sin `almacen`, localStorage.
    useEffect(() => {
        const g = leerOrganizacion(clave, almacen);
        if (g) {
            setOrdenGuardado(g.orden.length ? g.orden : null);
            setAbiertas(g.abiertas);
        }
    }, [clave, almacen]);

    const orden = useMemo(() => normalizarOrden(ordenGuardado ?? idsPorDefecto, idsPorDefecto), [ordenGuardado, firmaIds]); // eslint-disable-line react-hooks/exhaustive-deps
    const porId = useMemo(() => new Map(secciones.map((s) => [s.id, s])), [secciones]);
    const estaAbierta = useCallback((s: SeccionAcomodable) => abiertas[s.id] ?? s.abiertaPorDefecto ?? true, [abiertas]);

    // Lo que se abre una vez (con `montarAlAbrir`) se queda montado aunque luego se pliegue.
    useEffect(() => {
        const nuevas = secciones.filter((s) => s.montarAlAbrir && estaAbierta(s) && !montadas[s.id]);
        if (nuevas.length) setMontadas((m) => ({ ...m, ...Object.fromEntries(nuevas.map((s) => [s.id, true])) }));
    }, [secciones, estaAbierta, montadas]);

    // Apertura pedida desde fuera: abre la sección, la guarda abierta y la lleva a la vista.
    useEffect(() => {
        if (!abrir) return;
        setAbiertas((prev) => {
            if (prev[abrir.id] === true) return prev;
            const nuevas = { ...prev, [abrir.id]: true };
            guardarOrganizacion(clave, { orden: ordenGuardado ?? [], abiertas: nuevas }, almacen);
            return nuevas;
        });
        if (typeof document === "undefined") return;
        const t = setTimeout(() => {
            try {
                document.querySelector(`[data-seccion-id="${abrir.id}"]`)?.scrollIntoView({ block: "start", behavior: "smooth" });
            } catch {
                /* sin scrollIntoView (jsdom): no pasa nada */
            }
        }, 60);
        return () => clearTimeout(t);
    }, [abrir?.id, abrir?.n]); // eslint-disable-line react-hooks/exhaustive-deps

    const guardar = useCallback(
        (nuevoOrden: string[] | null, nuevasAbiertas: Record<string, boolean>) => {
            guardarOrganizacion(clave, { orden: nuevoOrden ?? [], abiertas: nuevasAbiertas }, almacen);
        },
        [clave, almacen],
    );

    const alternar = useCallback(
        (s: SeccionAcomodable) => {
            const nuevas = { ...abiertas, [s.id]: !estaAbierta(s) };
            setAbiertas(nuevas);
            guardar(ordenGuardado, nuevas);
        },
        [abiertas, estaAbierta, guardar, ordenGuardado],
    );

    const aplicarOrden = useCallback(
        (nuevo: string[], movida: string) => {
            setOrdenGuardado(nuevo);
            guardar(nuevo, abiertas);
            const s = porId.get(movida);
            if (s) setAnuncio(`«${s.titulo}» queda en el puesto ${nuevo.indexOf(movida) + 1} de ${nuevo.length}.`);
        },
        [abiertas, guardar, porId],
    );

    const mover = useCallback((id: string, delta: -1 | 1) => aplicarOrden(moverEnOrden(orden, id, delta), id), [aplicarOrden, orden]);

    const restablecer = useCallback(() => {
        setOrdenGuardado(null);
        setAbiertas({});
        borrarOrganizacion(clave, almacen);
        setAnuncio("Orden y secciones restablecidos.");
    }, [clave, almacen]);

    const teclaCabecera = (e: KeyboardEvent<HTMLButtonElement>, id: string) => {
        if (!e.altKey) return;
        if (e.key === "ArrowUp") {
            e.preventDefault();
            mover(id, -1);
        } else if (e.key === "ArrowDown") {
            e.preventDefault();
            mover(id, 1);
        }
    };

    const alSoltar = (e: DragEvent<HTMLElement>, destino: string) => {
        e.preventDefault();
        let id = arrastrando;
        try {
            id = e.dataTransfer?.getData("text/plain") || id;
        } catch {
            /* algunos navegadores no dejan leerlo: vale el estado */
        }
        setArrastrando(null);
        setSobre(null);
        if (id && id !== destino && orden.includes(id)) aplicarOrden(moverA(orden, id, destino), id);
    };

    const hayCambios = ordenCambiado(orden, idsPorDefecto) || Object.keys(abiertas).length > 0;

    return (
        <div className={cn("space-y-3", className)} data-testid="secciones-acomodables">
            <div className="flex min-h-8 flex-wrap items-center justify-between gap-2 px-1">
                <p className="text-[12px] text-white/60">Ordena las secciones con las flechas o arrastrando el asa; se recuerda en este aparato.</p>
                {hayCambios && (
                    <button
                        type="button"
                        onClick={restablecer}
                        className="inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-md px-2.5 text-[12px] text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-400/70 [@media(pointer:coarse)]:min-h-11"
                    >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                        Restablecer orden
                    </button>
                )}
            </div>
            <ol aria-label={etiqueta} className="space-y-4">
                {orden.map((id, i) => {
                    const s = porId.get(id);
                    if (!s) return null;
                    const abierta = estaAbierta(s);
                    const montar = !s.montarAlAbrir || abierta || montadas[s.id] === true;
                    const idCab = `${base}-${s.id}-cab`;
                    const idCont = `${base}-${s.id}-cont`;
                    return (
                        <li
                            key={s.id}
                            data-testid={s.testId ?? `seccion-${s.id}`}
                            data-abierta={abierta ? "si" : "no"}
                            data-seccion-id={s.id}
                            onDragOver={(e) => {
                                if (!arrastrando) return;
                                e.preventDefault();
                                if (sobre !== s.id) setSobre(s.id);
                            }}
                            onDragLeave={() => sobre === s.id && setSobre(null)}
                            onDrop={(e) => alSoltar(e, s.id)}
                            className={cn(
                                "relative isolate scroll-mt-4 rounded-xl border border-white/10 bg-white/[0.035] shadow-sm transition-[border-color,opacity] motion-reduce:transition-none",
                                sobre === s.id && arrastrando !== s.id && "border-sky-400/70",
                                arrastrando === s.id && "opacity-60",
                            )}
                        >
                            <div className="flex items-center gap-1 pr-2">
                                <span
                                    draggable
                                    role="presentation"
                                    title="Arrastra para mover la sección"
                                    onDragStart={(e) => {
                                        setArrastrando(s.id);
                                        try {
                                            e.dataTransfer.effectAllowed = "move";
                                            e.dataTransfer.setData("text/plain", s.id);
                                        } catch {
                                            /* jsdom / navegadores viejos */
                                        }
                                    }}
                                    onDragEnd={() => {
                                        setArrastrando(null);
                                        setSobre(null);
                                    }}
                                    className="hidden w-8 shrink-0 cursor-grab items-center justify-center self-stretch text-white/40 hover:text-white/75 active:cursor-grabbing sm:flex"
                                >
                                    <GripVertical className="h-4 w-4" aria-hidden />
                                </span>
                                <H className="m-0 min-w-0 flex-1">
                                    <button
                                        type="button"
                                        id={idCab}
                                        aria-expanded={abierta}
                                        aria-controls={idCont}
                                        onClick={() => alternar(s)}
                                        onKeyDown={(e) => teclaCabecera(e, s.id)}
                                        className="flex min-h-[68px] w-full cursor-pointer items-center gap-3 px-4 py-3 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-sky-400/80 sm:px-1"
                                    >
                                        {s.icono && <span className="shrink-0 text-white/70" aria-hidden>{s.icono}</span>}
                                        <span className="min-w-0 flex-1">
                                            <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                                <span className="text-[15px] font-semibold leading-snug text-white/95">{s.titulo}</span>
                                                {s.contador !== undefined && s.contador !== null && s.contador !== "" && (
                                                    <span className="rounded-full bg-white/10 px-2 py-0.5 text-[12px] font-medium tabular-nums text-white/75">{s.contador}</span>
                                                )}
                                            </span>
                                            {s.descripcion && <span className="mt-1 block text-[12px] leading-snug text-white/60">{s.descripcion}</span>}
                                        </span>
                                    </button>
                                </H>
                                <div className="flex shrink-0 items-center gap-0.5" role="group" aria-label={`Controles de «${s.titulo}»`}>
                                    <button
                                        type="button"
                                        aria-label={`Subir «${s.titulo}»`}
                                        title="Subir"
                                        disabled={i === 0}
                                        onClick={() => mover(s.id, -1)}
                                        className={CONTROL}
                                    >
                                        <ArrowUp className="h-[18px] w-[18px]" aria-hidden />
                                    </button>
                                    <button
                                        type="button"
                                        aria-label={`Bajar «${s.titulo}»`}
                                        title="Bajar"
                                        disabled={i === orden.length - 1}
                                        onClick={() => mover(s.id, 1)}
                                        className={CONTROL}
                                    >
                                        <ArrowDown className="h-[18px] w-[18px]" aria-hidden />
                                    </button>
                                    <span aria-hidden className="mx-0.5 h-6 w-px bg-white/15" />
                                    <button
                                        type="button"
                                        aria-label={`${abierta ? "Plegar" : "Desplegar"} «${s.titulo}»`}
                                        title={abierta ? "Plegar" : "Desplegar"}
                                        aria-expanded={abierta}
                                        aria-controls={idCont}
                                        onClick={() => alternar(s)}
                                        className={`${CONTROL} gap-1.5 sm:!w-auto sm:px-2.5 !text-white/85`}
                                    >
                                        {abierta ? <FoldVertical className="h-[18px] w-[18px] shrink-0" aria-hidden /> : <UnfoldVertical className="h-[18px] w-[18px] shrink-0" aria-hidden />}
                                        <span aria-hidden className="hidden pr-0.5 text-[12px] font-medium sm:inline">
                                            {abierta ? "Plegar" : "Desplegar"}
                                        </span>
                                    </button>
                                </div>
                            </div>
                            <div id={idCont} role="region" aria-labelledby={idCab} hidden={!abierta} className="rounded-b-xl border-t border-white/10 px-3 py-4 sm:px-4">
                                {montar ? s.contenido : null}
                            </div>
                        </li>
                    );
                })}
            </ol>
            <p className="sr-only" aria-live="polite">
                {anuncio}
            </p>
        </div>
    );
}

export default SeccionesAcomodables;
