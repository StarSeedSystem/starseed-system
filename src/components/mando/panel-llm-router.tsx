"use client";

/**
 * Panel «Enrutador LLM» de Genesis — muestra la salud del enrutador de modelos
 * (peticiones_llm.py): rutas vivas, orden por salud reciente, último éxito,
 * fallos consecutivos y penalizaciones. Lectura pura (GET cada 60 s, solo
 * con la pestaña visible).
 */

import { useCallback, useEffect, useRef, useState } from "react";
import {
    CheckCircle,
    AlertCircle,
    Clock,
    RotateCcw,
    ExternalLink,
    Activity,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SONDEO_MS, useDatosLLMRouter } from "./use-llm-router";

export function PanelLLMRouter() {
    const { datos, cargando, error, recargar } = useDatosLLMRouter();
    const [activa, setActiva] = useState<string>("rutas");

    if (cargando && !datos) {
        return (
            <section data-testid="panel-llm-router" className="space-y-4">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4 animate-spin text-cyan-400" aria-hidden />
                    Enrutador LLM
                </h3>
                <p className="text-xs text-white/60">Cargando salud del enrutador…</p>
            </section>
        );
    }

    if (error) {
        return (
            <section data-testid="panel-llm-router" className="space-y-4">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4 text-cyan-400" aria-hidden />
                    Enrutador LLM
                </h3>
                <p className="text-xs text-red-300">{error}</p>
                <Button size="sm" variant="outline" onClick={recargar} className="cursor-pointer gap-1.5">
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden /> Reintentar
                </Button>
            </section>
        );
    }

    const d = datos!;
    const ahora = new Date();
    const rutasOrdenadas = Object.entries(d.rutas).sort((a, b) => {
        const idxA = d.orden?.indexOf(a[0]) ?? 99;
        const idxB = d.orden?.indexOf(b[0]) ?? 99;
        return idxA - idxB;
    });

    const ultimaActualizacion = d.generadoEn
        ? `Actualizado: ${new Date(d.generadoEn).toLocaleTimeString()}`
        : null;

    return (
        <section data-testid="panel-llm-router" className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                    <Activity className="h-4 w-4 text-cyan-400" aria-hidden />
                    Enrutador LLM
                </h3>
                <div className="flex items-center gap-2">
                    {ultimaActualizacion && <span className="text-[11px] text-white/50">{ultimaActualizacion}</span>}
                    <Button size="sm" variant="ghost" onClick={recargar} className="cursor-pointer gap-1.5 h-7 px-2">
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                        <span className="text-[11px]">Actualizar</span>
                    </Button>
                </div>
            </div>

            {d.ultimoExitoGlobal && (
                <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3 backdrop-blur">
                    <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-emerald-400" aria-hidden />
                        <span className="font-mono text-xs text-emerald-300">{d.ultimoExitoGlobal.modelo}</span>
                        <span className="rounded-full border border-emerald-400/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] text-emerald-300">
                            vía {d.ultimoExitoGlobal.ruta}
                        </span>
                        <span className="text-[11px] text-white/50">
                            {new Date(d.ultimoExitoGlobal.timestamp).toLocaleTimeString()}
                        </span>
                    </div>
                </div>
            )}

            <Tabs value={activa} onValueChange={setActiva} className="space-y-3">
                <TabsList className="flex-wrap bg-black/20 backdrop-blur rounded-lg p-1">
                    <TabsTrigger value="rutas" className="cursor-pointer data-[state=active]:bg-cyan-500/20 data-[state=active]:text-cyan-300">
                        Rutas ({rutasOrdenadas.length})
                    </TabsTrigger>
                    <TabsTrigger value="modelos" className="cursor-pointer data-[state=active]:bg-cyan-500/20 data-[state=active]:text-cyan-300">
                        Modelos ({Object.keys(d.modelos).length})
                    </TabsTrigger>
                </TabsList>

                <TabsContent value="rutas" className="space-y-2">
                    {rutasOrdenadas.length === 0 ? (
                        <p className="text-xs text-white/60 text-center py-4">No hay rutas registradas.</p>
                    ) : (
                        rutasOrdenadas.map(([ruta, estado], idx) => (
                            <FilaRuta
                                key={ruta}
                                indice={idx + 1}
                                ruta={ruta}
                                estado={estado}
                                ahora={ahora}
                            />
                        ))
                    )}
                </TabsContent>

                <TabsContent value="modelos" className="space-y-2">
                    {Object.keys(d.modelos).length === 0 ? (
                        <p className="text-xs text-white/60 text-center py-4">No hay modelos con historial.</p>
                    ) : (
                        Object.entries(d.modelos)
                            .sort((a, b) => b[1].fallosConsecutivos - a[1].fallosConsecutivos)
                            .map(([modelo, estado]) => (
                                <FilaModelo key={modelo} modelo={modelo} estado={estado} ahora={ahora} />
                            ))
                    )}
                </TabsContent>
            </Tabs>
        </section>
    );
}

function FilaRuta({ indice, ruta, estado, ahora }: {
    indice: number;
    ruta: string;
    estado: { fallosConsecutivos: number; ultimoExito: string | null; ultimoFallo: string | null; penalizadoHasta: string | null };
    ahora: Date;
}) {
    const penalizada = estado.penalizadoHasta && new Date(estado.penalizadoHasta) > ahora;
    const fallos = estado.fallosConsecutivos;
    const tono = penalizada ? "penalizada" : fallos >= 3 ? "critico" : fallos >= 1 ? "aviso" : "ok";

    const ETIQUETA_RUTA: Record<string, string> = {
        freellmapi: "FreeLLMAPI",
        nim: "NVIDIA NIM",
        openrouter_free: "OpenRouter :free",
        hermes: "Hermes (Mac)",
        antigravity: "Antigravity",
    };

    const getTonoClase = () => {
        switch (tono) {
            case "penalizada": return "border-red-400/30 bg-red-500/10 text-red-300";
            case "critico": return "border-amber-400/30 bg-amber-500/10 text-amber-300";
            case "aviso": return "border-amber-400/30 bg-amber-500/10 text-amber-300";
            default: return "border-emerald-400/30 bg-emerald-500/10 text-emerald-300";
        }
    };

    const getIcono = () => {
        if (penalizada) return <Clock className="h-3.5 w-3.5 text-red-300" aria-hidden aria-label="Penalizada 30 min" />;
        if (fallos >= 3) return <AlertCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden aria-label="3+ fallos consecutivos" />;
        if (fallos >= 1) return <AlertCircle className="h-3.5 w-3.5 text-amber-300" aria-hidden aria-label={`${fallos} fallo${fallos > 1 ? "s" : ""} consecutivo${fallos > 1 ? "s" : ""}`} />;
        return <CheckCircle className="h-3.5 w-3.5 text-emerald-300" aria-hidden aria-label="Saludable" />;
    };

    return (
        <article className="rounded-xl border border-white/10 bg-black/30 p-3 backdrop-blur">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-white/60 w-6 text-right">{indice}.</span>
                <span className="font-medium text-sm text-white">{ETIQUETA_RUTA[ruta] ?? ruta}</span>
                <span className={`rounded-full border px-2 py-0.5 text-[10px] ${getTonoClase()}`}>
                    {penalizada ? "Penalizada" : fallos >= 3 ? "Crítico" : fallos >= 1 ? "Aviso" : "OK"}
                </span>
                {getIcono()}
                {estado.ultimoExito && (
                    <span className="text-[11px] text-white/50 ml-auto">
                        Último éxito: {new Date(estado.ultimoExito).toLocaleTimeString()}
                    </span>
                )}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[11px] text-white/50">
                {fallos > 0 && <span>Fallos consecutivos: <span className="text-white font-mono">{fallos}</span></span>}
                {estado.ultimoFallo && <span>Último fallo: {new Date(estado.ultimoFallo).toLocaleTimeString()}</span>}
                {penalizada && estado.penalizadoHasta && (
                    <span className="text-red-300">
                        Penalizada hasta: {new Date(estado.penalizadoHasta).toLocaleTimeString()}
                    </span>
                )}
            </div>
        </article>
    );
}

function FilaModelo({ modelo, estado, ahora }: {
    modelo: string;
    estado: { modelo: string; ruta: string; timestamp: string; fallosConsecutivos: number };
    ahora: Date;
}) {
    const fallos = estado.fallosConsecutivos;
    const tono = fallos >= 2 ? "critico" : fallos >= 1 ? "aviso" : "ok";

    const getTonoClase = () => {
        switch (tono) {
            case "critico": return "border-red-400/30 bg-red-500/10 text-red-300";
            case "aviso": return "border-amber-400/30 bg-amber-500/10 text-amber-300";
            default: return "border-emerald-400/30 bg-emerald-500/10 text-emerald-300";
        }
    };

    return (
        <article className="rounded-xl border border-white/10 bg-black/30 p-3 backdrop-blur">
            <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-white">{modelo}</span>
                {estado.ruta && (
                    <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 text-[10px] text-white/60">
                        {estado.ruta}
                    </span>
                )}
                <span className={`rounded-full border px-2 py-0.5 text-[10px] ${getTonoClase()}`}>
                    {fallos >= 2 ? "Cuota agotada" : fallos >= 1 ? "1 fallo" : "OK"}
                </span>
                {estado.timestamp && (
                    <span className="text-[11px] text-white/50 ml-auto">
                        {new Date(estado.timestamp).toLocaleTimeString()}
                    </span>
                )}
            </div>
            {fallos > 0 && (
                <p className="mt-1 text-[11px] text-white/60">
                    Fallos consecutivos: <span className="font-mono text-white">{fallos}</span>
                    {fallos >= 2 && <span className="text-red-300 ml-1">→ probable cuota agotada</span>}
                </p>
            )}
        </article>
    );
}
