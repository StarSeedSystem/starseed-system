"use client";

// ════════════════════════════════════════════════════════════════════════════
// /abrir-con — lo que la persona abrió con StarSeed OS desde fuera (ABR1223)
// Verlo, guardarlo en la Biblioteca de un cerebro o compartirlo. Nada se sube hasta que ella lo pide.
// ════════════════════════════════════════════════════════════════════════════

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FileUp, FolderOpen, Library, Share2, ShieldCheck, Shapes, X } from "lucide-react";
import { humanFileSize } from "@/lib/files/os-files";
import { agregarElegidos, leerEntrantes, quitarEntrante, recogerCompartidos, recogerDeLaApp, suscribirEntrantes, type ArchivoEntrante } from "@/lib/abrir-con/entrada";
import { cn } from "@/lib/utils";
import { AjusteMenuSistema } from "./ajuste-menu-sistema";
import { BOTON } from "./estilo";
import { PanelCompartir } from "./panel-compartir";
import { PanelFormas } from "./panel-formas";
import { PanelGuardar } from "./panel-guardar";
import { VisorArchivo } from "./visor-archivo";

const PANELES = [
    { id: "guardar", nombre: "Guardar", icono: Library },
    { id: "compartir", nombre: "Compartir", icono: Share2 },
    { id: "formas", nombre: "Otras formas", icono: Shapes },
] as const;
const VACIA: ArchivoEntrante[] = [];

export function VentanaAbrirCon() {
    const params = useSearchParams();
    const lista = useSyncExternalStore(suscribirEntrantes, leerEntrantes, () => VACIA);
    const [elegido, setElegido] = useState<string | null>(null);
    const [panel, setPanel] = useState<(typeof PANELES)[number]["id"]>("guardar");
    /** Neurona a la que se va a enviar, si se llega desde «Otras formas». */
    const [destino, setDestino] = useState("");
    const [encima, setEncima] = useState(false);
    const entrada = useRef<HTMLInputElement>(null);
    const primero = lista[0]?.id ?? null;
    const actual = lista.find((a) => a.id === elegido) ?? lista[0] ?? null;

    useEffect(() => {
        void recogerDeLaApp();
        void recogerCompartidos().catch(() => 0);
    }, []);
    // Lo último que llega es lo que la persona acaba de abrir.
    useEffect(() => setElegido(primero), [primero]);

    const recibir = useCallback((f: FileList | null | undefined) => {
        if (f?.length) agregarElegidos(Array.from(f));
    }, []);

    return (
        <div
            className="mx-auto flex w-full min-w-0 max-w-6xl flex-col gap-4 px-4 pb-32 pt-6"
            onDragOver={(e) => { e.preventDefault(); setEncima(true); }}
            onDragLeave={() => setEncima(false)}
            onDrop={(e) => { e.preventDefault(); setEncima(false); recibir(e.dataTransfer.files); }}
        >
            <header className="flex flex-wrap items-center gap-3">
                <h1 className="min-w-0 flex-1 text-xl font-semibold text-white">Abrir con StarSeed OS</h1>
                <button type="button" className={BOTON} onClick={() => entrada.current?.click()}><FolderOpen className="h-4 w-4" aria-hidden /> Elegir archivos</button>
                <input ref={entrada} type="file" multiple className="hidden" aria-label="Elegir archivos" onChange={(e) => { recibir(e.target.files); e.target.value = ""; }} />
            </header>
            {params.get("reintentar") && lista.length === 0 && (
                <p role="alert" className="rounded-2xl border border-amber-300/30 bg-amber-300/10 px-4 py-3 text-sm text-amber-100">No se pudo recibir el archivo. Vuelve a compartirlo ahora que StarSeed OS está abierto, o elígelo aquí.</p>
            )}
            {!actual && (
                <button type="button" onClick={() => entrada.current?.click()} className={cn("flex min-h-[220px] w-full cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border border-dashed p-6 text-center transition-colors duration-200", encima ? "border-[#007FFF] bg-[#007FFF]/10" : "border-white/20 bg-white/[0.03] hover:border-white/35")}>
                    <FileUp className="h-8 w-8 text-white/60" aria-hidden />
                    <span className="text-sm text-white/80">Suelta aquí un archivo o toca para elegirlo</span>
                </button>
            )}
            {actual && (
                <>
                    {lista.length > 1 && (
                        <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Archivos abiertos">
                            {lista.map((a) => (
                                <button key={a.id} type="button" role="tab" aria-selected={a.id === actual.id} onClick={() => setElegido(a.id)}
                                    className={cn("max-w-[220px] shrink-0 cursor-pointer truncate rounded-full border px-3 py-1.5 text-xs transition-colors duration-200", a.id === actual.id ? "border-[#007FFF] bg-[#007FFF]/20 text-white" : "border-white/15 text-white/65 hover:border-white/35")}>
                                    {a.nombre}
                                </button>
                            ))}
                        </div>
                    )}
                    <div className="flex min-w-0 flex-col gap-4 lg:flex-row">
                        <div className="flex min-w-0 flex-1 flex-col gap-2">
                            <div className="flex min-w-0 items-center gap-2">
                                <p className="min-w-0 flex-1 truncate text-sm text-white">{actual.nombre} <span className="text-white/50">{humanFileSize(actual.bytes)}</span></p>
                                <button type="button" className={BOTON} onClick={() => void quitarEntrante(actual.id)} aria-label={`Quitar ${actual.nombre} de la ventana`}><X className="h-3.5 w-3.5" aria-hidden /> Quitar</button>
                            </div>
                            <VisorArchivo key={actual.id} archivo={actual} alPedirOtrasFormas={() => setPanel("formas")} />
                            {actual.datos?.length ? (
                                <dl className="grid min-w-0 gap-x-4 gap-y-1 rounded-2xl border border-white/10 bg-black/20 p-3 text-xs sm:grid-cols-[auto_1fr]" aria-label="Información del archivo">
                                    {actual.datos.map((d) => (
                                        <div key={d.etiqueta} className="contents">
                                            <dt className="text-white/50">{d.etiqueta}</dt>
                                            <dd className="min-w-0 break-words text-white/80">
                                                {d.enlace?.startsWith("/") ? <Link href={d.enlace} className="underline underline-offset-2 hover:text-white">{d.valor}</Link>
                                                    : d.enlace ? <a href={d.enlace} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-white">{d.valor}</a> : d.valor}
                                            </dd>
                                        </div>
                                    ))}
                                </dl>
                            ) : null}
                        </div>
                        <aside className="flex w-full min-w-0 flex-col gap-4 rounded-3xl border border-white/10 bg-black/30 p-4 lg:w-80 lg:shrink-0" aria-label="Qué hacer con el archivo">
                            <div className="grid grid-cols-3 gap-1 rounded-2xl bg-white/5 p-1" role="group" aria-label="Acciones">
                                {PANELES.map((p) => (
                                    <button key={p.id} type="button" aria-pressed={panel === p.id} onClick={() => { setDestino(""); setPanel(p.id); }}
                                        className={cn("flex min-w-0 cursor-pointer flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] transition-colors duration-200", panel === p.id ? "bg-white/15 text-white" : "text-white/60 hover:text-white")}>
                                        <p.icono className="h-4 w-4" aria-hidden /> {p.nombre}
                                    </button>
                                ))}
                            </div>
                            {panel === "guardar" && <PanelGuardar archivo={actual} />}
                            {panel === "compartir" && <PanelCompartir archivo={actual} buscar={destino} />}
                            {panel === "formas" && <PanelFormas archivo={actual} alEnviar={(n) => { setDestino(n); setPanel("compartir"); }} />}
                        </aside>
                    </div>
                </>
            )}
            <p className="flex items-start gap-2 text-xs text-white/50"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden /> {actual?.origen === "cerebro" ? "El archivo se lee de su cerebro y no se copia a ningún otro sitio hasta que lo guardes o lo compartas." : "El archivo se queda en este aparato hasta que lo guardes o lo compartas."} El original no se modifica ni se borra.</p>
            <AjusteMenuSistema />
        </div>
    );
}

export default VentanaAbrirCon;
