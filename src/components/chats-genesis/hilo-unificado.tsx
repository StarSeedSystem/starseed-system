"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Filter, MessageSquare, RefreshCw } from "lucide-react";
import { cn } from "@/lib/utils";

import type { ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import { fusionarMensajes, tipoUnificadoDe, fuentesLegibles, type FuenteCrossMedia, type MensajeUnificado } from "@/lib/chats-genesis/hilo-unificado";
import { horaMensaje } from "./hilo-direccion";
import { llegoPorGenesis, nombreDeAutor } from "./hilo-direccion";

const ETIQUETA_FUENTE: Record<FuenteCrossMedia, string> = {
    direccion: "Dirección",
    "hermes-avisos": "Hermes",
    peticiones: "Peticiones",
    "avisos-directores": "Avisos",
};

export interface HiloUnificadoPanelProps {
    cliente: ClienteChatsGenesis;
    esDueno: boolean;
}

export function HiloUnificadoPanel({ cliente, esDueno }: HiloUnificadoPanelProps) {
    const [mensajes, setMensajes] = useState<MensajeUnificado[]>([]);
    const [cargando, setCargando] = useState(true);
    const [fallo, setFallo] = useState<string | null>(null);
    const [filtro, setFiltro] = useState<FuenteCrossMedia | "todas">("todas");
    const [filtroAutor, setFiltroAutor] = useState<"todos" | "director" | "agente" | "persona">("todos");

    const cargar = useCallback(async () => {
        setCargando(true);
        const fuentes = fuentesLegibles(esDueno);
        const respuestas = await Promise.all(fuentes.map((f: FuenteCrossMedia) => cliente.feed({ fuente: f })));
        const listas = respuestas.flatMap((r) => (r.ok ? [r.registros] : []));
        setMensajes(fusionarMensajes(listas));
        setFallo(listas.length === 0 ? "La puerta de datos del A1 no responde: no hay copia que mostrar." : null);
        setCargando(false);
    }, [cliente, esDueno]);

    useEffect(() => { void cargar(); }, [cargar]);

    const visibles = useMemo(() => {
        let resultado = mensajes;
        if (filtro !== "todas") {
            resultado = resultado.filter((m) => m.fuente === filtro);
        }
        if (filtroAutor !== "todos") {
            resultado = resultado.filter((m) => {
                const rol = m.metadata?.rol as string | undefined;
                if (filtroAutor === "director") return rol === "director";
                if (filtroAutor === "agente") return rol === "agente";
                if (filtroAutor === "persona") return rol === "alex" || rol === "director";
                return true;
            });
        }
        return resultado;
    }, [mensajes, filtro, filtroAutor]);

    return (
        <section aria-label="Hilo único de dirección" data-testid="hilo-unico" className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
            <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px]">
                <span className="font-medium text-white/60">Fuente:</span>
                <button type="button" aria-pressed={filtro === "todas"} onClick={() => setFiltro("todas")} className={cn("cursor-pointer rounded-md border px-2 py-0.5 transition-colors", filtro === "todas" ? "border-emerald-400/60 bg-emerald-500/20 text-white" : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white")}>Todas</button>
                {fuentesLegibles(esDueno).map((f: FuenteCrossMedia) => (
                    <button key={f} type="button" aria-pressed={filtro === f} onClick={() => setFiltro(f)} className={cn("cursor-pointer rounded-md border px-2 py-0.5 transition-colors", filtro === f ? "border-emerald-400/60 bg-emerald-500/20 text-white" : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white")}>{ETIQUETA_FUENTE[f]}</button>
                ))}
                <span className="mx-1 text-white/30">|</span>
                <span className="font-medium text-white/60">Autor:</span>
                {(["todos", "director", "agente", "persona"] as const).map((a) => (
                    <button key={a} type="button" aria-pressed={filtroAutor === a} onClick={() => setFiltroAutor(a)} className={cn("cursor-pointer rounded-md border px-2 py-0.5 transition-colors", filtroAutor === a ? "border-violet-400/60 bg-violet-500/20 text-violet-100" : "border-white/10 text-white/70 hover:bg-white/5 hover:text-white")}>
                        {a === "todos" ? "Todos" : a.charAt(0).toUpperCase() + a.slice(1)}
                    </button>
                ))}
                <button type="button" onClick={() => void cargar()} disabled={cargando} className="ml-auto cursor-pointer rounded-md border border-white/15 px-2 py-0.5 text-white/70 hover:bg-white/10 disabled:opacity-40"><RefreshCw className="h-3 w-3" aria-hidden /> Actualizar</button>
            </div>
            {fallo ? <p role="status" data-testid="hilo-unico-fallo" className="shrink-0 rounded-lg border border-amber-400/30 bg-amber-500/10 px-3 py-2 text-[12px] leading-snug text-amber-100">{fallo}</p> : null}
            <div role="log" aria-label="Mensajes del hilo único" className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain rounded-xl border border-white/5 bg-black/20 p-2">
                {cargando ? (
                    <p role="status" className="p-2 text-[12px] text-white/50">Leyendo la copia de las cuatro fuentes…</p>
                ) : visibles.length === 0 ? (
                    <p data-testid="hilo-unico-vacio" className="p-2 text-[12px] text-white/50">Sin mensajes en esta fuente.</p>
                ) : (
                    <div className="mt-auto flex flex-col gap-2">
                            {visibles.map((m) => {
                                const rol = m.metadata?.rol as string | undefined;
                                return (
                                    <article key={m.id} data-testid="mensaje-unificado" className={cn("rounded-xl border p-3 text-xs", m.esDeAlex ? "ml-auto max-w-[92%] border-cyan-400/30 bg-cyan-500/10 sm:max-w-[85%]" : "mr-auto max-w-[92%] border-violet-500/20 bg-zinc-900/70 sm:max-w-[85%]")}>
                                        <header className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <span className={cn("font-semibold", m.esDeAlex ? "text-cyan-200" : "text-violet-200")}>{m.esDeAlex ? "Tú" : m.origen}</span>
                                            <span data-testid="fuente-badge" className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[10px] text-white/70">{ETIQUETA_FUENTE[m.fuente]}</span>
                                            <span className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[10px] text-white/70">{rol === "director" ? "Director" : rol === "agente" ? "Agente" : "Persona"}</span>
                                            {m.tipoUnificado !== "mensaje" ? <span className="rounded border border-amber-400/30 bg-amber-500/10 px-1.5 py-0.5 text-[10px] text-amber-100">{m.tipoUnificado}</span> : null}
                                            <span className="ml-auto text-[10px] text-white/40">{horaMensaje(m.t, Date.now())}</span>
                                        </header>
                                        <p className="mt-2 whitespace-pre-line break-words text-white/90 [overflow-wrap:anywhere]">{m.texto}</p>
                                    </article>
                                );
                            })}
                    </div>
                )}
            </div>
        </section>
    );
}

export default HiloUnificadoPanel;
