"use client";

// src/components/creacion/centro-creacion.tsx
// Centro de Creación (/crear): barra de pestañas editable (arrastrar, renombrar,
// ocultar, abrir en ventana, «+» propia), búsqueda y contenido perezoso de la
// pestaña activa. Contrato: architecture/centro-creacion-biblioteca-calendarios-1218.md §4.1.

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { EyeOff, ExternalLink, MoreVertical, Pencil, Plus, Search } from "lucide-react";
import { cn } from "@/lib/utils";
import { buscar, rutaDe } from "@/lib/creacion/registro";
import { abrirHerramientaCreacion } from "@/lib/creacion/ventanas";
import { PestanaDisenos } from "./pestana-disenos";
import {
    guardarPestanas, leerPestanas, pestanasPorDefecto, EVENTO_CAMBIO_PESTANAS,
    type PestanaCreacion,
} from "@/lib/creacion/pestanas";

type AreaVieja = "lienzo" | "editor" | "fragua" | "pizarras" | "publicar" | "entidades";
const AREAS_VIEJAS: readonly string[] = ["lienzo", "editor", "fragua", "pizarras", "publicar", "entidades"];
const AREA_DISEÑOS = "disenos" as const;
const AREA_PROYECTOS = "proyectos" as const;

/** Contenido perezoso: el componente viejo solo se descarga al abrir una de sus áreas. */
const ContenidoViejo = dynamic(
    () => import("@/components/creation/creation-center").then((m) => m.CreationCenter),
    { ssr: false, loading: () => <div className="p-6 text-sm text-white/45">Cargando…</div> },
);

const PestanaProyectos = dynamic(
    () => import("./pestana-proyectos").then((m) => m.PestanaProyectos),
    { ssr: false, loading: () => <div className="p-6 text-sm text-white/45">Cargando…</div> },
);

/**
 * `?h=<herramienta>` (ventanas, clic derecho, Astraura) → adónde ir. `area`: una pestaña de esta página.
 * `ruta`: la página propia de la herramienta. Null si no existe.
 */
export function destinoHerramienta(
    h: string | null, pestanas: readonly PestanaCreacion[],
): { area: string } | { ruta: string } | null {
    const id = (h ?? "").trim().toLowerCase();
    if (!id) return null;
    const p = pestanas.find((x) => x.id === id) ?? pestanas.find((x) => x.area === id);
    if (p && p.ruta.startsWith("/crear")) return { area: p.id };
    const ruta = rutaDe(id) ?? p?.ruta;
    return ruta ? { ruta } : null;
}

/** Mezcla las pestañas de fábrica con lo guardado (lo guardado manda por id) y ordena. */
export function fusionarPestanas(
    fabrica: readonly PestanaCreacion[], guardadas: readonly PestanaCreacion[],
): PestanaCreacion[] {
    const mapa = new Map<string, PestanaCreacion>();
    for (const p of fabrica) mapa.set(p.id, p);
    for (const p of guardadas) mapa.set(p.id, p);
    return [...mapa.values()].sort((a, b) => a.orden - b.orden);
}

/** Traduce `?area=` y `?createEntity=` a la pestaña activa. Sin coincidencia: la primera visible. */
export function pestanaActiva(
    pestanas: readonly PestanaCreacion[], area: string | null, createEntity: string | null,
): PestanaCreacion | undefined {
    const visibles = pestanas.filter((p) => p.visible);
    const clave = createEntity ? "entidades" : (area ?? "").trim().toLowerCase();
    // Un enlace a una pestaña oculta la abre igual: ocultarla solo la quita de la barra.
    const oculta = clave ? pestanas.find((p) => !p.visible && (p.id === clave || p.area === clave)) : undefined;
    return (
        visibles.find((p) => p.id === clave) ??
        visibles.find((p) => p.area === clave) ??
        oculta ??
        visibles[0]
    );
}

/** Mueve una pestaña de sitio y renumera `orden` sin huecos. */
export function moverPestana(
    pestanas: readonly PestanaCreacion[], desdeId: string, haciaId: string,
): PestanaCreacion[] {
    const lista = [...pestanas];
    const de = lista.findIndex((p) => p.id === desdeId);
    const a = lista.findIndex((p) => p.id === haciaId);
    if (de < 0 || a < 0 || de === a) return lista.map((p, i) => ({ ...p, orden: i }));
    const [mov] = lista.splice(de, 1);
    lista.splice(a, 0, mov);
    return lista.map((p, i) => ({ ...p, orden: i }));
}

/** Aplica un cambio a una sola pestaña. */
export function cambiarPestana(
    pestanas: readonly PestanaCreacion[], id: string, cambio: Partial<PestanaCreacion>,
): PestanaCreacion[] {
    return pestanas.map((p) => (p.id === id ? { ...p, ...cambio } : p));
}

/** Pestaña propia nueva: ruta interna obligatoria (empieza por «/»), sin esquemas externos. */
export function nuevaPestanaPropia(
    nombre: string, ruta: string, orden: number, ahora: number,
): PestanaCreacion | null {
    const n = nombre.trim();
    const r = ruta.trim();
    if (!n || !r.startsWith("/") || r.startsWith("//")) return null;
    return {
        id: `propia-${ahora.toString(36)}`, nombre: n, icono: "Sparkles", area: "propia",
        ruta: r, visible: true, orden, origen: "cuenta", esPersonalizada: true,
    };
}

/** ¿La pestaña se pinta con el componente viejo (área interna) o es una ruta del OS? */
export function esAreaInterna(p: Pick<PestanaCreacion, "area">): boolean {
    return AREAS_VIEJAS.includes(p.area);
}

const BOTON = "cursor-pointer rounded-lg px-2 py-1 text-xs text-white/60 transition-colors duration-200 hover:bg-white/10 hover:text-white/90";

export function CreationCenter() {
    const router = useRouter();
    const sp = useSearchParams();
    const [pestanas, setPestanas] = useState<PestanaCreacion[]>(() => pestanasPorDefecto());
    const [menuId, setMenuId] = useState<string | null>(null);
    const [renombrando, setRenombrando] = useState<{ id: string; texto: string } | null>(null);
    const [arrastrando, setArrastrando] = useState<string | null>(null);
    const [busqueda, setBusqueda] = useState("");
    const [nueva, setNueva] = useState<{ nombre: string; ruta: string } | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);

    useEffect(() => {
        const leer = () => setPestanas(fusionarPestanas(pestanasPorDefecto(), leerPestanas()));
        leer();
        window.addEventListener(EVENTO_CAMBIO_PESTANAS, leer);
        return () => window.removeEventListener(EVENTO_CAMBIO_PESTANAS, leer);
    }, []);

    const h = sp.get("h");
    const destino = useMemo(() => destinoHerramienta(h, pestanas), [h, pestanas]);
    useEffect(() => {
        if (destino) router.replace("area" in destino ? `/crear?area=${encodeURIComponent(destino.area)}` : destino.ruta, { scroll: false });
    }, [destino, router]);

    // La pestaña sale ya del enlace: si la redirección se pierde mientras carga la página, se abre igual.
    const areaDelEnlace = destino && "area" in destino ? destino.area : null;
    const activa = pestanaActiva(pestanas, sp.get("area") ?? areaDelEnlace ?? (sp.get("proyecto") ? AREA_PROYECTOS : null), sp.get("createEntity"));
    const ocultas = pestanas.filter((p) => !p.visible);

    const guardar = useCallback((lista: PestanaCreacion[]) => {
        const r = guardarPestanas(lista);
        setAviso(r.ok ? null : r.motivo);
        if (r.ok) setPestanas(lista);
    }, []);

    const abrir = useCallback((p: PestanaCreacion) => {
        const q = new URLSearchParams();
        q.set("area", p.id);
        const dest = sp.get("dest");
        if (p.area === "publicar" && dest) q.set("dest", dest);
        router.replace(`/crear?${q.toString()}`, { scroll: false });
    }, [router, sp]);

    const enVentana = (p: PestanaCreacion) => window.dispatchEvent(abrirHerramientaCreacion(p.area, { ventana: true }));
    const hayVentana = (p: PestanaCreacion) => buscar(p.area).some((h) => h.id === p.area && h.ventana);

    const q = busqueda.trim().toLowerCase();
    const coincidencias = useMemo(() => (q ? buscar(q).slice(0, 8) : []), [q]);
    const pestanasQueCoinciden = q ? pestanas.filter((p) => p.visible && p.nombre.toLowerCase().includes(q)) : [];

    return (
        <div className="mx-auto w-full max-w-6xl space-y-4">
            <header className="flex flex-wrap items-center justify-between gap-3">
                <h1 className="font-headline text-2xl font-bold sm:text-3xl">Centro de Creación</h1>
                <div className="relative w-full sm:w-72">
                    <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-white/40" />
                    <input
                        value={busqueda} onChange={(e) => setBusqueda(e.target.value)} aria-label="Buscar herramientas"
                        placeholder="Buscar herramientas…"
                        className="w-full rounded-xl border border-white/10 bg-white/[0.04] py-2 pl-9 pr-3 text-sm backdrop-blur-xl outline-none transition-colors duration-200 focus:border-emerald-400/50"
                    />
                    {q && (
                        <ul className="absolute z-20 mt-1 w-full overflow-hidden rounded-xl border border-white/10 bg-black/80 text-sm backdrop-blur-xl">
                            {pestanasQueCoinciden.map((p) => (
                                <li key={p.id}><button type="button" className={cn(BOTON, "w-full text-left")} onClick={() => { abrir(p); setBusqueda(""); }}>Pestaña · {p.nombre}</button></li>
                            ))}
                            {coincidencias.map((h) => (
                                <li key={`${h.id}-${h.ruta}`}><button type="button" className={cn(BOTON, "w-full text-left")} onClick={() => { router.push(h.ruta); setBusqueda(""); }}>{h.nombre}</button></li>
                            ))}
                            {!pestanasQueCoinciden.length && !coincidencias.length && <li className="px-3 py-2 text-white/45">Sin resultados</li>}
                        </ul>
                    )}
                </div>
            </header>
            <nav role="tablist" aria-label="Herramientas de creación" className="flex flex-wrap items-center gap-1.5 rounded-2xl border border-white/10 bg-white/[0.03] p-1.5 backdrop-blur-xl">
                {pestanas.filter((p) => p.visible).map((p) => {
                    const esActiva = activa?.id === p.id;
                    return (
                        <div
                            key={p.id} draggable onDragStart={() => setArrastrando(p.id)} onDragOver={(e) => e.preventDefault()}
                            onDrop={() => { if (arrastrando) guardar(moverPestana(pestanas, arrastrando, p.id)); setArrastrando(null); }}
                            className={cn("relative flex items-center rounded-xl border transition-colors duration-200", esActiva ? "border-emerald-400/50 bg-emerald-500/10 text-emerald-100" : "border-transparent text-white/60 hover:bg-white/[0.06]")}
                        >
                            {renombrando?.id === p.id ? (
                                <input
                                    autoFocus value={renombrando.texto} aria-label="Nuevo nombre de la pestaña"
                                    onChange={(e) => setRenombrando({ id: p.id, texto: e.target.value })}
                                    onBlur={() => setRenombrando(null)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Escape") setRenombrando(null);
                                        if (e.key === "Enter" && renombrando.texto.trim()) { guardar(cambiarPestana(pestanas, p.id, { nombre: renombrando.texto.trim() })); setRenombrando(null); }
                                    }}
                                    className="w-32 bg-transparent px-3 py-2 text-sm outline-none"
                                />
                            ) : (
                                <button
                                    type="button" role="tab" aria-selected={esActiva} onClick={() => abrir(p)}
                                    onKeyDown={(e) => { if (e.key === "F2") setRenombrando({ id: p.id, texto: p.nombre }); }}
                                    className="cursor-pointer px-3 py-2 text-sm"
                                >{p.nombre}</button>
                            )}
                            <button type="button" aria-label={`Menú de ${p.nombre}`} onClick={() => setMenuId(menuId === p.id ? null : p.id)} className={cn(BOTON, "px-1")}><MoreVertical className="h-3.5 w-3.5" /></button>
                            {menuId === p.id && (
                                <div className="absolute left-0 top-full z-20 mt-1 flex w-44 flex-col rounded-xl border border-white/10 bg-black/85 p-1 backdrop-blur-xl">
                                    <button type="button" className={cn(BOTON, "flex items-center gap-2 text-left")} onClick={() => { setRenombrando({ id: p.id, texto: p.nombre }); setMenuId(null); }}><Pencil className="h-3.5 w-3.5" />Renombrar</button>
                                    <button type="button" className={cn(BOTON, "flex items-center gap-2 text-left")} onClick={() => { guardar(cambiarPestana(pestanas, p.id, { visible: false })); setMenuId(null); }}><EyeOff className="h-3.5 w-3.5" />Ocultar</button>
                                    {hayVentana(p) && <button type="button" className={cn(BOTON, "flex items-center gap-2 text-left")} onClick={() => { enVentana(p); setMenuId(null); }}><ExternalLink className="h-3.5 w-3.5" />Abrir en ventana</button>}
                                </div>
                            )}
                        </div>
                    );
                })}
                <button type="button" aria-label="Añadir pestaña propia" onClick={() => setNueva(nueva ? null : { nombre: "", ruta: "" })} className={cn(BOTON, "px-2.5")}><Plus className="h-4 w-4" /></button>
            </nav>
            {nueva && (
                <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3 backdrop-blur-xl">
                    <input value={nueva.nombre} onChange={(e) => setNueva({ ...nueva, nombre: e.target.value })} placeholder="Nombre" aria-label="Nombre de la pestaña" className="rounded-lg border border-white/10 bg-transparent px-3 py-1.5 text-sm outline-none focus:border-emerald-400/50" />
                    <input value={nueva.ruta} onChange={(e) => setNueva({ ...nueva, ruta: e.target.value })} placeholder="/ruta-del-os" aria-label="Ruta interna" className="rounded-lg border border-white/10 bg-transparent px-3 py-1.5 text-sm outline-none focus:border-emerald-400/50" />
                    <button type="button" className={BOTON} onClick={() => {
                        const p = nuevaPestanaPropia(nueva.nombre, nueva.ruta, pestanas.length, Date.now());
                        if (!p) { setAviso("Pon un nombre y una ruta interna que empiece por «/»."); return; }
                        guardar([...pestanas, p]); setNueva(null);
                    }}>Añadir</button>
                    {ocultas.map((o) => (
                        <button key={o.id} type="button" className={BOTON} onClick={() => guardar(cambiarPestana(pestanas, o.id, { visible: true }))}>Mostrar «{o.nombre}»</button>
                    ))}
                </div>
            )}
            {aviso && <p role="alert" className="text-sm text-amber-300">{aviso}</p>}
            <section role="tabpanel" className="min-h-[320px]">
                {activa && activa.area === AREA_DISEÑOS && <PestanaDisenos />}
                {activa && activa.area === AREA_PROYECTOS && <PestanaProyectos />}
                {activa && esAreaInterna(activa) && <ContenidoViejo areaFija={activa.area as AreaVieja} sinNavegacion />}
                {activa && !esAreaInterna(activa) && activa.area !== AREA_DISEÑOS && activa.area !== AREA_PROYECTOS && (
                    <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-6 backdrop-blur-xl">
                        <h2 className="text-lg font-semibold">{activa.nombre}</h2>
                        <p className="text-sm text-white/45">Esta herramienta vive en su propia página.</p>
                        <button type="button" className={cn(BOTON, "border border-emerald-400/40 text-emerald-200")} onClick={() => router.push(activa.ruta)}>Abrir {activa.nombre}</button>
                    </div>
                )}
            </section>
        </div>
    );
}
