"use client";

// Qué avisos de propuestas y asambleas quiero recibir.
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { guardarAvisos, leerAvisos } from "@/lib/democracia/datos";
import { Aviso, Cargando, Casilla, Panel } from "./comun";

export function AvisosDemocracia() {
    const [globales, setGlobales] = useState<boolean | null>(null);
    const [error, setError] = useState<string | null>(null);
    useEffect(() => { void leerAvisos().then((r) => { setError(r.error); setGlobales(r.dato?.globales ?? true); }); }, []);
    if (globales === null) return <Cargando alto={110} />;
    if (error) return <Aviso tono="error">{error}</Aviso>;
    const cambiar = async (v: boolean) => {
        setGlobales(v);
        const e = await guardarAvisos(v);
        if (e) { setGlobales(!v); toast.error(e); }
    };
    return (
        <Panel aria-label="Avisos">
            <h2 className="text-lg font-semibold">Avisos de decisiones</h2>
            <p className="mb-2 mt-1 text-sm leading-relaxed text-white/75">Cuando una propuesta te afecta, te llega un aviso que dice por qué: eres parte del grupo, de un espacio afectado, o es para toda la red.</p>
            <Casilla rotulo="Avisarme de propuestas para toda la red" ayuda="Las de tus grupos, páginas y comunidades llegan siempre: son tu voz en ellas." marcada={globales} alCambiar={(v) => void cambiar(v)} />
        </Panel>
    );
}
