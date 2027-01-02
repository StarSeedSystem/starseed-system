"use client";

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Ajustes del paso del cursor por la orilla (CUR1221E)
// ----------------------------------------------------------------
// Por aparato: qué neurona hay detrás de cada orilla, si el paso está
// encendido y si deja que sus neuronas con control le pasen el cursor.
// ════════════════════════════════════════════════════════════════

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, ExternalLink } from "lucide-react";

import { cn } from "@/lib/utils";
import { NOMBRE_ORILLA, ORILLAS, editarOrillas, orillasDe, type Orilla } from "@/lib/desktop/cursor-paso/orillas";
import { useOrillas } from "@/lib/desktop/cursor-paso/orillas-gancho";
import { TWINDESK_CODIGO, TWINDESK_MEDIDA, entornoSistema, esEquipo, planSistema, type EntornoSistema } from "@/lib/desktop/cursor-paso/sistema-entero";
import { detectOS } from "@/lib/install/device-install";

interface NeuronaLista { id: string; name: string; kind?: string; capabilities?: { platform?: string }; online?: boolean; isThisDevice?: boolean }

async function neuronasPorDefecto(): Promise<NeuronaLista[]> {
    const { listNeurons } = await import("@/lib/neurons/neurons");
    return listNeurons();
}

/** REP-inukaasith-twindesk · fuera de StarSeed hace falta un programa aparte: se explica aquí y nada se descarga sin pulsar. */
function SistemaEntero({ equipos }: { equipos: string[] | null }) {
    const [entorno, setEntorno] = useState<EntornoSistema | null>(null);
    useEffect(() => { setEntorno(entornoSistema(detectOS().os, navigator.userAgent)); }, []);
    if (!entorno) return null;
    const plan = planSistema(entorno, equipos);
    return (
        <details className="rounded-xl border border-white/10 bg-black/20 p-2.5 text-[12px]">
            <summary className="cursor-pointer font-bold">Usar el ratón y el teclado en todo el otro aparato</summary>
            <div className="mt-2 space-y-2 leading-snug text-muted-foreground">
                <p>
                    Fuera de StarSeed lo hace TwinDesk, un programa libre y gratuito de otros autores (GPL-3.0), sin cuenta ni nube. También comparte
                    portapapeles, archivos y pantalla. {plan.resumen}
                </p>
                <ol className="list-decimal space-y-1 pl-4">{plan.pasos.map((p) => <li key={p}>{p}</li>)}</ol>
                {plan.descarga && <p>Descarga: {plan.descarga} (medido en la versión {TWINDESK_MEDIDA}). StarSeed no lo descarga ni lo instala por ti.</p>}
                {plan.permisos && <p>{plan.permisos}</p>}
                <p>Usa lados de la pantalla distintos en StarSeed y en TwinDesk para que no compitan por el cursor.</p>
                <p className="flex flex-wrap gap-3">
                    {plan.enlace && (
                        <a href={plan.enlace.url} target="_blank" rel="noopener noreferrer" className="inline-flex cursor-pointer items-center gap-1 font-bold text-cyan-300 underline">
                            <ExternalLink className="size-3.5" aria-hidden /> {plan.enlace.etiqueta}
                        </a>
                    )}
                    <a href={TWINDESK_CODIGO} target="_blank" rel="noopener noreferrer" className="cursor-pointer underline">Ver su código</a>
                </p>
            </div>
        </details>
    );
}

export function CursorOrillasPanel({ aparato, cargar = neuronasPorDefecto }: { aparato: string | null; cargar?: () => Promise<NeuronaLista[]> }) {
    const almacen = useOrillas();
    const cfg = orillasDe(almacen, aparato);
    const [neuronas, setNeuronas] = useState<NeuronaLista[]>([]);
    /** Otros ordenadores de la cuenta respecto a ESTE aparato, aunque se editen las orillas de otro; null = aún no se sabe. */
    const [equipos, setEquipos] = useState<string[] | null>(null);

    useEffect(() => {
        let vivo = true;
        cargar().then((l) => {
            if (!vivo) return;
            setNeuronas(l.filter((n) => n.id !== aparato && !(aparato === null && n.isThisDevice)));
            setEquipos(l.filter((n) => esEquipo(n.kind, n.capabilities?.platform) && !n.isThisDevice).map((n) => n.name));
        }).catch(() => undefined);
        return () => { vivo = false; };
    }, [aparato, cargar]);

    const editar = (cambio: Parameters<typeof editarOrillas>[1]) => { if (aparato) editarOrillas(aparato, cambio); };
    const interruptor = (activo: boolean, etiqueta: string, alCambiar: (v: boolean) => void, ayuda: string) => (
        <label className="flex items-start gap-2 text-[12px]">
            <input type="checkbox" className="mt-0.5" checked={activo} disabled={!aparato} onChange={(e) => alCambiar(e.target.checked)} aria-label={etiqueta} />
            <span><span className="font-bold">{etiqueta}</span><br /><span className="text-muted-foreground">{ayuda}</span></span>
        </label>
    );

    return (
        <section className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-3" aria-label="Pasar el cursor a otra neurona">
            <h4 className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground">
                <ArrowLeftRight className="size-3.5" /> Pasar el cursor a otra neurona
            </h4>
            <p className="text-[12px] leading-snug text-muted-foreground">
                Lleva el ratón a una orilla y haz clic en el portal: tu cursor StarSeed aparece en la neurona de ese lado y clica allí,
                dentro de StarSeed. Vuelves cruzando la misma orilla de regreso o con Esc. Solo con neuronas que ya te aceptaron el
                control (nivel «controlar») en <Link href="/control-remoto" className="underline">Control remoto</Link>.
            </p>
            {!aparato && <p className="text-[12px] text-amber-300">Este aparato todavía no tiene id de neurona: abre Neuronas una vez y vuelve.</p>}
            {interruptor(cfg.activo, "Pasar por la orilla", (v) => editar({ activo: v }), "Muestra el portal al tocar una orilla con neurona asignada.")}
            {interruptor(cfg.recibir, "Recibir el cursor de mis neuronas", (v) => editar({ recibir: v }), "Deja que las neuronas a las que diste control pasen aquí su cursor.")}
            <div className="grid grid-cols-2 gap-2">
                {ORILLAS.map((o: Orilla) => (
                    <label key={o} className="flex flex-col gap-1 text-[11px] font-bold">
                        {NOMBRE_ORILLA[o]}
                        <select value={cfg.orillas[o] ?? ""} disabled={!aparato || !cfg.activo} aria-label={`Neurona en la orilla ${NOMBRE_ORILLA[o].toLowerCase()}`}
                            onChange={(e) => editar({ orillas: { [o]: e.target.value || undefined } })}
                            className={cn("rounded-xl border border-white/15 bg-black/30 px-2 py-1.5 text-[12px] font-normal", cfg.orillas[o] && "border-cyan-300/50")}>
                            <option value="">Nada</option>
                            {neuronas.map((n) => <option key={n.id} value={n.id}>{n.name}{n.online ? " · en línea" : ""}</option>)}
                        </select>
                    </label>
                ))}
            </div>
            <SistemaEntero equipos={equipos} />
        </section>
    );
}
