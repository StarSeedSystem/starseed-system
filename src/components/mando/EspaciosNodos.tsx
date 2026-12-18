"use client";

/**
 * Panel Espacios y Nodos — Genesis (ESP1205 · LIM1206).
 * ─────────────────────────────────────────────────────────────────────────────
 * Muestra el estado de los espacios dedicados y los nodos (Mac, Maggabox, A1, Cloudroom).
 * Estética: cristal líquido del Menú StarSeed (Zenith/Azure, Horizon/Emerald, Logic/Amber, Anchor/Crimson).
 * Sin tablas crudas: cada nodo y cada espacio en tarjetas cristalinas.
 * cursor-pointer en todo lo clicable.
 */

import { useCallback, useEffect, useState } from "react";
import {
    BotMessageSquare,
    CircleDashed,
    RefreshCw,
    X,
    Check,
    AlertCircle,
    Loader2,
    Cpu,
    FlaskConical,
    Server,
    Cloud,
    AlertTriangle,
    Trash2,
    ArrowUpDown,
} from "lucide-react";

// Utilidades de formato
function formatoCarga(carga: number | null): string {
    if (carga === null) return "—";
    return carga.toFixed(1);
}

function formatoRam(ramMb: number | null): string {
    if (ramMb === null) return "—";
    return `${ramMb} MB`;
}

function formatoSwap(swapPct: number | null): string {
    if (swapPct === null) return "—";
    return `swap al ${swapPct.toFixed(0)} %`;
}

function estadoClase(estado: string): string {
    const mapa: Record<string, string> = {
        pendiente: "text-white/60",
        cediendo: "text-amber-300",
        en_curso: "text-emerald-300",
        hecho: "text-green-400",
        fallido: "text-red-400",
        caducado: "text-zinc-500",
        cancelado: "text-zinc-500",
        sin_nodo: "text-rose-300",
    };
    return mapa[estado] || "text-white/60";
}

// Mapeo de colores por nodo (del Menú StarSeed)
const COLORS_NODO = {
    mac: "amber",        // Logic/Amber #FFBF00
    maggabox: "emerald", // Horizon/Emerald #39FF14
    a1: "cyan",          // Zenith/Azure #007FFF
    cloudroom: "crimson", // Anchor/Crimson #DC143C
};

function colorNodo(nodo: string): string {
    return (COLORS_NODO as Record<string, string>)[nodo] || "neutral";
}

function iconoNodo(nodo: string) {
    const icons: Record<string, any> = {
        mac: Cpu,
        maggabox: FlaskConical,
        a1: Server,
        cloudroom: Cloud,
    };
    return icons[nodo] || Server;
}

function estadoIcono(estado: string) {
    const icons: Record<string, any> = {
        pendiente: CircleDashed,
        cediendo: AlertTriangle,
        en_curso: Loader2,
        hecho: Check,
        fallido: AlertCircle,
        caducado: X,
        cancelado: X,
        sin_nodo: AlertCircle,
    };
    return icons[estado] || CircleDashed;
}

function prioridadTexto(p: number): string {
    return p === 1 ? "Urgente" : p === 2 ? "Normal" : "Cuando se pueda";
}

function prioridadColor(p: number): string {
    return p === 1 ? "text-red-300" : p === 2 ? "text-amber-300" : "text-white/50";
}

function formatoTiempo(ms: number): string {
    const ahora = Date.now();
    const diff = ahora - ms;
    if (diff < 0) return "futuro";
    const minutos = Math.round(diff / 60000);
    if (minutos < 1) return "ahora mismo";
    if (minutos === 1) return "1 min atrás";
    if (minutos < 60) return `${minutos} min atrás`;
    const horas = Math.round(minutos / 60);
    if (horas === 1) return "1 h atrás";
    return `${horas} h atrás`;
}

function formatoReinicio(hasta: number | null): string {
    if (hasta === null) return "ilimitado";
    return new Date(hasta * 1000).toLocaleString("es-ES", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
    }).replace("/", "-").replace("/", "-");
}

function minutosDesde(hasta: number): string {
    const ahora = Date.now();
    const diff = ahora - hasta * 1000;
    const minutos = Math.round(diff / 60000);
    if (minutos < 1) return "ahora mismo";
    if (minutos === 1) return "1 min atrás";
    return `${minutos} min atrás`;
}

export function EspaciosNodos() {
    const [estado, setEstado] = useState<{
        espacios: unknown[];
        nodos: Record<string, unknown>;
        limite_claude: { hasta: number | null; texto: string | null } | null;
        limites_claude: { sesion: string | null; semana: string | null; fable: string | null } | null;
        gobernador: Record<string, unknown> | null;
    } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);
    const [accionEnCurso, setAccionEnCurso] = useState<string | null>(null);

    const recargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const respuesta = await fetch("/api/mando/espacios", { cache: "no-store" });
            if (!respuesta.ok) {
                if (respuesta.status === 404) {
                    setError("La consola está apagada en esta instancia (solo funciona en local o con STARSEED_MANDO=1).");
                } else {
                    setError(`No se pudo leer el estado de Genesis (HTTP ${respuesta.status}).`);
                }
                setEstado(null);
                return;
            }
            const data = await respuesta.json();
            setEstado(data);
        } catch {
            setError("No se pudo leer el estado del mando.");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        void recargar();
        const id = window.setInterval(() => void recargar(), 20_000);
        return () => window.clearInterval(id);
    }, [recargar]);

    const cancelarEspacio = useCallback(async (id: string) => {
        if (!confirm(`¿Seguro que quieres cancelar el espacio ${id}?`)) return;
        setAccionEnCurso(id);
        try {
            const resp = await fetch("/api/mando/espacios", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accion: "cancelar", id }),
            });
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({ error: "Error desconocido" }));
                alert(`No se pudo cancelar: ${err.error}`);
            } else {
                void recargar();
            }
        } catch {
            alert("Error de conexión al cancelar.");
        } finally {
            setAccionEnCurso(null);
        }
    }, [recargar]);

    const cambiarPrioridadEspacio = useCallback(async (id: string, prioridadActual: number) => {
        const nuevaPrioridad = prompt("Ingresa la nueva prioridad (1=urgente, 2=normal, 3=cuando se pueda):", String(prioridadActual));
        if (nuevaPrioridad === null) return;
        const prioridadNum = parseInt(nuevaPrioridad, 10);
        if (isNaN(prioridadNum) || prioridadNum < 1 || prioridadNum > 3) {
            alert("Prioridad inválida: debe ser 1, 2 o 3.");
            return;
        }
        if (!confirm(`¿Cambiar prioridad de ${prioridadActual} a ${prioridadNum} para ${id}?`)) return;
        setAccionEnCurso(id);
        try {
            const resp = await fetch("/api/mando/espacios", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ accion: "prioridad", id, prioridad: prioridadNum }),
            });
            if (!resp.ok) {
                const err = await resp.json().catch(() => ({ error: "Error desconocido" }));
                alert(err.error || "No se pudo cambiar la prioridad");
            } else {
                void recargar();
            }
        } catch {
            alert("Error de conexión al cambiar prioridad.");
        } finally {
            setAccionEnCurso(null);
        }
    }, [recargar]);

    if (cargando && !estado) {
        return (
            <div className="flex items-center gap-2 rounded-xl border border-white/10 bg-black/30 p-4 text-sm text-white/60">
                <CircleDashed className="h-4 w-4 animate-spin" aria-hidden />
                Leyendo los espacios…
            </div>
        );
    }

    if (error || !estado) {
        return (
            <div className="rounded-xl border border-amber-400/30 bg-amber-500/10 p-4 text-sm text-amber-100">
                {error ?? "Sin datos del mando."}
                <button
                    type="button"
                    onClick={() => void recargar()}
                    className="ml-3 inline-flex cursor-pointer items-center gap-1 rounded-md border border-white/10 px-2 py-1 text-xs hover:bg-white/5"
                >
                    <RefreshCw className="h-3 w-3" aria-hidden />
                    Reintentar
                </button>
            </div>
        );
    }

    const espacios = (estado.espacios || []) as Array<{
        id: string;
        titulo: string;
        tipo: string;
        estado: string;
        nodo: string | null;
        nodos: string[];
        motivo: string | null;
        creado: number;
        fin: number | null;
        prioridad: number;
        retiene: boolean;
        espera_desde: number | null;
        rc: number | null;
    }>;

    const nodosData = (estado.nodos || {}) as Record<string, {
        alcanzable: boolean;
        carga: number | null;
        ram_libre_mb: number | null;
        swap_pct: number | null;
        presion: number | null;
        nucleos: number | null;
        procesos: string[];
        conversando: boolean;
    }>;

    const limiteClaude = estado.limite_claude;
    const limitesClaude = estado.limites_claude;

    return (
        <section className="space-y-4" data-testid="espacios-nodos">
            {/* Tarjetas de Nodos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {["mac", "maggabox", "a1", "cloudroom"].map((nodo) => {
                    const medida = nodosData[nodo];
                    const Icono = iconoNodo(nodo);
                    const tieneRespuesta = medida?.alcanzable !== false;

                    // Verificar si este nodo está cediendo (tiene un espacio en estado "cediendo")
                    const estaCediendo = espacios.some(e => e.nodo === nodo && e.estado === "cediendo");

                    return (
                        <article
                            key={nodo}
                            className={`rounded-xl border border-white/10 bg-black/30 p-3 backdrop-blur ${tieneRespuesta ? "" : "opacity-60"}`}
                        >
                            <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                                <span className={`h-5 w-5 shrink-0 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center`}>
                                    <Icono className="h-4 w-4" aria-hidden />
                                </span>
                                <span className="font-medium text-white/90">{nodo.toUpperCase()}</span>
                                {estaCediendo && (
                                    <span className="ml-auto inline-flex items-center gap-1 rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                                        <AlertTriangle className="h-2.5 w-2.5" aria-hidden />
                                        CEDIENDO
                                    </span>
                                )}
                            </div>

                            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                                <div>
                                    <span className="text-[10px] uppercase text-white/40">Carga</span>
                                    <p className="font-medium text-white">{formatoCarga(medida?.carga ?? null)}</p>
                                </div>
                                <div>
                                    <span className="text-[10px] uppercase text-white/40">RAM libre</span>
                                    <p className="font-medium text-white">{formatoRam(medida?.ram_libre_mb ?? null)}</p>
                                </div>
                                <div>
                                    <span className="text-[10px] uppercase text-white/40">Swap</span>
                                    <p className="font-medium text-white">{formatoSwap(medida?.swap_pct ?? null)}</p>
                                </div>
                                <div>
                                    <span className="text-[10px] uppercase text-white/40">Núcleos</span>
                                    <p className="font-medium text-white">{medida?.nucleos ?? "—"}</p>
                                </div>
                            </div>

                            {medida?.conversando && (
                                <p className="mt-2 text-xs text-white/50">Hay conversación con Astraura</p>
                            )}

                            {medida?.procesos && medida.procesos.length > 0 && (
                                <p className="mt-1 text-xs text-white/50">Procesos: {medida.procesos.join(", ")}</p>
                            )}

                            <button
                                key={`${nodo}-ver`}
                                type="button"
                                onClick={() => window.open(`/api/mando/hardware?nodo=${nodo}`, "_blank")}
                                className="mt-2 cursor-pointer text-sm text-emerald-300/60 hover:text-emerald-400 transition-colors"
                                title="Ver detalles de hardware"
                            >
                                Ver detalle
                            </button>
                        </article>
                    );
                })}
            </div>

            {/* Lista de Espacios Dedicados */}
            {espacios.length > 0 ? (
                <div className="overflow-x-auto">
                    <div className="rounded-xl border border-white/10 bg-black/30 p-3 backdrop-blur">
                        <header className="flex items-center justify-between gap-2">
                            <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                                <BotMessageSquare className="h-4 w-4 text-white/60" aria-hidden />
                                Espacios Dedicados
                            </h3>
                            <button
                                type="button"
                                onClick={() => void recargar()}
                                className="cursor-pointer text-xs text-white/40 hover:text-white transition-colors"
                                title="Actualizar"
                            >
                                <RefreshCw className="h-3 w-3" aria-hidden />
                            </button>
                        </header>
                        <p className="mt-1 text-xs text-white/50">
                            Lista de espacios dedicados con su estado actual
                        </p>
                        <ul className="mt-3 space-y-2 max-h-96 overflow-y-auto">
                            {espacios.map((espacio) => {
                                const { id, titulo, tipo, estado: espEstado, nodo, motivo, creado, fin, prioridad, retiene, espera_desde, rc } = espacio;
                                const IconoEstado = estadoIcono(espEstado);
                                const tiempoCreado = formatoTiempo(creado);
                                const tiempoFin = fin ? formatoTiempo(fin) : "—";
                                const tiempoEspera = espera_desde ? formatoTiempo(espera_desde) : "—";
                                const deshabilitado = accionEnCurso === id;

                                return (
                                    <li
                                        key={id}
                                        className={`rounded-lg border border-white/5 bg-white/[0.03] px-3 py-2 text-xs transition-colors cursor-pointer hover:bg-white/5 ${
                                            espEstado === "en_curso"
                                                ? "bg-emerald-500/15 border-emerald-500/30"
                                                : espEstado === "pendiente"
                                                    ? "bg-white/10"
                                                    : espEstado === "cediendo"
                                                        ? "bg-amber-500/15 border-amber-500/30"
                                                        : espEstado === "fallido" || espEstado === "caducado" || espEstado === "cancelado"
                                                            ? "bg-red-500/10 border-red-500/20"
                                                            : ""
                                        }`}
                                    >
                                        <div className="flex items-start justify-between">
                                            <div className="flex items-center gap-2 flex-1 min-w-0">
                                                <IconoEstado className={`h-4 w-4 shrink-0 ${estadoClase(espEstado)}`} aria-hidden />
                                                <div className="min-w-0">
                                                    <p className="font-medium text-white truncate">{titulo}</p>
                                                    <p className="text-[10px] text-white/50 truncate">
                                                        Nodo: {nodo?.toUpperCase() || "—"} · Prioridad:{" "}
                                                        <span className={prioridadColor(prioridad)}>{prioridadTexto(prioridad)}</span>
                                                        {tipo !== "general" && (
                                                            <>
                                                                {" · Tipo: "}
                                                                <span className="text-cyan-300">{tipo}</span>
                                                            </>
                                                        )}
                                                    </p>
                                                </div>
                                            </div>
                                            <span className={`ml-2 shrink-0 ${estadoClase(espEstado)}`}>
                                                {espEstado}
                                            </span>
                                        </div>

                                        <p className="mt-1 text-[10px] text-white/50">
                                            {espEstado === "pendiente" && " esperando hueco"}
                                            {espEstado === "cediendo" && " nodo cediendo"}
                                            {espEstado === "en_curso" && " en ejecución"}
                                            {espEstado === "hecho" && " completado"}
                                            {espEstado === "fallido" && ` fallido (código ${rc ?? "—"})`}
                                            {espEstado === "caducado" && " caducado"}
                                            {espEstado === "cancelado" && " cancelado a mano"}
                                            {espEstado === "sin_nodo" && " sin nodo disponible"}
                                        </p>

                                        {motivo && (
                                            <p className="mt-1 text-[10px] text-white/50">
                                                Motivo: {motivo}
                                            </p>
                                        )}

                                        <div className="mt-1 flex gap-4 text-[10px] text-white/50">
                                            <span>Creado: {tiempoCreado}</span>
                                            {fin && <span>Finalizó: {tiempoFin}</span>}
                                            {espera_desde && <span>Espera desde: {tiempoEspera}</span>}
                                        </div>

                                        {/* Acciones */}
                                        {espEstado !== "hecho" && espEstado !== "fallido" && espEstado !== "caducado" && espEstado !== "cancelado" && (
                                            <div className="mt-2 flex gap-1">
                                                <button
                                                    type="button"
                                                    onClick={() => cancelarEspacio(id)}
                                                    disabled={deshabilitado}
                                                    className="flex-1 cursor-pointer rounded-md border border-red-400/30 px-2 py-1 text-[10px] text-red-300 hover:bg-red-400/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                    title="Cancelar espacio"
                                                >
                                                    <Trash2 className="h-3 w-3 inline mr-1" aria-hidden />
                                                    Cancelar
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => cambiarPrioridadEspacio(id, prioridad)}
                                                    disabled={deshabilitado}
                                                    className="flex-1 cursor-pointer rounded-md border border-amber-400/30 px-2 py-1 text-[10px] text-amber-300 hover:bg-amber-400/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                                                    title="Cambiar prioridad"
                                                >
                                                    <ArrowUpDown className="h-3 w-3 inline mr-1" aria-hidden />
                                                    Prioridad
                                                </button>
                                            </div>
                                        )}
                                    </li>
                                );
                            })}
                        </ul>
                    </div>
                </div>
            ) : (
                <div className="flex flex-col items-center gap-2 text-white/50">
                    <CircleDashed className="h-6 w-6 animate-spin" aria-hidden />
                    <p>No hay espacios dedicados activos</p>
                    <p className="text-xs">Los espacios aparecen aquí cuando un director los pide vía <code className="px-1 bg-black/30 rounded">ESP.pedir()</code></p>
                </div>
            )}

            {/* Información de Claude */}
            <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3 backdrop-blur">
                <header className="flex items-center justify-between gap-2">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <Loader2 className="h-4 w-4 text-cyan-300" aria-hidden /> Límite de uso Claude
                    </h3>
                    <button
                        type="button"
                        onClick={() => void recargar()}
                        className="text-xs text-white/40 hover:text-white transition-colors"
                        title="Actualizar"
                    >
                        <RefreshCw className="h-3 w-3" aria-hidden />
                    </button>
                </header>

                {/* Estado actual del límite (equipo-claude) */}
                {limiteClaude && limiteClaude.hasta !== null ? (
                    <div className="mt-2 text-xs text-white/60">
                        <p>Modelo descansa hasta: {formatoReinicio(limiteClaude.hasta)}</p>
                        <p>Hace {minutosDesde(limiteClaude.hasta)} que descansa</p>
                    </div>
                ) : (
                    <p className="mt-2 text-xs text-white/50">No hay aviso de límite activo</p>
                )}

                {/* Lectura de límites-claude.json */}
                {limitesClaude && Object.keys(limitesClaude).length > 0 ? (
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-white/60">
                        <div>
                            <span className="font-medium text-white/50">Sesión:</span> {limitesClaude.sesion || "—"}
                        </div>
                        <div>
                            <span className="font-medium text-white/50">Semana:</span> {limitesClaude.semana || "—"}
                        </div>
                        <div>
                            <span className="font-medium text-white/50">Fable:</span> {limitesClaude.fable || "—"}
                        </div>
                    </div>
                ) : null}

                {/* Progreso diario */}
                <p className="mt-2 text-xs text-white/50">
                    Límite diario: Fable 8 llamadas, Opus 36, Sonnet 70, Haiku 160
                </p>
            </div>

            {/* Información del Gobernador */}
            {estado.gobernador && Object.keys(estado.gobernador).length > 0 && (
                <div className="mt-4 rounded-xl border border-white/10 bg-black/30 p-3 backdrop-blur">
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <BotMessageSquare className="h-4 w-4 text-white/60" aria-hidden /> Gobernador de Recursos
                    </h3>
                    <pre className="mt-2 text-[10px] text-white/60 overflow-x-auto max-h-40 overflow-y-auto">
                        {JSON.stringify(estado.gobernador, null, 2)}
                    </pre>
                </div>
            )}
        </section>
    );
}