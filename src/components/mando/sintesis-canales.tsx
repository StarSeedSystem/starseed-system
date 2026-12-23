"use client";

/** Las síntesis diarias por canal (SIN1222): cuándo llegan, y pausarlas o modificarlas desde MetaGenesis › Canales. */

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Pause, Play, Rocket, Send } from "lucide-react";

import { haceCuanto, type CanalSintesis, type RespuestaSintesis, type SintesisCanal } from "@/lib/mando/sintesis-canales-tipos";

const BOTON =
    "inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs text-white/80 transition-colors duration-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";

function Tarjeta({ s, ocupada, ordenar }: { s: SintesisCanal; ocupada: boolean; ordenar: (c: CanalSintesis, t: string) => Promise<boolean> }) {
    const [texto, setTexto] = useState("");
    const pedir = async () => {
        if (await ordenar(s.canal, texto)) setTexto("");
    };
    return (
        <li className="min-w-0 space-y-3 rounded-xl border border-white/10 bg-black/30 p-4">
            <div>
                <h4 className="text-sm font-semibold text-white">{s.titulo}</h4>
                <p className={`text-xs ${s.pausada ? "text-amber-200" : "text-white/60"}`}>Está {s.estado}.</p>
                <p className="text-xs text-white/60">
                    {s.ultima ? `Última: ${s.ultima} a las ${s.ultima_hora ?? "?"}. Elegiste ${s.elegidas} de ${s.opciones} opciones.` : "Todavía no ha salido ninguna."}
                </p>
                {s.fallo?.motivo ? <p className="mt-1 break-words text-xs text-amber-200">Hoy falló: {s.fallo.motivo}</p> : null}
            </div>
            <div className="flex flex-wrap gap-2">
                <button type="button" disabled={ocupada} className={BOTON} onClick={() => void ordenar(s.canal, s.pausada ? "reanuda" : "pausa")}>
                    {s.pausada ? <Play className="h-3.5 w-3.5" aria-hidden /> : <Pause className="h-3.5 w-3.5" aria-hidden />}
                    {s.pausada ? "Reanudar" : "Pausar"}
                </button>
                <button type="button" disabled={ocupada} className={BOTON} onClick={() => void ordenar(s.canal, "ahora")}>
                    <Rocket className="h-3.5 w-3.5" aria-hidden /> Enviar ahora
                </button>
                {s.enlace ? (
                    <a href={s.enlace} target="_blank" rel="noreferrer" className={BOTON}>
                        <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Leer la última
                    </a>
                ) : null}
            </div>
            <form
                className="flex gap-2"
                onSubmit={(e) => {
                    e.preventDefault();
                    void pedir();
                }}
            >
                <input
                    value={texto}
                    maxLength={300}
                    onChange={(e) => setTexto(e.target.value)}
                    aria-label={`Cambiar la ${s.titulo.toLowerCase()}`}
                    placeholder="a las 7:30, más corta, céntrate en…"
                    className="min-w-0 flex-1 rounded-md border border-white/10 bg-black/40 px-2 py-1.5 text-xs text-white/80"
                />
                <button type="submit" disabled={ocupada || texto.trim().length < 4} className={BOTON} aria-label="Aplicar el cambio">
                    <Send className="h-3.5 w-3.5" aria-hidden />
                </button>
            </form>
            {s.indicaciones.length > 0 ? (
                <div className="text-xs text-white/60">
                    <p>Lo que has pedido:</p>
                    <ul className="list-disc pl-4">
                        {s.indicaciones.map((i) => (
                            <li key={i} className="break-words">{i}</li>
                        ))}
                    </ul>
                    <button type="button" disabled={ocupada} className="mt-1 cursor-pointer underline" onClick={() => void ordenar(s.canal, "olvidar")}>
                        Olvidarlo
                    </button>
                </div>
            ) : null}
        </li>
    );
}

export function SintesisCanales() {
    const [datos, setDatos] = useState<RespuestaSintesis | null>(null);
    const [ocupada, setOcupada] = useState<CanalSintesis | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);

    const cargar = useCallback(async () => {
        const r = await fetch("/api/mando/sintesis", { cache: "no-store" }).catch(() => null);
        if (r?.ok) setDatos((await r.json()) as RespuestaSintesis);
    }, []);

    useEffect(() => {
        void cargar();
        const cada = window.setInterval(() => {
            if (!document.hidden) void cargar();
        }, 60_000);
        return () => window.clearInterval(cada);
    }, [cargar]);

    const ordenar = useCallback(async (canal: CanalSintesis, texto: string) => {
        setOcupada(canal);
        setAviso(null);
        try {
            const r = await fetch("/api/mando/sintesis", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ canal, texto }),
            });
            const d = (await r.json()) as RespuestaSintesis & { error?: string };
            if (!r.ok) {
                setAviso(d.error ?? "No pude aplicar el cambio.");
                return false;
            }
            setDatos(d);
            setAviso(d.fallo ?? (texto === "ahora" ? "La preparo ahora. Llega a su chat en unos minutos." : "Hecho."));
            return true;
        } catch {
            setAviso("No pude aplicar el cambio. Inténtalo otra vez.");
            return false;
        } finally {
            setOcupada(null);
        }
    }, []);

    if (!datos) return null;
    return (
        <section data-testid="sintesis-canales" className="space-y-3">
            <div>
                <h3 className="text-sm font-semibold text-white">Síntesis diarias</h3>
                <p className="text-xs text-white/60">Una por canal, cada mañana. Datos del motor: {haceCuanto(datos.hace_ms)}.</p>
            </div>
            {aviso ? <p role="status" className="text-xs text-white/70">{aviso}</p> : null}
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-3">
                {datos.canales.map((s) => (
                    <Tarjeta key={s.canal} s={s} ocupada={ocupada === s.canal} ordenar={ordenar} />
                ))}
            </ul>
        </section>
    );
}
