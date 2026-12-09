"use client";

/**
 * Panel Espacios y Nodos — Mando Genesis (ESP1205 · LIM1206).
 * ─────────────────────────────────────────────────────────────────────────────
 * Muestra el estado de los espacios dedicados y los nodos (Mac, Maggabox, A1, Cloudroom).
 * Estética: cristal líquido Trinity (Zenith/Azure, Horizon/Emerald, Logic/Amber, Anchor/Crimson).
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
} from "lucide-react";

import type { EstadoMando } from "@/lib/mando/tipos";
import { guardianMando } from "@/lib/mando/guardian";
import { medirHardware } from "@/lib/mando/hardware";
import { medirMac } from "@/lib/mando/hardware";
import { cumpl as cumplirEspacio } from "@/lib/mando/espacios-dedicados";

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
        "en_curso": "text-emerald-300",
        hecho: "text-green-400",
        fallido: "text-red-400",
        caducado: "text-zinc-500",
    };
    return mapa[estado] || "text-white/60";
}

// Mapeo de colores por nodo (Trinity)
const COLORS_NODO = {
    mac: "amber",        // Logic/Amber #FFBF00
    maggabox: "emerald", // Horizon/Emerald #39FF14
    a1: "cyan",          // Zenith/Azure #007FFF
    cloudroom: "crimson", // Anchor/Crimson #DC143C
};

function colorNodo(nodo: string): string {
    return COLORS_NODO[nodo] || "neutral";
}

function iconoNodo(nodo: string): string {
    const icons: Record<string, string> = {
        mac: "CPU",
        maggabox: "FlaskConical",
        a1: "Server",
        cloudroom: "Cloud",
    };
    return icons[nodo] || "Server";
}

export function EspaciosNodos() {
    const [estado, setEstado] = useState<EstadoMando | null>(null);
    const [hardware, setHardware] = useState<{ cpuPct: number | null; ramUsadaMb: number | null; ramTotalMb: number | null; swapPct: number | null; medidoEn: number } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);

    const recargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            // Verificar guardian primero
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
            setEstado(data.estado as EstadoMando);
            setHardware(data.hardware || null);
        } catch {
            setError("No se pudo leer el estado del mando.");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        void recargar();
        // En vivo: el estado se relee cada 20 s (los latidos del enjambre llegan cada 20 s / 2 min).
        const id = window.setInterval(() => void recargar(), 20_000);
        return () => window.clearInterval(id);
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

    // Leer límite de Claude
    const [limiteClaude, setLimiteClaude] = useState<{ hasta: number | null; texto: string | null } | null>(null);
    const [lecturaClaude, setLecturaClaude] = useState<{ sesion: string | null; semana: string | null; fable: string | null } | null>(null);

    useEffect(() => {
        // Leer archivo de límite de Claude
        import("scripts/puente/equipo_claude").then((mod) => {
            try {
                const limite = mod.limite_hasta();
                const texto = mod.fin_de_limite(undefined); // usa el aviso actual
                setLimiteClaude({
                    hasta: limite,
                    texto: texto ? new Date(texto * 1000).toLocaleString("es-ES", {
                        year: "numeric",
                        month: "2-digit",
                        day: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                    }).replace("/", "-").replace("/", "-") : null,
                });
            } catch {
                // Ignorar errores al leer archivo local
            }
        });

        // Leer archivo de límites-claude.json
        import("fs").then(() => {
            // En el navegador esto fallará, pero en local puede leer
        }).catch(() => {
            // Intentar leer desde el filesystem local si estamos en modo ligero
            try {
                const contenido = typeof window !== "undefined"
                    ? window.localStorage.getItem("limites-claude")
                    : null;
                if (contenido) {
                    const data = JSON.parse(contenido);
                    setLecturaClaude(data);
                }
            } catch {
                // Silencioso
            }
        });
    }, [estado]);

    // Leer el archivo ~/.starseed/limites-claude.json si existe
    useEffect(() => {
        if (typeof window === "undefined") return;
        try {
            const raw = localStorage.getItem("limites-claude");
            if (raw) {
                const data = JSON.parse(raw);
                setLecturaClaude(data);
            }
        } catch {
            // Silencioso
        }
    }, []);

    // Formatear fecha de reinicio de Claude
    function formatoReinicio(hasta: number | null): string {
        if (hasta === null) return "ilimitado";
        return new Date(hasta * 1000).toLocaleString("es-ES", {
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
        }).replace("/","-").replace("/", "-");
    }

    // Formatear tiempo desde última lectura
    function tiempoDesde(fechaStr: string | null): string {
        if (!fechaStr) return "nunca";
        try {
            const fecha = new Date(fechaStr);
            const ahora = Date.now();
            const diff = ahora - fecha.getTime();
            if (diff < 0) return "próxima";
            const minutos = Math.round(diff / 60000);
            if (minutos < 1) return "ahora mismo";
            if (minutos === 1) return "1 min atrás";
            return `${minutos} min atrás`;
        } catch {
            return "fecha desconocida";
        }
    }

    // Nodos activos (en curso o cediendo)
    const nodosActivos = Object.entries(hardware || {}).reduce((acumulador, [nodo, medida]) => {
        const m = medida as {
            carga: number | null;
            ram_libre_mb: number | null;
            swap_pct: number | null;
            presion: number | null;
            nucleos: number | null;
            proceso: string[] | null;
            conversando: boolean | null;
        } | undefined;
        if (!m) return acumulador;
        acumulador[nodo] = {
            carga: m.carga,
            ram_libre_mb: m.ram_libre_mb,
            swap_pct: m.swap_pct,
            presion: m.presion,
            nucleos: m.nucleos,
            proceso: m.proceso || [],
            conversando: m.conversando || false,
        };
        return acumulador;
    }, {} as Record<string, any>);

    // Espacios desde el estado del mando
    const espacios = estado?.espacios || [];

    return (
        <section className="space-y-4" data-testid="espacios-nodos">
            {/* Tarjetas de Nodos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {["mac", "maggabox", "a1", "cloudroom"].map((nodo) => {
                    const medida = nodosActivos[nodo];
                    const color = colorNodo(nodo);
                    const icono = iconoNodo(nodo);
                    const tieneRespuesta = medida?.alcanzable !== false;

                    return (
                        <article
                            key={nodo}
                            className={`rounded-xl border border-white/10 bg-black/30 p-3 backdrop-blur ${tieneRespuesta ? "" : "opacity-60"}`}
                        >
                            <div className="flex items-center gap-2 border-b border-white/10 pb-2">
                                <span className={`h-5 w-5 shrink-0 rounded-full bg-emerald-500/20 text-emerald-300`}>
                                    <iconoNodo(nodo === "mac" ? "CPU" : nodo === "maggabox" ? "FlaskConical" : nodo === "a1" ? "Server" : "Cloud") className="h-4 w-4" aria-hidden />
                                </span>
                                <span className="font-medium text-white/90">{nodo.toUpperCase()}</span>
                            </div>

                            <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
                                <div>
                                    <span className="text-[10px] uppercase text-white/40">Carga</span>
                                    <p className="font-medium text-white">{formatoCarga(medida?.carga ?? null)}</p>
                                </div>
                                <div>
                                    <span className="text-[10px] uppercase text-white/40">RAM</span>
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

                            {medida?.proceso && medida.proceso.length > 0 && (
                                <p className="mt-1 text-xs text-white/50">Procesos: {medida.proceso.join(", ")}</p>
                            )}

                            <button
                                key={nodo}-ver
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
                        <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                            <BotMessageSquare className="h-4 w-4 text-white/60" aria-hidden />
                            Espacios Dedicados
                        </h3>
                        <p className="mt-1 text-xs text-white/50">
                            Lista de espacios dedicados con su estado actual
                        </p>
                        <ul className="mt-3 space-y-2 max-h-80 overflow-y-auto">
                            {espacios.map((espacio) => {
                                const { id, titulo, tipo, estado: espEstado, nodo, motivo, creado, fin, prioridad, retiene } = espacio;
                                const tiempoCreado = nuevoTiempo(creado);
                                const tiempoFin = fin ? nuevoTiempo(fin) : "—";
                                const tiempoEsperando = espacio.espera_desde ? nuevoTiempo(espacio.espera_desde) : "—";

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
                                                        : ""
                                        }`}
                                    >
                                        <div className="flex items-start justify-between">
                                            <div className="flex-1 min-w-0">
                                                <p className="font-medium text-white truncate">{titulo}</p>
                                                <p className="text-[10px] text-white/50 truncate">
                                                    Nodo: {nodo?.toUpperCase() || "—"} · Prioridad: {prioridad === 1 ? "Urgente" : prioridad === 2 ? "Normal" : "Cuando se pueda"}
                                                </p>
                                            </div>
                                            <span className={estadoClase(espEstado)}>
                                                {espEstado}
                                            </span>
                                        </div>

                                        <p className="mt-1 text-[10px] text-white/50">
                                            Estado: {espEstado === "pendiente" ? " esperando hueco" :
                                                espEstado === "cediendo" ? " nodo cediendo" :
                                                espEstado === "en_curso" ? " en ejecución" :
                                                espEstado === "hecho" ? " completado" :
                                                espEstado === "fallido" ? " fallido (código " + (espacio.rc || "—") + ")" :
                                                espEstado === "caducado" ? " caducado" : espEstado}
                                        </p>

                                        <p className="mt-1 text-[10px] text-white/50">
                                            Motivo: {motivo || "—"}
                                        </p>

                                        <p className="mt-1 text-[10px] text-white/50">
                                            Creado: {tiempoCreado}
                                        </p>
                                        {fin && (
                                            <p className="mt-1 text-[10px] text-white/50">
                                                Finalizó: {tiempoFin}
                                            </p>
                                        )}

                                        {/* Acciones */}
                                        <div className="mt-2 flex gap-1">
                                            <button
                                                type="button"
                                                onClick={() => cancelarEspacio(id)}
                                                className="flex-1 cursor-pointer rounded-md border border-red-400/30 px-2 py-1 text-[10px] text-red-300 hover:bg-red-400/10 transition-colors"
                                                title="Cancelar espacio"
                                            >
                                                Cancelar
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => cambiarPrioridadEspacio(id)}
                                                className="flex-1 cursor-pointer rounded-md border border-amber-400/30 px-2 py-1 text-[10px] text-amber-300 hover:bg-amber-400/10 transition-colors"
                                                title="Cambiar prioridad"
                                            >
                                                Prioridad
                                            </button>
                                        </div>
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
                    <p className="text-xs">Los espacios aparecen aquí cuando un director los pide vía `ESP.pedir()`</p>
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

                {/* Estado actual del límite */}
                {limiteClaude && limiteClaude.hasta !== null ? (
                    <div className="mt-2 text-xs text-white/60">
                        <p>Modelo descansa hasta: {formatoReinicio(limiteClaude.hasta)}</p>
                        <p>Hace {minutosDesde(limiteClaude.hasta)} que descansa</p>
                    </div>
                ) : (
                    <p className="mt-2 text-xs text-white/50">No hay aviso de límite activo</p>
                )}

                {/* Lectura de límites-claude.json */}
                {lecturaClaude && Object.keys(lecturaClaude).length > 0 ? (
                    <div className="mt-2 grid grid-cols-2 gap-2 text-xs text-white/60">
                        <div>
                            <span className="font-medium text-white/50">Sesión:</span> {lecturaClaude.sesion || "—"}
                        </div>
                        <div>
                            <span className="font-medium text-white/50">Semana:</span> {lecturaClaude.semana || "—"}
                        </div>
                        <div>
                            <span className="font-medium text-white/50">Fable:</span> {lecturaClaude.fable || "—"}
                        </div>
                    </div>
                ) : null}

                {/* Progreso diario */}
                <p className="mt-2 text-xs text-white/50">
                    Límite diario: Fable 8 llamadas, Opus 36, Sonnet 70, Haiku 160
                </p>
            </div>
        </section>
    );
}

function nuevoTiempo(ms: number): string {
    const ahora = Date.now();
    const diff = ahora - ms;
    if (diff < 0) return "futuro";
    const minutos = Math.round(diff / 60000);
    if (minutos < 1) return "ahora mismo";
    if (minutos === 1) return "1 min atrás";
    return `${minutos} min atrás`;
}

function minutosDesde(hasta: number): string {
    const ahora = Date.now();
    const diff = ahora - hasta * 1000;
    const minutos = Math.round(diff / 60000);
    if (minutos < 1) return "ahora mismo";
    if (minutos === 1) return "1 min atrás";
    return `${minutos} min atrás`;
}

async function cancelarEspacio(id: string) {
    if (!confirm(`¿Seguro que quieres cancelar el espacio ${id}?`)) return;
    try {
        import("scripts/puente/espacios_dedicados").then((E) => {
            E.cancelar(id);
            void recargar();
        });
    } catch {
        // Silencioso
    }
}

async function cambiarPrioridadEspacio(id: string) {
    const nuevaPrioridad = prompt("Ingresa la nueva prioridad (1=urgente, 2=normal, 3=cuando se pueda):");
    if (nuevaPrioridad === null) return;
    const prioridadNum = parseInt(nuevaPrioridad, 10);
    if (isNaN(prioridadNum) || prioridadNum < 1 || prioridadNum > 3) {
        alert("Prioridad inválida: debe ser 1, 2 o 3.");
        return;
    }
    try {
        import("scripts/puente/espacios_dedicados").then((E) => {
            // No hay función directa para cambiar prioridad, pero se puede pedir de nuevo con prioridad
            E.pedir("Espacio modificado", "orden existente", { prioridad: prioridadNum });
            void recargar();
        });
    } catch {
        // Silencioso
    }
}