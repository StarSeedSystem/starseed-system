"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, MessageSquarePlus, FileText, Folder } from "lucide-react";
import { analizarRuta, enlaceGitHub, type IdCanalEspacio } from "@/lib/canales/espacio-canal";
import {
    NIVELES_PRIORIDAD,
    RUTAS_NIVEL,
    type EntradaMemoriaCanal,
    type ArchivoMemoriaRecibo,
    type NivelPrioridad,
} from "@/lib/mando/memorias-canal";

interface Props {
    canal: IdCanalEspacio;
    onPedirCambio?: (texto: string) => void;
}

interface InformeCanal {
    canal: IdCanalEspacio;
    entradas: EntradaMemoriaCanal[];
    archivos: ArchivoMemoriaRecibo[];
    totalArchivos: number;
    tamanoTotal: number;
}

function haceCuanto(iso?: string, ahora = Date.now()): string {
    if (!iso) return "sin fecha";
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "sin fecha";
    const dias = Math.floor((ahora - ms) / 86_400_000);
    if (dias < 1) return "hoy";
    if (dias === 1) return "ayer";
    if (dias < 60) return `hace ${dias} días`;
    const meses = Math.floor(dias / 30);
    return meses < 24 ? `hace ${meses} meses` : `hace ${Math.floor(dias / 365)} años`;
}

function tamanoLegible(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
}

export function MemoriasCanal({ canal, onPedirCambio }: Props) {
    const [informe, setInforme] = useState<InformeCanal | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [abiertos, setAbiertos] = useState<Record<NivelPrioridad, boolean>>({
        alma: true,
        ego: true,
        memoria: false,
        tareas: false,
        registros: false,
    });

    const cargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const r = await fetch(`/api/mando/memorias-canal?canal=${encodeURIComponent(canal)}`, { cache: "no-store" });
            if (!r.ok) {
                const err = await r.json().catch(() => ({}));
                throw new Error(err.error ?? "No se pudieron leer las memorias de este canal.");
            }
            setInforme((await r.json()) as InformeCanal);
        } catch (e) {
            setError(e instanceof Error && e.message ? e.message : "No se pudieron leer las memorias de este canal.");
        } finally {
            setCargando(false);
        }
    }, [canal]);

    useEffect(() => {
        void cargar();
    }, [cargar]);

    const nivelesOrdenados = useMemo(() => {
        if (!informe) return [] as Array<{ nivel: NivelPrioridad; nombre: string; archivos: ArchivoMemoriaRecibo[]; total: number; tamanoTotal: number }>;
        return NIVELES_PRIORIDAD.map((nivel) => {
            const entrada = informe.entradas.find((e) => e.nivel === nivel);
            return {
                nivel,
                nombre: RUTAS_NIVEL[nivel],
                archivos: entrada?.archivos ?? [],
                total: entrada?.total ?? 0,
                tamanoTotal: entrada?.tamanoTotal ?? 0,
            };
        });
    }, [informe]);

    return (
        <section aria-label="Memorias del memory root por nivel de prioridad" className="flex flex-col gap-3 text-xs text-white/85">
            {cargando && !informe ? <p role="status" className="text-[11px] text-white/60">Leyendo las memorias del canal…</p> : null}
            {error ? (
                <p role="alert" className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">
                    {error}{" "}
                    <button type="button" onClick={() => void cargar()} className="min-h-[32px] cursor-pointer underline">Reintentar</button>
                </p>
            ) : null}

            {informe ? (
                informe.totalArchivos === 0 ? (
                    <p className="text-[11px] text-white/55">Este canal no tiene archivos en el memory root.</p>
                ) : (
                    <>
                        <div className="flex items-center gap-2 text-[11px] font-medium text-white/60">
                            <span>{informe.totalArchivos} archivos</span>
                            <span className="text-white/40">·</span>
                            <span>{tamanoLegible(informe.tamanoTotal)}</span>
                        </div>
                        {nivelesOrdenados.map((n) => {
                            const abierto = abiertos[n.nivel] ?? false;
                            return (
                                <div key={n.nivel} className="rounded-lg border border-white/10 bg-black/25">
                                    <button
                                        type="button"
                                        aria-expanded={abierto}
                                        onClick={() => setAbiertos((a) => ({ ...a, [n.nivel]: !abierto }))}
                                        className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium hover:bg-white/5"
                                    >
                                        {abierto ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
                                        <span className="flex-1">{n.nivel} · {n.nombre}</span>
                                        <span className="text-[10px] text-white/50">{n.total} · {tamanoLegible(n.tamanoTotal)}</span>
                                    </button>
                                    {abierto ? (
                                        <div className="border-t border-white/10 p-2">
                                            {n.archivos.length === 0 ? (
                                                <p className="text-[11px] text-white/55">Sin archivos en este nivel.</p>
                                            ) : (
                                                <ul className="flex flex-col gap-1.5">
                                                    {n.archivos.map((archivo) => (
                                                        <Elemento
                                                            key={archivo.ruta}
                                                            canal={canal}
                                                            archivo={archivo}
                                                            onPedirCambio={onPedirCambio}
                                                        />
                                                    ))}
                                                    {n.total > n.archivos.length ? (
                                                        <li className="text-[11px] text-white/55">
                                                            Se muestran las {n.archivos.length} más recientes de {n.total}.
                                                        </li>
                                                    ) : null}
                                                </ul>
                                            )}
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })}
                    </>
                )
            ) : null}
        </section>
    );
}

function Elemento({
    canal,
    archivo,
    onPedirCambio,
}: {
    canal: IdCanalEspacio;
    archivo: ArchivoMemoriaRecibo;
    onPedirCambio?: (texto: string) => void;
}) {
    const analisis = analizarRuta(canal, archivo.ruta);
    const enArchivos = analisis.ok;
    return (
        <li className="rounded border border-white/10 bg-white/[0.03] p-2.5" data-testid="memoria-elemento">
            <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                <p className="min-w-0 flex-1 break-words text-xs font-medium text-white">
                    {archivo.titulo || archivo.ruta}
                </p>
                <span className="shrink-0 text-[10px] text-white/40">{tamanoLegible(archivo.tamano)}</span>
            </div>
            <p className="mt-0.5 text-[10px] text-white/50">
                <code className="break-all">{archivo.ruta}</code>
            </p>
            {archivo.resumen ? <p className="mt-1 break-words text-[11px] text-white/70">{archivo.resumen}</p> : null}
            <p className="mt-1 text-[11px] italic text-white/55">{haceCuanto(archivo.actualizado)}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
                {archivo.ruta ? (
                    <a
                        href={enlaceGitHub(archivo.ruta, false)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[36px] cursor-pointer items-center gap-1 rounded border border-white/15 px-2 text-[11px] text-sky-200 hover:bg-white/5"
                    >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Abrir en GitHub
                    </a>
                ) : null}
                {onPedirCambio ? (
                    <button
                        type="button"
                        onClick={() => onPedirCambio(`Actualiza la memoria \`${archivo.ruta}\`: `)}
                        className="flex min-h-[36px] cursor-pointer items-center gap-1 rounded border border-white/15 px-2 text-[11px] hover:bg-white/5"
                    >
                        <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden /> Pedir un cambio
                    </button>
                ) : null}
            </div>
            {enArchivos ? <p className="mt-1 text-[10px] text-white/45">Para verla aquí mismo: pestaña Archivos, ruta <code className="break-all">{archivo.ruta}</code>.</p> : null}
        </li>
    );
}
