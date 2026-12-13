"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, FileText, RefreshCw, Sparkles, Wand2 } from "lucide-react";
import { VisorArchivoMensaje } from "@/components/mando/visor-archivo-mensaje";
import type { IdCanalEspacio } from "@/lib/canales/espacio-canal";
import {
    VARIACIONES_MAX,
    VARIACIONES_MIN,
    VARIACIONES_POR_DEFECTO,
    acotarVariaciones,
    etapaDe,
    herramientasPara,
    textoVariaciones,
} from "@/lib/canales/generacion-canal";
import type { AdjuntoRicoCanal, EstadoNodoSincronia } from "@/lib/mando/mensajes-ricos-canal";

interface MensajeEntrega {
    id: string;
    t?: number;
    texto?: string;
    archivos?: AdjuntoRicoCanal[];
    nodos_sync?: EstadoNodoSincronia[];
}

const TOPE_RESULTADOS = 6;
const REFRESCO_MS = 20_000;

/**
 * Pestaña «Generar» del espacio de un canal: las herramientas de creación que existen de verdad para el archivo o la
 * etapa elegidos, «Pedir variaciones» al director del canal y las entregas que llegan. No genera nada por su cuenta:
 * `onPedir` rellena el cuadro del canal y el director responde por la conversación.
 */
export function GenerarCanal({ canal, archivo, onPedir }: {
    canal: IdCanalEspacio;
    archivo?: { raizId: string; ruta: string } | null;
    onPedir?: (texto: string) => void;
}) {
    const ruta = archivo?.ruta ?? null;
    const etapa = useMemo(() => etapaDe(ruta), [ruta]);
    const herramientas = useMemo(() => herramientasPara(canal, ruta, etapa), [canal, ruta, etapa]);

    const [n, setN] = useState(VARIACIONES_POR_DEFECTO);
    const [herramientaId, setHerramientaId] = useState("");
    const [objetivo, setObjetivo] = useState("");
    const [aviso, setAviso] = useState<string | null>(null);

    const [entregas, setEntregas] = useState<MensajeEntrega[]>([]);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);

    const cargar = useCallback(async () => {
        try {
            const resp = await fetch(`/api/mando/canales-direccion?canal=${encodeURIComponent(canal)}`, { cache: "no-store" });
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const json = (await resp.json()) as { mensajes?: MensajeEntrega[] };
            const conArchivos = (json.mensajes ?? []).filter((m) => Array.isArray(m.archivos) && m.archivos.length > 0);
            setEntregas(conArchivos.slice(-TOPE_RESULTADOS).reverse());
            setError(null);
        } catch (err) {
            setError(err instanceof Error ? err.message : "No se pudo leer el canal");
        } finally {
            setCargando(false);
        }
    }, [canal]);

    useEffect(() => {
        setCargando(true);
        void cargar();
        const id = window.setInterval(() => void cargar(), REFRESCO_MS);
        return () => window.clearInterval(id);
    }, [cargar]);

    const nombreHerramienta = herramientas.find((h) => h.id === herramientaId)?.nombre ?? "";

    const pedir = () => {
        if (!onPedir) return;
        onPedir(textoVariaciones({ n, ruta, etapa, objetivo, herramienta: nombreHerramienta, canal }));
        setAviso("He escrito la petición en el cuadro del canal. Revísala y envíala cuando quieras.");
    };

    const pedirOtra = (adjunto: AdjuntoRicoCanal) => {
        if (!onPedir) return;
        const origen = adjunto.ruta_capa || adjunto.nombre;
        onPedir(textoVariaciones({
            n: 1, ruta: origen, etapa: etapaDe(origen) ?? etapa, canal,
            objetivo: "otra variación de esta, con la misma intención pero distinta",
            herramienta: nombreHerramienta,
        }));
        setAviso("He escrito la petición en el cuadro del canal. Revísala y envíala cuando quieras.");
    };

    return (
        <section aria-label="Generar en el canal" className="flex flex-col gap-4 text-xs text-white/85">
            <div className="rounded-lg border border-white/10 bg-black/25 p-3" data-testid="contexto-generar">
                <p className="mb-1 text-[11px] font-medium uppercase tracking-wide text-white/50">Para qué archivo</p>
                {ruta ? (
                    <p className="flex flex-wrap items-center gap-1.5">
                        <FileText className="h-4 w-4 shrink-0 text-sky-300" aria-hidden />
                        <span className="min-w-0 break-all font-medium text-white">{ruta}</span>
                        <span className="text-white/60">
                            {etapa ? `· etapa ${etapa}` : "· sin etapa reconocida en la ruta"}
                        </span>
                    </p>
                ) : (
                    <p className="text-white/70">Elige un archivo en la pestaña Archivos, o genera para todo el canal.</p>
                )}
            </div>

            <div>
                <h3 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Wand2 className="h-4 w-4 text-violet-300" aria-hidden /> Herramientas
                </h3>
                <p className="mb-2 text-[11px] text-white/55">
                    Cada botón abre la herramienta en una pestaña nueva. Ninguna recibe todavía el archivo: se abre la herramienta
                    y el archivo hay que cargarlo allí.
                </p>
                {herramientas.length === 0 ? (
                    <p className="rounded border border-dashed border-white/15 p-3 text-white/60">
                        No hay herramientas de generación para este archivo.
                    </p>
                ) : (
                    <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2" data-testid="lista-herramientas">
                        {herramientas.map((h) => (
                            <li key={h.id} className="flex flex-col gap-1.5 rounded-lg border border-white/10 bg-black/20 p-3" data-testid={`herramienta-${h.id}`}>
                                <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-medium text-white">{h.nombre}</span>
                                    <span className="rounded-full border border-white/15 px-2 py-0.5 text-[10px] text-white/65">{h.medio}</span>
                                    {h.requiereAprobacion ? (
                                        <span className="rounded-full border border-amber-400/40 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-200">
                                            necesita tu aprobación
                                        </span>
                                    ) : null}
                                </div>
                                <p className="text-[11px] text-white/65">{h.para}</p>
                                <p className="text-[11px] text-white/50">
                                    {h.llevaElArchivo ? "Se abre con el archivo." : "Se abre la herramienta; el archivo hay que cargarlo allí."}
                                </p>
                                <a
                                    href={h.enlace}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    aria-label={h.requiereAprobacion ? `Ver propuesta de ${h.nombre}` : `Abrir ${h.nombre}`}
                                    className="mt-auto inline-flex min-h-[40px] w-fit cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 py-1.5 text-xs text-white/90 transition-colors hover:bg-white/10"
                                >
                                    <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                                    {h.requiereAprobacion ? "Ver propuesta" : "Abrir"}
                                </a>
                            </li>
                        ))}
                    </ul>
                )}
            </div>

            <form
                aria-label="Pedir variaciones"
                className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/25 p-3"
                onSubmit={(e) => { e.preventDefault(); pedir(); }}
            >
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-white">
                    <Sparkles className="h-4 w-4 text-violet-300" aria-hidden /> Variaciones
                </h3>
                <p className="text-[11px] text-white/55">
                    Le pide al director del canal varias versiones. No se envía solo: la petición queda escrita en el cuadro del canal.
                </p>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[6rem_minmax(0,1fr)]">
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-white/60">Cuántas</span>
                        <input
                            type="number"
                            min={VARIACIONES_MIN}
                            max={VARIACIONES_MAX}
                            value={n}
                            onChange={(e) => setN(acotarVariaciones(e.target.value))}
                            aria-label="Número de variaciones"
                            className="min-h-[40px] rounded border border-white/15 bg-black/30 px-2 text-white"
                        />
                    </label>
                    <label className="flex flex-col gap-1">
                        <span className="text-[11px] text-white/60">Herramienta (opcional)</span>
                        <select
                            value={herramientaId}
                            onChange={(e) => setHerramientaId(e.target.value)}
                            aria-label="Herramienta para las variaciones"
                            className="min-h-[40px] rounded border border-white/15 bg-black/30 px-2 text-white"
                        >
                            <option value="">La que decida el director</option>
                            {herramientas.map((h) => (
                                <option key={h.id} value={h.id}>{h.nombre}</option>
                            ))}
                        </select>
                    </label>
                </div>
                <label className="flex flex-col gap-1">
                    <span className="text-[11px] text-white/60">Qué quieres conseguir</span>
                    <textarea
                        value={objetivo}
                        onChange={(e) => setObjetivo(e.target.value)}
                        rows={2}
                        maxLength={600}
                        aria-label="Qué quieres conseguir"
                        placeholder="Por ejemplo: versiones más sobrias, con la paleta de StarSeed"
                        className="rounded border border-white/15 bg-black/30 px-2 py-1.5 text-white placeholder:text-white/35"
                    />
                </label>
                <div className="flex flex-wrap items-center gap-2">
                    <button
                        type="submit"
                        disabled={!onPedir}
                        className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-md border border-violet-400/40 bg-violet-500/20 px-3 py-2 text-xs font-medium text-white transition-colors hover:bg-violet-500/30 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                        Pedir variaciones
                    </button>
                    {!onPedir ? <span className="text-[11px] text-white/50">Este panel no está unido a un cuadro de mensaje.</span> : null}
                </div>
                {aviso ? <p role="status" className="text-[11px] text-emerald-200">{aviso}</p> : null}
            </form>

            <div>
                <div className="mb-2 flex items-center gap-2">
                    <h3 className="text-sm font-semibold text-white">Resultados</h3>
                    <button
                        type="button"
                        onClick={() => void cargar()}
                        aria-label="Actualizar resultados"
                        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded border border-white/15 px-2 text-[11px] text-white/75 hover:bg-white/10"
                    >
                        <RefreshCw className="h-3 w-3" aria-hidden /> Actualizar
                    </button>
                </div>
                {cargando ? (
                    <p role="status" className="text-[11px] text-white/60">Buscando entregas…</p>
                ) : error ? (
                    <p role="alert" className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">
                        No pude leer las entregas del canal ({error}). Las entregas aparecen en la conversación del canal.
                    </p>
                ) : entregas.length === 0 ? (
                    <p className="rounded border border-dashed border-white/15 p-3 text-white/60" data-testid="sin-resultados">
                        Todavía no hay entregas con archivos en este canal. Cuando el director publique una, aparecerá aquí.
                    </p>
                ) : (
                    <ul className="flex flex-col gap-3" data-testid="lista-resultados">
                        {entregas.map((m) => (
                            <li key={m.id} className="flex flex-col gap-2 rounded-lg border border-white/10 bg-black/20 p-3">
                                {m.texto ? <p className="line-clamp-2 break-words text-[11px] text-white/65">{m.texto}</p> : null}
                                {(m.archivos ?? []).map((adjunto) => (
                                    <div key={`${adjunto.nombre}-${adjunto.formato}-${adjunto.version ?? "v1"}`} className="flex flex-col gap-1.5">
                                        <VisorArchivoMensaje adjunto={adjunto} />
                                        <button
                                            type="button"
                                            disabled={!onPedir}
                                            onClick={() => pedirOtra(adjunto)}
                                            aria-label={`Pedir otra variación de ${adjunto.nombre}`}
                                            className="inline-flex min-h-[40px] w-fit cursor-pointer items-center gap-1.5 rounded-md border border-white/15 bg-white/5 px-3 text-[11px] text-white/85 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50"
                                        >
                                            <Sparkles className="h-3 w-3" aria-hidden /> Pedir otra variación de esta
                                        </button>
                                    </div>
                                ))}
                                {m.nodos_sync && m.nodos_sync.length > 0 ? (
                                    <p className="text-[10px] text-white/45">
                                        Sincronía: {m.nodos_sync.map((s) => `${s.nodo} ${s.estado}`).join(" · ")}
                                    </p>
                                ) : null}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}
