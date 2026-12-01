"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Film, Loader2, Sparkles, X } from "lucide-react";
import { calcularPorcentaje, estadoPresupuesto, formatearCreditos, obtenerColorProyecto } from "@/lib/mando/higgsfield-utils";

interface CuentaHiggsfield {
    plan: string;
    creditos_mes: number;
    creditos_usados_mes: number;
    porcentaje_mes: number;
    aviso_mes: boolean;
}

interface GastoProyecto {
    [proyecto: string]: number;
}

interface PresupuestoProyecto {
    [proyecto: string]: number;
}

interface PropuestaPendiente {
    id: string;
    proyecto: string;
    pieza: string;
    modelo: string;
    creditos_estimados: number;
    fotograma_blender: string | null;
    etapa_paquete: string | null;
    creado: string;
}

interface EtapaProyecto {
    [proyecto: string]: string;
}

interface ModeloSugerido {
    clave: string;
    modelo: string;
    costo: number;
    costo_por_segundo: number;
}

interface ModeloCatalogo {
    id: string;
    nombre: string;
    calidad: number;
    resoluciones: string[];
    soporta_audio: boolean;
    duracion_max_s: number;
    start_end_frame: boolean;
}

interface ProyectoHiggsfield {
    project_id: string;
    nombre: string;
    color: string;
    emoji: string;
    descripcion: string;
    carpetas: string[];
    estado: string;
}

interface DatosHiggsfield {
    cuenta: CuentaHiggsfield;
    gasto_por_proyecto: GastoProyecto;
    presupuesto_por_proyecto: PresupuestoProyecto;
    propuestas_pendientes: PropuestaPendiente[];
    etapas_por_proyecto: EtapaProyecto;
    modelos_sugeridos: ModeloSugerido[];
    catalogo_modelos: ModeloCatalogo[];
    proyectos: ProyectoHiggsfield[];
    actualizadoEn: string;
}

interface PanelHiggsfieldProps {
    onClose?: () => void;
    onChange?: () => void;
}

const CLASE_ESTADO: Record<"ok" | "aviso" | "agotado", string> = {
    ok: "bg-emerald-400",
    aviso: "bg-amber-400",
    agotado: "bg-red-400",
};

const TEXTO_ESTADO: Record<"ok" | "aviso" | "agotado", string> = {
    ok: "En verde",
    aviso: "Aviso: ≥ 80 %",
    agotado: "Agotado",
};

function BarraProgreso({
    usado,
    limite,
    etiqueta,
    mostrarPorcentaje = true,
}: {
    usado: number;
    limite: number;
    etiqueta: string;
    mostrarPorcentaje?: boolean;
}) {
    const pct = limite > 0 ? Math.min(100, (usado / limite) * 100) : 0;
    const estado = estadoPresupuesto(usado, limite);

    return (
        <div className="space-y-1">
            <div className="flex items-center justify-between text-[11px]">
                <span className="text-white/75">{etiqueta}</span>
                {mostrarPorcentaje && (
                    <span className="font-mono text-white/90">
                        {formatearCreditos(usado)} / {formatearCreditos(limite)} créditos
                    </span>
                )}
            </div>
            <div className="h-2 rounded-full bg-black/40 overflow-hidden">
                <div
                    className={`h-full transition-all duration-300 ${CLASE_ESTADO[estado]}`}
                    style={{ width: `${pct}%` }}
                    role="progressbar"
                    aria-valuenow={Math.round(pct)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${etiqueta}: ${Math.round(pct)}%`}
                />
            </div>
            <p className="text-[10px] text-white/50">{TEXTO_ESTADO[estado]}</p>
        </div>
    );
}

function TarjetaPropuesta({
    propuesta,
    onAprobar,
    onRechazar,
    ocupada,
}: {
    propuesta: PropuestaPendiente;
    onAprobar: (id: string) => void;
    onRechazar: (id: string) => void;
    ocupada: boolean;
}) {
    const [confirmando, setConfirmando] = useState(false);

    return (
        <article
            data-testid={`propuesta-${propuesta.id}`}
            className="rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3"
        >
            <header className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-sky-300">
                        {propuesta.id}
                    </span>
                    <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200">
                        <Film className="h-2.5 w-2.5 inline" aria-hidden />
                        Higgsfield
                    </span>
                </div>
                <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                    ~{formatearCreditos(propuesta.creditos_estimados)} créditos
                </span>
            </header>

            <div className="mt-2 grid gap-1.5 text-[11px]">
                <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">Proyecto:</span>
                    <span className="font-medium text-white">{propuesta.proyecto}</span>
                </div>
                <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">Pieza:</span>
                    <span className="font-mono text-sky-200">{propuesta.pieza}</span>
                </div>
                <div className="flex items-center gap-1.5">
                    <span className="text-slate-500">Modelo:</span>
                    <span className="font-mono text-emerald-200">{propuesta.modelo}</span>
                </div>
                {propuesta.etapa_paquete && (
                    <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Etapa del paquete:</span>
                        <span className="text-amber-200">{propuesta.etapa_paquete}</span>
                    </div>
                )}
                {propuesta.fotograma_blender && (
                    <div className="flex items-center gap-1.5">
                        <span className="text-slate-500">Fotograma Blender:</span>
                        <span className="font-mono text-slate-300 truncate max-w-[200px]">
                            {propuesta.fotograma_blender}
                        </span>
                    </div>
                )}
            </div>

            <footer className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                <button
                    type="button"
                    disabled={ocupada}
                    onClick={() => onAprobar(propuesta.id)}
                    data-testid={`aprobar-${propuesta.id}`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:opacity-50"
                >
                    <Check className="h-3 w-3" aria-hidden />
                    Aprobar
                </button>

                {confirmando ? (
                    <div className="inline-flex items-center gap-1.5">
                        <button
                            type="button"
                            disabled={ocupada}
                            onClick={() => onRechazar(propuesta.id)}
                            data-testid={`confirmar-rechazar-${propuesta.id}`}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/60 bg-rose-600/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:opacity-50"
                        >
                            <X className="h-3 w-3" aria-hidden />
                            Confirmar rechazo
                        </button>
                        <button
                            type="button"
                            onClick={() => setConfirmando(false)}
                            className="cursor-pointer rounded-lg border border-white/15 px-2 py-1 text-[10px] text-slate-300 hover:text-white"
                        >
                            Cancelar
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        disabled={ocupada}
                        onClick={() => setConfirmando(true)}
                        data-testid={`rechazar-${propuesta.id}`}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/25 disabled:opacity-50"
                    >
                        <X className="h-3 w-3" aria-hidden />
                        Rechazar
                    </button>
                )}

                <span className="ml-auto text-[10px] text-slate-500">
                    Creada: {new Date(propuesta.creado).toLocaleString()}
                </span>
            </footer>
        </article>
    );
}

function SeccionModelosSugeridos({ modelos }: { modelos: ModeloSugerido[] }) {
    if (modelos.length === 0) {
        return (
            <p className="text-xs text-slate-400">No hay modelos sugeridos esta semana.</p>
        );
    }

    return (
        <ul className="space-y-1.5">
            {modelos.map((m) => (
                <li
                    key={m.clave}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px]"
                >
                    <div className="flex items-center gap-2">
                        <span className="font-mono text-sky-200">{m.modelo}</span>
                        <span className="text-white/60">para</span>
                        <span className="font-medium text-amber-200">{m.clave}</span>
                    </div>
                    <div className="flex items-center gap-3 text-slate-300">
                        <span>{formatearCreditos(m.costo)} créditos</span>
                        <span>{formatearCreditos(m.costo_por_segundo)} créd/s</span>
                    </div>
                </li>
            ))}
        </ul>
    );
}

function SeccionProyectos({ proyectos, gastoPorProyecto, presupuestoPorProyecto, etapasPorProyecto }: {
    proyectos: ProyectoHiggsfield[];
    gastoPorProyecto: GastoProyecto;
    presupuestoPorProyecto: PresupuestoProyecto;
    etapasPorProyecto: EtapaProyecto;
}) {
    if (proyectos.length === 0) {
        return <p className="text-xs text-slate-400">No hay proyectos de Higgsfield.</p>;
    }

    return (
        <ul className="space-y-2">
            {proyectos.map((p) => {
                const gasto = gastoPorProyecto[p.nombre] || 0;
                const presupuesto = presupuestoPorProyecto[p.nombre] || 0;
                const etapa = etapasPorProyecto[p.nombre] || p.estado;

                return (
                    <li
                        key={p.project_id}
                        className={`rounded-lg border p-3 ${obtenerColorProyecto(p.color)} bg-white/[0.03]`}
                    >
                        <div className="flex items-center gap-2">
                            <span className="text-base">{p.emoji}</span>
                            <span className="font-semibold text-white">{p.nombre}</span>
                            <span className="ml-auto text-[10px] font-mono text-white/60">{p.project_id.slice(0, 8)}</span>
                        </div>
                        <p className="mt-1 text-[11px] text-white/70 line-clamp-2">{p.descripcion}</p>
                        <div className="mt-2 flex flex-wrap items-center gap-3 text-[10px]">
                            <span className="flex items-center gap-1 text-slate-300">
                                <span className="text-white/50">Etapa:</span>
                                <span className="font-medium text-amber-200">{etapa}</span>
                            </span>
                            {presupuesto > 0 && (
                                <BarraProgreso
                                    usado={gasto}
                                    limite={presupuesto}
                                    etiqueta="Presupuesto"
                                    mostrarPorcentaje
                                />
                            )}
                        </div>
                        <div className="mt-1 flex flex-wrap gap-1">
                            {p.carpetas.map((c) => (
                                <span
                                    key={c}
                                    className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-white/60"
                                >
                                    {c}
                                </span>
                            ))}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

export function PanelHiggsfield({ onClose, onChange }: PanelHiggsfieldProps) {
    const [datos, setDatos] = useState<DatosHiggsfield | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);
    const [accionOcupada, setAccionOcupada] = useState<string | null>(null);

    const cargar = useCallback(async () => {
        try {
            const respuesta = await fetch("/api/mando/higgsfield", { cache: "no-store" });
            if (!respuesta.ok) {
                setError(respuesta.status === 404 ? "El panel de Higgsfield solo existe en local." : `No se pudo leer (HTTP ${respuesta.status}).`);
                return;
            }
            const cuerpo = (await respuesta.json()) as DatosHiggsfield;
            setDatos(cuerpo);
            setError(null);
        } catch {
            setError("No se pudo leer el panel de Higgsfield.");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        void cargar();
        const intervalo = window.setInterval(() => void cargar(), 30_000);
        return () => window.clearInterval(intervalo);
    }, [cargar]);

    const ejecutarAccion = useCallback(async (id: string, accion: "aprobar" | "rechazar") => {
        setAccionOcupada(`${accion}:${id}`);
        try {
            const respuesta = await fetch("/api/mando/higgsfield", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id, accion }),
            });
            const resultado = await respuesta.json().catch(() => ({}));
            if (!respuesta.ok) {
                setError(resultado.error ?? `No se pudo ${accion} (HTTP ${respuesta.status}).`);
            } else {
                await cargar();
                onChange?.();
            }
        } catch {
            setError(`No se pudo ${accion} la propuesta.`);
        } finally {
            setAccionOcupada(null);
        }
    }, [cargar, onChange]);

    if (cargando) {
        return (
            <section
                data-testid="panel-higgsfield"
                aria-label="Panel de Higgsfield"
                className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
            >
                <div className="mc-centrado py-8">
                    <Loader2 className="h-6 w-6 animate-spin text-violet-300" aria-hidden />
                    <p className="mt-2 text-sm text-slate-300">Cargando panel de Higgsfield…</p>
                </div>
            </section>
        );
    }

    if (error && !datos) {
        return (
            <section
                data-testid="panel-higgsfield"
                aria-label="Panel de Higgsfield"
                className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
            >
                <p className="text-xs text-rose-200" role="alert">{error}</p>
            </section>
        );
    }

    const d = datos!;
    const ocupada = !!accionOcupada;

    return (
        <section
            data-testid="panel-higgsfield"
            aria-label="Panel de Higgsfield"
            className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
        >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="h-4 w-4 text-violet-300" aria-hidden />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-100">
                        Higgsfield
                    </h3>
                    <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-200">
                        {d.cuenta.plan} · {d.cuenta.creditos_mes} créditos/mes
                    </span>
                </div>
                {onClose && (
                    <button
                        type="button"
                        onClick={onClose}
                        className="cursor-pointer rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/30 hover:text-white"
                    >
                        Cerrar
                    </button>
                )}
            </header>

            {error && <p className="mt-2 text-xs text-rose-200" role="alert">{error}</p>}

            {/* Créditos del mes */}
            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Créditos del mes</h4>
                <BarraProgreso
                    usado={d.cuenta.creditos_usados_mes}
                    limite={d.cuenta.creditos_mes}
                    etiqueta="Mes actual"
                />
                {d.cuenta.aviso_mes && (
                    <p className="mt-1.5 flex items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        Presupuesto mensual al {d.cuenta.porcentaje_mes} %. Quedan {formatearCreditos(d.cuenta.creditos_mes - d.cuenta.creditos_usados_mes)} créditos.
                    </p>
                )}
            </div>

            {/* Gasto por proyecto */}
            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Gasto por proyecto</h4>
                {Object.keys(d.gasto_por_proyecto).length === 0 ? (
                    <p className="mt-1 text-xs text-slate-400">Sin gasto registrado este mes.</p>
                ) : (
                    <ul className="mt-2 space-y-1.5">
                        {Object.entries(d.gasto_por_proyecto).map(([proyecto, gasto]) => {
                            const presupuesto = d.presupuesto_por_proyecto[proyecto] || 0;
                            return (
                                <li key={proyecto} className="rounded-lg border border-white/10 bg-black/30 p-2.5">
                                    <div className="flex items-center justify-between text-[11px]">
                                        <span className="font-medium text-white">{proyecto}</span>
                                        <span className="font-mono text-amber-200">{formatearCreditos(gasto)} créditos</span>
                                    </div>
                                    {presupuesto > 0 && (
                                        <BarraProgreso
                                            key={`${proyecto}-barra`}
                                            usado={gasto}
                                            limite={presupuesto}
                                            etiqueta=""
                                            mostrarPorcentaje={false}
                                        />
                                    )}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </div>

            {/* Propuestas pendientes */}
            <div className="mt-4">
                <div className="flex items-center justify-between">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">
                        Propuestas pendientes de aprobación
                    </h4>
                    <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                        {d.propuestas_pendientes.length}
                    </span>
                </div>
                {d.propuestas_pendientes.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">No hay propuestas esperando aprobación.</p>
                ) : (
                    <div className="mt-2 grid gap-3 lg:grid-cols-2">
                        {d.propuestas_pendientes.map((p) => (
                            <TarjetaPropuesta
                                key={p.id}
                                propuesta={p}
                                onAprobar={ejecutarAccion}
                                onRechazar={ejecutarAccion}
                                ocupada={ocupada}
                            />
                        ))}
                    </div>
                )}
            </div>

            {/* Modelos sugeridos */}
            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">
                    Modelos sugeridos (catálogo vivo)
                </h4>
                <SeccionModelosSugeridos modelos={d.modelos_sugeridos} />
            </div>

            {/* Proyectos de Higgsfield */}
            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">
                    Proyectos en Higgsfield
                </h4>
                <SeccionProyectos
                    proyectos={d.proyectos}
                    gastoPorProyecto={d.gasto_por_proyecto}
                    presupuestoPorProyecto={d.presupuesto_por_proyecto}
                    etapasPorProyecto={d.etapas_por_proyecto}
                />
            </div>

            <p className="mt-3 text-[10px] text-slate-500">
                Actualizado: {new Date(d.actualizadoEn).toLocaleString()}
            </p>
        </section>
    );
}