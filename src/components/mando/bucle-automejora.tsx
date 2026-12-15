"use client";

import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";

import type { VistaBucle, FaseBucle } from "@/lib/mando/bucle-automejora";

interface EstadoBucleResponse {
    vista: VistaBucle;
    estado?: {
        fase?: string;
        iteracion?: number;
        motivo?: unknown;
        faseAnterior?: string;
    } | null;
}

const TITULOS_FASE: Record<FaseBucle, string> = {
    "espera-candidata": "Esperando candidata",
    "promoviendo": "Promoviendo a prueba",
    "actualizando": "Actualizando aparatos",
    "precondiciones": "Verificando precondiciones",
    "probando": "Ejecutando pruebas de la ronda",
    "evaluando": "Evaluando resultados",
    "verde": "Todo en verde",
    "analizando": "Analizando propuestas de mejora",
    "esperando-integracion": "Esperando integración",
    "parado": "Bucle detenido",
};

function obtenerTitulo(fase: FaseBucle | "desconocida"): string {
    if (fase === "desconocida") return "Sin datos del bucle";
    return TITULOS_FASE[fase] ?? "Desconocida";
}

export function PanelBucleAutomejora() {
    const [datos, setDatos] = useState<EstadoBucleResponse | null>(null);
    const [error, setError] = useState<string | null>(null);

    const cargar = useCallback(async () => {
        try {
            const r = await fetch("/api/mando/bucle", { cache: "no-store" });
            if (!r.ok) {
                setError(r.status === 404 ? "El bucle de automejora solo existe en local." : `No se pudo leer el estado del bucle (HTTP ${r.status}).`);
                return;
            }
            const cuerpo = (await r.json()) as EstadoBucleResponse;
            setDatos(cuerpo);
            setError(null);
        } catch {
            setError("No se pudo leer el estado del bucle.");
        }
    }, []);

    useEffect(() => {
        void cargar();
        const intervalo = window.setInterval(() => void cargar(), 60_000);
        return () => window.clearInterval(intervalo);
    }, [cargar]);

    const vista = datos?.vista;
    const fase = vista?.fase ?? "desconocida";

    return (
        <section
            aria-label="Bucle de automejora de pruebas"
            className="mc-cristal mc-desplegar rounded-xl p-4"
        >
            <header className="flex items-start justify-between gap-2">
                <div>
                    <h3 className="flex items-center gap-2 text-sm font-semibold text-white">
                        <RefreshCw className="h-4 w-4" aria-hidden />
                        Bucle de automejora
                    </h3>
                    <p className="mt-1 text-xs text-white/60">
                        Estado actual: {obtenerTitulo(fase)}
                    </p>
                </div>
                <button
                    type="button"
                    onClick={() => void cargar()}
                    className="cursor-pointer rounded-md border border-white/15 bg-white/[0.05] px-2.5 py-1 text-xs text-white/75 hover:border-white/30"
                    aria-label="Refrescar estado"
                >
                    Actualizar
                </button>
            </header>

            {error ? (
                <p className="mt-2 text-xs text-rose-200" role="alert">{error}</p>
            ) : vista ? (
                <div className="mt-3 space-y-2">
                    <div className="flex items-center justify-between">
                        <span className="text-xs text-white/70">Fase</span>
                        <span className="font-mono text-xs text-cyan-200">{fase}</span>
                    </div>
                    <p className="text-xs text-white/50">{vista.explicacion}</p>
                    <div className="flex items-center gap-2 text-xs text-white/60">
                        <span>Iteración: {vista.iteracion}</span>
                        <span>•</span>
                        <span>Progreso: {Math.round(vista.progreso * 100)}%</span>
                    </div>
                    {vista.parado && vista.motivoParo && (
                        <p className="text-xs text-amber-200">Motivo: {vista.motivoParo}</p>
                    )}
                    {vista.accionDelDueno && (
                        <p className="text-xs text-sky-300">Acción: {vista.accionDelDueno}</p>
                    )}
                </div>
            ) : (
                <p className="mt-2 text-xs text-white/50">Leyendo el estado del bucle…</p>
            )}
        </section>
    );
}

export type { FaseBucle };