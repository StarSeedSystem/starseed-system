"use client";

/**
 * CAP1222A · Acceso a «Potencia de Claude» desde la cabecera de MetaGenesis, con el nivel puesto.
 * Maggasukha (22-12): «no veo el nivelador que solicité de Claude en MetaGenesis». Vivía solo en Ajustes, abajo.
 */
import { useEffect, useState } from "react";
import { Gauge } from "lucide-react";

import { irAPestana } from "@/lib/mando/ir-a-pestana";
import type { EstadoNivelador } from "@/lib/mando/nivelador-claude-tipos";
import { guardarFoto, leerFoto } from "@/lib/mando/ultima-foto";

const nombreDelNivel = (e: EstadoNivelador | null | undefined): string | null =>
    e?.niveles?.find((n) => n.id === e.nivel)?.nombre ?? null;

export function AccesoPotenciaClaude() {
    const [nivel, setNivel] = useState<string | null>(null);

    useEffect(() => {
        let vivo = true;
        const leer = async () => {
            try {
                const r = await fetch("/api/mando/nivelador-claude", { cache: "no-store" });
                const d = r.ok ? ((await r.json()) as EstadoNivelador) : null;
                if (!d?.niveles) return;
                guardarFoto("potencia-claude", d, Date.now(), true);
                if (vivo) setNivel(nombreDelNivel(d));
            } catch {
                // Sin respuesta se queda lo último que se supo.
            }
        };
        setNivel(nombreDelNivel(leerFoto<EstadoNivelador>("potencia-claude")?.datos));
        void leer();
        const reloj = window.setInterval(() => void leer(), 60_000);
        return () => {
            vivo = false;
            window.clearInterval(reloj);
        };
    }, []);

    return (
        <a
            href="/metagenesis?pestana=potencia-claude#mando-pestanas"
            onClick={(e) => {
                if (irAPestana("potencia-claude")) e.preventDefault();
            }}
            className="inline-flex cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-amber-400/50 bg-amber-500/15 px-3 py-1.5 font-medium text-amber-100 transition-colors duration-200 hover:bg-amber-500/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300/80"
        >
            <Gauge className="h-3.5 w-3.5" aria-hidden />
            Potencia de Claude{nivel ? `: ${nivel}` : ""}
        </a>
    );
}
