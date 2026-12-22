"use client";

/**
 * TarjetaRepartoNodo — enciende, apaga y enseña el reparto real de este nodo (REP1222B).
 * Solo aparece donde el OS corre en el propio nodo: en la web `/api/mando/*` no existe y no se pinta nada.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Globe2, Loader2, Power, Split } from "lucide-react";

import { BTN, SELECT } from "@/components/astraura/s158/shared";
import { estadoOferta, fijarOfrecerIaPublica, suscribirEstadoOferta, type EstadoOferta } from "@/lib/network/ia-publica";
import { SOLICITUDES_DIA, nombreDeNodo, type EstadoRepartoNodo, type OrdenReparto } from "@/lib/recursos-ia/reparto-nodo-tipos";
import { cn } from "@/lib/utils";
import { FOCO, fmtGb } from "./piezas";

const RUTA = "/api/mando/reparto-ia";
const CADA_MS = 20_000;

const TEXTO_OFERTA: Record<EstadoOferta, string> = {
    apagada: "Este navegador no la está ofreciendo.",
    conectando: "Conectando…",
    ofreciendo: "Tu nodo puede recibir preguntas ahora.",
    "sin-puerta": "El servidor de este nodo no ha abierto la puerta. Comprueba que el reparto de solicitudes esté encendido.",
    "sin-sesion": "Inicia sesión en StarSeed OS para ofrecerla.",
    "sin-activar": "La IA pública todavía no está activada en StarSeed. Tu elección queda guardada.",
};

/** `alLeer`: quien la monta usa también lo que contesta este nodo. */
export function TarjetaRepartoNodo({ alLeer }: { alLeer?: (e: EstadoRepartoNodo) => void }) {
    const [e, setE] = useState<EstadoRepartoNodo | null>(null);
    const [error, setError] = useState("");
    const [ocupada, setOcupada] = useState(false);
    const [modelo, setModelo] = useState("");
    const [ayudantes, setAyudantes] = useState<string[]>([]);

    const oferta = useSyncExternalStore(suscribirEstadoOferta, estadoOferta, () => "apagada" as const);

    const leer = useCallback(async () => {
        try {
            const r = await fetch(RUTA, { cache: "no-store" });
            if (r.ok) setE((await r.json()) as EstadoRepartoNodo);
        } catch {
            /* sin respuesta: se queda lo último */
        }
    }, []);
    useEffect(() => {
        void leer();
        const reloj = setInterval(() => document.visibilityState === "visible" && void leer(), CADA_MS);
        return () => clearInterval(reloj);
    }, [leer]);

    useEffect(() => {
        if (e) alLeer?.(e);
    }, [e, alLeer]);

    const mandar = async (orden: OrdenReparto): Promise<boolean> => {
        setOcupada(true);
        setError("");
        try {
            const r = await fetch(RUTA, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(orden) });
            const j = await r.json();
            if (r.ok) setE(j as EstadoRepartoNodo);
            else setError(String(j?.error ?? "No se pudo."));
            return r.ok;
        } catch {
            setError("Este nodo no contesta ahora.");
            return false;
        } finally {
            setOcupada(false);
        }
    };

    const ofrecer = async (encender: boolean, solicitudesDia: number) => {
        // Al apagar, este navegador deja de ofrecerla aunque el nodo no conteste.
        if (!encender) fijarOfrecerIaPublica(false);
        if ((await mandar({ accion: "ofrecer", encender, solicitudesDia })) && encender) fijarOfrecerIaPublica(true);
    };

    if (!e) return null;
    const boton = cn(BTN, FOCO, "disabled:opacity-50");
    return (
        <div className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/10 bg-white/[0.03] p-2.5 text-[11px] text-white/70" data-testid="tarjeta-reparto-nodo">
            <div className="flex flex-wrap items-center gap-2">
                <Power className={cn("h-3.5 w-3.5 shrink-0", e.servidor ? "text-[#39FF14]" : "text-white/40")} aria-hidden="true" />
                <span className="text-xs font-semibold text-white/90">Reparto de solicitudes: {e.servidor ? "encendido" : "apagado"}</span>
                <button type="button" className={cn(boton, "ml-auto")} disabled={ocupada} onClick={() => mandar({ accion: "servidor", encender: !e.servidor })}>
                    {ocupada && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                    {e.servidor ? "Apagar" : "Encender"}
                </button>
            </div>
            {e.servidor && (
                <ul className="flex flex-wrap gap-x-3 gap-y-0.5" aria-label="Quién contesta ahora">
                    {e.motores.length === 0 && <li>Todavía no contesta ningún modelo.</li>}
                    {e.motores.map((m) => (
                        <li key={m.id}>
                            {m.nodo ? `Nodo ${m.nombre}` : m.nombre}: {m.modelos} {m.modelos === 1 ? "modelo" : "modelos"}
                        </li>
                    ))}
                </ul>
            )}
            {e.servidor && (
                <label className="flex cursor-pointer items-start gap-2">
                    <input type="checkbox" className="mt-0.5" checked={e.liberados !== false} disabled={ocupada} onChange={(ev) => mandar({ accion: "preferir", liberados: ev.target.checked })} />
                    <span>
                        Preferir las versiones liberadas en lo privado
                        <span className="block text-[10px] leading-snug text-white/55">Contestan antes que las oficiales de tamaño parecido. Lo público y lo de grupos usa siempre las oficiales.</span>
                    </span>
                </label>
            )}

            {e.reparto ? (
                <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-2">
                    <Split className="h-3.5 w-3.5 shrink-0 text-[#007FFF]" aria-hidden="true" />
                    <span className="min-w-0 break-words">
                        {e.reparto.modelo} entre este nodo y {e.reparto.ayudantes.map(nombreDeNodo).join(", ")}: {e.reparto.listo ? "listo" : "cargando, puede tardar varios minutos"}
                    </span>
                    <button type="button" className={cn(boton, "ml-auto")} disabled={ocupada} onClick={() => mandar({ accion: "apagar" })}>
                        Apagar este reparto
                    </button>
                </div>
            ) : (
                e.modelos.length > 0 &&
                e.nodos.length > 0 && (
                    <div className="flex flex-col gap-2 border-t border-white/10 pt-2">
                        <label className="flex flex-col gap-1.5 sm:flex-row sm:items-center">
                            Partir un modelo entre nodos
                            <select className={cn(SELECT, "sm:w-72")} value={modelo} onChange={(ev) => setModelo(ev.target.value)}>
                                <option value="">Elige un modelo</option>
                                {e.modelos.map((m) => (
                                    <option key={m.nombre} value={m.nombre}>
                                        {m.nombre} · {fmtGb(m.gb)}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <fieldset className="flex flex-wrap items-center gap-3">
                            <legend className="sr-only">Nodos que ayudan</legend>
                            {e.nodos.map((n) => (
                                <label key={n} className="flex cursor-pointer items-center gap-1.5">
                                    <input type="checkbox" checked={ayudantes.includes(n)} onChange={(ev) => setAyudantes((a) => (ev.target.checked ? [...a, n] : a.filter((x) => x !== n)))} />
                                    {nombreDeNodo(n)}
                                </label>
                            ))}
                            <button type="button" className={cn(boton, "ml-auto")} disabled={ocupada || !modelo || !ayudantes.length} onClick={() => mandar({ accion: "repartir", modelo, ayudantes })}>
                                Partir y encender
                            </button>
                        </fieldset>
                    </div>
                )
            )}
            <div className="flex flex-col gap-1.5 border-t border-white/10 pt-2" data-testid="ofrecer-publica">
                <div className="flex flex-wrap items-center gap-2">
                    <Globe2 className={cn("h-3.5 w-3.5 shrink-0", e.publica.activo ? "text-[#39FF14]" : "text-white/40")} aria-hidden="true" />
                    <span>Ofrecer la IA de este nodo a personas con cuenta de StarSeed: {e.publica.activo ? "sí" : "no"}</span>
                    <button type="button" className={cn(boton, "ml-auto")} disabled={ocupada || (!e.servidor && !e.publica.activo)} onClick={() => ofrecer(!e.publica.activo, e.publica.solicitudesDia)}>
                        {e.publica.activo ? "Dejar de ofrecerla" : "Ofrecerla"}
                    </button>
                </div>
                <p className="text-[10px] leading-snug text-white/55">
                    Solo contestan los modelos de este nodo, sin acceso a tus archivos ni a tus otros nodos. Quien pregunta puede ver tu dirección de internet. Funciona mientras StarSeed OS esté abierto aquí, fuera de la pantalla de Genesis.
                </p>
                {e.publica.activo && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
                        <label className="flex items-center gap-1.5">
                            Preguntas al día
                            <select className={cn(SELECT, "w-24")} value={e.publica.solicitudesDia} disabled={ocupada} onChange={(ev) => ofrecer(true, Number(ev.target.value))}>
                                {[...new Set([...SOLICITUDES_DIA, e.publica.solicitudesDia])]
                                    .sort((a, b) => a - b)
                                    .map((n) => (
                                        <option key={n} value={n}>
                                            {n}
                                        </option>
                                    ))}
                            </select>
                        </label>
                        <span role="status">{TEXTO_OFERTA[oferta]}</span>
                    </div>
                )}
            </div>
            {(error || e.aviso) && (
                <p role="status" className="text-[#FFBF00]">
                    {error || `El último reparto se cerró: ${e.aviso}`}
                </p>
            )}
        </div>
    );
}
