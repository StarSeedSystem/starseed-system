"use client";

/*
 * Lo último que se supo de MetaGenesis, mientras se busca el motor o si la Mac está apagada
 * (2026-12-22, VEL1222A). Sale de la foto guardada en este aparato; siempre dice de cuándo es.
 */
import { useEffect, useState } from "react";
import { History } from "lucide-react";
import { leerFoto } from "@/lib/mando/ultima-foto";
import type { EstadoMando } from "@/lib/mando/tipos";
import { textoHace } from "@/lib/metagenesis/remoto";

export function UltimaFotoPulso() {
    const [estado, setEstado] = useState<EstadoMando | null>(null);
    // Tras montar, para que el primer pintado coincida con el del servidor.
    useEffect(() => setEstado(leerFoto<EstadoMando>("estado")?.datos ?? null), []);
    if (!estado?.cuentas) return null;
    const c = estado.cuentas;
    const datos: Array<[string, number]> = [
        ["En curso", c.enCurso],
        ["Integradas", c.integradas],
        ["Pendientes", c.pendientes],
        ["Fallidas", c.fallidas],
        ["Esperan tu visto bueno", c.esperandoAprobacion],
    ];
    return (
        <section
            aria-label="Último estado guardado en este aparato"
            data-testid="ultima-foto-pulso"
            className="mx-auto mt-4 max-w-2xl rounded-2xl border border-white/10 bg-black/20 p-4 text-sm text-white/80"
        >
            <p className="flex items-center gap-2 text-xs text-white/65">
                <History className="h-4 w-4 shrink-0" aria-hidden />
                Lo último que llegó a este aparato, {textoHace(Date.now() - Date.parse(estado.generadoEn))} · {c.ola}
            </p>
            <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                {datos.map(([nombre, valor]) => (
                    <div key={nombre} className="min-w-0">
                        <dt className="text-[11px] text-white/55">{nombre}</dt>
                        <dd className="text-lg font-semibold">{valor}</dd>
                    </div>
                ))}
            </dl>
        </section>
    );
}
