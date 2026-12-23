"use client";

// Compartir por los medios de StarSeed OS: otra neurona (directo, sin límite de 50 MB), un chat, una publicación o el sistema.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Cpu, Loader2, Megaphone, MessageCircle, Send, Share2 } from "lucide-react";
import type { ArchivoEntrante } from "@/lib/abrir-con/entrada";
import { chatsParaCompartir, enviarAChat, enviarANeurona, neuronasParaCompartir, prepararPublicacion, type ChatParaCompartir, type ResultadoEnvio } from "@/lib/abrir-con/compartir";
import type { ConversacionNeurona } from "@/lib/mensajeria/neuronas/agrupar";
import { cn } from "@/lib/utils";
import { BOTON, CAMPO } from "./estilo";

interface Fila { id: string; nombre: string; detalle?: string; icono: typeof Cpu; enviar: (f: File) => Promise<ResultadoEnvio>; ver: string }

export function PanelCompartir({ archivo, buscar = "" }: { archivo: ArchivoEntrante; buscar?: string }) {
    const router = useRouter();
    const [neuronas, setNeuronas] = useState<ConversacionNeurona[] | null>(null);
    const [chats, setChats] = useState<ChatParaCompartir[] | null>(null);
    const [busca, setBusca] = useState(buscar);
    const [ocupado, setOcupado] = useState<string | null>(null);
    const [hechos, setHechos] = useState<Record<string, ResultadoEnvio>>({});
    const [aviso, setAviso] = useState<string | null>(null);

    useEffect(() => {
        let vivo = true;
        void neuronasParaCompartir().catch(() => []).then((n) => vivo && setNeuronas(n));
        void chatsParaCompartir().catch(() => []).then((c) => vivo && setChats(c));
        return () => {
            vivo = false;
        };
    }, []);
    useEffect(() => {
        setHechos({});
        setAviso(null);
    }, [archivo.id]);

    const filas = useMemo<Fila[]>(() => {
        const q = busca.trim().toLocaleLowerCase();
        return [
            ...(neuronas ?? []).map((n) => ({ id: n.clave, nombre: n.nombre, detalle: n.enLinea ? "Neurona · en línea" : `Neurona · ${n.detalle || "sin conexión ahora"}`, icono: Cpu, enviar: (f: File) => enviarANeurona(n, f), ver: `/messages?neurona=${encodeURIComponent(n.clave)}` })),
            ...(chats ?? []).map((c) => ({ id: c.id, nombre: c.nombre, detalle: "Chat", icono: MessageCircle, enviar: (f: File) => enviarAChat(c.id, f), ver: `/messages?hilo=${encodeURIComponent(c.id)}` })),
        ].filter((f) => !q || f.nombre.toLocaleLowerCase().includes(q));
    }, [neuronas, chats, busca]);

    const hacer = async (id: string, f: (a: File) => Promise<void>) => {
        setOcupado(id);
        setAviso(null);
        try {
            await f(await archivo.archivo());
        } catch (e) {
            // Cerrar el menú de compartir del sistema no es un fallo.
            if (!(e instanceof DOMException && e.name === "AbortError")) setAviso(e instanceof Error ? e.message : "No se pudo compartir.");
        } finally {
            setOcupado(null);
        }
    };
    const cargando = !neuronas || !chats;
    const sistema = typeof navigator !== "undefined" && typeof navigator.share === "function";

    return (
        <div className="flex flex-col gap-3 text-sm">
            <input className={cn(CAMPO, "cursor-text")} placeholder="Buscar neurona, persona o grupo" aria-label="Buscar a quién enviarlo" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <ul className="flex max-h-72 flex-col gap-1 overflow-y-auto" aria-busy={cargando}>
                {cargando && <li className="flex items-center gap-2 text-xs text-white/60"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Buscando tus neuronas y chats…</li>}
                {!cargando && filas.length === 0 && <li className="text-xs text-white/60">{busca ? "Nadie con ese nombre." : "Todavía no hay neuronas ni chats. Si no has iniciado sesión, hazlo para verlos."}</li>}
                {filas.map((f) => {
                    const h = hechos[f.id];
                    return (
                        <li key={f.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-white/10 px-2.5 py-2">
                            <f.icono className="h-4 w-4 shrink-0 text-white/60" aria-hidden />
                            <span className="min-w-0 flex-1">
                                <span className="block truncate text-white">{f.nombre}</span>
                                <span className={cn("block text-xs", h ? (h.ok ? "text-emerald-200" : "text-rose-200") : "truncate text-white/50")}>{h ? (h.ok ? h.consejo || h.motivo || "Enviado" : h.motivo || "No salió") : f.detalle}</span>
                            </span>
                            {h?.ok
                                ? <a href={f.ver} className={BOTON}>Ver</a>
                                : <button type="button" className={BOTON} disabled={!!ocupado} aria-label={`Enviar a ${f.nombre}`} onClick={() => void hacer(f.id, async (a) => { const r = await f.enviar(a); setHechos((v) => ({ ...v, [f.id]: r })); })}>
                                    {ocupado === f.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Send className="h-3.5 w-3.5" aria-hidden />} Enviar
                                </button>}
                        </li>
                    );
                })}
            </ul>
            <div className="flex flex-wrap gap-2">
                <button type="button" className={BOTON} disabled={!!ocupado} onClick={() => void hacer("publicar", async (a) => { const r = await prepararPublicacion(a); if (r.ok) router.push(r.ruta); else setAviso(r.motivo); })}>
                    {ocupado === "publicar" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Megaphone className="h-3.5 w-3.5" aria-hidden />} Crear publicación
                </button>
                {sistema && (
                    <button type="button" className={BOTON} disabled={!!ocupado} onClick={() => void hacer("sistema", async (a) => {
                        if (!navigator.canShare?.({ files: [a] })) throw new Error("Este aparato no deja compartir este tipo de archivo con otras apps.");
                        await navigator.share({ files: [a], title: a.name });
                    })}>
                        <Share2 className="h-3.5 w-3.5" aria-hidden /> Otras apps
                    </button>
                )}
            </div>
            <p className="text-xs text-white/50">A una neurona va cifrado y directo cuando se ven entre ellas (hasta 4 GB). En chats y publicaciones, hasta 50 MB.</p>
            {aviso && <p role="alert" className="text-xs text-rose-200">{aviso}</p>}
        </div>
    );
}
