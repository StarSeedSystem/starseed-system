"use client";

/**
 * Árbol de carpetas y archivos del canal, ramificado en 2D (por defecto) y en 3D (visor de ramas 4D de StarSeed OS).
 * Datos reales: `GET /api/mando/canales/archivos?ver=arbol` (solo lectura, mismas reglas que la lista) y, si hay
 * sesión en StarSeed OS, una raíz más con los cerebros y los nombres de sus archivos de memoria.
 * Pulsar un archivo lo abre en la pestaña Archivos del anfitrión (`onAbrir`); una carpeta se pliega y se puede abrir aquí.
 */
import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    Box, Brain, ChevronDown, ExternalLink, File, FileAudio, FileCode, FileImage, FileText, FileVideo,
    Folder, Network, ZoomIn, ZoomOut,
} from "lucide-react";
import type { IdCanalEspacio } from "@/lib/canales/espacio-canal";
import {
    grafoDeArbol, itemsDeArbol, jerarquiaDe, padresDe, rutaDeNodo,
    type CerebroArbol, type ItemArbol, type JerarquiaArbol, type NodoArbol, type RaizArbol,
} from "@/lib/canales/arbol-canal";
import { useDisposicion } from "@/lib/ramas4d/use-disposicion";

const EscenaRamas = dynamic(() => import("@/components/ramas4d/escena-ramas"), {
    ssr: false,
    loading: () => (
        <div role="status" className="flex h-full items-center justify-center text-xs text-white/60">Preparando el universo…</div>
    ),
});

interface Props {
    canal: IdCanalEspacio;
    onAbrir?: (raizId: string, ruta: string) => void;
}

interface RespuestaArbol {
    ok?: boolean;
    error?: string;
    raices: Array<RaizArbol & { nodos: NodoArbol[]; profundidad?: number }>;
    total: number;
    recortado: boolean;
    faltan: Record<string, number>;
    profundidad: number;
}

type EstadoCerebros = "cargando" | "sin-sesion" | "vacio" | "listo" | "error";

const COL = 210;
const FILA = 28;
const ANCHO = 190;
const ALTO = 22;
const UMBRAL_PLEGAR = 80;
const TOPE_CEREBROS = 20;
const TOPE_ARCHIVOS_CEREBRO = 40;

function iconoDe(tipo: ItemArbol["tipo"]) {
    switch (tipo) {
        case "carpeta": case "raiz": return Folder;
        case "canal": return Network;
        case "cerebro": return Brain;
        case "memoria": case "texto": return FileText;
        case "codigo": return FileCode;
        case "imagen": return FileImage;
        case "video": return FileVideo;
        case "audio": return FileAudio;
        case "3d": return Box;
        default: return File;
    }
}

function colorDe(tipo: ItemArbol["tipo"]): string {
    if (tipo === "carpeta" || tipo === "raiz") return "#fcd34d";
    if (tipo === "canal") return "#c4b5fd";
    if (tipo === "cerebro" || tipo === "memoria") return "#f0abfc";
    return "#7dd3fc";
}

function recortarTexto(t: string, max = 24): string {
    return t.length > max ? `${t.slice(0, max - 1)}…` : t;
}

/** Cuenta cuántos elementos reales hay en un subárbol (sin contar el propio). */
function contar(h: JerarquiaArbol): number {
    return h.hijos.reduce((n, x) => n + 1 + contar(x), 0);
}

interface Puesto { item: ItemArbol; x: number; y: number; plegada: boolean; ocultos: number; hijos: Puesto[] }

/** Disposición de árbol: una fila por hoja visible, cada padre centrado respecto a sus hijos. */
function disponer(raiz: JerarquiaArbol, plegadas: ReadonlySet<string>): { puestos: Puesto[]; filas: number; niveles: number } {
    let fila = 0;
    let niveles = 0;
    const puestos: Puesto[] = [];
    const rec = (h: JerarquiaArbol, nivel: number): Puesto => {
        niveles = Math.max(niveles, nivel);
        const plegada = h.item.esCarpeta && h.hijos.length > 0 && plegadas.has(h.item.id);
        const hijos = plegada ? [] : h.hijos.map((x) => rec(x, nivel + 1));
        const y = hijos.length > 0 ? (hijos[0].y + hijos[hijos.length - 1].y) / 2 : fila++ * FILA;
        const p: Puesto = { item: h.item, x: nivel * COL, y, plegada, ocultos: plegada ? contar(h) : 0, hijos };
        puestos.push(p);
        return p;
    };
    rec(raiz, 0);
    return { puestos, filas: fila, niveles };
}

export function webglDisponible(): boolean {
    try {
        const c = document.createElement("canvas");
        return Boolean(c.getContext("webgl2") || c.getContext("webgl"));
    } catch {
        return false;
    }
}

function prefiereMenosMovimiento(): boolean {
    try {
        return typeof window !== "undefined" && Boolean(window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
    } catch {
        return false;
    }
}

async function pedirArbol(canal: string, extra: string, senal?: AbortSignal): Promise<RespuestaArbol> {
    const resp = await fetch(`/api/mando/canales/archivos?canal=${encodeURIComponent(canal)}&ver=arbol${extra}`, { cache: "no-store", signal: senal });
    const json = (await resp.json().catch(() => ({}))) as Partial<RespuestaArbol>;
    if (!resp.ok || json.ok === false) throw new Error(json.error || "No se pudo leer el árbol. Prueba otra vez.");
    return json as RespuestaArbol;
}

async function cargarCerebros(): Promise<{ estado: EstadoCerebros; lista: CerebroArbol[] }> {
    try {
        const { listarCerebros } = await import("@/lib/brains/brains");
        const { listMemoryFiles } = await import("@/lib/cerebro/memory-files");
        const r = await listarCerebros();
        if (!r.ok) return { estado: "sin-sesion", lista: [] };
        if (r.brains.length === 0) return { estado: "vacio", lista: [] };
        const lista = await Promise.all(
            r.brains.slice(0, TOPE_CEREBROS).map(async (b): Promise<CerebroArbol> => {
                const archivos = await listMemoryFiles(b.id).catch(() => []);
                return {
                    id: b.id,
                    nombre: b.name || "Cerebro sin nombre",
                    archivos: archivos.slice(0, TOPE_ARCHIVOS_CEREBRO).map((a) => ({ id: a.id, nombre: a.name })),
                    faltan: Math.max(0, archivos.length - TOPE_ARCHIVOS_CEREBRO) || undefined,
                };
            }),
        );
        return { estado: "listo", lista };
    } catch {
        return { estado: "error", lista: [] };
    }
}

export function ArbolCanal({ canal, onAbrir }: Props) {
    const [datos, setDatos] = useState<RespuestaArbol | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);
    const [intento, setIntento] = useState(0);
    const [cerebros, setCerebros] = useState<{ estado: EstadoCerebros; lista: CerebroArbol[] }>({ estado: "cargando", lista: [] });
    const [vista, setVista] = useState<"2d" | "3d">("2d");
    const [aviso3d, setAviso3d] = useState<string | null>(null);
    const [plegadas, setPlegadas] = useState<Set<string>>(new Set());
    const [seleccion, setSeleccion] = useState<string | null>(null);
    const [zoom, setZoom] = useState(1);
    const [bajando, setBajando] = useState<string | null>(null);
    const plegadoInicial = useRef(false);
    const { posiciones, calcular } = useDisposicion();

    useEffect(() => {
        const control = new AbortController();
        setCargando(true);
        setError(null);
        plegadoInicial.current = false;
        setPlegadas((prev) => (prev.size ? new Set() : prev));
        pedirArbol(canal, "", control.signal)
            .then((r) => setDatos(r))
            .catch((e: unknown) => {
                if (control.signal.aborted) return;
                setDatos(null);
                setError(e instanceof Error ? e.message : "No se pudo leer el árbol. Prueba otra vez.");
            })
            .finally(() => { if (!control.signal.aborted) setCargando(false); });
        return () => control.abort();
    }, [canal, intento]);

    // Los cerebros se cargan aparte: si falla, el árbol de carpetas sigue igual.
    useEffect(() => {
        let vivo = true;
        void cargarCerebros().then((r) => { if (vivo) setCerebros(r); });
        return () => { vivo = false; };
    }, []);

    const raices = useMemo<RaizArbol[]>(() => datos?.raices ?? [], [datos]);
    const nodos = useMemo<NodoArbol[]>(() => raices.flatMap((r) => r.nodos ?? []), [raices]);
    const faltan = datos?.faltan;
    const items = useMemo(
        () => itemsDeArbol(canal, raices, nodos, cerebros.estado === "listo" ? cerebros.lista : null, faltan ?? {}),
        [canal, raices, nodos, cerebros, faltan],
    );
    const porId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
    const jerarquia = useMemo(() => jerarquiaDe(items), [items]);

    // Con muchos elementos se parte plegado desde el tercer nivel: se lee mejor y se despliega a mano.
    // Usamos actualización funcional para no pisar un clic que ocurra entre el pintado y este efecto (CI 17-12).
    useEffect(() => {
        if (plegadoInicial.current || !datos) return;
        plegadoInicial.current = true;
        if (items.length > UMBRAL_PLEGAR) {
            setPlegadas((prev) => {
                const sig = new Set(prev);
                for (const i of items) if (i.esCarpeta && i.nivel >= 3) sig.add(i.id);
                return sig;
            });
        }
    }, [datos, items]);

    const grafo = useMemo(
        () => (vista === "3d" ? grafoDeArbol(canal, raices, nodos, cerebros.estado === "listo" ? cerebros.lista : null, faltan ?? {}) : null),
        [vista, canal, raices, nodos, cerebros, faltan],
    );
    useEffect(() => {
        if (!grafo) return;
        void calcular({ modo: "radial", padres: padresDe(grafo), opciones: { radioAnillo: 2.6, alturaAnillo: 0.8 } });
    }, [grafo, calcular]);

    const elegirVista = (v: "2d" | "3d") => {
        if (v === "3d") {
            if (prefiereMenosMovimiento()) {
                setAviso3d("Tu aparato pide reducir el movimiento, así que se queda en la vista 2D.");
                setVista("2d");
                return;
            }
            if (!webglDisponible()) {
                setAviso3d("Este aparato no puede dibujar en 3D, así que se queda en la vista 2D.");
                setVista("2d");
                return;
            }
        }
        setAviso3d(null);
        setVista(v);
    };

    const alternar = useCallback((id: string) => {
        setPlegadas((prev) => {
            const sig = new Set(prev);
            if (sig.has(id)) sig.delete(id);
            else sig.add(id);
            return sig;
        });
    }, []);

    const pulsar = useCallback((id: string) => {
        const it = porId.get(id);
        if (!it) return;
        setSeleccion(id);
        if (vista === "2d" && it.esCarpeta && !(it.tipo === "canal")) alternar(id);
        if (!it.esCarpeta && onAbrir) {
            const r = rutaDeNodo(id);
            if (r) onAbrir(r.raizId, r.ruta);
        }
    }, [porId, vista, alternar, onAbrir]);

    const bajarMas = async (raizId: string) => {
        setBajando(raizId);
        try {
            const r = await pedirArbol(canal, `&raiz=${encodeURIComponent(raizId)}&profundidad=4`);
            setDatos((prev) => {
                if (!prev) return r;
                const nueva = r.raices[0];
                return {
                    ...prev,
                    raices: prev.raices.map((x) => (x.id === raizId && nueva ? nueva : x)),
                    faltan: { ...prev.faltan, ...r.faltan },
                    recortado: prev.recortado || r.recortado,
                    total: prev.total - (prev.raices.find((x) => x.id === raizId)?.nodos.length ?? 0) + (nueva?.nodos.length ?? 0),
                };
            });
        } catch (e) {
            setError(e instanceof Error ? e.message : "No se pudo bajar más.");
        } finally {
            setBajando(null);
        }
    };

    const faltanTotal = Object.values(faltan ?? {}).reduce((a, b) => a + b, 0);
    const mostrados = datos?.total ?? 0;
    const elegido = seleccion ? porId.get(seleccion) : undefined;
    const abrirAqui = elegido?.raizId && elegido.ruta !== undefined && elegido.tipo !== "cerebro" && elegido.tipo !== "memoria" ? elegido : null;
    const raicesConCarpetasSinLeer = raices.filter(
        (r) => (r.nodos ?? []).some((n) => n.esCarpeta && n.cargada === false) && (r.profundidad ?? 3) < 4 && !r.error,
    );

    return (
        <section data-testid={`arbol-canal-${canal}`} aria-label="Árbol de carpetas y archivos del canal" className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/25 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-white/60">
                    Las carpetas del canal como un árbol. Pulsa una carpeta para plegarla o desplegarla y un archivo para abrirlo.
                </p>
                <div role="group" aria-label="Forma de verlo" className="flex gap-1">
                    {(["2d", "3d"] as const).map((v) => (
                        <button
                            key={v}
                            type="button"
                            aria-pressed={vista === v}
                            onClick={() => elegirVista(v)}
                            className={`min-h-[40px] min-w-[56px] cursor-pointer rounded-full border px-3 text-[11px] ${vista === v ? "border-violet-400/60 bg-violet-500/20 text-white" : "border-white/15 text-white/70 hover:bg-white/10"}`}
                        >
                            {v === "2d" ? "2D" : "3D"}
                        </button>
                    ))}
                </div>
            </div>

            {aviso3d ? <p role="status" className="rounded border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-100">{aviso3d}</p> : null}
            {cargando ? <p role="status" className="text-[11px] text-white/60">Leyendo las carpetas…</p> : null}
            {error ? (
                <div role="alert" className="flex flex-wrap items-center gap-2 rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">
                    <span>{error}</span>
                    <button type="button" onClick={() => setIntento((n) => n + 1)} className="min-h-[36px] cursor-pointer rounded border border-rose-300/40 px-2 hover:bg-rose-500/20">Probar otra vez</button>
                </div>
            ) : null}
            {datos && datos.recortado ? (
                <p className="text-[11px] text-amber-200">Se muestran {mostrados} de {mostrados + faltanTotal} elementos: las carpetas muy llenas se recortan para que el árbol se pueda leer.</p>
            ) : null}
            {raices.filter((r) => r.error).map((r) => (
                <p key={r.id} className="text-[11px] text-white/50">«{r.nombre}»: {r.error}</p>
            ))}
            {datos && !cargando && nodos.length === 0 && raices.every((r) => r.error) ? (
                <p className="text-[11px] text-white/55">Este canal no tiene carpetas que mostrar ahora mismo.</p>
            ) : null}

            {datos && jerarquia ? (
                vista === "2d" ? (
                    <Arbol2D raiz={jerarquia} plegadas={plegadas} seleccion={seleccion} zoom={zoom} onZoom={setZoom} onPulsar={pulsar} />
                ) : (
                    <div data-testid="arbol-3d" className="h-[26rem] min-h-[20rem] overflow-hidden rounded border border-white/10">
                        {grafo ? <EscenaRamas grafo={grafo} posiciones={posiciones} seleccionado={seleccion} onSeleccionar={(id: string | null) => { if (id) pulsar(id); else setSeleccion(null); }} capasVisibles={[]} /> : null}
                    </div>
                )
            ) : null}

            {elegido ? (
                <div role="region" aria-label="Lo seleccionado" className="flex flex-wrap items-center gap-2 rounded border border-white/10 bg-white/5 px-2 py-1.5 text-[11px] text-white/80">
                    <span className="min-w-0 flex-1 break-all">
                        <span className="font-medium text-white">{elegido.titulo}</span>
                        {elegido.ruta ? <span className="block text-[10px] text-white/50">{elegido.ruta}</span> : null}
                        {elegido.faltan ? <span className="block text-[10px] text-amber-200">Faltan {elegido.faltan} elementos por el tope.</span> : null}
                        {elegido.esCarpeta && elegido.cargada === false ? <span className="block text-[10px] text-white/50">No se bajó a esta carpeta aquí: ábrela para ver su contenido.</span> : null}
                    </span>
                    {abrirAqui && onAbrir ? (
                        <button type="button" onClick={() => onAbrir(abrirAqui.raizId!, abrirAqui.ruta ?? "")} className="min-h-[40px] cursor-pointer rounded border border-violet-400/40 px-3 text-violet-100 hover:bg-violet-500/20">
                            {abrirAqui.esCarpeta ? "Abrir aquí" : "Abrir"}
                        </button>
                    ) : null}
                    {elegido.href ? (
                        <a href={elegido.href} className="inline-flex min-h-[40px] items-center gap-1 rounded border border-sky-400/40 px-3 text-sky-100 hover:bg-sky-500/20">
                            Abrir en StarSeed OS <ExternalLink className="h-3 w-3" aria-hidden />
                        </a>
                    ) : null}
                </div>
            ) : null}

            {raicesConCarpetasSinLeer.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                    {raicesConCarpetasSinLeer.map((r) => (
                        <button key={r.id} type="button" disabled={bajando !== null} onClick={() => void bajarMas(r.id)} className="min-h-[40px] cursor-pointer rounded border border-white/15 px-3 text-[11px] text-white/75 hover:bg-white/10 disabled:opacity-50">
                            {bajando === r.id ? "Leyendo…" : `Bajar más niveles en «${r.nombre}»`}
                        </button>
                    ))}
                </div>
            ) : null}

            <div className="text-[11px] text-white/55" data-testid="estado-cerebros">
                {cerebros.estado === "cargando" ? "Buscando tus cerebros…"
                    : cerebros.estado === "sin-sesion" ? "Inicia sesión en StarSeed OS para ver aquí tus cerebros."
                    : cerebros.estado === "vacio" ? "Tu cuenta aún no tiene cerebros."
                    : cerebros.estado === "error" ? "No pude leer tus cerebros ahora. El resto del árbol no cambia."
                    : `Cerebros de StarSeed OS: ${cerebros.lista.length}. Solo se muestran los nombres de sus archivos de memoria.`}
            </div>
        </section>
    );
}

function Arbol2D({ raiz, plegadas, seleccion, zoom, onZoom, onPulsar }: {
    raiz: JerarquiaArbol; plegadas: ReadonlySet<string>; seleccion: string | null; zoom: number;
    onZoom: (z: number) => void; onPulsar: (id: string) => void;
}) {
    const { puestos, filas, niveles } = useMemo(() => disponer(raiz, plegadas), [raiz, plegadas]);
    const ancho = niveles * COL + ANCHO + 24;
    const alto = Math.max(1, filas) * FILA + 16;
    const enlaces = puestos.flatMap((p) => p.hijos.map((h) => ({ de: p, a: h })));
    const cambiar = (d: number) => onZoom(Math.min(2, Math.max(0.5, Math.round((zoom + d) * 10) / 10)));
    return (
        <div className="flex flex-col gap-1">
            <div className="flex items-center gap-1" role="group" aria-label="Ampliar">
                <button type="button" aria-label="Alejar" onClick={() => cambiar(-0.2)} className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded border border-white/15 text-white/75 hover:bg-white/10"><ZoomOut className="h-4 w-4" aria-hidden /></button>
                <button type="button" aria-label="Acercar" onClick={() => cambiar(0.2)} className="inline-flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded border border-white/15 text-white/75 hover:bg-white/10"><ZoomIn className="h-4 w-4" aria-hidden /></button>
                <span className="text-[10px] text-white/45">{Math.round(zoom * 100)} %. Desplázate para recorrerlo.</span>
            </div>
            <div className="max-h-[60vh] overflow-auto rounded border border-white/10 bg-black/20" tabIndex={0} aria-label="Árbol, desplazable">
                <svg role="group" aria-label="Árbol de carpetas" width={ancho * zoom} height={alto * zoom} viewBox={`0 0 ${ancho} ${alto}`} className="block">
                    <g transform="translate(12 8)">
                        {enlaces.map(({ de, a }) => {
                            const x1 = de.x + ANCHO, y1 = de.y + ALTO / 2, x2 = a.x, y2 = a.y + ALTO / 2, xm = (x1 + x2) / 2;
                            return <path key={`${de.item.id}>${a.item.id}`} d={`M${x1} ${y1} C${xm} ${y1} ${xm} ${y2} ${x2} ${y2}`} fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth={1} />;
                        })}
                        {puestos.map((p) => <NodoSvg key={p.item.id} p={p} elegido={p.item.id === seleccion} onPulsar={onPulsar} />)}
                    </g>
                </svg>
            </div>
        </div>
    );
}

function NodoSvg({ p, elegido, onPulsar }: { p: Puesto; elegido: boolean; onPulsar: (id: string) => void }) {
    const { item } = p;
    const Icono = iconoDe(item.tipo);
    const esPlegable = item.esCarpeta && (p.hijos.length > 0 || p.plegada);
    const etiqueta = `${item.titulo}${item.esCarpeta ? ", carpeta" : ""}${p.plegada ? `, plegada con ${p.ocultos} elementos` : ""}`;
    const accion = () => onPulsar(item.id);
    return (
        <g
            role="button"
            tabIndex={0}
            aria-label={etiqueta}
            {...(esPlegable ? { "aria-expanded": !p.plegada } : {})}
            transform={`translate(${p.x} ${p.y})`}
            onClick={accion}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); accion(); } }}
            style={{ cursor: "pointer" }}
            className="outline-none focus-visible:[&>rect]:stroke-violet-300"
        >
            <title>{item.titulo}</title>
            <rect width={ANCHO} height={ALTO} rx={6} fill={elegido ? "rgba(139,92,246,0.35)" : "rgba(255,255,255,0.06)"} stroke={elegido ? "rgba(196,181,253,0.9)" : "rgba(255,255,255,0.14)"} />
            <Icono x={6} y={4} width={14} height={14} color={colorDe(item.tipo)} aria-hidden />
            <text x={26} y={15} fontSize={11} fill="rgba(255,255,255,0.88)">{recortarTexto(item.titulo)}</text>
            {esPlegable ? (
                p.plegada
                    ? <text x={ANCHO - 8} y={15} fontSize={10} textAnchor="end" fill="rgba(252,211,77,0.9)">+{p.ocultos}</text>
                    : <ChevronDown x={ANCHO - 20} y={4} width={14} height={14} color="rgba(255,255,255,0.45)" aria-hidden />
            ) : item.faltan ? (
                <text x={ANCHO - 8} y={15} fontSize={10} textAnchor="end" fill="rgba(252,211,77,0.9)">+{item.faltan}</text>
            ) : null}
        </g>
    );
}

