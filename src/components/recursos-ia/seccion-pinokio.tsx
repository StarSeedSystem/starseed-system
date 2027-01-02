"use client";

/**
 * «Programas de IA con un clic»: cada programa enseña en qué aparato de la cuenta cabe y se instala allí con
 * Pinokio. Aquí no se descarga ni se ejecuta nada: al pulsar se dice cuánto ocupa y se ofrece abrir Pinokio.
 */
import { useMemo, useState } from "react";
import { Copy, Download, ExternalLink, MonitorUp } from "lucide-react";
import { toast } from "sonner";

import { BTN, BTN_PRIMARY, SUB } from "@/components/astraura/s158/shared";
import { cn } from "@/lib/utils";
import { elegirNeurona, enlacePinokio, PINOKIO_DESCARGA, PINOKIO_TAMANO, PROYECTOS_PINOKIO, type EncajePinokio, type ProyectoPinokio } from "@/lib/recursos-ia/gestor-pinokio";
import type { InventarioRecursos } from "@/lib/recursos-ia/tipos";
import { FOCO } from "./piezas";

const EXTERNO = { target: "_blank", rel: "noreferrer noopener" } as const;

async function copiar(texto: string) {
    try {
        await navigator.clipboard.writeText(texto);
        toast.success("Enlace copiado");
    } catch {
        toast.error("No se pudo copiar el enlace", { description: texto });
    }
}

/** La ventana de control del OS, cargada solo al pulsar. */
async function controlar(neurona: string, nombre: string) {
    try {
        const { abrirVentanaControl } = await import("@/components/control-remoto/anfitrion-control");
        abrirVentanaControl(neurona, nombre);
    } catch {
        toast.error("No se pudo abrir el control remoto", { description: `Abre el enlace directamente en «${nombre}».` });
    }
}

function Instalar({ p, e, enlace }: { p: ProyectoPinokio; e: EncajePinokio; enlace: string }) {
    const aqui = e.neurona.esEsta;
    const interno = !e.disco || e.disco.tipo === "neurona-local";
    return (
        <div className="flex flex-col gap-2 rounded-lg border border-[#FFBF00]/30 bg-[#FFBF00]/[0.06] p-2 text-[11px] leading-snug text-amber-50/90">
            <p>
                Ocupa {p.descarga ?? "varios GB (sus autores no publican la cifra exacta)"}. Deja libres al menos {p.reservaGb} GB
                {e.disco ? ` en «${e.disco.etiqueta}»` : ""}: es un margen prudente, no una medida.
                {!interno && " Elige ese disco como carpeta de Pinokio la primera vez que lo abras."}
            </p>
            <p>
                Si aún no tienes Pinokio, instálalo antes{e.familia ? ` (${PINOKIO_TAMANO[e.familia]})` : ""}. Antes de instalar el programa, Pinokio te pedirá que confirmes su nombre.
            </p>
            <p>{aqui ? "Si al pulsar no se abre nada, copia el enlace y pégalo en tu navegador." : `Copia el enlace y ábrelo en el navegador de «${e.neurona.nombre}»: allí mismo o controlándolo desde aquí. Después usas el programa igual.`}</p>
            <div className="flex flex-wrap gap-2">
                {aqui ? (
                    <a href={enlace} className={cn(BTN_PRIMARY, FOCO)}>
                        <MonitorUp className="h-3 w-3" aria-hidden="true" /> Abrir en Pinokio
                    </a>
                ) : (
                    <button type="button" className={cn(BTN_PRIMARY, FOCO)} onClick={() => void controlar(e.neurona.id, e.neurona.nombre)}>
                        <MonitorUp className="h-3 w-3" aria-hidden="true" /> Controlar «{e.neurona.nombre}»
                    </button>
                )}
                <button type="button" className={cn(BTN, FOCO)} onClick={() => void copiar(enlace)}>
                    <Copy className="h-3 w-3" aria-hidden="true" /> Copiar enlace
                </button>
                <a href={PINOKIO_DESCARGA} {...EXTERNO} className={cn(BTN, FOCO)}>
                    <Download className="h-3 w-3" aria-hidden="true" /> Conseguir Pinokio
                </a>
            </div>
        </div>
    );
}

function Tarjeta({ p, inv }: { p: ProyectoPinokio; inv: InventarioRecursos }) {
    const [abierta, setAbierta] = useState(false);
    const { elegida, todas } = useMemo(() => elegirNeurona(p, inv), [p, inv]);
    const enlace = enlacePinokio(p);
    return (
        <li data-testid={`pinokio-${p.id}`} className={cn(SUB, "flex min-w-0 flex-col gap-2 p-3")}>
            <div>
                <h4 className="text-[12px] font-semibold text-white/90">{p.hace}</h4>
                <p className="text-[10px] text-white/55">
                    {p.nombre} · licencia {p.licencia} ·{" "}
                    <a href={p.guion} {...EXTERNO} className={cn("inline-flex items-center gap-0.5 text-[#7fb8ff] transition-colors duration-200 hover:text-sky-100", FOCO)}>
                        qué instala <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                    </a>
                </p>
            </div>
            {elegida && enlace ? (
                <>
                    <p className="text-[11px] leading-snug text-white/75">
                        {elegida.estado === "cabe" ? "Cabe en" : "Puede funcionar en"} «{elegida.neurona.nombre}»{elegida.neurona.esEsta ? " (este aparato)" : ""}
                        {elegida.motivos.length > 0 && `: ${elegida.motivos.join("; ")}`}.
                    </p>
                    <button type="button" aria-expanded={abierta} className={cn(BTN, "self-start", FOCO)} onClick={() => setAbierta((v) => !v)}>
                        <Download className="h-3 w-3" aria-hidden="true" /> Instalar {p.nombre}
                    </button>
                    {abierta && <Instalar p={p} e={elegida} enlace={enlace} />}
                </>
            ) : (
                <div className="text-[11px] leading-snug text-white/65">
                    <p>Ninguno de tus aparatos puede con este programa ahora:</p>
                    <ul className="mt-1 list-disc pl-4">
                        {todas.map((e) => (
                            <li key={e.neurona.id}>{e.neurona.nombre}: {e.motivos.join("; ")}.</li>
                        ))}
                    </ul>
                </div>
            )}
        </li>
    );
}

export function SeccionPinokio({ inv }: { inv: InventarioRecursos }) {
    return (
        <ul className="grid gap-2 lg:grid-cols-2" aria-label="Programas de IA con un clic">
            {PROYECTOS_PINOKIO.map((p) => <Tarjeta key={p.id} p={p} inv={inv} />)}
        </ul>
    );
}
