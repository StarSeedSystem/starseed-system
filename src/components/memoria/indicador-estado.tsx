"use client";

/**
 * Indicador de estado de recursos de IA — muestra uso de memoria y disponibilidad
 * de modelos usando solo datos locales, sin conexiones externas.
 *
 * Lee el inventario de recursos detectado por `useInventarioRecursos` y presenta
 * un resumen visual compacto: RAM/VRAM libre, procesadores disponibles y
 * modelos instalados.
 */

import { useMemo } from "react";
import { Brain, Cpu, HardDrive, Microchip, Server, Zap } from "lucide-react";

import { cn } from "@/lib/utils";
import { useInventarioRecursos } from "@/components/recursos-ia/piezas";
import type { InventarioRecursos, MedioAlmacen, Procesador } from "@/lib/recursos-ia/tipos";
import { fmtGb, fraccionOcupada, colorLlenado, tonoBarra, NOMBRE_TIPO_PROCESADOR, ICONO_PROCESADOR } from "@/components/recursos-ia/piezas";

export interface IndicadorEstadoProps {
    /** Almacenes declarados a mano (externos, NAS, etc.). */
    declarados?: MedioAlmacen[];
    /** Si está activo, detecta al montar. */
    activo?: boolean;
    /** Variante visual: "compacta" para dock, "completa" para panel. */
    variante?: "compacta" | "completa";
    /** Clase CSS adicional. */
    className?: string;
}

export function IndicadorEstadoIA({
    declarados = [],
    activo = true,
    variante = "completa",
    className,
}: IndicadorEstadoProps) {
    const { inv, detectando, error, detectar } = useInventarioRecursos(declarados, activo);

    const resumen = useMemo(() => calcularResumen(inv), [inv]);

    if (variante === "compacta") {
        return (
            <div
                data-testid="indicador-estado-ia-compacto"
                className={cn(
                    "flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 backdrop-blur-sm p-2",
                    className,
                )}
                role="status"
                aria-label={resumen ? `IA: ${resumen.procesadoresActivos} procesadores, ${resumen.ramLibreGb} GB RAM libre` : "Cargando estado de IA"}
            >
                {detectando && <span className="h-2 w-2 animate-pulse rounded-full bg-[#007FFF]" aria-hidden="true" />}
                <Brain className={cn("h-4 w-4 shrink-0", resumen?.alertas?.length ? "text-[#FFBF00]" : "text-[#39FF14]")} aria-hidden="true" />
                {resumen && (
                    <>
                        <span className="font-mono text-xs text-white/85">
                            {resumen.procesadoresActivos} proc
                        </span>
                        <span className="font-mono text-xs text-white/60">
                            · {fmtGb(resumen.ramLibreGb)} libres
                        </span>
                        {resumen.vramLibreGb !== null && (
                            <span className="font-mono text-xs text-white/60">
                                · VRAM {fmtGb(resumen.vramLibreGb)}
                            </span>
                        )}
                    </>
                )}
                {!resumen && !detectando && <span className="text-xs text-white/40">Sin datos</span>}
                {error && <span className="text-[9px] text-[#DC143C]" title={error}>⚠</span>}
            </div>
        );
    }

    return (
        <section
            data-testid="indicador-estado-ia"
            className={cn("flex flex-col gap-3", className)}
            aria-label="Estado de recursos de IA"
        >
            <header className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white/90">
                    <Brain className="h-4 w-4 text-[#007FFF]" aria-hidden="true" />
                    Recursos de IA
                </h2>
                <div className="flex items-center gap-1.5">
                    {detectando && (
                        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-[#007FFF]" aria-hidden="true" />
                    )}
                    {!detectando && error && (
                        <span className="text-[9px] text-[#DC143C]" title={error} role="alert">
                            Error de detección
                        </span>
                    )}
                    <button
                        type="button"
                        onClick={detectar}
                        disabled={detectando}
                        className={cn(
                            "cursor-pointer rounded-md px-2 py-1 text-[10px] font-medium transition-colors duration-200",
                            "border border-white/10 bg-white/[0.04] text-white/70 hover:bg-white/[0.08]",
                            "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#007FFF]",
                            detectando && "opacity-50 cursor-wait",
                        )}
                        aria-label="Volver a detectar recursos"
                    >
                        Actualizar
                    </button>
                </div>
            </header>

            {error && !detectando && (
                <p className="text-xs text-[#DC143C]/80" role="alert">
                    No se pudo detectar el inventario: {error}
                </p>
            )}

            {!detectando && !error && !inv && (
                <p className="text-xs text-white/40">No hay datos de inventario. Pulsa «Actualizar».</p>
            )}

            {inv && resumen && (
                <>
                    <ResumenGeneral resumen={resumen} />
                    <ProcesadoresDisponibles procesadores={resumen.procesadores} />
                    <AlmacenesPrincipales almacenes={resumen.almacenes} />
                    {resumen.modelosInstalados.length > 0 && (
                        <ModelosInstalados modelos={resumen.modelosInstalados} />
                    )}
                    {resumen.alertas.length > 0 && <Alertas alertas={resumen.alertas} />}
                </>
            )}
        </section>
    );
}

interface ResumenIA {
    procesadoresActivos: number;
    ramTotalGb: number | null;
    ramLibreGb: number | null;
    vramTotalGb: number | null;
    vramLibreGb: number | null;
    almacenTotalGb: number | null;
    almacenLibreGb: number | null;
    procesadores: Procesador[];
    almacenes: MedioAlmacen[];
    modelosInstalados: { id: string; nombre: string; capacidad: string; procesador: string }[];
    alertas: string[];
}

function calcularResumen(inv: InventarioRecursos | null): ResumenIA | null {
    if (!inv) return null;

    const todosProcesadores = [
        ...inv.neuronas.flatMap((n) => n.procesadores),
        ...inv.procesadoresSueltos,
    ].filter((p) => p.disponible);

    const todosAlmacenes = [
        ...inv.neuronas.flatMap((n) => n.almacenes),
        ...inv.almacenesSueltos,
    ].filter((a) => a.disponible);

    const ramTotalGb = todosProcesadores.reduce((s, p) => s + (p.ramGb ?? 0), 0) || null;
    const ramLibreGb = todosProcesadores.reduce((s, p) => s + (p.ramLibreGb ?? 0), 0) || null;
    const vramTotalGb = todosProcesadores.reduce((s, p) => s + (p.vramGb ?? 0), 0) || null;
    const vramLibreGb = vramTotalGb !== null ? vramTotalGb : null;
    const almacenTotalGb = todosAlmacenes.reduce((s, a) => s + (a.totalGb ?? 0), 0) || null;
    const almacenLibreGb = todosAlmacenes.reduce((s, a) => s + (a.libreGb ?? 0), 0) || null;

    const alertas: string[] = [];
    if (ramLibreGb !== null && ramTotalGb !== null && ramLibreGb / ramTotalGb < 0.15) {
        alertas.push(`RAM crítica: ${fmtGb(ramLibreGb)} libres de ${fmtGb(ramTotalGb)}`);
    }
    if (almacenLibreGb !== null && almacenTotalGb !== null && almacenLibreGb / almacenTotalGb < 0.1) {
        alertas.push(`Disco crítico: ${fmtGb(almacenLibreGb)} libres de ${fmtGb(almacenTotalGb)}`);
    }
    if (todosProcesadores.length === 0) {
        alertas.push("No hay procesadores disponibles para IA");
    }

    const modelosInstalados = (inv.modelosInstalados ?? []).map((m) => {
        const proc = todosProcesadores.find((p) => p.id === m.procesadorId);
        return {
            id: m.modeloId,
            nombre: m.modeloId,
            capacidad: "texto",
            procesador: proc?.nombre ?? "desconocido",
        };
    });

    return {
        procesadoresActivos: todosProcesadores.length,
        ramTotalGb,
        ramLibreGb,
        vramTotalGb,
        vramLibreGb,
        almacenTotalGb,
        almacenLibreGb,
        procesadores: todosProcesadores,
        almacenes: todosAlmacenes,
        modelosInstalados,
        alertas,
    };
}

export { calcularResumen };

function ResumenGeneral({ resumen }: { resumen: ResumenIA }) {
    return (
        <div className="grid grid-cols-2 gap-2 md:grid-cols-4" role="group" aria-label="Resumen general de recursos">
            <TarjetaMetrica
                icono={<Cpu className="h-4 w-4" aria-hidden="true" />}
                label="Procesadores"
                valor={resumen.procesadoresActivos.toString()}
                unidad="activos"
                tono="zenith"
            />
            <TarjetaMetrica
                icono={<Brain className="h-4 w-4" aria-hidden="true" />}
                label="RAM"
                valor={resumen.ramLibreGb !== null ? fmtGb(resumen.ramLibreGb) : "—"}
                unidad={resumen.ramTotalGb !== null ? `de ${fmtGb(resumen.ramTotalGb)}` : undefined}
                tono={resumen.ramLibreGb !== null && resumen.ramTotalGb !== null && resumen.ramLibreGb / resumen.ramTotalGb < 0.15 ? "anchor" : "horizon"}
            />
            <TarjetaMetrica
                icono={<Zap className="h-4 w-4" aria-hidden="true" />}
                label="VRAM"
                valor={resumen.vramLibreGb !== null ? fmtGb(resumen.vramLibreGb) : "—"}
                unidad={resumen.vramTotalGb !== null ? `de ${fmtGb(resumen.vramTotalGb)}` : undefined}
                tono="logic"
            />
            <TarjetaMetrica
                icono={<HardDrive className="h-4 w-4" aria-hidden="true" />}
                label="Almacenamiento"
                valor={resumen.almacenLibreGb !== null ? fmtGb(resumen.almacenLibreGb) : "—"}
                unidad={resumen.almacenTotalGb !== null ? `de ${fmtGb(resumen.almacenTotalGb)}` : undefined}
                tono={resumen.almacenLibreGb !== null && resumen.almacenTotalGb !== null && resumen.almacenLibreGb / resumen.almacenTotalGb < 0.1 ? "anchor" : "horizon"}
            />
        </div>
    );
}

function TarjetaMetrica({
    icono,
    label,
    valor,
    unidad,
    tono = "zenith",
}: {
    icono: React.ReactNode;
    label: string;
    valor: string;
    unidad?: string;
    tono: "zenith" | "horizon" | "logic" | "anchor";
}) {
    const colores: Record<string, string> = {
        zenith: "text-[#007FFF]",
        horizon: "text-[#39FF14]",
        logic: "text-[#FFBF00]",
        anchor: "text-[#DC143C]",
    };
    const fondos: Record<string, string> = {
        zenith: "bg-[#007FFF]/10 border-[#007FFF]/20",
        horizon: "bg-[#39FF14]/10 border-[#39FF14]/20",
        logic: "bg-[#FFBF00]/10 border-[#FFBF00]/20",
        anchor: "bg-[#DC143C]/10 border-[#DC143C]/20",
    };

    return (
        <div
            className={cn(
                "rounded-lg border p-3 transition-colors duration-200",
                fondos[tono],
            )}
            role="img"
            aria-label={`${label}: ${valor} ${unidad ?? ""}`}
        >
            <div className="flex items-center gap-2">
                <span className={cn("shrink-0", colores[tono])}>{icono}</span>
                <dt className="text-[10px] font-medium text-white/60 truncate">{label}</dt>
            </div>
            <dd className="mt-1 flex items-baseline gap-1 font-mono text-white/90">
                <span className={cn("text-lg font-semibold", colores[tono])}>{valor}</span>
                {unidad && <span className="text-[10px] text-white/50">{unidad}</span>}
            </dd>
        </div>
    );
}

function ProcesadoresDisponibles({ procesadores }: { procesadores: Procesador[] }) {
    if (procesadores.length === 0) return null;

    return (
        <section aria-label="Procesadores disponibles" className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold text-white/60">
                <Microchip className="h-3 w-3" aria-hidden="true" />
                Procesadores
            </h3>
            <ul className="flex flex-col gap-1.5" role="list">
                {procesadores.map((p) => {
                    const IconoProcesador = ICONO_PROCESADOR[p.tipo];
                    return (
                        <li key={p.id} className="flex items-center gap-2 rounded-md border border-white/10 bg-white/[0.02] p-2">
                            <IconoProcesador className="h-4 w-4 shrink-0 text-white/50" aria-hidden="true" />
                        <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-white/90 truncate">
                                {p.nombre} <span className="font-normal text-white/50">({NOMBRE_TIPO_PROCESADOR[p.tipo]})</span>
                            </p>
                            <p className="text-[10px] text-white/50 truncate">
                                {p.ramGb ? `${fmtGb(p.ramGb)} RAM` : "RAM desconocida"}
                                {p.ramLibreGb !== undefined ? ` · ${fmtGb(p.ramLibreGb)} libres` : ""}
                                {p.vramGb ? ` · ${fmtGb(p.vramGb)} VRAM` : ""}
                                {p.aceleradores.length > 0 && ` · ${p.aceleradores.join(", ")}`}
                            </p>
                        </div>
                        <span
                            className={cn(
                                "shrink-0 rounded-full border px-1.5 py-0.5 text-[9px] font-semibold",
                                p.disponible
                                    ? "border-[#39FF14]/45 bg-[#10B981]/15 text-emerald-100"
                                    : "border-[#DC143C]/45 bg-[#DC143C]/15 text-rose-100",
                            )}
                        >
                            {p.disponible ? "Disponible" : "No disponible"}
                        </span>
                    </li>
                );
            })}
            </ul>
        </section>
    );
}

function AlmacenesPrincipales({ almacenes }: { almacenes: MedioAlmacen[] }) {
    if (almacenes.length === 0) return null;

    return (
        <section aria-label="Almacenamientos principales" className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold text-white/60">
                <Server className="h-3 w-3" aria-hidden="true" />
                Almacenamientos
            </h3>
            <ul className="flex flex-col gap-1.5" role="list">
                {almacenes.slice(0, 5).map((a) => (
                    <li key={a.id} className="flex flex-col gap-1 rounded-md border border-white/10 bg-white/[0.02] p-2">
                        <div className="flex items-center gap-2 min-w-0">
                            <HardDrive className="h-4 w-4 shrink-0 text-white/50" aria-hidden="true" />
                            <div className="flex-1 min-w-0">
                                <p className="text-xs font-medium text-white/90 truncate">{a.etiqueta}</p>
                                <p className="text-[10px] text-white/50 truncate">
                                    {a.tipo} · {a.via} · {a.libreGb !== null ? `${fmtGb(a.libreGb)} libres` : "sin medir"}
                                </p>
                            </div>
                        </div>
                        {typeof a.libreGb === "number" && typeof a.totalGb === "number" && a.totalGb > 0 && (
                            <div className="h-1.5 rounded-full bg-white/10 overflow-hidden" role="img" aria-label={`Ocupación: ${Math.round((1 - a.libreGb / a.totalGb) * 100)}%`}>
                                <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{
                                        width: `${Math.max(0, Math.min(100, (1 - a.libreGb / a.totalGb) * 100))}%`,
                                        backgroundColor: colorLlenado(a),
                                    }}
                                />
                            </div>
                        )}
                    </li>
                ))}
                {almacenes.length > 5 && (
                    <p className="text-[10px] text-white/40 text-center py-1">
                        +{almacenes.length - 5} más
                    </p>
                )}
            </ul>
        </section>
    );
}

function ModelosInstalados({
    modelos,
}: {
    modelos: { id: string; nombre: string; capacidad: string; procesador: string }[];
}) {
    return (
        <section aria-label="Modelos instalados" className="space-y-2">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold text-white/60">
                <Brain className="h-3 w-3" aria-hidden="true" />
                Modelos instalados
            </h3>
            <ul className="flex flex-wrap gap-1.5" role="list">
                {modelos.map((m) => (
                    <li
                        key={m.id}
                        className="cursor-pointer rounded-md border border-white/10 bg-white/[0.02] px-2 py-1.5 transition-colors duration-200 hover:bg-white/[0.05]"
                        role="button"
                        tabIndex={0}
                        aria-label={`${m.nombre} en ${m.procesador}`}
                    >
                        <p className="text-xs font-medium text-white/90 truncate max-w-[200px]">{m.nombre}</p>
                        <p className="text-[10px] text-white/50">{m.capacidad} · {m.procesador}</p>
                    </li>
                ))}
            </ul>
        </section>
    );
}

function Alertas({ alertas }: { alertas: string[] }) {
    return (
        <section aria-label="Alertas de recursos" className="space-y-1.5" role="alert">
            <h3 className="flex items-center gap-1.5 text-[11px] font-semibold text-[#DC143C]">
                <span className="h-3 w-3" aria-hidden="true">⚠</span>
                Alertas
            </h3>
            <ul className="flex flex-col gap-1" role="list">
                {alertas.map((a, i) => (
                    <li key={i} className="text-xs text-[#DC143C]/80 bg-[#DC143C]/10 border border-[#DC143C]/20 rounded-md p-2">
                        {a}
                    </li>
                ))}
            </ul>
        </section>
    );
}