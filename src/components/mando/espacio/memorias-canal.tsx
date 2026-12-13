"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronRight, ExternalLink, MessageSquarePlus, Pin, User, Bot } from "lucide-react";
import { analizarRuta, enlaceGitHub, type IdCanalEspacio } from "@/lib/canales/espacio-canal";
import { NIVELES, type ElementoMemoria, type IntegranteCanal, type NivelConElementos, type NivelPrioridad } from "@/lib/canales/memorias-canal";

interface Props {
    canal: IdCanalEspacio;
    /** Recibe el texto que se pone en el cuadro de mensaje del canal. No envía nada. */
    onPedirCambio?: (texto: string) => void;
}

interface Datos {
    integrantes: IntegranteCanal[];
    niveles: NivelConElementos[];
    generadoEn: string;
}

function haceCuanto(iso?: string, ahora = Date.now()): string {
    if (!iso) return "sin fecha";
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "sin fecha";
    const dias = Math.floor((ahora - ms) / 86_400_000);
    if (dias < 1) return "hoy";
    if (dias === 1) return "ayer";
    if (dias < 60) return `hace ${dias} días`;
    const meses = Math.floor(dias / 30);
    return meses < 24 ? `hace ${meses} meses` : `hace ${Math.floor(dias / 365)} años`;
}

export function MemoriasCanal({ canal, onPedirCambio }: Props) {
    const [datos, setDatos] = useState<Datos | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    const [filtro, setFiltro] = useState<string>("");
    const [abiertos, setAbiertos] = useState<Record<number, boolean>>({ 1: true, 2: true });

    const cargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const r = await fetch(`/api/mando/canales/memorias?canal=${encodeURIComponent(canal)}`, { cache: "no-store" });
            const j = (await r.json()) as Partial<Datos> & { ok?: boolean; error?: string };
            if (!r.ok || j.ok === false || !Array.isArray(j.niveles)) {
                throw new Error(j.error ?? "No se pudieron leer las memorias de este canal.");
            }
            setDatos({ integrantes: j.integrantes ?? [], niveles: j.niveles, generadoEn: j.generadoEn ?? "" });
        } catch (e) {
            setError(e instanceof Error && e.message ? e.message : "No se pudieron leer las memorias de este canal.");
        } finally {
            setCargando(false);
        }
    }, [canal]);

    useEffect(() => {
        setFiltro("");
        void cargar();
    }, [cargar]);

    const fijar = useCallback(
        async (id: string, nivel: NivelPrioridad | null) => {
            setAviso(null);
            try {
                const r = await fetch("/api/mando/canales/memorias", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ canal, id, nivel }),
                });
                const j = (await r.json()) as { ok?: boolean; error?: string };
                if (!r.ok || !j.ok) throw new Error(j.error ?? "No se pudo guardar la prioridad.");
                await cargar();
            } catch (e) {
                setAviso(e instanceof Error && e.message ? e.message : "No se pudo guardar la prioridad.");
            }
        },
        [canal, cargar],
    );

    const niveles = useMemo(() => {
        if (!datos) return [];
        return datos.niveles.map((n) => ({
            ...n,
            elementos: filtro ? n.elementos.filter((e) => e.de?.id === filtro) : n.elementos,
        }));
    }, [datos, filtro]);

    return (
        <section aria-label="Memorias y recuerdos del canal" className="flex flex-col gap-3 text-xs text-white/85">
            {cargando && !datos ? <p role="status" className="text-[11px] text-white/60">Leyendo las memorias del canal…</p> : null}
            {error ? (
                <p role="alert" className="rounded border border-rose-400/30 bg-rose-500/10 px-2 py-1.5 text-[11px] text-rose-100">
                    {error}{" "}
                    <button type="button" onClick={() => void cargar()} className="min-h-[32px] cursor-pointer underline">Reintentar</button>
                </p>
            ) : null}
            {aviso ? <p role="alert" className="rounded border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[11px] text-amber-100">{aviso}</p> : null}

            {datos ? (
                <>
                    <div>
                        <h3 className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-white/55">Quién lo escribe y lo usa</h3>
                        {datos.integrantes.length === 0 ? (
                            <p className="text-[11px] text-white/55">Sin dato: este canal no tiene directores ni agentes en el registro.</p>
                        ) : (
                            <ul className="flex flex-wrap gap-1.5" aria-label="Integrantes del canal">
                                {datos.integrantes.map((i) => (
                                    <li key={i.id}>
                                        <button
                                            type="button"
                                            aria-pressed={filtro === i.id}
                                            onClick={() => setFiltro(filtro === i.id ? "" : i.id)}
                                            title={i.servicio ? `Servicio ${i.servicio}` : undefined}
                                            className={`flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] transition-colors duration-150 ${
                                                filtro === i.id ? "border-violet-300/60 bg-violet-500/20 text-white" : "border-white/10 bg-black/20 text-white/75 hover:bg-white/5"
                                            }`}
                                        >
                                            {i.tipo === "director" ? <User className="h-3.5 w-3.5" aria-hidden /> : <Bot className="h-3.5 w-3.5" aria-hidden />}
                                            <span>{i.nombre}</span>
                                            <span className="text-[10px] text-white/45">{i.tipo === "director" ? "director" : "agente"}</span>
                                        </button>
                                    </li>
                                ))}
                            </ul>
                        )}
                        {filtro ? <p className="mt-1 text-[10px] text-white/50">Se muestran solo las memorias de la persona elegida. Toca de nuevo para ver todas.</p> : null}
                    </div>

                    {niveles.map((n) => {
                        const abierto = abiertos[n.nivel] ?? false;
                        return (
                            <div key={n.nivel} className="rounded-lg border border-white/10 bg-black/25">
                                <button
                                    type="button"
                                    aria-expanded={abierto}
                                    onClick={() => setAbiertos((a) => ({ ...a, [n.nivel]: !abierto }))}
                                    className="flex min-h-[44px] w-full cursor-pointer items-center gap-2 px-3 py-2 text-left text-xs font-medium hover:bg-white/5"
                                >
                                    {abierto ? <ChevronDown className="h-4 w-4 shrink-0" aria-hidden /> : <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />}
                                    <span className="flex-1">{n.nivel} · {n.nombre}</span>
                                    <span className="text-[10px] text-white/50">{n.elementos.length}</span>
                                </button>
                                {abierto ? (
                                    <div className="border-t border-white/10 p-2">
                                        <p className="mb-2 text-[11px] text-white/50">{n.ayuda}</p>
                                        {n.elementos.length === 0 ? (
                                            <p className="text-[11px] text-white/55">Este canal aún no tiene memorias en este nivel.</p>
                                        ) : (
                                            <ul className="flex flex-col gap-2">
                                                {n.elementos.map((e) => (
                                                    <Elemento key={e.id} canal={canal} e={e} onFijar={fijar} onPedirCambio={onPedirCambio} />
                                                ))}
                                            </ul>
                                        )}
                                    </div>
                                ) : null}
                            </div>
                        );
                    })}
                </>
            ) : null}
        </section>
    );
}

function Elemento({
    canal, e, onFijar, onPedirCambio,
}: {
    canal: IdCanalEspacio;
    e: ElementoMemoria;
    onFijar: (id: string, nivel: NivelPrioridad | null) => void;
    onPedirCambio?: (texto: string) => void;
}) {
    const enArchivos = e.ruta ? analizarRuta(canal, e.ruta).ok : false;
    const quien = e.de?.nombre ?? e.autor;
    return (
        <li className="rounded border border-white/10 bg-white/[0.03] p-2.5" data-testid="memoria-elemento">
            <div className="flex flex-wrap items-start gap-x-2 gap-y-1">
                <p className="min-w-0 flex-1 break-words text-xs font-medium text-white">
                    {e.fijada ? <Pin className="mr-1 inline h-3.5 w-3.5 text-violet-300" aria-label="Fijada por ti" /> : null}
                    {e.titulo}
                </p>
                <span className="text-[10px] text-white/45">{haceCuanto(e.modificado)}</span>
            </div>
            <p className="mt-0.5 text-[10px] text-white/50">
                {quien ? `De ${quien} · ` : ""}
                {e.ruta ? <code className="break-all">{e.ruta}{e.linea ? `:${e.linea}` : ""}</code> : "Del hilo del canal"}
            </p>
            {e.resumen ? <p className="mt-1 break-words text-[11px] text-white/70">{e.resumen}</p> : null}
            <p className="mt-1 text-[11px] italic text-white/55">{e.porque}</p>
            <div className="mt-2 flex flex-wrap items-center gap-2">
                <label className="flex items-center gap-1 text-[10px] text-white/55">
                    <span>Nivel</span>
                    <select
                        aria-label={`Fijar el nivel de «${e.titulo}»`}
                        defaultValue=""
                        onChange={(ev) => {
                            const v = ev.target.value;
                            ev.target.value = "";
                            if (v === "quitar") onFijar(e.id, null);
                            else if (v) onFijar(e.id, Number(v) as NivelPrioridad);
                        }}
                        className="min-h-[36px] cursor-pointer rounded border border-white/15 bg-black/40 px-1.5 text-[11px] text-white"
                    >
                        <option value="">Fijar otro nivel…</option>
                        {NIVELES.map((n) => <option key={n.nivel} value={n.nivel}>{n.nivel} · {n.nombre}</option>)}
                        {e.fijada ? <option value="quitar">Quitar la fijación</option> : null}
                    </select>
                </label>
                {e.ruta && e.enRepo ? (
                    <a
                        href={enlaceGitHub(e.ruta, false)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-[36px] cursor-pointer items-center gap-1 rounded border border-white/15 px-2 text-[11px] text-sky-200 hover:bg-white/5"
                    >
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Abrir
                    </a>
                ) : null}
                {onPedirCambio ? (
                    <button
                        type="button"
                        onClick={() => onPedirCambio(`Actualiza la memoria \`${e.ruta ?? e.titulo}\`: `)}
                        className="flex min-h-[36px] cursor-pointer items-center gap-1 rounded border border-white/15 px-2 text-[11px] hover:bg-white/5"
                    >
                        <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden /> Pedir un cambio
                    </button>
                ) : null}
            </div>
            {enArchivos ? <p className="mt-1 text-[10px] text-white/45">Para verla aquí mismo: pestaña Archivos, ruta <code className="break-all">{e.ruta}</code>.</p> : null}
            {e.ruta && !e.enRepo ? <p className="mt-1 text-[10px] text-white/45">Solo existe en la Mac de MetaGenesis (no está en GitHub).</p> : null}
        </li>
    );
}
