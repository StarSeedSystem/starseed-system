"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { ChevronDown, ChevronRight, ExternalLink, FileText, Folder, MessageSquarePlus, Pencil } from "lucide-react";
import { EditorCanal } from "@/components/mando/espacio/editor-canal";
import { herramientasParaArchivo } from "@/lib/canales/propuesta-cambio";
import {
    ENLACE_BIBLIOTECA_CAPA,
    raicesDe,
    type IdCanalEspacio,
    type MedioArchivo,
    type RaizCanal,
    type TipoArchivo,
} from "@/lib/canales/espacio-canal";

interface EntradaVista {
    nombre: string;
    ruta: string;
    tipo: "carpeta" | "archivo";
    clase?: TipoArchivo;
    tamano?: number;
    modificado?: string;
    enlaceDrive?: string;
}

interface ArchivoVista {
    ruta: string;
    nombre: string;
    clase: TipoArchivo;
    tamano?: number;
    modificado?: string;
    binario?: boolean;
    recortado?: boolean;
    texto?: string;
    enlaceDrive?: string;
    medios: MedioArchivo[];
}

interface VersionVista {
    sha: string;
    corto: string;
    autor: string;
    fecha: string;
    asunto: string;
    enlace: string;
}

interface Props {
    canal: IdCanalEspacio;
    /** Recibe el texto que se pone en el cuadro de mensaje del canal («Cambia `ruta`: »). No envía nada. */
    onPedirCambio: (texto: string) => void;
}

type IdPestana = "archivos" | "arbol" | "memorias" | "sincronia" | "generar";
const PESTANAS: Array<{ id: IdPestana; nombre: string }> = [
    { id: "archivos", nombre: "Archivos" },
    { id: "arbol", nombre: "Árbol" },
    { id: "memorias", nombre: "Memorias" },
    { id: "sincronia", nombre: "Sincronía" },
    { id: "generar", nombre: "Generar" },
];

const Cargando = () => <p role="status" className="text-[11px] text-white/60">Cargando…</p>;
// Las cuatro pestañas nuevas se cargan solo cuando se abren (y nunca en el servidor).
const ArbolCanal = dynamic(() => import("@/components/mando/espacio/arbol-canal").then((m) => m.ArbolCanal), { ssr: false, loading: Cargando });
const MemoriasCanal = dynamic(() => import("@/components/mando/espacio/memorias-canal").then((m) => m.MemoriasCanal), { ssr: false, loading: Cargando });
const SincroniaCanal = dynamic(() => import("@/components/mando/espacio/sincronia-canal").then((m) => m.SincroniaCanal), { ssr: false, loading: Cargando });
const GenerarCanal = dynamic(() => import("@/components/mando/espacio/generar-canal").then((m) => m.GenerarCanal), { ssr: false, loading: Cargando });

const clavePestana = (canal: string) => `starseed.canal.pestana.${canal}`;
function leerPestana(canal: string): IdPestana {
    try {
        const v = window.sessionStorage.getItem(clavePestana(canal));
        if (PESTANAS.some((p) => p.id === v)) return v as IdPestana;
    } catch { /* sin almacenamiento: se empieza en «Archivos» */ }
    return "archivos";
}
function guardarPestana(canal: string, id: IdPestana) {
    try { window.sessionStorage.setItem(clavePestana(canal), id); } catch { /* no pasa nada */ }
}

interface Objetivo { raizId: string; ruta: string; n: number }
interface ArchivoAbierto { raizId: string; ruta: string }

const ETIQUETA_TIPO: Record<TipoArchivo, string> = {
    texto: "Texto", codigo: "Código", imagen: "Imagen", video: "Vídeo", audio: "Audio", "3d": "Modelo 3D", otro: "Archivo",
};

function tamanoLegible(n?: number): string {
    if (n === undefined) return "";
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function fechaLegible(iso?: string): string {
    if (!iso) return "";
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("es", { day: "numeric", month: "short", year: "numeric" });
}

async function pedir<T>(canal: string, ruta: string, ver: "lista" | "archivo" | "historial"): Promise<T> {
    const resp = await fetch(
        `/api/mando/canales/archivos?canal=${encodeURIComponent(canal)}&ruta=${encodeURIComponent(ruta)}&ver=${ver}`,
        { cache: "no-store" },
    );
    const json = (await resp.json().catch(() => ({}))) as { ok?: boolean; error?: string };
    if (!resp.ok || json.ok === false) throw new Error(json.error || "No se pudo leer. Prueba otra vez.");
    return json as T;
}

interface PropsArchivos extends Props {
    abierto: boolean;
    objetivo: Objetivo | null;
    onArchivo: (a: ArchivoAbierto | null) => void;
}

function PestanaArchivos({ canal, onPedirCambio, abierto, objetivo, onArchivo }: PropsArchivos) {
    const raices = raicesDe(canal);
    const [editando, setEditando] = useState(false);
    const pendiente = useRef<Objetivo | null>(null);
    const [raizId, setRaizId] = useState(raices[0]?.id ?? "");
    const raiz: RaizCanal | undefined = raices.find((r) => r.id === raizId) ?? raices[0];
    const [ruta, setRuta] = useState(raiz?.ruta ?? "");
    const [entradas, setEntradas] = useState<EntradaVista[] | null>(null);
    const [truncado, setTruncado] = useState(false);
    const [mediosCarpeta, setMediosCarpeta] = useState<MedioArchivo[]>([]);
    const [archivo, setArchivo] = useState<ArchivoVista | null>(null);
    const [versiones, setVersiones] = useState<VersionVista[] | null>(null);
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const ultima = useRef(0);

    const cargarCarpeta = useCallback(async (destino: string): Promise<boolean> => {
        const turno = ++ultima.current;
        setEditando(false);
        setCargando(true);
        setError(null);
        setArchivo(null);
        setVersiones(null);
        try {
            const r = await pedir<{ entradas: EntradaVista[]; truncado: boolean; medios: MedioArchivo[] }>(canal, destino, "lista");
            if (turno !== ultima.current) return false;
            setEntradas(r.entradas);
            setTruncado(Boolean(r.truncado));
            setMediosCarpeta(r.medios ?? []);
            setRuta(destino);
            return true;
        } catch (e) {
            if (turno !== ultima.current) return false;
            setEntradas(null);
            setError(e instanceof Error ? e.message : "No se pudo leer la carpeta.");
            return false;
        } finally {
            if (turno === ultima.current) setCargando(false);
        }
    }, [canal]);

    const abrirArchivo = useCallback(async (destino: string) => {
        const turno = ++ultima.current;
        setEditando(false);
        setCargando(true);
        setError(null);
        setVersiones(null);
        try {
            const [f, h] = await Promise.all([
                pedir<ArchivoVista>(canal, destino, "archivo"),
                pedir<{ versiones: VersionVista[] }>(canal, destino, "historial").catch(() => ({ versiones: [] as VersionVista[] })),
            ]);
            if (turno !== ultima.current) return;
            setArchivo(f);
            setVersiones(h.versiones ?? []);
        } catch (e) {
            if (turno !== ultima.current) return;
            setError(e instanceof Error ? e.message : "No se pudo abrir el archivo.");
        } finally {
            if (turno === ultima.current) setCargando(false);
        }
    }, [canal]);

    // Abre una carpeta o un archivo pedido desde fuera (el Árbol). Sin punto en el último tramo se prueba como carpeta.
    const abrirRuta = useCallback(async (destino: string) => {
        const ultimo = destino.split("/").pop() ?? "";
        if (ultimo.includes(".")) { await abrirArchivo(destino); return; }
        if (!(await cargarCarpeta(destino))) await abrirArchivo(destino);
    }, [abrirArchivo, cargarCarpeta]);

    // Se lee solo al abrir la sección (y al cambiar de raíz): plegada no gasta nada.
    useEffect(() => {
        if (!abierto || !raiz) return;
        const p = pendiente.current;
        if (p && p.raizId === raiz.id) {
            pendiente.current = null;
            void abrirRuta(p.ruta);
            return;
        }
        void cargarCarpeta(raiz.ruta);
    }, [abierto, raiz, cargarCarpeta, abrirRuta]);

    useEffect(() => {
        if (!objetivo) return;
        const destino = raices.find((r) => r.id === objetivo.raizId);
        if (!destino) return;
        if (destino.id === raizId) void abrirRuta(objetivo.ruta);
        else {
            pendiente.current = objetivo;
            setRaizId(destino.id);
            setRuta(destino.ruta);
        }
        // Solo cuando llega un objetivo nuevo.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [objetivo]);

    const rutaAbierta = archivo?.ruta;
    useEffect(() => {
        onArchivo(rutaAbierta && raiz ? { raizId: raiz.id, ruta: rutaAbierta } : null);
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rutaAbierta, raiz?.id]);

    if (!raiz) return null;
    if (!abierto) return null;

    const cambiarRaiz = (id: string) => {
        setRaizId(id);
        const r = raices.find((x) => x.id === id);
        if (r) setRuta(r.ruta);
    };

    const migas = ruta === raiz.ruta ? [] : ruta.slice(raiz.ruta.length + 1).split("/");
    const rutaArchivo = archivo?.ruta;
    const carpetaDelArchivo = rutaArchivo ? rutaArchivo.slice(0, rutaArchivo.lastIndexOf("/")) : null;
    const medios = archivo ? archivo.medios : mediosCarpeta;
    const carpetaBib = (carpetaDelArchivo ?? ruta).slice(raiz.ruta.length + 1);
    const enlaceBiblioteca = carpetaBib ? `${ENLACE_BIBLIOTECA_CAPA}&ruta=${encodeURIComponent(carpetaBib)}` : ENLACE_BIBLIOTECA_CAPA;

    return (
                <div className="flex flex-col gap-2" data-testid="pestana-archivos">
                    {raices.length > 1 ? (
                        <div role="tablist" aria-label="Carpetas del canal" className="flex flex-wrap gap-1.5">
                            {raices.map((r) => (
                                <button
                                    key={r.id}
                                    type="button"
                                    role="tab"
                                    aria-selected={r.id === raiz.id}
                                    title={r.descripcion}
                                    onClick={() => cambiarRaiz(r.id)}
                                    className={`min-h-[40px] cursor-pointer rounded-full border px-3 py-1 text-[11px] ${
                                        r.id === raiz.id
                                            ? "border-violet-400/60 bg-violet-500/20 text-white"
                                            : "border-white/15 text-white/70 hover:bg-white/10"
                                    }`}
                                >
                                    {r.nombre}
                                </button>
                            ))}
                        </div>
                    ) : null}
                    <p className="text-[11px] text-white/55">{raiz.descripcion}</p>

                    <nav aria-label="Dónde estás" className="flex flex-wrap items-center gap-1 text-[11px] text-white/70">
                        <button
                            type="button"
                            onClick={() => void cargarCarpeta(raiz.ruta)}
                            className="min-h-[32px] cursor-pointer rounded px-1.5 underline-offset-2 hover:underline"
                        >
                            {raiz.nombre}
                        </button>
                        {migas.map((m, i) => {
                            const destino = `${raiz.ruta}/${migas.slice(0, i + 1).join("/")}`;
                            return (
                                <span key={destino} className="flex items-center gap-1">
                                    <span aria-hidden>/</span>
                                    <button
                                        type="button"
                                        onClick={() => void cargarCarpeta(destino)}
                                        className="min-h-[32px] cursor-pointer rounded px-1.5 underline-offset-2 hover:underline"
                                    >
                                        {m}
                                    </button>
                                </span>
                            );
                        })}
                        {archivo ? (
                            <span className="flex items-center gap-1">
                                <span aria-hidden>/</span>
                                <span className="px-1.5 font-medium text-white">{archivo.nombre}</span>
                            </span>
                        ) : null}
                    </nav>

                    {cargando ? <p role="status" className="text-[11px] text-white/60">Leyendo…</p> : null}
                    {error ? (
                        <p role="alert" className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">
                            {error}
                        </p>
                    ) : null}

                    <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_16rem]">
                        <div className="min-w-0">
                            {archivo && editando && archivo.texto !== undefined && !archivo.binario ? (
                                <EditorCanal
                                    key={archivo.ruta}
                                    canal={canal}
                                    raizId={raiz.id}
                                    ruta={archivo.ruta}
                                    original={archivo.texto}
                                    recortado={archivo.recortado}
                                    onCerrar={() => setEditando(false)}
                                    onPedirCambio={onPedirCambio}
                                />
                            ) : archivo ? (
                                <VistaArchivo archivo={archivo} />
                            ) : entradas && entradas.length === 0 && !cargando && !error ? (
                                <p className="text-[11px] text-white/55">Esta carpeta está vacía.</p>
                            ) : entradas ? (
                                <ul className="flex flex-col divide-y divide-white/5 rounded border border-white/10">
                                    {entradas.map((e) => (
                                        <li key={e.ruta}>
                                            <button
                                                type="button"
                                                onClick={() => (e.tipo === "carpeta" ? void cargarCarpeta(e.ruta) : void abrirArchivo(e.ruta))}
                                                className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 px-2.5 py-1.5 text-left text-xs hover:bg-white/5"
                                            >
                                                {e.tipo === "carpeta" ? (
                                                    <Folder className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
                                                ) : (
                                                    <FileText className="h-4 w-4 shrink-0 text-sky-300" aria-hidden />
                                                )}
                                                <span className="min-w-0 flex-1 break-words">{e.nombre}</span>
                                                <span className="shrink-0 text-[10px] text-white/45">
                                                    {e.tipo === "archivo" ? tamanoLegible(e.tamano) : ""}
                                                </span>
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            ) : null}
                            {truncado && !archivo ? (
                                <p className="mt-1 text-[11px] text-amber-200">Hay más de 500 elementos: solo se muestran los primeros 500.</p>
                            ) : null}
                            {archivo && carpetaDelArchivo ? (
                                <button
                                    type="button"
                                    onClick={() => void cargarCarpeta(carpetaDelArchivo)}
                                    className="mt-2 min-h-[40px] cursor-pointer text-[11px] text-violet-200 underline-offset-2 hover:underline"
                                >
                                    Volver a la carpeta
                                </button>
                            ) : null}
                        </div>

                        <aside className="flex min-w-0 flex-col gap-3 text-[11px]">
                            <div>
                                <h4 className="mb-1 font-semibold text-white/85">Dónde está</h4>
                                <ul className="flex flex-col gap-1">
                                    {medios.map((m) => (
                                        <li key={m.id} className="text-white/70">
                                            {m.enlace ? (
                                                <a
                                                    href={m.enlace}
                                                    {...(m.enlace.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                                                    className="inline-flex min-h-[32px] items-center gap-1 text-sky-200 underline-offset-2 hover:underline"
                                                >
                                                    {m.nombre}
                                                    <ExternalLink className="h-3 w-3" aria-hidden />
                                                </a>
                                            ) : (
                                                <span>{m.nombre}</span>
                                            )}
                                            {m.nota ? <span className="block text-[10px] text-white/45">{m.nota}</span> : null}
                                        </li>
                                    ))}
                                    {archivo?.enlaceDrive ? (
                                        <li>
                                            <a
                                                href={archivo.enlaceDrive}
                                                target="_blank"
                                                rel="noopener noreferrer"
                                                className="inline-flex min-h-[32px] items-center gap-1 text-sky-200 underline-offset-2 hover:underline"
                                            >
                                                Este archivo en Drive <ExternalLink className="h-3 w-3" aria-hidden />
                                            </a>
                                        </li>
                                    ) : null}
                                </ul>
                            </div>

                            {archivo ? (
                                <div>
                                    <h4 className="mb-1 font-semibold text-white/85">Versiones</h4>
                                    {versiones === null ? (
                                        <p className="text-white/50">Leyendo…</p>
                                    ) : versiones.length === 0 ? (
                                        <p className="text-white/50">Sin versiones guardadas para este archivo.</p>
                                    ) : (
                                        <ul className="flex flex-col gap-1.5">
                                            {versiones.map((v) => (
                                                <li key={v.sha} className="text-white/70">
                                                    <a
                                                        href={v.enlace}
                                                        target="_blank"
                                                        rel="noopener noreferrer"
                                                        className="text-sky-200 underline-offset-2 hover:underline"
                                                    >
                                                        {v.asunto || v.corto}
                                                    </a>
                                                    <span className="block text-[10px] text-white/45">
                                                        {fechaLegible(v.fecha)} · {v.autor} · {v.corto}
                                                    </span>
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                </div>
                            ) : null}

                            {archivo ? (
                                <details className="rounded border border-white/10 px-2 py-1">
                                    <summary className="min-h-[32px] cursor-pointer py-1 font-semibold text-white/85">Abrir con…</summary>
                                    <ul className="mt-1 flex flex-col gap-1 pb-1">
                                        {herramientasParaArchivo(raiz, archivo.ruta, archivo.clase, canal).map((h) => (
                                            <li key={h.id}>
                                                <a href={h.href} className="inline-flex min-h-[32px] items-center text-sky-200 underline-offset-2 hover:underline">{h.texto}</a>
                                                <span className="block text-[10px] text-white/45">{h.nota}</span>
                                            </li>
                                        ))}
                                    </ul>
                                </details>
                            ) : null}

                            <div className="flex flex-col gap-1.5">
                                {raiz.tipo === "entregas" ? (
                                    <a
                                        href={enlaceBiblioteca}
                                        className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs text-white/85 hover:bg-white/10"
                                    >
                                        Abrir en la Biblioteca
                                    </a>
                                ) : null}
                                {archivo && !archivo.binario && archivo.texto !== undefined && !editando ? (
                                    raiz.fuente === "capa" ? (
                                        <a
                                            href={enlaceBiblioteca}
                                            className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs text-white/85 hover:bg-white/10"
                                        >
                                            Este archivo se edita en la Biblioteca
                                        </a>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => setEditando(true)}
                                            className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-violet-400/50 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500/20"
                                        >
                                            <Pencil className="h-3.5 w-3.5" aria-hidden />
                                            Editar
                                        </button>
                                    )
                                ) : null}
                                {archivo ? (
                                    <button
                                        type="button"
                                        onClick={() => onPedirCambio(`Cambia \`${archivo.ruta}\`: `)}
                                        className="inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3 py-2 text-xs font-medium text-white hover:bg-violet-500"
                                    >
                                        <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden />
                                        Pedir un cambio a un agente
                                    </button>
                                ) : null}
                            </div>
                        </aside>
                    </div>
                </div>
    );
}

function VistaArchivo({ archivo }: { archivo: ArchivoVista }) {
    const ficha = (
        <p className="text-[10px] text-white/45">
            {ETIQUETA_TIPO[archivo.clase]}
            {archivo.tamano !== undefined ? ` · ${tamanoLegible(archivo.tamano)}` : ""}
            {archivo.modificado ? ` · ${fechaLegible(archivo.modificado)}` : ""}
        </p>
    );
    if (archivo.binario || archivo.texto === undefined) {
        return (
            <div className="flex flex-col gap-1 rounded border border-white/10 p-3 text-xs">
                <p className="font-medium text-white">{archivo.nombre}</p>
                {ficha}
                <p className="text-[11px] text-white/60">Este archivo no se puede leer aquí como texto. Mira sus datos y dónde está.</p>
            </div>
        );
    }
    const lineas = archivo.texto.split("\n");
    return (
        <div className="flex flex-col gap-1">
            {ficha}
            {archivo.recortado ? (
                <p className="text-[11px] text-amber-200">Recortado: se muestran los primeros 200 KB.</p>
            ) : null}
            <div className="max-h-[420px] overflow-auto rounded border border-white/10 bg-black/40">
                <pre className="flex min-w-max font-mono text-[11px] leading-5 text-white/85" data-testid="archivo-texto">
                    <code aria-hidden className="select-none border-r border-white/10 px-2 text-right text-white/35">
                        {lineas.map((_, i) => i + 1).join("\n")}
                    </code>
                    <code className="px-3">{archivo.texto}</code>
                </pre>
            </div>
        </div>
    );
}

/* ───────────────────────────── Anfitrión con pestañas ───────────────────────────── */

export function ArchivosCanal({ canal, onPedirCambio }: Props) {
    const [abierto, setAbierto] = useState(false);
    const [pestana, setPestana] = useState<IdPestana>("archivos");
    const [objetivo, setObjetivo] = useState<Objetivo | null>(null);
    const [archivoAbierto, setArchivoAbierto] = useState<ArchivoAbierto | null>(null);
    const [visitadas, setVisitadas] = useState<Set<IdPestana>>(new Set(["archivos"]));
    const botones = useRef<Array<HTMLButtonElement | null>>([]);

    useEffect(() => {
        const id = leerPestana(canal);
        setPestana(id);
        setVisitadas((v) => new Set(v).add(id));
    }, [canal]);

    const elegir = useCallback((id: IdPestana) => {
        setPestana(id);
        setVisitadas((v) => (v.has(id) ? v : new Set(v).add(id)));
        guardarPestana(canal, id);
    }, [canal]);

    const alAbrir = useCallback((raizId: string, ruta: string) => {
        setObjetivo({ raizId, ruta, n: Date.now() });
        elegir("archivos");
    }, [elegir]);

    const alTeclear = (e: React.KeyboardEvent, i: number) => {
        let destino = -1;
        if (e.key === "ArrowRight") destino = (i + 1) % PESTANAS.length;
        else if (e.key === "ArrowLeft") destino = (i - 1 + PESTANAS.length) % PESTANAS.length;
        else if (e.key === "Home") destino = 0;
        else if (e.key === "End") destino = PESTANAS.length - 1;
        if (destino < 0) return;
        e.preventDefault();
        elegir(PESTANAS[destino].id);
        botones.current[destino]?.focus();
    };

    return (
        <section
            data-testid={`archivos-canal-${canal}`}
            aria-label="Carpetas y archivos del canal"
            className="rounded-lg border border-white/10 bg-black/25"
        >
            <button
                type="button"
                onClick={() => setAbierto((v) => !v)}
                aria-expanded={abierto}
                className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium text-white/85 hover:bg-white/5"
            >
                {abierto ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
                <Folder className="h-4 w-4 shrink-0 text-violet-300" aria-hidden />
                <span>Carpetas y archivos del canal</span>
            </button>

            {abierto ? (
                <div className="flex flex-col gap-2 border-t border-white/10 p-3">
                    <div role="tablist" aria-label="Secciones del espacio de trabajo" className="flex flex-wrap gap-1.5">
                        {PESTANAS.map((p, i) => (
                            <button
                                key={p.id}
                                ref={(el) => { botones.current[i] = el; }}
                                id={`pestana-espacio-${canal}-${p.id}`}
                                type="button"
                                role="tab"
                                aria-selected={pestana === p.id}
                                aria-controls={`panel-espacio-${canal}-${p.id}`}
                                tabIndex={pestana === p.id ? 0 : -1}
                                onClick={() => elegir(p.id)}
                                onKeyDown={(e) => alTeclear(e, i)}
                                className={`min-h-[40px] cursor-pointer rounded-lg border px-3 py-1 text-xs ${
                                    pestana === p.id ? "border-violet-400/60 bg-violet-500/25 text-white" : "border-white/15 text-white/70 hover:bg-white/10"
                                }`}
                            >
                                {p.nombre}
                            </button>
                        ))}
                    </div>

                    <div
                        role="tabpanel"
                        id={`panel-espacio-${canal}-archivos`}
                        aria-labelledby={`pestana-espacio-${canal}-archivos`}
                        hidden={pestana !== "archivos"}
                    >
                        <PestanaArchivos canal={canal} onPedirCambio={onPedirCambio} abierto={abierto} objetivo={objetivo} onArchivo={setArchivoAbierto} />
                    </div>
                    {visitadas.has("arbol") ? (
                        <div role="tabpanel" id={`panel-espacio-${canal}-arbol`} aria-labelledby={`pestana-espacio-${canal}-arbol`} hidden={pestana !== "arbol"}>
                            <ArbolCanal canal={canal} onAbrir={alAbrir} />
                        </div>
                    ) : null}
                    {visitadas.has("memorias") ? (
                        <div role="tabpanel" id={`panel-espacio-${canal}-memorias`} aria-labelledby={`pestana-espacio-${canal}-memorias`} hidden={pestana !== "memorias"}>
                            <MemoriasCanal canal={canal} onPedirCambio={onPedirCambio} />
                        </div>
                    ) : null}
                    {visitadas.has("sincronia") ? (
                        <div role="tabpanel" id={`panel-espacio-${canal}-sincronia`} aria-labelledby={`pestana-espacio-${canal}-sincronia`} hidden={pestana !== "sincronia"}>
                            <SincroniaCanal canal={canal} />
                        </div>
                    ) : null}
                    {visitadas.has("generar") ? (
                        <div role="tabpanel" id={`panel-espacio-${canal}-generar`} aria-labelledby={`pestana-espacio-${canal}-generar`} hidden={pestana !== "generar"}>
                            <GenerarCanal canal={canal} archivo={archivoAbierto} onPedir={onPedirCambio} />
                        </div>
                    ) : null}
                </div>
            ) : null}
        </section>
    );
}
