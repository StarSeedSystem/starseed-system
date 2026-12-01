"use client";

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Film, Loader2, Sparkles, X } from "lucide-react";

import {
    calcularPorcentaje,
    estadoPresupuesto,
    formatearCreditos,
    panelHiggsfieldDesdeRespuesta,
    type PanelHiggsfieldVista,
    type PropuestaHiggsfieldVista,
} from "@/lib/mando/acciones-alex";

export interface PanelHiggsfieldProps {
    alCerrar?: () => void;
    alCambiar?: () => void;
}

const COLOR_BARRA: Record<"ok" | "aviso" | "agotado", string> = {
    ok: "bg-emerald-400",
    aviso: "bg-amber-400",
    agotado: "bg-rose-400",
};

function BarraCreditos({ usado, limite, etiqueta }: { usado: number; limite: number; etiqueta: string }) {
    const porcentaje = calcularPorcentaje(usado, limite);
    const estado = estadoPresupuesto(usado, limite);
    return (
        <div className="space-y-1">
            <div className="flex flex-wrap items-center justify-end gap-2 text-[11px]">
                <span className="font-mono text-slate-100">
                    {formatearCreditos(usado)} / {formatearCreditos(limite)} créditos
                </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-black/40">
                <div
                    role="progressbar"
                    aria-valuenow={Math.round(porcentaje)}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${etiqueta}: ${porcentaje}%`}
                    className={`h-full transition-all duration-300 ${COLOR_BARRA[estado]}`}
                    style={{ width: `${Math.min(100, Math.max(0, porcentaje))}%` }}
                />
            </div>
        </div>
    );
}

function TarjetaPropuesta({
    propuesta,
    ocupada,
    confirmando,
    onAprobar,
    onRechazar,
    onConfirmar,
    onCancelar,
}: {
    propuesta: PropuestaHiggsfieldVista;
    ocupada: string | null;
    confirmando: boolean;
    onAprobar: (id: string) => void;
    onRechazar: (id: string) => void;
    onConfirmar: (id: string) => void;
    onCancelar: () => void;
}) {
    return (
        <li
            data-testid={`propuesta-${propuesta.id}`}
            className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3"
        >
            <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold text-sky-300">{propuesta.id}</span>
                    <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200">
                        <Film className="h-2.5 w-2.5" aria-hidden />
                        Higgsfield
                    </span>
                </div>
                <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                    {formatearCreditos(propuesta.creditos)} créditos
                </span>
            </div>

            <dl className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[10px] text-slate-300">
                <div>
                    <dt className="inline text-slate-500">Proyecto: </dt>
                    <dd className="inline font-medium text-slate-100">{propuesta.proyecto}</dd>
                </div>
                <div>
                    <dt className="inline text-slate-500">Pieza: </dt>
                    <dd className="inline font-mono text-sky-200">{propuesta.pieza}</dd>
                </div>
                <div>
                    <dt className="inline text-slate-500">Modelo: </dt>
                    <dd className="inline font-mono text-emerald-200">{propuesta.modelo}</dd>
                </div>
                {propuesta.etapa ? (
                    <div>
                        <dt className="inline text-slate-500">Etapa: </dt>
                        <dd className="inline text-amber-200">{propuesta.etapa}</dd>
                    </div>
                ) : null}
                {propuesta.fotograma ? (
                    <div>
                        <dt className="inline text-slate-500">Fotograma de Blender: </dt>
                        <dd className="inline font-mono text-slate-200">{propuesta.fotograma}</dd>
                    </div>
                ) : null}
            </dl>

            {propuesta.motivo ? (
                <p className="text-[11px] leading-relaxed text-amber-100/85">{propuesta.motivo}</p>
            ) : null}

            <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                <button
                    type="button"
                    disabled={ocupada !== null}
                    onClick={() => onAprobar(propuesta.id)}
                    data-testid={`aprobar-${propuesta.id}`}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                >
                    {ocupada === `aprobar:${propuesta.id}` ? (
                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                    ) : (
                        <Check className="h-3 w-3" aria-hidden />
                    )}
                    Aprobar
                </button>

                {confirmando ? (
                    <div className="inline-flex items-center gap-1.5">
                        <button
                            type="button"
                            disabled={ocupada !== null}
                            onClick={() => onConfirmar(propuesta.id)}
                            data-testid={`confirmar-rechazar-${propuesta.id}`}
                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/60 bg-rose-600/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                            {ocupada === `rechazar:${propuesta.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                            ) : (
                                <X className="h-3 w-3" aria-hidden />
                            )}
                            Confirmar rechazo
                        </button>
                        <button
                            type="button"
                            onClick={onCancelar}
                            className="cursor-pointer rounded-lg border border-white/15 px-2 py-1 text-[10px] text-slate-300 hover:text-white"
                        >
                            Cancelar
                        </button>
                    </div>
                ) : (
                    <button
                        type="button"
                        disabled={ocupada !== null}
                        onClick={() => onRechazar(propuesta.id)}
                        data-testid={`rechazar-${propuesta.id}`}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        <X className="h-3 w-3" aria-hidden />
                        Rechazar
                    </button>
                )}
            </div>

            {propuesta.fecha ? (
                <p className="text-[10px] text-slate-500">Propuesta: {propuesta.fecha}</p>
            ) : null}
        </li>
    );
}

export function PanelHiggsfield({ alCerrar, alCambiar }: PanelHiggsfieldProps) {
    const [datos, setDatos] = useState<PanelHiggsfieldVista | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [ocupada, setOcupada] = useState<string | null>(null);
    const [confirmando, setConfirmando] = useState<string | null>(null);

    const cargar = useCallback(async () => {
        try {
            const respuesta = await fetch("/api/mando/acciones", { cache: "no-store" });
            if (!respuesta.ok) {
                setError(
                    respuesta.status === 404
                        ? "El panel de Higgsfield solo existe en local."
                        : `No se pudo leer Higgsfield (HTTP ${respuesta.status}).`,
                );
                return;
            }
            const cuerpo = (await respuesta.json()) as unknown;
            setDatos(panelHiggsfieldDesdeRespuesta(cuerpo));
            setError(null);
        } catch {
            setError("No se pudo leer el panel de Higgsfield.");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        void cargar();
        let intervalo: number | null = null;
        const empezar = () => {
            if (intervalo === null) intervalo = window.setInterval(() => void cargar(), 30_000);
        };
        const parar = () => {
            if (intervalo !== null) window.clearInterval(intervalo);
            intervalo = null;
        };
        const alCambiarVisibilidad = () => (document.visibilityState === "visible" ? empezar() : parar());
        if (document.visibilityState === "visible") empezar();
        document.addEventListener("visibilitychange", alCambiarVisibilidad);
        return () => {
            parar();
            document.removeEventListener("visibilitychange", alCambiarVisibilidad);
        };
    }, [cargar]);

    const ejecutar = useCallback(
        async (id: string, accion: "aprobar" | "rechazar") => {
            setOcupada(`${accion}:${id}`);
            try {
                const respuesta = await fetch("/api/mando/acciones", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id, accion }),
                });
                const salida = (await respuesta.json().catch(() => ({}))) as { error?: string };
                if (!respuesta.ok) {
                    setError(salida.error ?? `No se pudo ${accion} la propuesta.`);
                    return;
                }
                setConfirmando(null);
                await cargar();
                alCambiar?.();
            } catch {
                setError(`No se pudo ${accion} la propuesta.`);
            } finally {
                setOcupada(null);
            }
        },
        [alCambiar, cargar],
    );

    if (cargando) {
        return (
            <section
                data-testid="panel-higgsfield"
                aria-label="Panel de Higgsfield"
                className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
            >
                <p className="mc-centrado flex items-center justify-center gap-2 py-6 text-xs text-slate-300">
                    <Loader2 className="h-4 w-4 animate-spin text-violet-300" aria-hidden />
                    Leyendo Higgsfield…
                </p>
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
                <p className="text-xs text-rose-200" role="alert">
                    {error}
                </p>
            </section>
        );
    }

    const vista = datos ?? panelHiggsfieldDesdeRespuesta({});
    const pendientes = vista.propuestas.length;

    return (
        <section
            data-testid="panel-higgsfield"
            aria-label="Panel de Higgsfield"
            className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
        >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="h-4 w-4 text-violet-300" aria-hidden />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-100">Higgsfield</h3>
                    <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-200">
                        {vista.cuenta.plan} · {formatearCreditos(vista.cuenta.creditosMes)} créditos/mes
                    </span>
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                        {pendientes} pendiente{pendientes === 1 ? "" : "s"}
                    </span>
                </div>
                {alCerrar ? (
                    <button
                        type="button"
                        onClick={alCerrar}
                        className="cursor-pointer rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/30 hover:text-white"
                    >
                        Cerrar
                    </button>
                ) : null}
            </header>

            {error ? (
                <p className="mt-2 text-xs text-rose-200" role="alert">
                    {error}
                </p>
            ) : null}

            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Créditos del mes</h4>
                <div className="mt-2">
                    <BarraCreditos usado={vista.cuenta.gastoMes} limite={vista.cuenta.creditosMes} etiqueta="Créditos del mes" />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400">
                    {vista.cuenta.saldo !== null
                        ? `Saldo disponible: ${formatearCreditos(vista.cuenta.saldo)} créditos · `
                        : ""}
                    Plan {vista.cuenta.plan}
                </p>
                {vista.cuenta.aviso ? (
                    <p className="mt-1.5 flex items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                        Presupuesto mensual al {vista.cuenta.porcentajeMes} %. Quedan{" "}
                        {formatearCreditos(Math.max(0, vista.cuenta.creditosMes - vista.cuenta.gastoMes))} créditos.
                    </p>
                ) : null}
            </div>

            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Gasto por proyecto</h4>
                {vista.gastos.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-400">Sin gasto registrado este mes.</p>
                ) : (
                    <ul className="mt-2 space-y-1.5">
                        {vista.gastos.map((g) => (
                            <li key={g.proyecto} className="rounded-lg border border-white/10 bg-black/30 p-2.5">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                    <span className="font-medium text-white">{g.proyecto}</span>
                                    <span className="font-mono text-amber-200">{formatearCreditos(g.gasto)} créditos</span>
                                </div>
                                {g.presupuesto !== null && g.presupuesto > 0 ? (
                                    <div className="mt-1.5">
                                        <BarraCreditos
                                            usado={g.gasto}
                                            limite={g.presupuesto}
                                            etiqueta={`Presupuesto de ${g.proyecto}`}
                                        />
                                    </div>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="mt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">
                        Propuestas pendientes de aprobación
                    </h4>
                    <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                        {pendientes}
                    </span>
                </div>
                <p className="mt-1 text-[10px] text-slate-500">
                    La aprobación la firma Maggasukha en persona: queda su nombre y la hora. Ningún agente pulsa estos botones.
                </p>
                {vista.propuestas.length === 0 ? (
                    <p className="mt-2 text-xs text-slate-400">No hay propuestas esperando aprobación.</p>
                ) : (
                    <ul className="mt-2 grid gap-3 lg:grid-cols-2">
                        {vista.propuestas.map((propuesta) => (
                            <TarjetaPropuesta
                                key={propuesta.id}
                                propuesta={propuesta}
                                ocupada={ocupada}
                                confirmando={confirmando === propuesta.id}
                                onAprobar={(id) => void ejecutar(id, "aprobar")}
                                onRechazar={(id) => setConfirmando(id)}
                                onConfirmar={(id) => void ejecutar(id, "rechazar")}
                                onCancelar={() => setConfirmando(null)}
                            />
                        ))}
                    </ul>
                )}
            </div>

            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">
                    Etapa del paquete por proyecto
                </h4>
                {vista.etapas.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-400">Todavía no hay paquetes de producción.</p>
                ) : (
                    <ul className="mt-2 space-y-1.5">
                        {vista.etapas.map((etapa) => (
                            <li
                                key={etapa.proyecto}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px]"
                            >
                                <span className="font-medium text-white">{etapa.proyecto}</span>
                                <span className="text-slate-300">
                                    {etapa.numero ? `Etapa ${etapa.numero}` : "Estado"} ·{" "}
                                    <span className="text-amber-200">{etapa.nombre || etapa.estado || "sin etapa"}</span>
                                </span>
                                <span className="text-[10px] text-slate-500">
                                    {etapa.aprobadas} aprobada{etapa.aprobadas === 1 ? "" : "s"}
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <div className="mt-4">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Modelos sugeridos</h4>
                {vista.modelos.length === 0 ? (
                    <p className="mt-1 text-xs text-slate-400">El catálogo todavía no trae sugerencias.</p>
                ) : (
                    <ul className="mt-2 space-y-1.5">
                        {vista.modelos.map((modelo) => (
                            <li
                                key={modelo.clave}
                                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px]"
                            >
                                <span className="text-slate-300">{modelo.clave}</span>
                                <span className="font-mono text-sky-200">{modelo.modelo}</span>
                                <span className="flex items-center gap-2 text-slate-400">
                                    <span>{formatearCreditos(modelo.costo)} créditos</span>
                                    <span className="text-slate-500">
                                        {formatearCreditos(modelo.costoPorSegundo)} créd/s
                                    </span>
                                </span>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <p className="mt-3 text-[10px] text-slate-500">
                {vista.actualizado ? `Actualizado: ${vista.actualizado}` : "Sin fecha de actualización."}
            </p>
        </section>
    );
}
