"use client";

/**
 * Banda de «archivo del canal» para las herramientas del OS (Protomolécula, Design canvas, Pizarras…).
 * Cuando la herramienta se abre con `?canal=&ruta=`, esta franja dice qué archivo llegó, su estado real
 * (cargando, texto, imagen, no se abre aquí, error) y ofrece volver al canal. Nunca finge una carga.
 */
import { useEffect, useState, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowLeft, Copy, ExternalLink, FileText, ImageIcon, Loader2, TriangleAlert } from "lucide-react";
import {
    enlaceCanal,
    interpretarArchivo,
    nombreDe,
    refDesdeParametros,
    urlArchivo,
    type ArchivoCargado,
    type RefArchivoCanal,
} from "@/lib/canales/archivo-en-herramienta";

/** Pide el archivo del canal por la puerta de siempre. Null si no hay referencia. Cancela al desmontar. */
export function useArchivoDeCanal(ref: RefArchivoCanal | null): ArchivoCargado | null {
    const canal = ref?.canal;
    const ruta = ref?.ruta;
    const [archivo, setArchivo] = useState<ArchivoCargado | null>(null);
    useEffect(() => {
        if (!canal || !ruta) {
            setArchivo(null);
            return;
        }
        const r: RefArchivoCanal = { canal, ruta };
        let vivo = true;
        setArchivo({ estado: "cargando", nombre: nombreDe(r) });
        (async () => {
            try {
                const res = await fetch(urlArchivo(r), { cache: "no-store" });
                let cuerpo: unknown = null;
                try {
                    cuerpo = await res.json();
                } catch {
                    cuerpo = null;
                }
                if (vivo) setArchivo(interpretarArchivo(res.status, cuerpo, r));
            } catch {
                if (vivo) setArchivo({ estado: "error", nombre: nombreDe(r), motivo: "No pude conectar con MetaGenesis para abrir el archivo." });
            }
        })();
        return () => {
            vivo = false;
        };
    }, [canal, ruta]);
    return archivo;
}

function EstadoArchivo({ archivo }: { archivo: ArchivoCargado }) {
    switch (archivo.estado) {
        case "cargando":
            return (
                <p role="status" className="flex items-center gap-1.5 text-xs text-white/60">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Cargando el archivo…
                </p>
            );
        case "texto":
            return (
                <p role="status" className="flex items-center gap-1.5 text-xs text-white/70">
                    <FileText className="h-3.5 w-3.5" aria-hidden /> Texto con {archivo.texto.length.toLocaleString("es")} caracteres
                    {archivo.recortado ? " (recortado: el archivo es más largo)" : ""}.
                </p>
            );
        case "imagen":
            return (
                <p role="status" className="flex items-center gap-2 text-xs text-white/70">
                    <ImageIcon className="h-3.5 w-3.5" aria-hidden /> Imagen cargada.
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={archivo.url} alt={`Miniatura de ${archivo.nombre}`} className="h-10 w-10 rounded border border-white/10 object-cover" />
                </p>
            );
        case "binario":
            return (
                <p role="status" className="flex items-center gap-1.5 text-xs text-amber-200/90">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden /> No se abre aquí. {archivo.motivo}
                </p>
            );
        default:
            return (
                <p role="alert" className="flex items-center gap-1.5 text-xs text-red-300">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden /> Error: {archivo.motivo}
                </p>
            );
    }
}

export interface BandaArchivoCanalProps {
    refArchivo: RefArchivoCanal;
    archivo: ArchivoCargado | null;
    /** Acciones propias de cada herramienta (botones). */
    children?: ReactNode;
}

export function BandaArchivoCanal({ refArchivo, archivo, children }: BandaArchivoCanalProps) {
    const estado: ArchivoCargado = archivo ?? { estado: "cargando", nombre: nombreDe(refArchivo) };
    return (
        <section aria-label="Archivo del canal" className="flex flex-col gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-white/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="min-w-0 break-words text-sm">
                    Archivo del canal <strong className="font-semibold">{refArchivo.canal}</strong>: <span className="font-mono text-xs">{nombreDe(refArchivo)}</span>
                </p>
                <a
                    href={enlaceCanal(refArchivo)}
                    className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-white/15 px-2.5 text-xs text-white/80 transition-colors duration-200 hover:bg-white/10"
                >
                    <ArrowLeft className="h-3.5 w-3.5" aria-hidden /> Volver al canal
                </a>
            </div>
            <EstadoArchivo archivo={estado} />
            {children ? <div className="flex flex-col gap-2">{children}</div> : null}
        </section>
    );
}

const BOTON = "inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md border border-white/15 px-2.5 text-xs text-white/80 transition-colors duration-200 hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Visor del archivo recibido: texto plegable con «Copiar» (portapapeles) o enlace «Abrir imagen». Es lo que se usa
 * cuando la herramienta no tiene una vía real para recibir el archivo; `aviso` lo dice con claridad.
 */
export function VisorArchivoCanal({ archivo, aviso }: { archivo: ArchivoCargado | null; aviso: string }) {
    const [copiado, setCopiado] = useState<"si" | "no" | null>(null);
    if (!archivo || (archivo.estado !== "texto" && archivo.estado !== "imagen")) return null;
    const copiar = async () => {
        if (archivo.estado !== "texto") return;
        try {
            await navigator.clipboard.writeText(archivo.texto);
            setCopiado("si");
        } catch {
            setCopiado("no");
        }
    };
    return (
        <div className="flex flex-col gap-2">
            <p className="text-xs text-white/70">{aviso}</p>
            {archivo.estado === "texto" ? (
                <>
                    <div className="flex flex-wrap items-center gap-2">
                        <button type="button" className={BOTON} onClick={copiar}>
                            <Copy className="h-3.5 w-3.5" aria-hidden /> Copiar
                        </button>
                        {copiado === "si" && <span role="status" className="text-xs text-emerald-300">Copiado al portapapeles.</span>}
                        {copiado === "no" && <span role="alert" className="text-xs text-red-300">No pude copiar: selecciona el texto y cópialo a mano.</span>}
                    </div>
                    <details className="rounded-md border border-white/10 bg-black/20">
                        <summary className="cursor-pointer px-2 py-1.5 text-xs text-white/70">Ver el texto del archivo</summary>
                        <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words px-2 pb-2 text-xs text-white/80">{archivo.texto}</pre>
                    </details>
                </>
            ) : (
                <a href={archivo.url} target="_blank" rel="noopener noreferrer" className={BOTON}>
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Abrir imagen
                </a>
            )}
        </div>
    );
}

/**
 * Pieza lista para las páginas: lee `?canal=&ruta=` (va DENTRO de <Suspense>), carga el archivo y pinta la banda con
 * el visor y el aviso honesto. Sin parámetros no pinta nada y la página queda exactamente como antes.
 */
export function ArchivoCanalEnPagina({ aviso, children }: { aviso: string; children?: ReactNode }) {
    const params = useSearchParams();
    const ref = refDesdeParametros(params);
    const archivo = useArchivoDeCanal(ref);
    if (!ref) return null;
    return (
        <BandaArchivoCanal refArchivo={ref} archivo={archivo}>
            <VisorArchivoCanal archivo={archivo} aviso={aviso} />
            {children}
        </BandaArchivoCanal>
    );
}
