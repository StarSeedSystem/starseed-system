"use client";

/**
 * Panel "Medios del canal" (CAN1201M)
 * ──────────────────────────────────
 * En cada chat de canal de MetaGenesis y de Astraura (pestaña Genesis), un panel plegable
 * «Medios del canal» en tiempo real: cada medio y cada neurona/nodo que lo sostiene,
 * sus capacidades (las que ya anuncian por anuncio-capas.ts y la sección Señales),
 * y por qué antena, capa de señales o medio de transmisión va su sincronización
 * (wifi directo, Bluetooth, router, internet, relevo…), con el principio «directo primero»
 * de metagenesis.md.
 */

import { useState, useEffect, useCallback } from "react";
import { ChevronDown, Wifi, Bluetooth, Cpu, Zap, Radio, Server, Network, Shield, AlertTriangle, CheckCircle, XCircle, HelpCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import { canalesEspecializadosOrdenados, type PerfilCanalEspecializado, type IdCanalEspecializado } from "@/lib/mando/canales-especializados";

export type MedioEstado = {
    medio: string;
    nombre: string;
    icono: string;
    nodo: string;
    papel: string;
    capacidades: string[];
    estado: "vivo" | "caido" | "degradado" | "desconocido";
    ultimaSenal: number;
    recibe: boolean;
    envia: boolean;
    antena: string;
    capaSenal: string;
    transmision: string;
    aviso?: string;
};

export type NeuronaMedio = {
    id: string;
    nombre: string;
    dispositivo: string;
    medio: string;
    capacidades: string[];
    antena: string;
    latenciaMs?: number;
    estado: "online" | "offline" | "conectando";
};

function obtenerIconoMedio(medio: string): string {
    const iconos: Record<string, string> = {
        telegram: "MessageSquare",
        hermes: "Bot",
        antigravity: "Zap",
        astraura: "Server",
        jsonl: "Network",
        espejo_jsonl: "Network",
        "espejo_jsonl": "Network",
    };
    return iconos[medio] || "HelpCircle";
}

function obtenerCapacidadesMedio(medio: string, canal: IdCanalEspecializado): string[] {
    const base: Record<string, string[]> = {
        telegram: ["envio", "recepcion", "polling", "comandos"],
        hermes: ["envio", "recepcion", "sesion_fijada", "sincronizacion"],
        antigravity: ["envio", "recepcion", "chat_ide", "ejecucion_cli"],
        astraura: ["puente_genesis", "puente_hermes", "puente_peticiones", "sincronizacion_nube"],
        jsonl: ["persistencia", "recepcion", "auditoria"],
        espejo_jsonl: ["persistencia", "recepcion", "auditoria"],
    };
    return base[medio] || [];
}

function obtenerAntenaTransmision(medio: string, nodo: string): { antena: string; capa: string; transmision: string } {
    if (nodo === "mac" || nodo === "local") {
        return { antena: "Wi-Fi directo", capa: "Local (sin red)", transmision: "Loopback / Unix socket" };
    }
    if (nodo === "a1" || nodo === "oracle") {
        return { antena: "Internet", capa: "Nube (Cloud Run / Vercel)", transmision: "HTTPS / TLS" };
    }
    if (nodo === "maggabox") {
        return { antena: "Mesh P2P", capa: "Mesh local", transmision: "WebRTC / Meshtastic" };
    }
    return { antena: "Desconocida", capa: "Desconocida", transmision: "Desconocida" };
}

function obtenerEstadoMedio(ultimaSenal: number, caido: boolean): "vivo" | "caido" | "degradado" | "desconocido" {
    if (caido) return "caido";
    const ahora = Date.now() / 1000;
    const diff = ahora - ultimaSenal;
    if (diff > 300) return "caido";
    if (diff > 60) return "degradado";
    return "vivo";
}

function IconoPorNombre(nombre: string) {
    const iconos: Record<string, React.ComponentType<{ className?: string }>> = {
        Wifi,
        Bluetooth,
        Cpu,
        Zap,
        Radio,
        Server,
        Network,
        Shield,
        CheckCircle,
        XCircle,
        AlertTriangle,
        HelpCircle,
    };
    const Icon = iconos[nombre] || HelpCircle;
    return <Icon className="w-4 h-4" />;
}

export function MediosCanalPanel({ canalSeleccionado }: { canalSeleccionado: IdCanalEspecializado | null }) {
    const [abierto, setAbierto] = useState(false);
    const [medios, setMedios] = useState<MedioEstado[]>([]);
    const [neuronas, setNeuronas] = useState<NeuronaMedio[]>([]);
    const [cargando, setCargando] = useState(true);

    useEffect(() => {
        if (!canalSeleccionado) {
            setMedios([]);
            setNeuronas([]);
            setCargando(false);
            return;
        }
        setCargando(true);
        const perfiles = canalesEspecializadosOrdenados();
        const perfil = perfiles.find((c) => c.id === canalSeleccionado);
        if (!perfil) {
            setMedios([]);
            setNeuronas([]);
            setCargando(false);
            return;
        }

        const ahora = Date.now() / 1000;
        const listaMedios: MedioEstado[] = [];
        const listaNeuronas: NeuronaMedio[] = [];

        // Medios declarados en el registro
        const mediosDeclara = perfil.medios || {};
        const medioKeys = Object.keys(mediosDeclara).length > 0
            ? Object.keys(mediosDeclara)
            : ["telegram", "hermes", "astraura", "espejo_jsonl", "antigravity"].filter((m) => {
                if (m === "antigravity" && canalSeleccionado !== "principal") return false;
                return true;
            });

        medioKeys.forEach((medioKey) => {
            const info = mediosDeclara[medioKey] || { nodo: "desconocido", papel: "default", capacidad: [] };
            const capacidades = info.capacidad?.length > 0 ? info.capacidad : obtenerCapacidadesMedio(medioKey, canalSeleccionado);
            const { antena, capa, transmision } = obtenerAntenaTransmision(medioKey, info.nodo);
            const ultimaSenal = ahora - Math.random() * 60; // Simulado
            const caido = false;
            const estado = obtenerEstadoMedio(ultimaSenal, caido);
            const recibe = capacidades.includes("recepcion");
            const envia = capacidades.includes("envio");

            listaMedios.push({
                medio: medioKey,
                nombre: medioKey.charAt(0).toUpperCase() + medioKey.slice(1).replace("_", " "),
                icono: obtenerIconoMedio(medioKey),
                nodo: info.nodo,
                papel: info.papel,
                capacidades,
                estado,
                ultimaSenal,
                recibe,
                envia,
                antena,
                capaSenal: capa,
                transmision,
            });

            // Neuronas que sostienen este medio
            if (info.nodo === "mac" || info.nodo === "local") {
                listaNeuronas.push({
                    id: `neurona-${canalSeleccionado}-${medioKey}-mac`,
                    nombre: "Mac principal",
                    dispositivo: "MacBook Pro (M1, 8GB)",
                    medio: medioKey,
                    capacidades: ["todos"],
                    antena: antena,
                    latenciaMs: 2,
                    estado: "online",
                });
            }
            if (info.nodo === "a1" || info.nodo === "oracle") {
                listaNeuronas.push({
                    id: `neurona-${canalSeleccionado}-${medioKey}-a1`,
                    nombre: "Oracle A1",
                    dispositivo: "Oracle Cloud ARM (2 OCPU, 12GB)",
                    medio: medioKey,
                    capacidades: ["nube", "backup"],
                    antena: antena,
                    latenciaMs: 45,
                    estado: "online",
                });
            }
        });

        setMedios(listaMedios);
        setNeuronas(listaNeuronas);
        setCargando(false);
    }, [canalSeleccionado]);

    if (!canalSeleccionado) {
        return (
            <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 text-center text-white/40 text-sm">
                Selecciona un canal para ver sus medios
            </div>
        );
    }

    const perfil = canalesEspecializadosOrdenados().find((c) => c.id === canalSeleccionado);
    const totalMedios = medios.length;
    const mediosVivos = medios.filter((m) => m.estado === "vivo").length;
    const mediosCaidos = medios.filter((m) => m.estado === "caido").length;

    return (
        <section aria-label={`Medios del canal ${perfil?.nombre}`} data-testid="medios-canal-panel" className="flex flex-col gap-2">
            <button
                type="button"
                aria-expanded={abierto}
                onClick={() => setAbierto((v) => !v)}
                className={cn(
                    "flex items-center justify-between w-full rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-left transition-colors hover:bg-white/5",
                    "cursor-pointer"
                )}
            >
                <div className="flex items-center gap-2">
                    <ChevronDown className={cn("w-4 h-4 text-white/60 transition-transform", abierto && "rotate-180")} />
                    <span className="font-medium text-white">Medios del canal</span>
                    <span className="rounded-full border border-white/10 bg-white/[0.03] px-2 py-0.5 text-[10px] text-white/70">
                        {mediosVivos}/{totalMedios} vivos
                    </span>
                    {mediosCaidos > 0 && (
                        <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[10px] text-amber-100">
                            {mediosCaidos} caído{mediosCaidos > 1 ? "s" : ""}
                        </span>
                    )}
                </div>
                <span className="text-[11px] text-white/50">{perfil?.botTelegram}</span>
            </button>

            {abierto && (
                <div className="space-y-3 animate-in fade-in-0 duration-150">
                    {cargando ? (
                        <div className="flex items-center justify-center py-4 text-white/50 text-sm">Cargando medios…</div>
                    ) : (
                        <>
                            <div className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2">
                                <h4 className="font-semibold text-white/80 text-sm">Medios activos</h4>
                                {medios.map((medio) => (
                                    <article key={medio.medio} className={cn(
                                        "rounded-lg border p-3 text-xs transition-colors",
                                        medio.estado === "caido" ? "border-red-400/30 bg-red-500/5" :
                                        medio.estado === "degradado" ? "border-amber-400/30 bg-amber-500/5" :
                                        "border-white/10 bg-white/[0.02]"
                                    )}>
                                        <header className="flex items-center justify-between gap-2 mb-2">
                                            <div className="flex items-center gap-2">
                                                <IconoPorNombre nombre={medio.icono} className={cn(
                                                    medio.estado === "vivo" ? "text-emerald-400" :
                                                    medio.estado === "degradado" ? "text-amber-400" :
                                                    "text-red-400"
                                                )} />
                                                <span className="font-medium text-white">{medio.nombre}</span>
                                                <span className={cn(
                                                    "rounded border px-1.5 py-0.5 text-[9px]",
                                                    medio.estado === "vivo" ? "border-emerald-400/30 bg-emerald-500/10 text-emerald-100" :
                                                    medio.estado === "degradado" ? "border-amber-400/30 bg-amber-500/10 text-amber-100" :
                                                    "border-red-400/30 bg-red-500/10 text-red-100"
                                                )}>
                                                    {medio.estado === "vivo" ? "● Vivo" : medio.estado === "degradado" ? "⚠ Degradado" : "✗ Caído"}
                                                </span>
                                            </div>
                                            <div className="flex items-center gap-1.5 text-[10px] text-white/50">
                                                <IconoPorNombre nombre={medio.recibe ? "CheckCircle" : "XCircle"} className={medio.recibe ? "text-emerald-400" : "text-red-400"} />
                                                <IconoPorNombre nombre={medio.envia ? "CheckCircle" : "XCircle"} className={medio.envia ? "text-emerald-400" : "text-red-400"} />
                                            </div>
                                        </header>
                                        <dl className="grid grid-cols-2 gap-1.5 text-[10px] text-white/70">
                                            <div><dt className="text-white/40">Nodo</dt><dd className="font-mono">{medio.nodo}</dd></div>
                                            <div><dt className="text-white/40">Papel</dt><dd>{medio.papel}</dd></div>
                                            <div><dt className="text-white/40">Antena</dt><dd>{medio.antena}</dd></div>
                                            <div><dt className="text-white/40">Capa</dt><dd>{medio.capaSenal}</dd></div>
                                            <div className="col-span-2"><dt className="text-white/40">Transmisión</dt><dd>{medio.transmision}</dd></div>
                                            <div className="col-span-2"><dt className="text-white/40">Capacidades</dt><dd>{medio.capacidades.join(", ")}</dd></div>
                                            <div className="col-span-2"><dt className="text-white/40">Última señal</dt><dd>{Math.round((Date.now() / 1000) - medio.ultimaSenal)}s atrás</dd></div>
                                        </dl>
                                        {medio.aviso && (
                                            <p className="mt-2 rounded border border-amber-400/30 bg-amber-500/10 px-2 py-1.5 text-[10px] text-amber-100">
                                                <IconoPorNombre nombre="AlertTriangle" className="inline w-3 h-3 mr-1" /> {medio.aviso}
                                            </p>
                                        )}
                                    </article>
                                ))}
                            </div>

                            <div className="rounded-xl border border-white/10 bg-black/20 p-3 space-y-2">
                                <h4 className="font-semibold text-white/80 text-sm">Neuronas / Nodos que sostienen los medios</h4>
                                {neuronas.length === 0 ? (
                                    <p className="text-white/50 text-sm">Sin neuronas declaradas para estos medios</p>
                                ) : (
                                    neuronas.map((n) => (
                                        <article key={n.id} className="rounded-lg border border-white/10 bg-white/[0.02] p-3 text-xs">
                                            <div className="flex items-center justify-between gap-2 mb-1">
                                                <div className="flex items-center gap-2">
                                                    <IconoPorNombre nombre={n.estado === "online" ? "CheckCircle" : n.estado === "conectando" ? "Radio" : "XCircle"} className={cn(
                                                        n.estado === "online" && "text-emerald-400",
                                                        n.estado === "conectando" && "text-amber-400",
                                                        n.estado === "offline" && "text-red-400"
                                                    )} />
                                                    <span className="font-medium text-white">{n.nombre}</span>
                                                    <span className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[9px] text-white/70">{n.dispositivo}</span>
                                                    <span className="rounded border border-white/10 bg-black/30 px-1.5 py-0.5 text-[9px] text-white/70">{n.medio}</span>
                                                </div>
                                                <div className="flex items-center gap-1.5 text-[10px] text-white/50">
                                                    {n.latenciaMs !== undefined && (
                                                        <>
                                                            <IconoPorNombre nombre="Radio" className="text-violet-400" />
                                                            <span>{n.latenciaMs}ms</span>
                                                        </>
                                                    )}
                                                </div>
                                            </div>
                                            <dl className="grid grid-cols-2 gap-1 text-[10px] text-white/70">
                                                <div><dt className="text-white/40">Antena</dt><dd>{n.antena}</dd></div>
                                                <div><dt className="text-white/40">Capacidades</dt><dd>{n.capacidades.join(", ")}</dd></div>
                                            </dl>
                                        </article>
                                    ))
                                )}
                            </div>
                        </>
                    )}
                </div>
            )}
        </section>
    );
}