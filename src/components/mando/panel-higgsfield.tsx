"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    Check,
    ChevronDown,
    ChevronRight,
    CircleDollarSign,
    Film,
    Loader2,
    RefreshCw,
    Sparkles,
    X,
} from "lucide-react";

import {
    construirVistaHiggsfield,
    cuerpoDecisionHiggsfield,
    formatearCreditos,
    type AccionAlex,
    type DatosHiggsfield,
    type DecisionHiggsfield,
    type PropuestaHiggsfield,
} from "@/lib/mando/acciones-alex";

export interface PanelHiggsfieldProps {
    /** Acciones del puente ya cargadas; si faltan, el panel las pide a `/api/mando/acciones`. */
    acciones?: AccionAlex[];
    /** Cuenta, gastos, paquetes y catálogo; si faltan, se leen del bloque `higgsfield` del puente. */
    datos?: DatosHiggsfield;
    /** Reloj inyectable para las pruebas; en producción se usa la hora real. */
    ahora?: Date;
    alCerrar?: () => void;
    alCambiar?: () => void;
}

interface ResultadoDecision {
    ok: boolean;
    texto: string;
}

function esObjeto(v: unknown): v is Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Panel de Higgsfield de Genesis (HGF1129J).
 * Lee las propuestas por la misma ruta del puente que usa «Te toca a ti»
 * (`/api/mando/acciones`) y firma Aprobar/Rechazar por ella: el puente registra
 * el nombre de Maggasukha y la hora. Ningún agente pulsa estos botones.
 */
export function PanelHiggsfield({ acciones, datos, ahora, alCerrar, alCambiar }: PanelHiggsfieldProps) {
    const [accionesRemotas, setAccionesRemotas] = useState<AccionAlex[] | null>(null);
    const [datosRemotos, setDatosRemotos] = useState<DatosHiggsfield | null>(null);
    const [cargando, setCargando] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [ocupado, setOcupado] = useState<string | null>(null);
    const [confirmando, setConfirmando] = useState<string | null>(null);
    const [promptsAbiertos, setPromptsAbiertos] = useState<Record<string, boolean>>({});
    const [resultados, setResultados] = useState<Record<string, ResultadoDecision>>({});

    const cargar = useCallback(async () => {
        setCargando(true);
        try {
            const respuesta = await fetch("/api/mando/acciones", { cache: "no-store" });
            if (!respuesta.ok) {
                setError(
                    respuesta.status === 404
                        ? "El puente de Higgsfield solo existe en local."
                        : `No se pudo leer el puente (HTTP ${respuesta.status}).`,
                );
                return;
            }
            const cuerpo = (await respuesta.json()) as unknown;
            const objeto = esObjeto(cuerpo) ? cuerpo : {};
            const lista = Array.isArray(objeto.acciones) ? (objeto.acciones as AccionAlex[]) : [];
            setAccionesRemotas(lista);
            const bloque = esObjeto(objeto.higgsfield)
                ? objeto.higgsfield
                : esObjeto(objeto.produccion_higgsfield)
                  ? objeto.produccion_higgsfield
                  : null;
            if (bloque) setDatosRemotos(bloque as DatosHiggsfield);
            setError(null);
        } catch {
            setError("No se pudo leer el puente de Higgsfield.");
        } finally {
            setCargando(false);
        }
    }, []);

    useEffect(() => {
        if (acciones !== undefined) return;
        void cargar();
        const intervalo = window.setInterval(() => {
            if (document.visibilityState === "visible") void cargar();
        }, 60_000);
        const alVolver = () => {
            if (document.visibilityState === "visible") void cargar();
        };
        document.addEventListener("visibilitychange", alVolver);
        return () => {
            window.clearInterval(intervalo);
            document.removeEventListener("visibilitychange", alVolver);
        };
    }, [acciones, cargar]);

    const accionesEfectivas = acciones ?? accionesRemotas ?? [];
    const datosEfectivos = datos ?? datosRemotos ?? undefined;
    const vista = useMemo(
        () => construirVistaHiggsfield(datosEfectivos, accionesEfectivas, ahora),
        [datosEfectivos, accionesEfectivas, ahora],
    );

    const decidir = async (propuesta: PropuestaHiggsfield, decision: DecisionHiggsfield) => {
        const clave = `${decision}:${propuesta.accionId}`;
        setOcupado(clave);
        try {
            const respuesta = await fetch("/api/mando/acciones", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(cuerpoDecisionHiggsfield(propuesta.accionId, decision)),
            });
            const cuerpo = (await respuesta.json().catch(() => ({}))) as {
                ok?: boolean;
                error?: string;
                por?: string;
                cuando?: string;
            };
            const ok = respuesta.ok && cuerpo.ok !== false;
            setResultados((prev) => ({
                ...prev,
                [propuesta.accionId]: {
                    ok,
                    texto: ok
                        ? `${decision === "aprobar" ? "Aprobada" : "Rechazada"} por ${
                              cuerpo.por || "Maggasukha"
                          } · ${cuerpo.cuando || new Date().toISOString()}`
                        : cuerpo.error || "No se pudo registrar la decisión.",
                },
            }));
            setConfirmando(null);
            if (ok) {
                if (acciones === undefined) await cargar();
                alCambiar?.();
            }
        } catch {
            setResultados((prev) => ({
                ...prev,
                [propuesta.accionId]: {
                    ok: false,
                    texto: "Sin respuesta del puente al registrar la decisión.",
                },
            }));
        } finally {
            setOcupado(null);
        }
    };

    const resumen = vista.resumen;
    const sinCuenta = resumen.limite <= 0;
    const tonoBarra =
        resumen.estado === "agotado"
            ? "bg-rose-400"
            : resumen.estado === "aviso"
              ? "bg-amber-400"
              : "bg-emerald-400";

    return (
        <section
            role="region"
            aria-label="Panel de Higgsfield"
            data-testid="panel-higgsfield"
            className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
        >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <Film className="h-4 w-4 text-violet-300" aria-hidden />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-100">
                        Higgsfield
                    </h3>
                    <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-200">
                        cuenta de producción @maggasukha
                    </span>
                    <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                        {vista.propuestas.length} propuesta{vista.propuestas.length === 1 ? "" : "s"}
                    </span>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={() => void cargar()}
                        disabled={cargando}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-slate-300 hover:border-white/30 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        <RefreshCw className={`h-3 w-3 ${cargando ? "animate-spin" : ""}`} aria-hidden />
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
                <p role="alert" className="mt-2 rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-200">
                    {error}
                </p>
            ) : null}

            <p className="mt-2 text-[10px] leading-relaxed text-slate-500">
                Solo Maggasukha firma: al aprobar o rechazar queda su nombre y la hora. Ningún agente pulsa
                estos botones ni gasta créditos sin esta firma.
            </p>

            <section className="mt-3 rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/60">
                        <CircleDollarSign className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
                        Créditos del mes
                    </h4>
                    <span className="font-mono text-[11px] text-slate-300">
                        {sinCuenta
                            ? "sin lectura de la cuenta"
                            : `${formatearCreditos(resumen.usado)} / ${formatearCreditos(resumen.limite)} créditos`}
                    </span>
                </div>
                {sinCuenta ? (
                    <p className="mt-2 text-[11px] text-slate-400">
                        No hay lectura de `cuenta.json`: el panel no inventa saldo. Las propuestas siguen abajo.
                    </p>
                ) : (
                    <>
                        <div
                            role="progressbar"
                            aria-label={`Mes actual: ${formatearCreditos(resumen.usado)} de ${formatearCreditos(
                                resumen.limite,
                            )} créditos`}
                            aria-valuenow={resumen.porcentaje}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            className="mt-2 h-2 w-full overflow-hidden rounded-full border border-white/10 bg-black/40"
                        >
                            <div
                                className={`h-full rounded-full ${tonoBarra}`}
                                style={{ width: `${Math.min(100, Math.max(0, resumen.porcentaje))}%` }}
                            />
                        </div>
                        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                            <span className="text-slate-400">Plan {resumen.plan}</span>
                            <span className={resumen.estado === "ok" ? "text-emerald-300" : "text-amber-300"}>
                                {resumen.porcentaje} % · quedan {formatearCreditos(resumen.restante)} créditos
                            </span>
                        </div>
                        {resumen.estado !== "ok" ? (
                            <p className="mt-2 rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-100">
                                Presupuesto mensual al {resumen.porcentaje} %.{" "}
                                {resumen.estado === "agotado"
                                    ? "Tope alcanzado: no se propone ni se genera nada más este mes."
                                    : `Aviso al 80 %: quedan ${formatearCreditos(resumen.restante)} créditos.`}
                            </p>
                        ) : null}
                    </>
                )}
            </section>

            <div className="mt-3 grid gap-3 lg:grid-cols-2">
                <section className="rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/60">
                        Gasto por proyecto
                    </h4>
                    {vista.gastos.length === 0 ? (
                        <p className="mt-2 text-[11px] text-slate-400">Sin gasto registrado este mes.</p>
                    ) : (
                        <ul className="mt-2 space-y-2">
                            {vista.gastos.map((gasto) => {
                                const porcentaje =
                                    resumen.limite > 0
                                        ? Math.round((gasto.creditos / resumen.limite) * 1000) / 10
                                        : 0;
                                return (
                                    <li key={gasto.proyecto} className="text-[11px]">
                                        <div className="flex items-center justify-between gap-2">
                                            <span className="truncate text-slate-200">{gasto.proyecto}</span>
                                            <span className="font-mono text-slate-300">
                                                {formatearCreditos(gasto.creditos)} créditos
                                            </span>
                                        </div>
                                        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/40">
                                            <div
                                                className="h-full rounded-full bg-sky-400"
                                                style={{ width: `${Math.min(100, Math.max(0, porcentaje))}%` }}
                                            />
                                        </div>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </section>

                <section className="rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3">
                    <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/60">
                        Etapa del paquete por proyecto
                    </h4>
                    {vista.etapas.length === 0 ? (
                        <p className="mt-2 text-[11px] text-slate-400">Sin paquetes de producción registrados.</p>
                    ) : (
                        <ul className="mt-2 space-y-1.5">
                            {vista.etapas.map((etapa) => (
                                <li key={etapa.proyecto} className="flex flex-wrap items-baseline gap-x-2 text-[11px]">
                                    <span className="truncate text-slate-200">{etapa.proyecto}</span>
                                    <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-200">
                                        {etapa.etapa}
                                    </span>
                                    <span className="text-slate-400">{etapa.estado}</span>
                                    {etapa.aprobador ? (
                                        <span className="text-emerald-300">por {etapa.aprobador}</span>
                                    ) : null}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            </div>

            <section className="mt-3 rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3">
                <h4 className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/60">
                    <Sparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden />
                    Propuestas pendientes de aprobación
                </h4>
                {vista.propuestas.length === 0 ? (
                    <p className="mt-2 text-[11px] text-slate-400">
                        Nada que aprobar: ninguna propuesta pendiente en el puente.
                    </p>
                ) : (
                    <ul className="mt-2 grid gap-2 lg:grid-cols-2">
                        {vista.propuestas.map((propuesta) => {
                            const abierto = Boolean(promptsAbiertos[propuesta.accionId]);
                            const resultado = resultados[propuesta.accionId];
                            const ocupada = ocupado?.endsWith(`:${propuesta.accionId}`) === true;
                            return (
                                <li
                                    key={propuesta.accionId}
                                    data-testid={`propuesta-higgsfield-${propuesta.id}`}
                                    className="flex flex-col gap-2 rounded-xl border border-white/10 bg-black/25 p-3"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <span className="text-xs font-semibold text-white">{propuesta.proyecto}</span>
                                        <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                                            ~{formatearCreditos(propuesta.creditos)} créditos
                                        </span>
                                    </div>
                                    <dl className="flex flex-wrap gap-x-4 gap-y-1 text-[10px] text-slate-300">
                                        <div>
                                            <dt className="inline text-slate-500">Pieza: </dt>
                                            <dd className="inline text-slate-100">{propuesta.pieza}</dd>
                                        </div>
                                        <div>
                                            <dt className="inline text-slate-500">Modelo: </dt>
                                            <dd className="inline font-mono text-sky-200">{propuesta.modelo}</dd>
                                        </div>
                                        <div>
                                            <dt className="inline text-slate-500">Tomas: </dt>
                                            <dd className="inline text-slate-100">{propuesta.tomas}</dd>
                                        </div>
                                        {propuesta.fecha ? (
                                            <div>
                                                <dt className="inline text-slate-500">Fecha: </dt>
                                                <dd className="inline text-slate-100">{propuesta.fecha}</dd>
                                            </div>
                                        ) : null}
                                    </dl>
                                    {propuesta.fotograma ? (
                                        <p className="text-[10px] text-slate-300">
                                            <span className="text-slate-500">Fotograma de Blender: </span>
                                            <span className="font-mono text-emerald-200">{propuesta.fotograma}</span>
                                        </p>
                                    ) : (
                                        <p className="text-[10px] text-slate-500">
                                            Sin fotograma de Blender en la propuesta.
                                        </p>
                                    )}
                                    {propuesta.etapa ? (
                                        <p className="text-[10px] text-slate-300">
                                            <span className="text-slate-500">Etapa del paquete: </span>
                                            {propuesta.etapa}
                                        </p>
                                    ) : null}
                                    {propuesta.motivo ? (
                                        <p className="text-[11px] leading-relaxed text-slate-300">{propuesta.motivo}</p>
                                    ) : null}
                                    {propuesta.prompt ? (
                                        <div className="rounded-lg border border-white/10 bg-black/30">
                                            <button
                                                type="button"
                                                aria-expanded={abierto}
                                                onClick={() =>
                                                    setPromptsAbiertos((prev) => ({
                                                        ...prev,
                                                        [propuesta.accionId]: !prev[propuesta.accionId],
                                                    }))
                                                }
                                                className="flex w-full cursor-pointer items-center justify-between px-2.5 py-1.5 text-[10px] font-medium text-slate-200 hover:text-white"
                                            >
                                                <span className="inline-flex items-center gap-1.5">
                                                    {abierto ? (
                                                        <ChevronDown className="h-3 w-3 text-sky-300" aria-hidden />
                                                    ) : (
                                                        <ChevronRight className="h-3 w-3 text-sky-300" aria-hidden />
                                                    )}
                                                    Ver prompt y orden exacta
                                                </span>
                                                <span className="text-[10px] text-slate-500">
                                                    {abierto ? "Ocultar" : "Desplegar"}
                                                </span>
                                            </button>
                                            {abierto ? (
                                                <pre className="whitespace-pre-wrap border-t border-white/10 px-2.5 py-2 font-mono text-[10px] leading-relaxed text-slate-200 select-text">
                                                    {propuesta.prompt}
                                                </pre>
                                            ) : null}
                                        </div>
                                    ) : null}
                                    <div className="mt-auto flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                                        <button
                                            type="button"
                                            disabled={ocupado !== null}
                                            onClick={() => void decidir(propuesta, "aprobar")}
                                            data-testid={`aprobar-${propuesta.id}`}
                                            className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            {ocupado === `aprobar:${propuesta.accionId}` ? (
                                                <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                                            ) : (
                                                <Check className="h-3 w-3" aria-hidden />
                                            )}
                                            Aprobar
                                        </button>
                                        {confirmando === propuesta.accionId ? (
                                            <span className="inline-flex items-center gap-1.5">
                                                <button
                                                    type="button"
                                                    disabled={ocupado !== null}
                                                    onClick={() => void decidir(propuesta, "rechazar")}
                                                    data-testid={`confirmar-rechazar-${propuesta.id}`}
                                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/60 bg-rose-600/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-rose-500 disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    {ocupado === `rechazar:${propuesta.accionId}` ? (
                                                        <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                                                    ) : (
                                                        <X className="h-3 w-3" aria-hidden />
                                                    )}
                                                    Confirmar rechazo
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setConfirmando(null)}
                                                    className="cursor-pointer rounded-lg border border-white/15 px-2 py-1 text-[10px] text-slate-300 hover:text-white"
                                                >
                                                    Cancelar
                                                </button>
                                            </span>
                                        ) : (
                                            <button
                                                type="button"
                                                disabled={ocupado !== null}
                                                onClick={() => setConfirmando(propuesta.accionId)}
                                                data-testid={`rechazar-${propuesta.id}`}
                                                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                                            >
                                                <X className="h-3 w-3" aria-hidden />
                                                Rechazar
                                            </button>
                                        )}
                                    </div>
                                    {resultado ? (
                                        <p
                                            role="status"
                                            className={`rounded-md border px-2 py-1 text-[10px] ${
                                                resultado.ok
                                                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                                                    : "border-amber-400/35 bg-amber-500/10 text-amber-200"
                                            }`}
                                        >
                                            {resultado.ok ? "✓ " : "· "}
                                            {resultado.texto}
                                        </p>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>

            <section className="mt-3 rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3">
                <h4 className="text-[11px] font-semibold uppercase tracking-wide text-white/60">
                    Modelos sugeridos
                </h4>
                {vista.sugerencias.length > 0 ? (
                    <ul className="mt-2 space-y-1.5">
                        {vista.sugerencias.map((sugerencia, indice) => (
                            <li
                                key={`${sugerencia.proyecto}-${sugerencia.escena}-${indice}`}
                                className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[11px] text-slate-300"
                            >
                                <p>
                                    <span className="text-slate-100">
                                        {sugerencia.proyecto} / {sugerencia.escena}
                                    </span>
                                    <span className="text-slate-500"> · conviene </span>
                                    <span className="font-mono text-sky-200">{sugerencia.modelo_sugerido}</span>
                                    {sugerencia.modelo_actual ? (
                                        <span className="text-slate-500">
                                            {" "}
                                            en vez de {sugerencia.modelo_actual}
                                        </span>
                                    ) : null}
                                </p>
                                {sugerencia.razon ? (
                                    <p className="mt-0.5 text-[10px] text-slate-400">{sugerencia.razon}</p>
                                ) : null}
                                {sugerencia.ahorro_creditos > 0 ? (
                                    <p className="mt-0.5 text-[10px] text-emerald-300">
                                        Ahorro: {formatearCreditos(sugerencia.ahorro_creditos)} créditos
                                    </p>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                ) : vista.modelosSugeridos.length > 0 ? (
                    <ul className="mt-2 grid gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
                        {vista.modelosSugeridos.map((modelo) => (
                            <li
                                key={modelo.clave}
                                className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[11px]"
                            >
                                <p className="font-mono text-[10px] text-slate-500">{modelo.clave}</p>
                                <p className="text-slate-100">
                                    {modelo.nombre}
                                    <span className="ml-1 font-mono text-[10px] text-sky-300">{modelo.modelo}</span>
                                </p>
                                <p className="text-[10px] text-slate-400">
                                    {formatearCreditos(modelo.costo)} créditos
                                    {modelo.costoPorSegundo > 0
                                        ? ` · ${formatearCreditos(modelo.costoPorSegundo)} créd/s`
                                        : ""}
                                </p>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="mt-2 text-[11px] text-slate-400">
                        Sin catálogo leído: el panel no inventa modelos ni precios.
                    </p>
                )}
            </section>
        </section>
    );
}
