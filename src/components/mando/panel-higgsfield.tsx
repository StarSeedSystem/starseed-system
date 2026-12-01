"use client";

/**
 * Panel de Higgsfield en el Mando (HGF1129J)
 * ─────────────────────────────────────────────────────────────────────────────
 * Sigue la estética de `panel-te-toca.tsx`: cristal del Mando, tarjetas oscuras y
 * botones Aprobar/Rechazar con confirmación. Lee `GET /api/mando/higgsfield` (solo
 * local) y aprueba o rechaza por `POST` la misma ruta, que delega en el puente de
 * siempre. La aprobación la pulsa Maggasukha en persona: el puente guarda su
 * nombre y la hora. Ningún agente firma ni ejecuta una generación desde aquí.
 */

import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Check, Film, Loader2, RefreshCw, Sparkles, X } from "lucide-react";

import {
    estadoPresupuesto,
    formatearCreditos,
    type ModeloSugerido,
    type PanelHiggsfieldDatos,
    type PropuestaHiggsfield,
    type ProyectoHiggsfield,
} from "@/lib/mando/acciones-alex";

export interface PanelHiggsfieldProps {
    alCerrar?: () => void;
    alCambiar?: () => void;
}

const CLASE_ESTADO: Record<"ok" | "aviso" | "agotado", string> = {
    ok: "bg-emerald-400",
    aviso: "bg-amber-400",
    agotado: "bg-rose-400",
};

const TEXTO_ESTADO: Record<"ok" | "aviso" | "agotado", string> = {
    ok: "en verde",
    aviso: "aviso: 80 % o más",
    agotado: "agotado",
};

function BarraCreditos({
    usado,
    limite,
    etiqueta,
    testid,
}: {
    usado: number;
    limite: number;
    etiqueta: string;
    testid?: string;
}) {
    const estado = estadoPresupuesto(usado, limite);
    const pct = limite > 0 ? Math.min(100, Math.round((usado / limite) * 1000) / 10) : 0;
    return (
        <div className="space-y-1" data-testid={testid}>
            <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300">{etiqueta}</span>
                <span className="font-mono text-slate-200">
                    {formatearCreditos(usado)} / {formatearCreditos(limite)} créditos
                </span>
            </div>
            <div
                className="h-2 overflow-hidden rounded-full bg-black/50"
                role="progressbar"
                aria-label={`${etiqueta}: ${pct} %`}
                aria-valuenow={Math.round(pct)}
                aria-valuemin={0}
                aria-valuemax={100}
            >
                <div className={`h-full ${CLASE_ESTADO[estado]}`} style={{ width: `${pct}%` }} />
            </div>
            <p className="text-[10px] text-slate-500">{TEXTO_ESTADO[estado]}</p>
        </div>
    );
}

function TarjetaPropuesta({
    propuesta,
    ocupada,
    alAprobar,
    alRechazar,
}: {
    propuesta: PropuestaHiggsfield;
    ocupada: boolean;
    alAprobar: (id: string) => void;
    alRechazar: (id: string) => void;
}) {
    const [confirmando, setConfirmando] = useState(false);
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
                    {propuesta.veces > 1 ? (
                        <span className="rounded-full border border-white/15 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                            {propuesta.veces} veces
                        </span>
                    ) : null}
                </div>
                <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                    ~{formatearCreditos(propuesta.creditos_estimados)} créditos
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
                {propuesta.etapa_paquete ? (
                    <div>
                        <dt className="inline text-slate-500">Etapa: </dt>
                        <dd className="inline text-amber-200">{propuesta.etapa_paquete}</dd>
                    </div>
                ) : null}
                {propuesta.fotograma_blender ? (
                    <div>
                        <dt className="inline text-slate-500">Fotograma Blender: </dt>
                        <dd className="inline font-mono text-slate-200">{propuesta.fotograma_blender}</dd>
                    </div>
                ) : null}
            </dl>

            <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                <button
                    type="button"
                    disabled={ocupada}
                    onClick={() => alAprobar(propuesta.id)}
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
                            onClick={() => alRechazar(propuesta.id)}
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
            </div>
        </li>
    );
}

function SeccionProyectos({
    proyectos,
    gasto,
    presupuesto,
    etapas,
}: {
    proyectos: ProyectoHiggsfield[];
    gasto: Record<string, number>;
    presupuesto: Record<string, number>;
    etapas: Record<string, string>;
}) {
    if (proyectos.length === 0) {
        return <p className="mt-1 text-xs text-slate-400">No hay proyectos de Higgsfield todavía.</p>;
    }
    return (
        <ul className="mt-2 grid gap-2 lg:grid-cols-2">
            {proyectos.map((p) => {
                const usado = gasto[p.nombre] ?? 0;
                const limite = presupuesto[p.nombre] ?? 0;
                const etapa = etapas[p.nombre] ?? p.estado;
                return (
                    <li key={p.clave} className="rounded-lg border border-white/10 bg-black/30 p-2.5">
                        <div className="flex items-center gap-2">
                            {p.emoji ? <span aria-hidden>{p.emoji}</span> : null}
                            <span className="font-semibold text-white">{p.nombre}</span>
                            <span className="ml-auto text-[10px] text-slate-400">{etapa}</span>
                        </div>
                        {p.carpetas.length > 0 ? (
                            <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">{p.carpetas.join(" · ")}</p>
                        ) : null}
                        <div className="mt-2">
                            {limite > 0 ? (
                                <BarraCreditos usado={usado} limite={limite} etiqueta="Presupuesto del proyecto" />
                            ) : (
                                <p className="text-[11px] text-slate-300">
                                    Gasto del mes: <span className="font-mono text-amber-200">{formatearCreditos(usado)} créditos</span>
                                </p>
                            )}
                        </div>
                    </li>
                );
            })}
        </ul>
    );
}

function SeccionModelos({ modelos }: { modelos: ModeloSugerido[] }) {
    if (modelos.length === 0) {
        return <p className="mt-1 text-xs text-slate-400">El catálogo aún no ha calculado sugerencias.</p>;
    }
    return (
        <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
            {modelos.map((m) => (
                <li
                    key={m.clave}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px]"
                >
                    <span className="font-mono text-sky-200">{m.modelo}</span>
                    <span className="text-slate-400">para {m.clave}</span>
                    <span className="ml-auto text-slate-300">
                        {formatearCreditos(m.costo)} créditos · {formatearCreditos(m.costo_por_segundo)}/s
                    </span>
                </li>
            ))}
        </ul>
    );
}

export function PanelHiggsfield({ alCerrar, alCambiar }: PanelHiggsfieldProps) {
    const [datos, setDatos] = useState<PanelHiggsfieldDatos | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);
    const [ocupada, setOcupada] = useState<string | null>(null);
    const [resultado, setResultado] = useState<{ hecha: boolean; detalle: string } | null>(null);

    const cargar = useCallback(async () => {
        try {
            const respuesta = await fetch("/api/mando/higgsfield", { cache: "no-store" });
            if (!respuesta.ok) {
                setError(
                    respuesta.status === 404
                        ? "El panel de Higgsfield solo existe en local."
                        : `No se pudo leer Higgsfield (HTTP ${respuesta.status}).`,
                );
                return;
            }
            setDatos((await respuesta.json()) as PanelHiggsfieldDatos);
            setError(null);
        } catch {
            setError("No se pudo leer el panel de Higgsfield.");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        void cargar();
        const intervalo = window.setInterval(() => {
            if (document.visibilityState === "visible") void cargar();
        }, 30_000);
        return () => window.clearInterval(intervalo);
    }, [cargar]);

    const ejecutarAccion = useCallback(
        async (id: string, accion: "aprobar" | "rechazar") => {
            setOcupada(`${accion}:${id}`);
            setResultado(null);
            try {
                const respuesta = await fetch("/api/mando/higgsfield", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ accion, id }),
                });
                const cuerpo = (await respuesta.json().catch(() => ({}))) as {
                    ok?: boolean;
                    error?: string;
                    por?: string;
                    cuando?: string;
                };
                if (!respuesta.ok || cuerpo.ok === false) {
                    setResultado({
                        hecha: false,
                        detalle: cuerpo.error ?? `No se pudo ${accion} (HTTP ${respuesta.status}).`,
                    });
                    return;
                }
                const quien = cuerpo.por ? ` por ${cuerpo.por}` : "";
                const fecha = cuerpo.cuando ? new Date(cuerpo.cuando) : null;
                const hora = fecha && !Number.isNaN(fecha.getTime())
                    ? ` a las ${fecha.toLocaleTimeString("es-ES", { hour: "2-digit", minute: "2-digit" })}`
                    : "";
                setResultado({
                    hecha: true,
                    detalle: accion === "aprobar"
                        ? `Propuesta aprobada${quien}${hora}.`
                        : `Propuesta rechazada${quien}${hora}.`,
                });
                await cargar();
                alCambiar?.();
            } catch {
                setResultado({ hecha: false, detalle: "Sin respuesta de la API al registrar la decisión." });
            } finally {
                setOcupada(null);
            }
        },
        [alCambiar, cargar],
    );

    if (cargando) {
        return (
            <section
                role="region"
                aria-label="Panel de Higgsfield"
                data-testid="panel-higgsfield"
                className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
            >
                <p className="mc-centrado flex items-center justify-center gap-2 py-6 text-xs text-slate-300">
                    <Loader2 className="h-4 w-4 animate-spin text-violet-300" aria-hidden />
                    Cargando panel de Higgsfield…
                </p>
            </section>
        );
    }

    return (
        <section
            role="region"
            aria-label="Panel de Higgsfield"
            data-testid="panel-higgsfield"
            className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
        >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <Sparkles className="h-4 w-4 text-violet-300" aria-hidden />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-100">Higgsfield</h3>
                    <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-200">
                        {datos ? `${datos.plan} · ${formatearCreditos(datos.creditos_mes)} créditos/mes` : "cuenta de producción"}
                    </span>
                </div>
                <div className="flex items-center gap-1.5">
                    <button
                        type="button"
                        onClick={() => void cargar()}
                        aria-label="Releer Higgsfield"
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/30 hover:text-white"
                    >
                        <RefreshCw className="h-3 w-3" aria-hidden />
                        Releer
                    </button>
                    {alCerrar ? (
                        <button
                            type="button"
                            onClick={alCerrar}
                            className="cursor-pointer rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/30 hover:text-white"
                        >
                            Cerrar
                        </button>
                    ) : null}
                </div>
            </header>

            {error ? (
                <p role="alert" className="mt-2 rounded-md border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                    {error}
                </p>
            ) : null}

            {datos ? (
                <>
                    <div className="mt-3 grid gap-3 lg:grid-cols-2">
                        <div>
                            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Créditos del mes</h4>
                            <div className="mt-1.5">
                                <BarraCreditos
                                    usado={datos.creditos_usados_mes}
                                    limite={datos.creditos_mes}
                                    etiqueta="Mes actual"
                                    testid="barra-mes"
                                />
                            </div>
                            {datos.aviso_mes ? (
                                <p className="mt-1.5 flex items-center gap-1.5 rounded-md border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-200">
                                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden />
                                    Presupuesto mensual al {datos.porcentaje_mes} %. Quedan{" "}
                                    {formatearCreditos(datos.creditos_mes - datos.creditos_usados_mes)} créditos.
                                </p>
                            ) : null}
                        </div>
                        <div>
                            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Saldo de la cuenta</h4>
                            <p className="mt-1.5 text-sm font-semibold text-cyan-100">
                                {datos.saldo === null ? "sin lectura de saldo" : `${formatearCreditos(datos.saldo)} créditos`}
                            </p>
                            <p className="mt-1 text-[10px] text-slate-500">Cuenta de producción @maggasukha. Nunca se enseña ningún correo.</p>
                        </div>
                    </div>

                    <div className="mt-4">
                        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Gasto del mes por proyecto</h4>
                        {Object.keys(datos.gasto_por_proyecto).length === 0 ? (
                            <p className="mt-1 text-xs text-slate-400">Sin gasto registrado este mes.</p>
                        ) : (
                            <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
                                {Object.entries(datos.gasto_por_proyecto).map(([proyecto, gasto]) => {
                                    const limite = datos.presupuesto_por_proyecto[proyecto] ?? 0;
                                    return (
                                        <li key={proyecto} className="rounded-lg border border-white/10 bg-black/30 p-2.5">
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span className="font-medium text-white">{proyecto}</span>
                                                <span className="font-mono text-amber-200">{formatearCreditos(gasto)} créditos</span>
                                            </div>
                                            {limite > 0 ? (
                                                <div className="mt-1.5">
                                                    <BarraCreditos usado={gasto} limite={limite} etiqueta="Presupuesto" />
                                                </div>
                                            ) : null}
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </div>

                    <div className="mt-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                            <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">
                                Propuestas pendientes de aprobación
                            </h4>
                            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-slate-300">
                                {datos.propuestas_pendientes.length}
                            </span>
                        </div>
                        <p className="mt-1 text-[10px] text-slate-500">
                            Solo Maggasukha aprueba o rechaza; el puente guarda su nombre y la hora. Ningún agente pulsa.
                        </p>
                        {datos.propuestas_pendientes.length === 0 ? (
                            <p className="mt-2 text-xs text-slate-400">No hay propuestas esperando aprobación.</p>
                        ) : (
                            <ul className="mt-2 grid gap-3 lg:grid-cols-2">
                                {datos.propuestas_pendientes.map((propuesta) => (
                                    <TarjetaPropuesta
                                        key={propuesta.id}
                                        propuesta={propuesta}
                                        ocupada={ocupada !== null}
                                        alAprobar={(id) => void ejecutarAccion(id, "aprobar")}
                                        alRechazar={(id) => void ejecutarAccion(id, "rechazar")}
                                    />
                                ))}
                            </ul>
                        )}
                        {resultado ? (
                            <p
                                role="status"
                                className={`mt-2 rounded-md border px-2 py-1 text-[10px] ${
                                    resultado.hecha
                                        ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                                        : "border-amber-400/35 bg-amber-500/10 text-amber-200"
                                }`}
                            >
                                {resultado.hecha ? "✓ " : "· "}
                                {resultado.detalle}
                            </p>
                        ) : null}
                    </div>

                    <div className="mt-4">
                        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Etapa del paquete por proyecto</h4>
                        {Object.keys(datos.etapas_por_proyecto).length === 0 ? (
                            <p className="mt-1 text-xs text-slate-400">Todavía no hay paquete de producción creado.</p>
                        ) : (
                            <ul className="mt-2 grid gap-1.5 lg:grid-cols-2">
                                {Object.entries(datos.etapas_por_proyecto).map(([proyecto, etapa]) => (
                                    <li
                                        key={proyecto}
                                        className="flex items-center justify-between rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-[11px]"
                                    >
                                        <span className="font-medium text-white">{proyecto}</span>
                                        <span className="text-amber-200">{etapa}</span>
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className="mt-4">
                        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Modelos sugeridos (catálogo vivo)</h4>
                        <SeccionModelos modelos={datos.modelos_sugeridos} />
                    </div>

                    <div className="mt-4">
                        <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/50">Proyectos en Higgsfield</h4>
                        <SeccionProyectos
                            proyectos={datos.proyectos}
                            gasto={datos.gasto_por_proyecto}
                            presupuesto={datos.presupuesto_por_proyecto}
                            etapas={datos.etapas_por_proyecto}
                        />
                    </div>

                    <p className="mt-3 text-[10px] text-slate-500">
                        Actualizado: {new Date(datos.actualizadoEn).toLocaleString("es-MX")}
                    </p>
                </>
            ) : null}
        </section>
    );
}
