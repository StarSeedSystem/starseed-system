"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
    ChevronDown,
    ChevronUp,
    Copy,
    Filter,
    Maximize2,
    MessageSquare,
    MoreHorizontal,
    Pin,
    Search,
    Settings,
    X,
} from "lucide-react";
import { cn } from "@/lib/utils";

import { useFeedEspejo, type RegistroEspejo, type ChatVisto, useAhora } from "./cabecera-espejo";
import { llegoPorGenesis, nombreDeAutor, horaMensaje } from "./hilo-direccion";
import type { ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import type { CatalogoCanon } from "@/lib/chats-genesis/canon";
import type { AparatoLocal } from "@/lib/chats-genesis/firma-aparato";
import { Hoja } from "./hoja";
import { MessageRenderer } from "@/components/aurora/message-renderer";

type FiltroAutor = "todos" | "director" | "agente" | "persona";

const TONO_CANAL: Record<string, string> = {
    principal: "violet",
    general: "sky",
    audiovisual: "emerald",
};

function MensajeFullscreen({ mensaje, ahora, esDueno, onAccion }: {
    mensaje: RegistroEspejo;
    ahora: number;
    esDueno: boolean;
    onAccion: (mensaje: RegistroEspejo, accion: "responder" | "citar" | "copiar" | "fijar") => void;
}) {
    const esAlex = mensaje.rol === "alex";
    const esSistema = mensaje.rol === "sistema";
    const esAviso = mensaje.tipo === "aviso";
    const autor = esAlex ? "Tú" : nombreDeAutor(mensaje.de);
    const colorBorde = esAlex ? "border-cyan-400/30 bg-cyan-500/10" : esAviso ? "border-amber-400/35 bg-amber-500/10" : "border-violet-500/20 bg-zinc-900/70";
    const colorTexto = esAlex ? "text-cyan-50" : esAviso ? "text-amber-50" : "text-zinc-100";

    return (
        <article
            data-testid="mensaje-fullscreen"
            data-autor={esAlex ? "alex" : mensaje.de}
            className={cn(
                "rounded-xl border p-4 max-w-[90%]",
                esAlex ? "ml-auto" : "mr-auto",
                colorBorde,
            )}
        >
            <header className="flex flex-wrap items-center gap-2 mb-2 text-[11px] text-white/60">
                <span className={cn("font-semibold", esAlex ? "text-cyan-200" : esAviso ? "text-amber-100" : "text-violet-200")}>{autor}</span>
                {llegoPorGenesis(mensaje) && (
                    <span className="rounded border border-cyan-400/30 bg-cyan-400/15 px-1.5 py-0.5 text-[10px] text-cyan-100">vía Genesis</span>
                )}
                {esAviso && <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-100">aviso</span>}
                <span className="ml-auto">{horaMensaje(mensaje.t, ahora)}</span>
                <button
                    type="button"
                    aria-label="Acciones del mensaje"
                    onClick={(e) => { e.stopPropagation(); onAccion(mensaje, "copiar"); }}
                    className="grid size-8 cursor-pointer place-items-center rounded-lg border border-white/10 text-white/60 hover:bg-white/10 hover:text-white"
                >
                    <MoreHorizontal className="size-4" />
                </button>
            </header>
            <div className="prose-chat text-[14px] leading-relaxed break-words [overflow-wrap:anywhere]">
                <MessageRenderer text={mensaje.texto} media={false} />
            </div>
        </article>
    );
}

function MenuAcciones({ mensaje, onCerrar, onAccion }: {
    mensaje: RegistroEspejo;
    onCerrar: () => void;
    onAccion: (mensaje: RegistroEspejo, accion: "responder" | "citar" | "copiar" | "fijar") => void;
}) {
    return (
        <div
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 w-full max-w-md animate-in fade-in slide-up-from-bottom-2 duration-200"
            role="menu"
            aria-label="Acciones del mensaje"
        >
            <div className="rounded-2xl border border-white/10 bg-black/95 backdrop-blur-xl p-2 shadow-2xl">
                {[
                    { accion: "responder" as const, icono: MessageSquare, label: "Responder" },
                    { accion: "citar" as const, icono: MessageSquare, label: "Citar" },
                    { accion: "copiar" as const, icono: Copy, label: "Copiar texto" },
                    { accion: "fijar" as const, icono: Pin, label: "Fijar mensaje" },
                ].map(({ accion, icono: Icono, label }) => (
                    <button
                        key={accion}
                        type="button"
                        role="menuitem"
                        onClick={() => { onAccion(mensaje, accion); onCerrar(); }}
                        className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-3 py-2.5 text-left text-white/90 hover:bg-white/10"
                    >
                        <Icono className="h-5 w-5 text-white/60" aria-hidden />
                        {label}
                    </button>
                ))}
                <button
                    type="button"
                    onClick={onCerrar}
                    className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-lg px-3 py-2 text-white/60 hover:bg-white/10 hover:text-white mt-1"
                >
                    Cancelar
                </button>
            </div>
        </div>
    );
}

export interface HiloPantallaCompletaProps {
    cliente: ClienteChatsGenesis;
    abierta: boolean;
    onCerrar: () => void;
    catalogo?: CatalogoCanon | null;
    aparato?: AparatoLocal | null;
    esDueno: boolean;
    canalId?: string;
    fuente?: string;
}

export function HiloPantallaCompleta({
    cliente,
    abierta,
    onCerrar,
    catalogo = null,
    aparato = null,
    esDueno = false,
    canalId = "direccion",
    fuente = "direccion",
}: HiloPantallaCompletaProps) {
    const feed = useFeedEspejo(cliente, fuente);
    const ahora = useAhora(1000);
    const [filtroAutor, setFiltroAutor] = useState<FiltroAutor>("todos");
    const [busqueda, setBusqueda] = useState("");
    const [menuAbierto, setMenuAbierto] = useState<RegistroEspejo | null>(null);
    const [ajustesAbiertos, setAjustesAbiertos] = useState(false);
    const logRef = useRef<HTMLDivElement>(null);
    const pegadoRef = useRef(true);

    const mensajes = feed.registros;

    const mensajesFiltrados = useMemo(() => {
        let resultado = mensajes;
        if (busqueda.trim()) {
            const q = busqueda.trim().toLowerCase();
            resultado = resultado.filter((m) => m.texto.toLowerCase().includes(q));
        }
        if (filtroAutor !== "todos") {
            resultado = resultado.filter((m) => {
                if (filtroAutor === "director") return m.rol === "director";
                if (filtroAutor === "agente") return m.rol === "agente";
                if (filtroAutor === "persona") return m.rol === "alex" || m.rol === "director";
                return true;
            });
        }
        return resultado;
    }, [mensajes, busqueda, filtroAutor]);

    const bajar = useCallback(() => {
        pegadoRef.current = true;
        if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    }, []);

    const alDesplazar = useCallback(() => {
        const nodo = logRef.current;
        if (!nodo) return;
        pegadoRef.current = nodo.scrollHeight - nodo.scrollTop - nodo.clientHeight <= 80;
    }, []);

    useEffect(() => {
        if (pegadoRef.current && logRef.current) {
            logRef.current.scrollTop = logRef.current.scrollHeight;
        }
    }, [mensajesFiltrados.length]);

    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.key === "Escape") {
                e.preventDefault();
                onCerrar();
            }
        };
        window.addEventListener("keydown", onKey);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            window.removeEventListener("keydown", onKey);
            document.body.style.overflow = prevOverflow;
        };
    }, [abierta, onCerrar]);

    if (!abierta) return null;

    const tono = TONO_CANAL[canalId] ?? "violet";
    const tonoClases = {
        violet: { borde: "border-violet-400/30", fondo: "bg-violet-500/10", texto: "text-violet-200", boton: "bg-violet-600 hover:bg-violet-500" },
        sky: { borde: "border-sky-400/30", fondo: "bg-sky-500/10", texto: "text-sky-200", boton: "bg-sky-600 hover:bg-sky-500" },
        emerald: { borde: "border-emerald-400/30", fondo: "bg-emerald-500/10", texto: "text-emerald-200", boton: "bg-emerald-600 hover:bg-emerald-500" },
    }[tono] ?? { borde: "border-violet-400/30", fondo: "bg-violet-500/10", texto: "text-violet-200", boton: "bg-violet-600 hover:bg-violet-500" };

    return createPortal(
        <div
            className="fixed inset-0 z-[9999] flex flex-col"
            role="dialog"
            aria-modal="true"
            aria-label="Chat a pantalla completa"
        >
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={onCerrar} aria-hidden />
            <div className="relative z-10 flex flex-1 flex-col max-w-5xl mx-auto w-full h-full max-h-[100dvh] rounded-t-2xl sm:rounded-2xl sm:max-h-[90dvh] sm:m-4 border border-white/10 bg-[#0a0e1a] shadow-2xl overflow-hidden flex-col">
                <div className={cn("flex shrink-0 items-center justify-between gap-3 border-b border-white/10 px-4 py-3", tonoClases.borde)}>
                    <div className="flex items-center gap-3 min-w-0">
                        <div className={cn("grid size-10 shrink-0 place-items-center rounded-lg", tonoClases.fondo)}>
                            <Maximize2 className={cn("h-5 w-5", tonoClases.texto)} aria-hidden />
                        </div>
                        <div className="min-w-0">
                            <h3 className="truncate text-base font-semibold text-white">Pantalla completa</h3>
                            <p className="truncate text-[12px] text-white/50">{fuente} · {mensajesFiltrados.length} mensajes</p>
                        </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                        <button
                            type="button"
                            onClick={() => setAjustesAbiertos(true)}
                            aria-label="Ajustes del chat"
                            className="grid size-9 cursor-pointer place-items-center rounded-lg border border-white/10 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                        >
                            <Settings className="h-4 w-4" aria-hidden />
                        </button>
                        <button
                            type="button"
                            onClick={onCerrar}
                            aria-label="Cerrar pantalla completa (Esc)"
                            className="grid size-9 cursor-pointer place-items-center rounded-lg border border-white/10 text-white/60 transition-colors hover:bg-white/10 hover:text-white"
                        >
                            <X className="h-4 w-4" aria-hidden />
                        </button>
                    </div>
                </div>

                <div className="flex shrink-0 flex-wrap gap-2 border-b border-white/5 px-3 py-2 bg-white/[0.02]">
                    <div className="relative flex-1 min-w-[200px] max-w-xs">
                        <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-white/30" aria-hidden />
                        <input
                            type="search"
                            placeholder="Buscar en el hilo…"
                            value={busqueda}
                            onChange={(e) => setBusqueda(e.target.value)}
                            className="w-full rounded-lg border border-white/10 bg-black/30 pl-9 pr-3 py-1.5 text-sm text-white placeholder:text-white/30 outline-none focus:border-white/30"
                            aria-label="Buscar en el hilo"
                        />
                    </div>
                    <div className="flex items-center gap-1.5" role="group" aria-label="Filtrar por autor">
                        <Filter className="h-4 w-4 shrink-0 text-white/40" aria-hidden />
                        {(["todos", "director", "agente", "persona"] as FiltroAutor[]).map((f) => (
                            <button
                                key={f}
                                type="button"
                                role="radio"
                                aria-checked={filtroAutor === f}
                                onClick={() => setFiltroAutor(f)}
                                className={cn(
                                    "cursor-pointer rounded-full border px-2.5 py-1 text-xs transition-colors whitespace-nowrap",
                                    filtroAutor === f
                                        ? `${tonoClases.borde} ${tonoClases.fondo} ${tonoClases.texto}`
                                        : "border-white/10 text-white/60 hover:bg-white/5 hover:text-white",
                                )}
                            >
                                {f === "todos" ? "Todos" : f.charAt(0).toUpperCase() + f.slice(1)}
                            </button>
                        ))}
                    </div>
                </div>

                <div
                    ref={logRef}
                    role="log"
                    aria-label="Mensajes del chat"
                    onScroll={alDesplazar}
                    className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain p-4 space-y-3"
                >
                    {feed.cargado && mensajesFiltrados.length === 0 ? (
                        <p className="flex-1 text-center text-white/50 py-8">
                            {busqueda ? `Sin resultados para «${busqueda}»` : mensajes.length === 0 ? "Sin mensajes en este chat" : "Ningún mensaje coincide con los filtros"}
                        </p>
                    ) : (
                        <div className="mt-auto flex flex-col gap-3">
                            {mensajesFiltrados.map((m) => (
                                <MensajeFullscreen
                                    key={m.id}
                                    mensaje={m}
                                    ahora={ahora}
                                    esDueno={esDueno}
                                    onAccion={(mensaje, accion) => {
                                        if (accion === "copiar") {
                                            navigator.clipboard.writeText(mensaje.texto);
                                        }
                                        setMenuAbierto(accion !== "copiar" ? mensaje : null);
                                    }}
                                />
                            ))}
                        </div>
                    )}
                </div>

                {!pegadoRef.current && (
                    <button
                        type="button"
                        onClick={bajar}
                        aria-label="Bajar al último mensaje"
                        className="absolute bottom-4 right-4 flex cursor-pointer items-center gap-1.5 rounded-full border border-violet-400/60 bg-violet-600/90 px-3 py-1.5 text-sm font-medium text-white shadow-lg"
                    >
                        <ChevronDown className="h-4 w-4" aria-hidden />
                        Último
                    </button>
                )}

                {menuAbierto && (
                    <MenuAcciones
                        mensaje={menuAbierto}
                        onCerrar={() => setMenuAbierto(null)}
                        onAccion={(m, a) => { console.log(a, m); }}
                    />
                )}

                <Hoja
                    titulo="Ajustes del chat"
                    abierta={ajustesAbiertos}
                    onCerrar={() => setAjustesAbiertos(false)}
                    completa
                >
                    <div className="space-y-4">
                        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                            <h4 className="mb-3 text-sm font-semibold text-white">Notificaciones</h4>
                            <label className="flex cursor-pointer items-center gap-3">
                                <input type="checkbox" className="size-4 accent-violet-500" defaultChecked />
                                <span className="text-white/80">Notificaciones de nuevos mensajes</span>
                            </label>
                            <label className="mt-2 flex cursor-pointer items-center gap-3">
                                <input type="checkbox" className="size-4 accent-violet-500" />
                                <span className="text-white/80">Solo menciones y respuestas</span>
                            </label>
                        </section>
                        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                            <h4 className="mb-3 text-sm font-semibold text-white">Apariencia</h4>
                            <label className="flex cursor-pointer items-center gap-3">
                                <input type="checkbox" className="size-4 accent-violet-500" defaultChecked />
                                <span className="text-white/80">Modo oscuro (sistema)</span>
                            </label>
                            <label className="mt-2 flex cursor-pointer items-center gap-3">
                                <input type="checkbox" className="size-4 accent-violet-500" />
                                <span className="text-white/80">Compactar mensajes</span>
                            </label>
                        </section>
                        <section className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
                            <h4 className="mb-3 text-sm font-semibold text-white">Datos</h4>
                            <button type="button" className="cursor-pointer rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70 hover:bg-white/10 hover:text-white">
                                Exportar conversación (JSON)
                            </button>
                            <button type="button" className="mt-2 cursor-pointer rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white/70 hover:bg-white/10 hover:text-white">
                                Exportar conversación (Markdown)
                            </button>
                            <button type="button" className="mt-2 cursor-pointer rounded-lg border border-rose-400/30 bg-rose-500/10 px-3 py-2 text-sm text-rose-200 hover:bg-rose-500/20">
                                Limpiar historial local
                            </button>
                        </section>
                    </div>
                </Hoja>
            </div>
        </div>,
        document.body,
    );
}

export default HiloPantallaCompleta;
