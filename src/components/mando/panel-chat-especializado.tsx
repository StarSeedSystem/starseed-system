"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, Send, ShieldAlert, Sparkles, Reply, Layers } from "lucide-react";
import type { IdCanalEspecializado, PerfilCanalEspecializado } from "@/lib/mando/canales-especializados";
import { nombreDeCanal } from "@/lib/mando/canales-nombres";
import type { AdjuntoRicoCanal, ContextoEntregaCanal, EstadoNodoSincronia, PermisosCapaCanal } from "@/lib/mando/mensajes-ricos-canal";
import { extraerEnlacesMensaje } from "@/lib/mando/mensajes-ricos-canal";
import {
    NIVELES_PRIORIDAD,
    RUTAS_NIVEL,
    type EntradaMemoriaCanal,
    type ArchivoMemoriaRecibo,
} from "@/lib/mando/memorias-canal";
import { AdjuntosCanalDiseno } from "@/components/mando/adjuntos-canal-diseno";
import { ArchivosCanal } from "@/components/mando/archivos-canal";
import { BarraHerramientasDisenoAbierto } from "@/components/metagenesis/barra-herramientas-diseno-abierto";
import { TarjetaEnlaceExterno } from "@/components/mando/tarjeta-enlace-externo";
import { OpcionesCanal, TextoCanal } from "@/components/mando/texto-canal";
import { idConOpcionesAbiertas } from "@/lib/mando/texto-canal";
import { VisorArchivoMensaje } from "@/components/mando/visor-archivo-mensaje";

interface MensajeHilo {
    id: string;
    t?: number;
    de: string;
    rol: string;
    tipo?: string;
    canal?: string;
    texto: string;
    archivos?: AdjuntoRicoCanal[];
    contexto?: ContextoEntregaCanal;
    nodos_sync?: EstadoNodoSincronia[];
    capa_permisos?: PermisosCapaCanal;
}

interface ResumenAlcance {
    pendientes: number;
    aprobadosSinEnviar: number;
    contactosListas: number;
    contactosTotal: number;
    ultimoObjetivo?: string;
    ultimoEstado?: string;
}

interface EstadoCanalRespuesta {
    generadoEn: string;
    canal: IdCanalEspecializado;
    perfil: PerfilCanalEspecializado;
    vinculo: {
        hermesSesion: string | null;
        hermesTitulo: string;
        telegramBot: string;
        astrauraPuente: string;
        gatewayEstado: string;
        telegramGateway: string;
        sincronizado: boolean;
    };
    mensajes: MensajeHilo[];
    produccion?: {
        encargoActivo: Record<string, unknown> | null;
        ultimasPeticiones: string[];
        alcance: ResumenAlcance;
    };
}

interface Props {
    canal: Exclude<IdCanalEspecializado, "principal">;
    modo?: "integrado" | "completo";
}

interface MemoriasCanalApi {
    canal: IdCanalEspecializado;
    entradas: EntradaMemoriaCanal[];
    archivos: ArchivoMemoriaRecibo[];
    totalArchivos: number;
    tamanoTotal: number;
}

function formatoTamano(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(1)} MB`;
}

function FilaMemoria({ archivo, onAbrir }: { archivo: ArchivoMemoriaRecibo; onAbrir: () => void }) {
    const fecha = new Date(archivo.actualizado);
    const hace = Math.floor((Date.now() - fecha.getTime()) / (1000 * 60 * 60 * 24));
    return (
        <button
            type="button"
            onClick={onAbrir}
            className="flex w-full cursor-pointer items-start gap-2 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-left text-xs hover:bg-white/[0.05] text-white/85"
        >
            <div className="min-w-0 flex-1">
                <span className="font-medium text-white/90">{archivo.titulo || archivo.ruta}</span>
                <p className="text-[10px] text-white/45 font-mono">{archivo.ruta}</p>
            </div>
            <span className="shrink-0 text-[10px] text-white/40">{formatoTamano(archivo.tamano)}</span>
        </button>
    );
}

function SeccionMemoriasCanal({ canal }: { canal: IdCanalEspecializado }) {
    const [memorias, setMemorias] = useState<MemoriasCanalApi | null>(null);
    const [cargandoMemorias, setCargandoMemorias] = useState(false);

    useEffect(() => {
        const cargar = async () => {
            setCargandoMemorias(true);
            try {
                const r = await fetch(`/api/mando/memorias-canal?canal=${encodeURIComponent(canal)}`, {
                    cache: "no-store",
                });
                if (r.ok) {
                    setMemorias((await r.json()) as MemoriasCanalApi);
                }
            } catch {
                // Ignore errors silently
            } finally {
                setCargandoMemorias(false);
            }
        };
        void cargar();
    }, [canal]);

    if (cargandoMemorias || !memorias) return null;

    // La respuesta puede venir incompleta (p. ej. un error 404/500 con {error}):
    // sin entradas no hay nada que enseñar, y nunca se debe reventar el panel.
    const entradas = Array.isArray(memorias.entradas) ? memorias.entradas : [];
    const tieneArchivos = entradas.some((e) => Array.isArray(e.archivos) && e.archivos.length > 0);
    if (!tieneArchivos) return null;

    return (
        <section className="mt-3 rounded-lg border border-white/10 bg-black/30 p-2.5">
            <h4 className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/50">
                <Layers className="h-3.5 w-3.5" />
                Memorias por prioridad
            </h4>
            {entradas.map((entrada) => (
                entrada.archivos.length > 0 ? (
                    <div key={entrada.nivel} className="mb-2">
                        <div className="flex items-center gap-2 mb-1">
                            <span className="text-[10px] font-medium uppercase tracking-wider text-white/60">
                                {RUTAS_NIVEL[entrada.nivel]}
                            </span>
                            <span className="text-[10px] text-white/40">({entrada.total})</span>
                        </div>
                        <div className="space-y-0.5">
                            {entrada.archivos.map((a) => (
                                <FilaMemoria
                                    key={a.ruta}
                                    archivo={a}
                                    onAbrir={() => {
                                        // Future: abrir archivo en visor
                                    }}
                                />
                            ))}
                        </div>
                    </div>
                ) : null
            ))}
        </section>
    );
}

function claseAcento(tono: PerfilCanalEspecializado["tono"]): string {
    if (tono === "emerald") {
        return "border-emerald-400/30 bg-emerald-500/10 text-emerald-100";
    }
    if (tono === "sky") {
        return "border-sky-400/30 bg-sky-500/10 text-sky-100";
    }
    if (tono === "amber") {
        return "border-amber-400/30 bg-amber-500/10 text-amber-100";
    }
    return "border-violet-400/30 bg-violet-500/10 text-violet-100";
}

export function PanelChatEspecializado({ canal, modo = "integrado" }: Props) {
    const [datos, setDatos] = useState<EstadoCanalRespuesta | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [texto, setTexto] = useState("");
    const [enviando, setEnviando] = useState(false);
    const [aviso, setAviso] = useState<string | null>(null);
    const cuadroMensaje = useRef<HTMLTextAreaElement>(null);
    const [respuestaA, setRespuestaA] = useState<{ mensaje_id: string; archivo: string; version: string } | null>(null);

    const cargar = useCallback(async () => {
        try {
            const resp = await fetch(`/api/mando/canales-direccion?canal=${encodeURIComponent(canal)}`, {
                cache: "no-store",
            });
            if (!resp.ok) {
                throw new Error(`HTTP ${resp.status}`);
            }
            const json = (await resp.json()) as EstadoCanalRespuesta;
            setDatos(json);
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
        const id = window.setInterval(() => void cargar(), 12_000);
        return () => window.clearInterval(id);
    }, [cargar]);

    const enviar = async (e?: React.FormEvent, elegida?: string) => {
        if (e) e.preventDefault();
        const limpio = (elegida ?? texto).trim();
        if (!limpio || enviando) return;
        setEnviando(true);
        setAviso(null);
        try {
            const resp = await fetch("/api/mando/canales-direccion", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    canal,
                    texto: limpio,
                    origen: "metagenesis",
                    respuestaA: respuestaA ?? undefined,
                }),
            });
            const json = (await resp.json()) as {
                ok?: boolean;
                telegram_ok?: boolean;
                detalle?: string;
                error?: string;
            };
            if (!resp.ok || !json.ok) {
                throw new Error(json.error || json.detalle || `HTTP ${resp.status}`);
            }
            if (!elegida) setTexto("");
            setRespuestaA(null);
            setAviso(
                json.telegram_ok
                    ? "Publicación sincronizada con Telegram y el hilo local."
                    : `Guardado en hilo local (${json.detalle || "Telegram pendiente"}).`,
            );
            await cargar();
        } catch (err) {
            setAviso(err instanceof Error ? err.message : "No se pudo enviar el mensaje.");
        } finally {
            setEnviando(false);
        }
    };

    const conOpciones = idConOpcionesAbiertas(datos?.mensajes ?? []);

    const pedirCambio = (plantilla: string) => {
        setTexto(plantilla);
        cuadroMensaje.current?.focus();
    };

    const perfil = datos?.perfil;
    const nombre = perfil?.nombre ?? nombreDeCanal(canal);

    return (
        <div
            data-testid={`panel-canal-${canal}`}
            className={`flex flex-col gap-3 rounded-xl border border-white/10 bg-black/30 p-3 text-xs text-white/85 ${
                modo === "completo" ? "min-h-[540px]" : ""
            }`}
        >
            {canal === "audiovisual" ? <BarraHerramientasDisenoAbierto /> : null}
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-2.5">
                <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-white">
                            {nombre}
                        </span>
                        {datos?.vinculo ? (
                            <span
                                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${claseAcento(
                                    perfil?.tono ?? "sky",
                                )}`}
                            >
                                {datos.vinculo.telegramBot}
                            </span>
                        ) : null}
                        <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] ${
                                datos?.vinculo.sincronizado
                                    ? "border-emerald-400/30 bg-emerald-500/15 text-emerald-200"
                                    : "border-amber-400/30 bg-amber-500/15 text-amber-200"
                            }`}
                        >
                            {datos?.vinculo.sincronizado
                                ? `Hermes sincronizado (${datos.vinculo.hermesSesion?.slice(0, 12)}…)`
                                : "Sesión Hermes enlazándose"}
                        </span>
                    </div>
                    <p className="text-[11px] leading-relaxed text-white/65">
                        {perfil?.descripcion ?? "Cargando capacidades especializadas…"}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void cargar()}
                    className="cursor-pointer inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-white/80 hover:bg-white/10"
                >
                    <RefreshCw className="h-3 w-3" />
                    Actualizar
                </button>
            </div>

            {perfil ? (
                <div className="grid gap-2 md:grid-cols-2">
                    <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/90">
                            <Sparkles className="h-3.5 w-3.5 text-violet-300" />
                            <span>Capacidades y herramientas autoadaptativas</span>
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                            {perfil.herramientas.map((h) => (
                                <span
                                    key={h.id}
                                    title={h.regla ?? h.nombre}
                                    className="rounded-md border border-white/10 bg-black/30 px-2 py-0.5 text-[10px] text-white/80"
                                >
                                    {h.nombre}
                                </span>
                            ))}
                        </div>
                    </div>

                    <div className="rounded-lg border border-white/10 bg-white/[0.03] p-2.5 space-y-1.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-medium text-white/90">
                            <ShieldAlert className="h-3.5 w-3.5 text-amber-300" />
                            <span>Reglas operativas y estado en vivo</span>
                        </div>
                        <ul className="space-y-1 text-[10px] text-white/70">
                            {perfil.reglasClave.map((regla) => (
                                <li key={regla}>• {regla}</li>
                            ))}
                        </ul>
                        {datos?.produccion ? (
                            <div className="mt-1 flex flex-wrap gap-2 border-t border-white/10 pt-1.5 text-[10px] text-emerald-200/90">
                                <span>Alcance pendiente: {datos.produccion.alcance.pendientes}</span>
                                <span>Listas contactos: {datos.produccion.alcance.contactosListas} ({datos.produccion.alcance.contactosTotal})</span>
                                {datos.produccion.alcance.ultimoObjetivo ? (
                                    <span>Objetivo: {datos.produccion.alcance.ultimoObjetivo}</span>
                                ) : null}
                            </div>
                        ) : null}
                    </div>
                </div>
            ) : null}

            {perfil?.accionesRapidas.length ? (
                <div className="flex flex-wrap gap-1.5">
                    {perfil.accionesRapidas.map((atajo) => (
                        <button
                            key={atajo.id}
                            type="button"
                            onClick={() => setTexto(atajo.plantilla)}
                            title={atajo.descripcion}
                            className="cursor-pointer rounded-md border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] text-white/85 hover:bg-white/10"
                        >
                            {atajo.etiqueta}
                        </button>
                    ))}
                </div>
            ) : null}

            {error ? (
                <p className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-2 text-[11px] text-rose-200">
                    {error}
                </p>
            ) : null}

            <div className="max-h-72 overflow-y-auto rounded-lg border border-white/10 bg-black/40 p-2.5 space-y-2">
                {cargando && !datos ? (
                    <p className="text-[11px] text-white/55">Cargando historial sincronizado…</p>
                ) : datos?.mensajes.length ? (
                    datos.mensajes.map((m) => (
                        <div
                            key={m.id}
                            className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                                m.rol === "alex"
                                    ? "border-violet-400/30 bg-violet-500/10 text-violet-50"
                                    : "border-white/10 bg-white/[0.04] text-white/85"
                            }`}
                        >
                            <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-[10px] text-white/55">
                                <span className="font-medium text-white/75">
                                    {m.rol === "alex" ? "Tú" : m.de} {m.canal ? `· ${m.canal}` : ""}
                                </span>
                                {m.t ? (
                                    <span>
                                        {new Date(m.t * 1000).toLocaleTimeString("es-MX", {
                                            hour: "2-digit",
                                            minute: "2-digit",
                                        })}
                                    </span>
                                ) : null}
                            </div>
                            <TextoCanal texto={m.texto} />
                            {m.id === conOpciones && (
                                <OpcionesCanal texto={m.texto} ocupado={enviando} onElegir={(t) => void enviar(undefined, t)} />
                            )}

                            {m.contexto && (
                                <div className="mt-2 space-y-1 text-[10px] text-white/60 border-t border-white/10 pt-2">
                                    <div className="font-medium text-white/75">Contexto de entrega</div>
                                    <div className="grid gap-1 text-white/55">
                                        <div>Proyecto: {m.contexto.proyecto}</div>
                                        <div>Paso: {m.contexto.paso}</div>
                                        <div>Parte: {m.contexto.parte}</div>
                                        <div>Plan: {m.contexto.plan}</div>
                                        <div>Estado: {m.contexto.estado}</div>
                                        <div>Versión: {m.contexto.version}</div>
                                    </div>
                                </div>
                            )}

                            {m.nodos_sync && m.nodos_sync.length > 0 && (
                                <div className="mt-2 space-y-1 text-[10px] text-white/60 border-t border-white/10 pt-2">
                                    <div className="font-medium text-white/75">Nodos de sincronía</div>
                                    {m.nodos_sync.map((n, idx) => (
                                        <div key={idx} className="text-white/55">
                                            {n.nodo} — {n.estado}{n.detalle ? ` (${n.detalle})` : ""}
                                        </div>
                                    ))}
                                </div>
                            )}

                            {m.capa_permisos && (
                                <div className="mt-2 space-y-1 text-[10px] text-white/60 border-t border-white/10 pt-2">
                                    <div className="font-medium text-white/75">Capa de permisos</div>
                                    <div className="text-white/55">
                                        Capa: {m.capa_permisos.capa} — Visibilidad: {m.capa_permisos.visibilidad} — Acceso: {m.capa_permisos.acceso}
                                    </div>
                                    <div className="text-white/55">Propietario: {m.capa_permisos.propietario} — Raíz: {m.capa_permisos.ruta_raiz}</div>
                                </div>
                            )}

                            {(() => {
                                const enlaces = extraerEnlacesMensaje(m.texto);
                                const externos = enlaces.filter((e) => e.tipo === "externo").map((e) => e.url);
                                return externos.length > 0 ? (
                                    <div className="mt-2">
                                        <TarjetaEnlaceExterno urls={externos} />
                                    </div>
                                ) : null;
                            })()}

                            {m.archivos && m.archivos.length > 0 && (
                                <div className="mt-2 space-y-3">
                                    {m.archivos.map((adjunto) => (
                                        <VisorArchivoMensaje
                                            key={`${adjunto.nombre}-${adjunto.formato}-${adjunto.version ?? "v1"}`}
                                            adjunto={adjunto}
                                            onResponderArchivo={(a) =>
                                                setRespuestaA({
                                                    mensaje_id: m.id,
                                                    archivo: a.nombre,
                                                    version: a.version ?? "v1",
                                                })
                                            }
                                        />
                                    ))}
                                </div>
                            )}
                        </div>
                    ))
                ) : (
                    <p className="text-[11px] text-white/55">
                        Canal listo y enlazado. Escribe aquí o usa un atajo para iniciar una orden en este hilo sincronizado.
                    </p>
                )}

                {datos?.produccion?.ultimasPeticiones.length ? (
                    <div className="mt-2 rounded-lg border border-emerald-400/20 bg-emerald-500/5 p-2 text-[10px] text-emerald-100/80">
                        <div className="mb-1 font-medium text-emerald-200">
                            Últimos eventos recibidos en @StarSeed_Design_bot
                        </div>
                        {datos.produccion.ultimasPeticiones.slice(-4).map((linea, idx) => (
                            <div key={`${idx}-${linea.slice(0, 20)}`} className="truncate">
                                {linea}
                            </div>
                        ))}
                    </div>
                ) : null}
            </div>

            {aviso ? (
                <p role="status" className="text-[11px] text-emerald-200/90">
                    {aviso}
                </p>
            ) : null}

            {respuestaA && (
                <div className="flex items-center gap-2 rounded-lg border border-amber-400/30 bg-amber-500/10 p-2 text-[11px] text-amber-100">
                    <Reply className="h-3.5 w-3.5 flex-shrink-0" />
                    <span className="flex-1 truncate">
                        Respondiendo a <span className="font-medium">{respuestaA.archivo}</span> (v{respuestaA.version}) del mensaje {respuestaA.mensaje_id.slice(0, 8)}…
                    </span>
                    <button
                        type="button"
                        onClick={() => setRespuestaA(null)}
                        className="cursor-pointer text-amber-200 hover:text-amber-100"
                        aria-label="Cancelar respuesta"
                    >
                        ✕
                    </button>
                </div>
            )}

            <ArchivosCanal canal={canal} onPedirCambio={pedirCambio} />

            <form onSubmit={(e) => void enviar(e)} className="flex flex-col gap-2 sm:flex-row">
                <textarea
                    ref={cuadroMensaje}
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    rows={2}
                    placeholder={
                        canal === "audiovisual"
                            ? `Encarga a ${nombre}: diseño (Stitch/DESIGN.md), vídeo/motion, síntesis NotebookLM o borrador de promoción/contactos…`
                            : `Escribe una orden operativa para ${nombre} (Hermes y @starseed_puente_bot)…`
                    }
                    aria-label={`Mensaje para ${nombre}`}
                    className="min-h-[54px] flex-1 rounded-lg border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder:text-white/40 focus:border-violet-400/60 focus:outline-none"
                />
                <button
                    type="submit"
                    disabled={enviando || !texto.trim()}
                    className="cursor-pointer inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-45"
                >
                    <Send className="h-3.5 w-3.5" />
                    {enviando ? "Enviando…" : "Enviar"}
                </button>
            </form>

            <SeccionMemoriasCanal canal={canal} />
        </div>
    );
}
