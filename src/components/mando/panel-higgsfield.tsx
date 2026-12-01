"use client";

/**
 * HGF1129J · panel de Higgsfield de Genesis.
 * ─────────────────────────────────────────────────────────────────────────────
 * Enseña lo que el puente deja leer de `~/.starseed/produccion/higgsfield`:
 * créditos del mes con aviso al 80 %, gasto por proyecto, propuestas pendientes
 * (proyecto, pieza, modelo, cotización y fotograma de Blender), etapa del paquete
 * por proyecto y modelos sugeridos. Las propuestas se leen de `/api/mando/acciones`
 * —la misma ruta de puente que usa «Te toca a ti»— y Aprobar/Rechazar vuelven a
 * ella: solo Maggasukha decide en persona y la respuesta guarda su nombre y la hora.
 * Aquí no se genera nada en Higgsfield ni se toca el disco: solo se pinta.
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import {
    Boxes,
    Check,
    Clapperboard,
    Film,
    ListChecks,
    LoaderCircle,
    Sparkles,
    TriangleAlert,
    Wallet,
    WandSparkles,
    X,
} from "lucide-react";

import {
    construirResumenHiggsfield,
    propuestasHiggsfieldDeAcciones,
    type AccionAlex,
    type PropuestaHiggsfield,
} from "@/lib/mando/acciones-alex";

export interface PanelHiggsfieldProps {
    /** Instantánea de `~/.starseed/produccion/higgsfield` leída por el puente. */
    datos?: unknown;
    /** Acciones ya cargadas; si no vienen, el panel las pide a `/api/mando/acciones`. */
    acciones?: AccionAlex[];
    alCerrar?: () => void;
    alCambiar?: () => void;
}

interface ResultadoDecision {
    hecha: boolean;
    detalle: string;
}

const cifra = (n: number): string => (Number.isInteger(n) ? String(n) : n.toFixed(1).replace(".", ","));

function accionesDeRespuesta(crudo: unknown): AccionAlex[] {
    if (typeof crudo === "object" && crudo !== null && !Array.isArray(crudo)) {
        const acciones = (crudo as { acciones?: unknown }).acciones;
        if (Array.isArray(acciones)) return acciones as AccionAlex[];
    }
    return [];
}

export function PanelHiggsfield({ datos, acciones, alCerrar, alCambiar }: PanelHiggsfieldProps) {
    const resumen = useMemo(() => construirResumenHiggsfield(datos), [datos]);
    const [cargadas, setCargadas] = useState<AccionAlex[]>([]);
    const [cargando, setCargando] = useState(false);
    const [ocupadoId, setOcupadoId] = useState<string | null>(null);
    const [resultados, setResultados] = useState<Record<string, ResultadoDecision>>({});

    useEffect(() => {
        if (acciones !== undefined) return;
        let vivo = true;
        setCargando(true);
        fetch("/api/mando/acciones", { cache: "no-store" })
            .then((r) => r.json())
            .then((cuerpo: unknown) => {
                if (vivo) setCargadas(accionesDeRespuesta(cuerpo));
            })
            .catch(() => {
                if (vivo) setCargadas([]);
            })
            .finally(() => {
                if (vivo) setCargando(false);
            });
        return () => {
            vivo = false;
        };
    }, [acciones]);

    const fuente = acciones ?? cargadas;
    const propuestas = useMemo(() => {
        const deAcciones = propuestasHiggsfieldDeAcciones(fuente);
        return deAcciones.length > 0 ? deAcciones : resumen.propuestas;
    }, [fuente, resumen.propuestas]);

    const decidir = useCallback(
        async (propuesta: PropuestaHiggsfield, accion: "aprobar" | "rechazar") => {
            setOcupadoId(`${accion}:${propuesta.idAccion}`);
            try {
                const res = await fetch("/api/mando/acciones", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ id: propuesta.idAccion, accion }),
                });
                const cuerpo = (await res.json()) as {
                    ok?: boolean;
                    hecha?: boolean;
                    por?: string;
                    cuando?: string;
                    error?: string;
                };
                const hecha = Boolean(cuerpo.ok ?? cuerpo.hecha);
                const quien = cuerpo.por?.trim() || "Maggasukha";
                const cuando = cuerpo.cuando?.trim() ? ` · ${cuerpo.cuando}` : "";
                setResultados((prev) => ({
                    ...prev,
                    [propuesta.idAccion]: {
                        hecha,
                        detalle: hecha
                            ? `${accion === "aprobar" ? "Aprobada" : "Rechazada"} por ${quien}${cuando}`
                            : cuerpo.error?.trim() || "No se pudo aplicar la decisión.",
                    },
                }));
                if (hecha) alCambiar?.();
            } catch {
                setResultados((prev) => ({
                    ...prev,
                    [propuesta.idAccion]: {
                        hecha: false,
                        detalle: "Sin respuesta del puente al aplicar la decisión.",
                    },
                }));
            } finally {
                setOcupadoId(null);
            }
        },
        [alCambiar],
    );

    const { creditosMes } = resumen;
    const tonoBarra = creditosMes.agotado ? "bg-rose-400" : creditosMes.aviso ? "bg-amber-400" : "bg-emerald-400";

    return (
        <section
            role="region"
            aria-label="Higgsfield: créditos, propuestas y paquetes"
            data-testid="panel-higgsfield"
            className="mc-cristal mc-desplegar mt-2 w-full border-violet-400/25 p-4 text-left"
        >
            <header className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="flex flex-wrap items-center gap-2">
                    <Film className="h-4 w-4 text-violet-300" aria-hidden />
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-violet-100">
                        Higgsfield · producción
                    </h3>
                    <span className="rounded-full border border-violet-400/30 bg-violet-500/10 px-2 py-0.5 text-[10px] text-violet-200">
                        {propuestas.length} propuesta{propuestas.length === 1 ? "" : "s"}
                    </span>
                    {cargando ? (
                        <LoaderCircle className="h-3.5 w-3.5 animate-spin text-slate-400" aria-hidden />
                    ) : null}
                    {creditosMes.aviso ? (
                        <span
                            data-testid="higgsfield-aviso-80"
                            className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] text-amber-200"
                        >
                            {creditosMes.agotado ? "mes agotado" : `al ${cifra(creditosMes.porcentaje)} % del mes`}
                        </span>
                    ) : null}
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

            <div data-testid="higgsfield-creditos" className="mt-3 rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="inline-flex items-center gap-1.5 font-medium text-slate-200">
                        <Wallet className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
                        Créditos del mes
                    </span>
                    <span className="text-slate-300">
                        <strong className="text-white">{cifra(creditosMes.usado)}</strong> de {cifra(creditosMes.limite)}
                        {creditosMes.saldo !== null ? (
                            <span className="text-slate-400"> · saldo {cifra(creditosMes.saldo)}</span>
                        ) : null}
                    </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                        className={`h-full rounded-full ${tonoBarra}`}
                        style={{ width: `${Math.min(100, creditosMes.porcentaje)}%` }}
                    />
                </div>
                {creditosMes.aviso ? (
                    <p className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-amber-200">
                        <TriangleAlert className="h-3 w-3" aria-hidden />
                        {creditosMes.agotado
                            ? "Presupuesto mensual agotado: no se aprueba más gasto este mes."
                            : "Aviso al 80 %: quedan pocos créditos para el resto del mes."}
                    </p>
                ) : null}
            </div>

            <section className="mt-3">
                <h4 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                    <Boxes className="h-3.5 w-3.5 text-sky-300" aria-hidden />
                    Gasto por proyecto
                </h4>
                {resumen.gastoPorProyecto.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-400">Sin gasto registrado este mes.</p>
                ) : (
                    <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                        {resumen.gastoPorProyecto.map((g) => (
                            <li
                                key={g.proyecto}
                                data-testid={`higgsfield-gasto-${g.proyecto}`}
                                className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5"
                            >
                                <div className="flex items-center justify-between gap-2 text-[11px]">
                                    <span className="truncate text-slate-200">{g.proyecto}</span>
                                    <span className={g.aviso ? "text-amber-200" : "text-slate-400"}>
                                        {cifra(g.usado)}
                                        {g.limite !== null ? ` / ${cifra(g.limite)}` : ""}
                                    </span>
                                </div>
                                {g.porcentaje !== null ? (
                                    <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-white/10">
                                        <div
                                            className={`h-full rounded-full ${g.aviso ? "bg-amber-400" : "bg-sky-400"}`}
                                            style={{ width: `${Math.min(100, g.porcentaje)}%` }}
                                        />
                                    </div>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="mt-3">
                <h4 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                    <Clapperboard className="h-3.5 w-3.5 text-violet-300" aria-hidden />
                    Propuestas pendientes
                </h4>
                {propuestas.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                        Nada pendiente de aprobar. Las propuestas nuevas llegan por el puente de Higgsfield.
                    </p>
                ) : (
                    <ul className="mt-2 grid gap-3 lg:grid-cols-2">
                        {propuestas.map((p) => {
                            const resultado = resultados[p.idAccion];
                            const ocupado = ocupadoId !== null;
                            return (
                                <li
                                    key={p.idAccion}
                                    data-testid={`higgsfield-propuesta-${p.propuestaId}`}
                                    className="flex flex-col gap-2 rounded-xl border border-white/10 bg-[#0A0F1D]/90 p-3"
                                >
                                    <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-1.5">
                                            <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-200">
                                                {p.proyecto}
                                            </span>
                                            <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2 py-0.5 text-[10px] text-sky-200">
                                                {p.pieza}
                                            </span>
                                        </div>
                                        <span className="rounded-full border border-amber-400/35 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                                            {p.gasta ? `~${cifra(p.creditos)} créditos` : "no gasta"}
                                        </span>
                                    </div>
                                    <dl className="flex flex-wrap gap-x-4 gap-y-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[10px] text-slate-300">
                                        <div>
                                            <dt className="inline text-slate-500">Modelo: </dt>
                                            <dd className="inline font-mono text-sky-200">{p.modelo}</dd>
                                        </div>
                                        <div>
                                            <dt className="inline text-slate-500">Tomas: </dt>
                                            <dd className="inline text-slate-100">{p.tomas}</dd>
                                        </div>
                                        {p.fecha ? (
                                            <div>
                                                <dt className="inline text-slate-500">Fecha: </dt>
                                                <dd className="inline text-slate-100">{p.fecha}</dd>
                                            </div>
                                        ) : null}
                                    </dl>
                                    <p className="text-[10px] leading-relaxed text-slate-300">
                                        <span className="text-slate-500">Fotograma de Blender: </span>
                                        {p.fotograma ? (
                                            <code className="break-all font-mono text-emerald-200">{p.fotograma}</code>
                                        ) : (
                                            <span className="text-slate-500">sin fotograma (se genera desde el prompt)</span>
                                        )}
                                    </p>
                                    {p.motivo ? (
                                        <p className="text-[11px] leading-relaxed text-amber-100/85">{p.motivo}</p>
                                    ) : null}
                                    {p.siguientePaso ? (
                                        <p className="rounded-lg border border-sky-400/20 bg-sky-500/10 px-2.5 py-1.5 text-[11px] text-sky-100">
                                            Siguiente paso del paquete: <strong>{p.siguientePaso}</strong>
                                            {typeof p.etapa === "number" ? ` (etapa ${p.etapa})` : ""}
                                        </p>
                                    ) : null}
                                    {p.prompt ? (
                                        <details className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5">
                                            <summary className="cursor-pointer text-[11px] font-medium text-slate-200 hover:text-white">
                                                Ver prompt de generación
                                            </summary>
                                            <pre className="mt-1 whitespace-pre-wrap font-mono text-[10px] leading-relaxed text-slate-200 select-text">
                                                {p.prompt}
                                            </pre>
                                        </details>
                                    ) : null}
                                    <div className="mt-1 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                                        {p.gasta ? (
                                            <>
                                                <button
                                                    type="button"
                                                    disabled={ocupado}
                                                    onClick={() => void decidir(p, "aprobar")}
                                                    data-testid={`aprobar-${p.idAccion}`}
                                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-emerald-400/50 bg-emerald-500/20 px-3 py-1 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    {ocupadoId === `aprobar:${p.idAccion}` ? (
                                                        <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden />
                                                    ) : (
                                                        <Check className="h-3 w-3" aria-hidden />
                                                    )}
                                                    Aprobar
                                                </button>
                                                <button
                                                    type="button"
                                                    disabled={ocupado}
                                                    onClick={() => void decidir(p, "rechazar")}
                                                    data-testid={`rechazar-${p.idAccion}`}
                                                    className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-rose-400/40 bg-rose-500/15 px-3 py-1 text-[11px] font-medium text-rose-100 hover:bg-rose-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                                                >
                                                    {ocupadoId === `rechazar:${p.idAccion}` ? (
                                                        <LoaderCircle className="h-3 w-3 animate-spin" aria-hidden />
                                                    ) : (
                                                        <X className="h-3 w-3" aria-hidden />
                                                    )}
                                                    Rechazar
                                                </button>
                                            </>
                                        ) : (
                                            <span className="text-[10px] text-slate-500">
                                                Este paso no gasta créditos: se resuelve en el paquete.
                                            </span>
                                        )}
                                    </div>
                                    {resultado ? (
                                        <p
                                            role="status"
                                            className={`rounded-md border px-2 py-1 text-[10px] ${
                                                resultado.hecha
                                                    ? "border-emerald-400/35 bg-emerald-500/10 text-emerald-200"
                                                    : "border-amber-400/35 bg-amber-500/10 text-amber-200"
                                            }`}
                                        >
                                            {resultado.hecha ? "✓ " : "· "}
                                            {resultado.detalle}
                                        </p>
                                    ) : null}
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
            <section className="mt-3">
                <h4 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                    <ListChecks className="h-3.5 w-3.5 text-emerald-300" aria-hidden />
                    Etapa del paquete por proyecto
                </h4>
                {resumen.etapas.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                        Sin paquetes de producción todavía: se crean con el flujo de §4.
                    </p>
                ) : (
                    <ul className="mt-2 grid gap-2 sm:grid-cols-2">
                        {resumen.etapas.map((e) => (
                            <li
                                key={e.clave}
                                data-testid={`higgsfield-etapa-${e.clave}`}
                                className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[11px]"
                            >
                                <div className="flex items-center justify-between gap-2">
                                    <span className="truncate font-medium text-slate-200">{e.proyecto}</span>
                                    <span className="text-slate-400">
                                        {e.aprobadas} / {e.total} aprobadas
                                    </span>
                                </div>
                                <p className="mt-0.5 text-slate-300">
                                    <span className="text-slate-500">Ahora: </span>
                                    {e.etapaActual !== null ? `${e.etapaActual} · ` : ""}
                                    {e.nombre}
                                    <span className="ml-1 rounded-full border border-white/15 bg-white/5 px-1.5 py-0.5 text-[9px] uppercase tracking-wide text-slate-300">
                                        {e.estado}
                                    </span>
                                </p>
                                {e.aprobador ? (
                                    <p className="text-[10px] text-slate-500">
                                        Aprobó {e.aprobador}
                                        {e.fecha ? ` · ${e.fecha}` : ""}
                                    </p>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <section className="mt-3">
                <h4 className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-slate-300">
                    <WandSparkles className="h-3.5 w-3.5 text-violet-300" aria-hidden />
                    Modelos sugeridos
                </h4>
                {resumen.modelosSugeridos.length === 0 ? (
                    <p className="mt-1.5 text-[11px] text-slate-400">
                        El catálogo aún no sugiere cambios de modelo para estos proyectos.
                    </p>
                ) : (
                    <ul className="mt-2 grid gap-2">
                        {resumen.modelosSugeridos.map((s, i) => (
                            <li
                                key={`${s.proyecto}-${s.escena}-${s.modelo}-${i}`}
                                data-testid={`higgsfield-sugerencia-${i}`}
                                className="rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5 text-[11px]"
                            >
                                <p className="text-slate-200">
                                    Para <strong>{s.proyecto}</strong> / {s.escena} conviene{" "}
                                    <span className="font-mono text-violet-200">{s.modelo}</span>
                                    {s.modeloActual ? (
                                        <span className="text-slate-500"> (ahora {s.modeloActual})</span>
                                    ) : null}
                                </p>
                                <p className="text-[10px] text-slate-400">
                                    {s.razon}
                                    {s.ahorro > 0 ? ` · ahorro ${cifra(s.ahorro)} créditos` : ""}
                                </p>
                            </li>
                        ))}
                    </ul>
                )}
            </section>

            <p className="mt-3 border-t border-white/10 pt-2 text-[10px] text-slate-500">
                Solo Maggasukha aprueba en persona: cada decisión guarda su nombre y la hora. Ningún agente pulsa por ti.
            </p>
        </section>
    );
}
