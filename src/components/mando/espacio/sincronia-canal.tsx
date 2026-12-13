"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, CircleHelp, ExternalLink, MinusCircle, RefreshCw, Server } from "lucide-react";
import type { IdCanalEspacio } from "@/lib/canales/espacio-canal";
import {
    ETIQUETA_ESTADO,
    ETIQUETA_ESTADO_PROCESO,
    LEYENDA_ESTADOS,
    type EstadoSincronia,
    type FilaAlmacenamiento,
    type FilaProceso,
    type RespuestaSincronia,
} from "@/lib/canales/sincronia-canal";

const REFRESCO_MS = 60_000;

const ICONO: Record<EstadoSincronia, { Icono: typeof CheckCircle2; clase: string }> = {
    "al-dia": { Icono: CheckCircle2, clase: "text-emerald-300" },
    atrasado: { Icono: AlertTriangle, clase: "text-amber-300" },
    "sin-copia": { Icono: MinusCircle, clase: "text-white/50" },
    "sin-dato": { Icono: CircleHelp, clase: "text-sky-300" },
};

function formatoCuando(iso?: string): string | null {
    if (!iso) return null;
    const t = Date.parse(iso);
    if (Number.isNaN(t)) return null;
    return new Date(t).toLocaleString("es", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

function FilaServidor({ fila }: { fila: FilaAlmacenamiento }) {
    const { Icono, clase } = ICONO[fila.estado];
    const cuando = formatoCuando(fila.cuando);
    return (
        <li className="flex min-w-0 items-start gap-2 rounded border border-white/10 bg-black/20 px-2.5 py-2" data-estado={fila.estado}>
            <Icono className={`mt-0.5 h-4 w-4 shrink-0 ${clase}`} aria-hidden />
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-white">
                    <span className="font-medium">{fila.nombre}</span>
                    <span className={`text-[11px] ${clase}`}>{ETIQUETA_ESTADO[fila.estado]}</span>
                </p>
                <p className="break-words text-[11px] text-white/65">{fila.detalle}</p>
                {cuando ? <p className="text-[11px] text-white/45">Cuándo: {cuando}</p> : null}
            </div>
            {fila.enlace ? (
                <a
                    href={fila.enlace}
                    target={fila.enlace.startsWith("http") ? "_blank" : undefined}
                    rel="noreferrer"
                    aria-label={`Abrir ${fila.nombre}`}
                    className="flex min-h-[40px] min-w-[40px] cursor-pointer items-center justify-center rounded text-white/70 hover:bg-white/10 hover:text-white"
                >
                    <ExternalLink className="h-4 w-4" aria-hidden />
                </a>
            ) : null}
        </li>
    );
}

function FilaComputo({ fila }: { fila: FilaProceso }) {
    const etiqueta = ETIQUETA_ESTADO_PROCESO[fila.estado] ?? fila.estado;
    const bien = fila.estado === "listo" || fila.estado === "usable";
    return (
        <li className="flex min-w-0 items-start gap-2 rounded border border-white/10 bg-black/20 px-2.5 py-2" data-servidor={fila.servidor}>
            <Server className={`mt-0.5 h-4 w-4 shrink-0 ${bien ? "text-emerald-300" : fila.estado === "sin-dato" ? "text-sky-300" : "text-amber-300"}`} aria-hidden />
            <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 text-xs text-white">
                    <span className="font-medium">{fila.nombre}</span>
                    <span className="text-[11px] text-white/70">{etiqueta}</span>
                    {fila.usoPrevisto ? (
                        <span className="rounded-full border border-violet-400/40 bg-violet-500/15 px-2 py-0.5 text-[10px] text-violet-100">
                            Lo usa este canal
                        </span>
                    ) : null}
                </p>
                {fila.capacidad ? <p className="break-words text-[11px] text-white/55">{fila.capacidad}</p> : null}
                <p className="break-words text-[11px] text-white/65">{fila.detalle}</p>
                {fila.usoPrevisto ? <p className="text-[11px] text-violet-200/80">Uso previsto (no medido): {fila.usoPrevisto}</p> : null}
            </div>
        </li>
    );
}

export function SincroniaCanal({ canal }: { canal: IdCanalEspacio }) {
    const [datos, setDatos] = useState<RespuestaSincronia | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [cargando, setCargando] = useState(true);
    const [actualizando, setActualizando] = useState(false);
    const vivo = useRef(true);
    const aborto = useRef<AbortController | null>(null);
    const hayDatos = useRef(false);

    const cargar = useCallback(async () => {
        aborto.current?.abort();
        const ctl = new AbortController();
        aborto.current = ctl;
        if (hayDatos.current) setActualizando(true);
        try {
            const r = await fetch(`/api/mando/canales/sincronia?canal=${encodeURIComponent(canal)}`, { cache: "no-store", signal: ctl.signal });
            const j = (await r.json()) as RespuestaSincronia & { ok?: boolean; error?: string };
            if (!vivo.current || ctl.signal.aborted) return;
            if (!r.ok || j.ok === false) throw new Error(j.error || "No se pudo medir la sincronía.");
            hayDatos.current = true;
            setDatos(j);
            setError(null);
        } catch (e) {
            if (!vivo.current || ctl.signal.aborted) return;
            setError(e instanceof Error && e.message ? e.message : "No se pudo medir la sincronía.");
        } finally {
            if (vivo.current && !ctl.signal.aborted) {
                setCargando(false);
                setActualizando(false);
            }
        }
    }, [canal]);

    useEffect(() => {
        vivo.current = true;
        hayDatos.current = false;
        setDatos(null);
        setCargando(true);
        void cargar();
        const id = setInterval(() => void cargar(), REFRESCO_MS);
        return () => {
            vivo.current = false;
            aborto.current?.abort();
            clearInterval(id);
        };
    }, [cargar]);

    const hora = datos ? formatoCuando(datos.generadoEn) : null;

    return (
        <section aria-label="Sincronía por servidor" className="flex flex-col gap-3 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-[11px] text-white/55">
                    Dónde está cada carpeta y qué servidores trabajan para este canal. Solo datos medidos: lo que no se sabe dice «sin dato».
                </p>
                <button
                    type="button"
                    onClick={() => void cargar()}
                    disabled={actualizando}
                    className="flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-3 text-[11px] text-white/80 hover:bg-white/10 disabled:cursor-wait disabled:opacity-60"
                >
                    <RefreshCw className={`h-3.5 w-3.5 ${actualizando ? "animate-spin" : ""}`} aria-hidden />
                    Actualizar
                </button>
            </div>

            <ul aria-label="Leyenda de estados" className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-white/60">
                {(Object.keys(LEYENDA_ESTADOS) as EstadoSincronia[]).map((e) => {
                    const { Icono, clase } = ICONO[e];
                    return (
                        <li key={e} className="flex items-center gap-1">
                            <Icono className={`h-3.5 w-3.5 ${clase}`} aria-hidden />
                            <span>{LEYENDA_ESTADOS[e]}</span>
                        </li>
                    );
                })}
            </ul>

            {cargando && !datos ? <p role="status" className="text-[11px] text-white/60">Midiendo la sincronía…</p> : null}
            {error ? (
                <p role="alert" className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">
                    {datos ? `No se pudo actualizar (se muestra lo último medido): ${error}` : error}
                </p>
            ) : null}
            {datos && datos.raices.length === 0 ? <p className="text-[11px] text-white/60">Este canal aún no tiene carpetas que medir.</p> : null}

            {datos ? (
                <div className="grid gap-3 lg:grid-cols-2">
                    {datos.raices.map((raiz) => (
                        <article key={raiz.raizId} aria-label={`Carpeta ${raiz.nombre}`} className="min-w-0 rounded-lg border border-white/10 bg-black/25 p-3">
                            <h3 className="text-xs font-medium text-white">{raiz.nombre}</h3>
                            <p className="mb-2 break-all text-[11px] text-white/45">{raiz.ruta}</p>
                            <ul className="flex flex-col gap-1.5">
                                {raiz.servidores.map((s) => <FilaServidor key={s.servidor} fila={s} />)}
                            </ul>
                        </article>
                    ))}
                </div>
            ) : null}

            {datos ? (
                <article aria-label="Proceso" className="min-w-0 rounded-lg border border-white/10 bg-black/25 p-3">
                    <h3 className="text-xs font-medium text-white">Proceso</h3>
                    <p className="mb-2 text-[11px] text-white/55">
                        Servidores que ejecutan trabajo. No guardan carpetas, así que no se dice que estén «sincronizados».
                    </p>
                    <ul className="grid gap-1.5 md:grid-cols-2">
                        {datos.proceso.map((p) => <FilaComputo key={p.servidor} fila={p} />)}
                    </ul>
                </article>
            ) : null}

            {hora ? <p className="text-[11px] text-white/40">Medido: {hora}. Se renueva cada minuto.</p> : null}
        </section>
    );
}
