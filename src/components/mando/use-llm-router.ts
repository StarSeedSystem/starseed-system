"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LLMSaludDatos } from "@/lib/mando/llm-router-salud";

const RUTA = "/api/mando/llm-router";
const SONDEO_MS = 60_000;

export interface UseLLMRouterReturn {
    datos: LLMSaludDatos | null;
    cargando: boolean;
    error: string | null;
    recargar: () => Promise<void>;
}

export function useDatosLLMRouter(): UseLLMRouterReturn {
    const [datos, setDatos] = useState<LLMSaludDatos | null>(null);
    const [cargando, setCargando] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const vivo = useRef(true);

    const recargar = useCallback(async () => {
        setCargando(true);
        setError(null);
        try {
            const r = await fetch(RUTA, { cache: "no-store" });
            const d = (await r.json().catch(() => ({}))) as { datos?: LLMSaludDatos; orden?: string[]; error?: string };
            if (!vivo.current) return;
            if (r.ok && d.datos) {
                setDatos({ ...d.datos, orden: d.orden });
                setError(null);
            } else {
                setError(d.error ?? `El enrutador no respondió (HTTP ${r.status}).`);
            }
        } catch {
            if (vivo.current) setError("No se pudo leer el enrutador: ¿está Genesis en marcha?");
        } finally {
            if (vivo.current) setCargando(false);
        }
    }, []);

    useEffect(() => {
        vivo.current = true;
        let id: number | null = null;
        const arrancar = () => {
            if (id === null) id = window.setInterval(() => void recargar(), SONDEO_MS);
        };
        const parar = () => {
            if (id !== null) window.clearInterval(id);
            id = null;
        };
        const alCambiar = () => {
            if (document.visibilityState === "visible") arrancar();
            else parar();
        };
        void recargar();
        arrancar();
        document.addEventListener("visibilitychange", alCambiar);
        return () => {
            vivo.current = false;
            parar();
            document.removeEventListener("visibilitychange", alCambiar);
        };
    }, [recargar]);

    return { datos, cargando, error, recargar };
}

export { SONDEO_MS };
