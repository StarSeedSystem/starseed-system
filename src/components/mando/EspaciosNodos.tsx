"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Archive, Ban, CheckCircle, Clock, Cloud, Cpu, Database, Loader2, Pause, Play, RefreshCw, Server, Trash2, XCircle, type LucideIcon } from "lucide-react";

import { SeccionPlegable } from "@/components/mando/seccion-plegable";
import type {
    EspaciosRespuesta,
    EspacioSolicitud,
    EstadoEspacio,
    GobernadorEstado,
    LimiteClaudeEquipo,
    LimitesClaudeEstado,
    NodoNombre,
    SucesoEspacio,
} from "@/lib/mando/espacios-tipos";
import {
    ESTADO_CLASE,
    ESTADOS_ORDEN,
    NODO_ETIQUETAS,
    NODO_ICONOS,
    PRIORIDAD_CLASE,
    PRIORIDAD_ETIQUETA,
} from "@/lib/mando/espacios-tipos";

const NODO_ICONOS_COMPONENTES: Record<NodoNombre, LucideIcon> = {
    mac: Cpu,
    maggabox: Server,
    a1: Database,
    cloudroom: Cloud,
};

const ESTADO_ICONOS_COMPONENTES: Record<EstadoEspacio, LucideIcon> = {
    en_curso: Play,
    cediendo: Pause,
    pendiente: Clock,
    hecho: CheckCircle,
    fallido: XCircle,
    caducado: Archive,
    cancelado: Ban,
};

function formatearTiempo(timestamp: number): string {
    try {
        return new Date(timestamp * 1000).toLocaleTimeString("es-ES", {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit",
        });
    } catch {
        return "—";
    }
}

function formatearFecha(timestamp: number): string {
    try {
        return new Date(timestamp * 1000).toLocaleString("es-ES", {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        });
    } catch {
        return "—";
    }
}

function formatearDuracion(inicio: number, ahora: number): string {
    const seg = Math.max(0, Math.floor(ahora / 1000 - inicio));
    const h = Math.floor(seg / 3600);
    const m = Math.floor((seg % 3600) / 60);
    const s = seg % 60;
    if (h > 0) return `${h}h ${m}m`;
    if (m > 0) return `${m}m ${s}s`;
    return `${s}s`;
}

function calcularProgreso(inicio: number, duracionMaxMin: number, ahora: number): number {
    const transcurrido = ahora / 1000 - inicio;
    const total = duracionMaxMin * 60;
    return Math.min(100, Math.max(0, (transcurrido / total) * 100));
}

export function EspaciosNodos() {
    const [datos, setDatos] = useState<EspaciosRespuesta | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [horaActual, setHoraActual] = useState(Date.now());
    const [accionConfirmar, setAccionConfirmar] = useState<{
        tipo: "cancelar" | "prioridad";
        espacio: EspacioSolicitud;
        nuevaPrioridad?: number;
    } | null>(null);

    const cargar = useCallback(async (forzar = false) => {
        try {
            const url = forzar ? "/api/mando/espacios?forzar=1" : "/api/mando/espacios";
            const res = await fetch(url, { cache: "no-store" });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const json = (await res.json()) as EspaciosRespuesta;
            setDatos(json);
            setError(json.error ?? null);
        } catch (err) {
            setError(err instanceof Error ? err.message : String(err));
            setDatos(null);
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        cargar(false);
        const id = setInterval(() => cargar(false), 30_000);
        const idReloj = setInterval(() => setHoraActual(Date.now()), 1000);
        return () => {
            clearInterval(id);
            clearInterval(idReloj);
        };
    }, [cargar]);

    const solicitudesOrdenadas = useCallback(() => {
        if (!datos?.solicitudes) return [];
        return [...datos.solicitudes].sort((a, b) => {
            const ia = ESTADOS_ORDEN.indexOf(a.estado);
            const ib = ESTADOS_ORDEN.indexOf(b.estado);
            if (ia !== ib) return ia - ib;
            if (a.prioridad !== b.prioridad) return a.prioridad - b.prioridad;
            return a.creado - b.creado;
        });
    }, [datos?.solicitudes]);

    const nodosConEstado = useCallback(() => {
        if (!datos) return [];
        const nodos: NodoNombre[] = ["mac", "maggabox", "a1", "cloudroom"];
        return nodos.map((nodo) => {
            const medida = datos.sucesos
                .filter((s) => s.medida?.nodo === nodo)
                .map((s) => s.medida!)[0];
            const espacioActivo = datos.solicitudes.find(
                (s) => s.nodo === nodo && (s.estado === "en_curso" || s.estado === "cediendo")
            );
            const gobernadorRetiene = datos.gobernador?.retener_arranques && datos.gobernador?.espacio?.id === espacioActivo?.id;
            return { nodo, medida, espacioActivo, gobernadorRetiene };
        });
    }, [datos]);

    const handleCancelar = (espacio: EspacioSolicitud) => {
        setAccionConfirmar({ tipo: "cancelar", espacio });
    };

    const handleCambiarPrioridad = (espacio: EspacioSolicitud) => {
        setAccionConfirmar({ tipo: "prioridad", espacio });
    };

    const ejecutarCancelar = async () => {
        if (!accionConfirmar || accionConfirmar.tipo !== "cancelar") return;
        try {
            const res = await fetch("/api/mando/espacios/cancelar", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: accionConfirmar.espacio.id }),
            });
            if (!res.ok) throw new Error("Error al cancelar");
            setAccionConfirmar(null);
            await cargar(true);
        } catch (err) {
            alert(`Error: ${err instanceof Error ? err.message : String(err)}`);
        }
    };

    const ejecutarCambiarPrioridad = async (nuevaPrioridad: number) => {
        if (!accionConfirmar || accionConfirmar.tipo !== "prioridad") return;
        try {
            const res = await fetch("/api/mando/espacios/prioridad", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: accionConfirmar.espacio.id, prioridad: nuevaPrioridad }),
            });
            if (!res.ok) throw new Error("Error al cambiar prioridad");
            setAccionConfirmar(null);
            await cargar(true);
        } catch (err) {
            alert(`Error: ${err instanceof Error ? err.message : String(err)}`);
        }
    };

    if (cargando && !datos) {
        return (
            <div className="mc-cristal mc-desplegar w-full p-4 text-center">
                <Loader2 className="h-6 w-6 animate-spin text-cyan-300 mx-auto mb-2" aria-hidden />
                <p className="text-sm text-white/60">Cargando espacios y nodos…</p>
            </div>
        );
    }

    if (error && !datos) {
        return (
            <div className="mc-cristal mc-desplegar w-full p-4 border-amber-500/40 bg-amber-500/10">
                <AlertTriangle className="h-5 w-5 text-amber-300 mx-auto mb-2" aria-hidden />
                <p className="text-sm text-amber-200 text-center">{error}</p>
                <button
                    onClick={() => cargar(true)}
                    className="mc-alzar mt-3 mx-auto cursor-pointer inline-flex items-center gap-1 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white/80 hover:bg-white/10"
                >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                    Reintentar
                </button>
            </div>
        );
    }

    return (
        <div className="space-y-4">
            <SeccionPlegable
                id="mando.espacios.nodos"
                titulo="Nodos"
                contador={`${nodosConEstado().filter((n) => n.medida?.alcanzable).length} / 4 alcanzables`}
                resumen={`${nodosConEstado().filter((n) => n.medida?.alcanzable).length} nodos responden`}
                abiertaPorDefecto={true}
            >
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    {nodosConEstado().map(({ nodo, medida, espacioActivo, gobernadorRetiene }) => {
                        const IconoNodo = NODO_ICONOS_COMPONENTES[nodo];
                        const alcanzable = medida?.alcanzable ?? false;
                        const cediendo = espacioActivo?.estado === "cediendo";
                        const enCurso = espacioActivo?.estado === "en_curso";
                        const retiene = cediendo || gobernadorRetiene;

                        return (
                            <article
                                key={nodo}
                                className={`mc-cristal p-3 group ${retiene ? "border-amber-400/30" : "border-white/10"}`}
                            >
                                <header className="flex items-center justify-between gap-2 mb-2">
                                    <div className="flex items-center gap-2">
                                        <IconoNodo className={`h-5 w-5 ${alcanzable ? "text-cyan-300" : "text-zinc-500"}`} aria-hidden />
                                        <span className="font-semibold text-white">{NODO_ETIQUETAS[nodo]}</span>
                                    </div>
                                    <span
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                            alcanzable
                                                ? retiene
                                                    ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
                                                    : "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                                                : "border-zinc-500/40 bg-zinc-500/10 text-zinc-400"
                                        }`}
                                    >
                                        {alcanzable ? (retiene ? "Cediendo" : "Listo") : "Sin respuesta"}
                                    </span>
                                </header>
                                {medida && alcanzable && (
                                    <dl className="space-y-1.5 text-[11px]">
                                        <div className="flex justify-between gap-2">
                                            <dt className="text-white/50">Carga</dt>
                                            <dd className="font-mono tabular-nums text-white/80 text-right">
                                                {medida.carga !== undefined ? `${medida.carga.toFixed(1)} (${medida.nucleos ?? "?"} nuc)` : "—"}
                                            </dd>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <dt className="text-white/50">RAM libre</dt>
                                            <dd className="font-mono tabular-nums text-white/80 text-right">
                                                {medida.ram_libre_mb !== undefined ? `${Math.round(medida.ram_libre_mb)} MB` : "—"}
                                            </dd>
                                        </div>
                                        <div className="flex justify-between gap-2">
                                            <dt className="text-white/50">Swap</dt>
                                            <dd className="font-mono tabular-nums text-white/80 text-right">
                                                {medida.swap_pct !== undefined ? `${medida.swap_pct.toFixed(0)}%` : "—"}
                                            </dd>
                                        </div>
                                        {medida.presion !== undefined && medida.presion !== null && (
                                            <div className="flex justify-between gap-2">
                                                <dt className="text-white/50">Presión</dt>
                                                <dd className="font-mono tabular-nums text-white/80 text-right">{medida.presion}</dd>
                                            </div>
                                        )}
                                        {medida.claude_descansa_min && medida.claude_descansa_min > 0 && (
                                            <div className="flex justify-between gap-2">
                                                <dt className="text-white/50">Claude</dt>
                                                <dd className="font-mono tabular-nums text-amber-200 text-right">
                                                    Descansa {medida.claude_descansa_min.toFixed(0)} min
                                                </dd>
                                            </div>
                                        )}
                                    </dl>
                                )}
                                {espacioActivo && (
                                    <div className="mt-2 pt-2 border-t border-white/10">
                                        <p className="text-[10px] text-white/40 truncate">{espacioActivo.titulo}</p>
                                        <p className="text-[11px] font-mono text-cyan-200 truncate">
                                            {formatearDuracion(espacioActivo.inicio!, horaActual)} / {espacioActivo.duracion_max_min} min
                                        </p>
                                        <div className="mc-barra mt-1 h-1.5 bg-white/10 rounded-full overflow-hidden" role="progressbar" aria-valuenow={calcularProgreso(espacioActivo.inicio!, espacioActivo.duracion_max_min, horaActual)} aria-valuemin={0} aria-valuemax={100}>
                                            <i className="block h-full origin-left rounded-full bg-cyan-400/80" style={{ transform: `scaleX(${calcularProgreso(espacioActivo.inicio!, espacioActivo.duracion_max_min, horaActual) / 100})` }} />
                                        </div>
                                    </div>
                                )}
                            </article>
                        );
                    })}
                </div>
            </SeccionPlegable>

            <SeccionPlegable
                id="mando.espacios.solicitudes"
                titulo="Espacios dedicados"
                contador={`${solicitudesOrdenadas().filter((s) => s.estado === "en_curso" || s.estado === "cediendo" || s.estado === "pendiente").length} activos`}
                resumen={`${datos?.solicitudes.length ?? 0} espacios totales`}
                abiertaPorDefecto={true}
            >
                {datos?.solicitudes.length === 0 ? (
                    <p className="mc-centrado text-sm text-white/50 py-8">No hay espacios dedicados registrados.</p>
                ) : (
                    <div className="space-y-2.5 max-h-[35rem] overflow-y-auto pr-1">
                        {solicitudesOrdenadas().map((espacio) => {
                            const estadoInfo = ESTADO_CLASE[espacio.estado];
                            const prioridadClase = PRIORIDAD_CLASE[espacio.prioridad] ?? PRIORIDAD_CLASE[2];
                            const IconoEstado = ESTADO_ICONOS_COMPONENTES[espacio.estado];
                            const nodoActual = espacio.nodo ?? espacio.nodos[0];
                            const enEjecucion = espacio.estado === "en_curso" || espacio.estado === "cediendo";
                            const puedeCancelar = enEjecucion || espacio.estado === "pendiente" || espacio.estado === "cediendo";

                            return (
                                <article
                                    key={espacio.id}
                                    className={`mc-cristal p-3 group ${enEjecucion ? "border-cyan-400/30" : "border-white/10"}`}
                                >
                                    <header className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                        <div className="flex items-center gap-2 flex-1 min-w-0">
                                            <IconoEstado className={`h-4 w-4 ${estadoInfo.bg.split(" ")[2]}`} aria-hidden />
                                            <span className="font-semibold text-white truncate">{espacio.titulo}</span>
                                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${estadoInfo.bg}`}>
                                                {estadoInfo.label}
                                            </span>
                                            <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${prioridadClase}`}>
                                                {PRIORIDAD_ETIQUETA[espacio.prioridad] ?? espacio.prioridad}
                                            </span>
                                        </div>
                                        <div className="flex items-center gap-1.5">
                                            {puedeCancelar && (
                                                <button
                                                    onClick={() => handleCancelar(espacio)}
                                                    className="mc-alzar cursor-pointer rounded-md border border-rose-400/40 bg-rose-500/10 px-2 py-1 text-[10px] text-rose-200 hover:bg-rose-500/20"
                                                    title="Cancelar espacio"
                                                >
                                                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                                                </button>
                                            )}
                                            {enEjecucion && (
                                                <button
                                                    onClick={() => handleCambiarPrioridad(espacio)}
                                                    className="mc-alzar cursor-pointer rounded-md border border-amber-400/40 bg-amber-500/10 px-2 py-1 text-[10px] text-amber-200 hover:bg-amber-500/20"
                                                    title="Cambiar prioridad"
                                                >
                                                    <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
                                                </button>
                                            )}
                                        </div>
                                    </header>
                                    <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-[11px]">
                                        <div>
                                            <dt className="text-white/40">Tipo</dt>
                                            <dd className="font-medium text-white capitalize">{espacio.tipo}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-white/40">Pide</dt>
                                            <dd className="font-medium text-white">{espacio.pide}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-white/40">Nodo</dt>
                                            <dd className="font-mono text-cyan-200">
                                                {nodoActual ? NODO_ETIQUETAS[nodoActual as NodoNombre] : espacio.nodos.map((n) => NODO_ETIQUETAS[n as NodoNombre]).join(" → ")}
                                            </dd>
                                        </div>
                                        <div>
                                            <dt className="text-white/40">Creado</dt>
                                            <dd className="font-mono text-white/70">{formatearFecha(espacio.creado)}</dd>
                                        </div>
                                        {enEjecucion && espacio.inicio && (
                                            <>
                                                <div>
                                                    <dt className="text-white/40">Inicio</dt>
                                                    <dd className="font-mono text-white/70">{formatearTiempo(espacio.inicio)}</dd>
                                                </div>
                                                <div>
                                                    <dt className="text-white/40">Transcurrido</dt>
                                                    <dd className="font-mono text-cyan-200">
                                                        {formatearDuracion(espacio.inicio, horaActual)} / {espacio.duracion_max_min} min
                                                    </dd>
                                                </div>
                                            </>
                                        )}
                                        {espacio.estado === "cediendo" && espacio.cede_desde && (
                                            <div className="col-span-2">
                                                <dt className="text-white/40">Cediendo desde</dt>
                                                <dd className="font-mono text-amber-200">{formatearTiempo(espacio.cede_desde)} ({Math.floor((horaActual / 1000 - espacio.cede_desde) / 60)} min)</dd>
                                            </div>
                                        )}
                                        {espacio.motivo && (
                                            <div className="col-span-2">
                                                <dt className="text-white/40">Motivo</dt>
                                                <dd className="text-white/70 text-wrap">{espacio.motivo}</dd>
                                            </div>
                                        )}
                                        {espacio.estado === "hecho" && espacio.fin && (
                                            <div className="col-span-2">
                                                <dt className="text-white/40">Terminado</dt>
                                                <dd className="font-mono text-emerald-200">{formatearFecha(espacio.fin)} · código {espacio.rc ?? 0}</dd>
                                            </div>
                                        )}
                                        {espacio.estado === "fallido" && espacio.fin && (
                                            <div className="col-span-2">
                                                <dt className="text-white/40">Falló</dt>
                                                <dd className="font-mono text-red-200">{formatearFecha(espacio.fin)} · código {espacio.rc ?? 1}</dd>
                                            </div>
                                        )}
                                    </dl>
                                    {espacio.estado === "en_curso" && espacio.inicio && (
                                        <div className="mt-2 mc-barra h-1.5 bg-white/10 rounded-full overflow-hidden" role="progressbar" aria-valuenow={calcularProgreso(espacio.inicio, espacio.duracion_max_min, horaActual)} aria-valuemin={0} aria-valuemax={100} aria-label={`Progreso de ${espacio.titulo}`}>
                                            <i className="block h-full origin-left rounded-full bg-cyan-400/80" style={{ transform: `scaleX(${calcularProgreso(espacio.inicio, espacio.duracion_max_min, horaActual) / 100})` }} />
                                        </div>
                                    )}
                                </article>
                            );
                        })}
                    </div>
                )}
            </SeccionPlegable>

            <SeccionPlegable
                id="mando.espacios.claude-limite"
                titulo="Descanso de Claude (equipo de producción)"
                contador={datos?.limite_equipo ? "En descanso" : "Disponible"}
                resumen={datos?.limite_equipo ? `Hasta ${datos.limite_equipo.hasta_texto}` : "Sin límite activo"}
                abiertaPorDefecto={false}
            >
                {datos?.limite_equipo ? (
                    <div className="space-y-2">
                        <div className="mc-cristal p-3 border-amber-400/30 bg-amber-500/5">
                            <div className="flex items-center gap-2 mb-1">
                                <AlertTriangle className="h-4 w-4 text-amber-300" aria-hidden />
                                <span className="font-semibold text-amber-200">Claude descansa por límite del plan</span>
                            </div>
                            <p className="text-sm text-white/70">
                                Reinicio: <span className="font-mono text-amber-100">{datos.limite_equipo.hasta_texto}</span>
                            </p>
                            <p className="text-[11px] text-white/50 mt-1">{datos.limite_equipo.aviso}</p>
                        </div>
                    </div>
                ) : (
                    <p className="mc-centrado text-sm text-emerald-200 py-4">Claude disponible para el equipo de producción.</p>
                )}
            </SeccionPlegable>

            <SeccionPlegable
                id="mando.espacios.claude-limites"
                titulo="Límites de uso de Claude (sesión / semana / modelo)"
                contador={datos?.limites_claude ? "Datos disponibles" : "Sin datos"}
                resumen={datos?.limites_claude?.recomendacion ?? "Última lectura: —"}
                abiertaPorDefecto={false}
            >
                {datos?.limites_claude ? (
                    <div className="space-y-3">
                        {[
                            { clave: "sesion", label: "Sesión" },
                            { clave: "semana", label: "Semana" },
                            { clave: "modelo", label: "Modelo" },
                        ].map(({ clave, label }) => {
                            const v = datos.limites_claude![clave as keyof LimitesClaudeEstado] as
                                | { pct: number | null; queda: number | null; reinicio: string; minutos_para_reinicio: number | null; tono: string }
                                | undefined;
                            if (!v || v.pct === null) return null;
                            const tonoClase =
                                v.tono === "peligro"
                                    ? "border-red-400/40 bg-red-500/10 text-red-200"
                                    : v.tono === "aviso"
                                      ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
                                      : "border-emerald-400/40 bg-emerald-500/10 text-emerald-200";
                            return (
                                <article key={clave} className="mc-cristal p-3">
                                    <header className="flex items-center justify-between gap-2 mb-1">
                                        <span className="font-semibold text-white">{label}</span>
                                        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${tonoClase}`}>
                                            {v.pct}% usado
                                        </span>
                                    </header>
                                    <div className="grid grid-cols-3 gap-2 text-[11px]">
                                        <div>
                                            <dt className="text-white/40">Queda</dt>
                                            <dd className="font-mono text-white/80">{v.queda ?? "—"}%</dd>
                                        </div>
                                        <div>
                                            <dt className="text-white/40">Reinicio</dt>
                                            <dd className="font-mono text-white/70">{v.reinicio ?? "—"}</dd>
                                        </div>
                                        <div>
                                            <dt className="text-white/40">En</dt>
                                            <dd className="font-mono text-cyan-200">
                                                {v.minutos_para_reinicio !== null ? `${v.minutos_para_reinicio} min` : "—"}
                                            </dd>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                        {datos.limites_claude.modelo_nombre && (
                            <p className="text-[11px] text-white/50 text-center">Modelo: <span className="font-mono text-white/70">{datos.limites_claude.modelo_nombre}</span></p>
                        )}
                        {datos.limites_claude.lectura_hace_min !== null && (
                            <p className="text-[11px] text-white/50 text-center">
                                Última lectura: hace {Math.round(datos.limites_claude.lectura_hace_min)} min
                                {datos.limites_claude.desactualizada ? " ⚠ desactualizada" : ""}
                            </p>
                        )}
                        {datos.limites_claude.recomendacion && (
                            <p className="text-[11px] text-cyan-200 text-center">{datos.limites_claude.recomendacion}</p>
                        )}
                    </div>
                ) : (
                    <p className="mc-centrado text-sm text-white/50 py-4">No hay datos de límites de Claude. Ejecuta <code className="font-mono bg-black/30 px-1 rounded">limites_claude.py estado</code> para generarlos.</p>
                )}
            </SeccionPlegable>

            <SeccionPlegable
                id="mando.espacios.gobernador"
                titulo="Gobernador de recursos"
                contador={datos?.gobernador ? `${datos.gobernador.trabajadores} trabajadores` : "Sin datos"}
                resumen={datos?.gobernador?.motivo ?? "—"}
                abiertaPorDefecto={false}
            >
                {datos?.gobernador ? (
                    <div className="space-y-2">
                        <div className="mc-cristal p-3">
                            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                                <span className="font-semibold text-white">Estado del gobernador</span>
                                <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                    datos.gobernador.retener_arranques
                                        ? "border-amber-400/40 bg-amber-500/10 text-amber-200"
                                        : "border-emerald-400/40 bg-emerald-500/10 text-emerald-200"
                                }`}>
                                    {datos.gobernador.retener_arranques ? "Reteniendo arranques" : "Normal"}
                                </span>
                            </div>
                            <p className="text-sm text-white/70">{datos.gobernador.motivo}</p>
                            {datos.gobernador.espacio && (
                                <p className="mt-1 text-[11px] text-white/50">
                                    Espacio: <span className="font-mono text-cyan-200">{datos.gobernador.espacio.titulo}</span> ({datos.gobernador.espacio.estado})
                                </p>
                            )}
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                            {[
                                { label: "Presión", valor: datos.gobernador.presion ?? "—", unidad: "" },
                                { label: "RAM libre", valor: datos.gobernador.ram_libre_mb !== null ? `${Math.round(datos.gobernador.ram_libre_mb)} MB` : "—", unidad: "" },
                                { label: "Swap", valor: datos.gobernador.swap_mb !== null && datos.gobernador.swap_total_mb !== null ? `${Math.round(datos.gobernador.swap_mb)} / ${Math.round(datos.gobernador.swap_total_mb)} MB` : "—", unidad: "" },
                                { label: "RAM pura", valor: datos.gobernador.ram_pura_mb !== null ? `${Math.round(datos.gobernador.ram_pura_mb)} MB` : "—", unidad: "" },
                                { label: "Disco libre", valor: datos.gobernador.disco_libre_mb !== null ? `${Math.round(datos.gobernador.disco_libre_mb)} MB` : "—", unidad: "" },
                                { label: "Núcleos", valor: datos.gobernador.nucleos ?? "—", unidad: "" },
                                { label: "RAM total", valor: datos.gobernador.ram_total_mb !== null ? `${Math.round(datos.gobernador.ram_total_mb / 1024)} GB` : "—", unidad: "" },
                                { label: "Trabajadores", valor: datos.gobernador.trabajadores, unidad: "" },
                            ].map((m) => (
                                <div key={m.label} className="mc-cristal p-2 text-center">
                                    <dt className="text-white/40">{m.label}</dt>
                                    <dd className="font-mono text-white/80">{m.valor}</dd>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    <p className="mc-centrado text-sm text-white/50 py-4">No hay datos del gobernador.</p>
                )}
            </SeccionPlegable>

            {accionConfirmar && (
                <div
                    className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm"
                    onClick={() => setAccionConfirmar(null)}
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="confirmar-titulo"
                >
                    <div className="mc-cristal w-full max-w-md p-6" onClick={(e) => e.stopPropagation()}>
                        <h3 id="confirmar-titulo" className="text-lg font-semibold text-white mb-4 text-center">
                            {accionConfirmar.tipo === "cancelar" ? "Cancelar espacio" : "Cambiar prioridad"}
                        </h3>
                        <p className="text-sm text-white/70 mb-4 text-center">
                            {accionConfirmar.tipo === "cancelar"
                                ? `¿Cancelar «${accionConfirmar.espacio.titulo}» (${accionConfirmar.espacio.id})? Se detendrá el trabajo si está en curso.`
                                : `Cambiar prioridad de «${accionConfirmar.espacio.titulo}» de ${PRIORIDAD_ETIQUETA[accionConfirmar.espacio.prioridad]} a…`}
                        </p>
                        {accionConfirmar.tipo === "prioridad" ? (
                            <div className="flex gap-2 justify-center mb-4">
                                {[1, 2, 3].map((p) => (
                                    <button
                                        key={p}
                                        onClick={() => ejecutarCambiarPrioridad(p)}
                                        className={`mc-alzar cursor-pointer rounded-md border px-3 py-2 text-sm font-medium ${PRIORIDAD_CLASE[p]}`}
                                    >
                                        {PRIORIDAD_ETIQUETA[p]}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <div className="flex gap-2 justify-center mb-4">
                                <button
                                    onClick={ejecutarCancelar}
                                    className="mc-alzar cursor-pointer rounded-md border border-rose-400/40 bg-rose-500/10 px-4 py-2 text-sm font-medium text-rose-200 hover:bg-rose-500/20"
                                >
                                    Confirmar cancelación
                                </button>
                            </div>
                        )}
                        <button
                            onClick={() => setAccionConfirmar(null)}
                            className="mc-alzar w-full cursor-pointer rounded-md border border-white/15 bg-white/5 px-4 py-2 text-sm text-white/80 hover:bg-white/10"
                        >
                            Cancelar
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}