"use client";

// Otras formas de abrirlo: programas de otros sistemas (si están), convertirlo a algo que se vea y programas sugeridos.

import { useEffect, useState } from "react";
import { ExternalLink, Loader2, Replace, Send, SquareArrowOutUpRight } from "lucide-react";
import { agregarElegidos, type ArchivoEntrante } from "@/lib/abrir-con/entrada";
import { abrirConForma, formasPara, saleDelAparato, type EstadoForma, type FormaDeAbrir, type ResultadoForma } from "@/lib/abrir-con/formas";
import { plataformaDe } from "@/lib/abrir-con/logica";
import { consultarDestinos, convertirBlob, type ConsultaDestinos } from "@/lib/conversion/cliente";
import { etiquetaFormato } from "@/lib/conversion/formatos";
import { sugerirProgramas } from "@/lib/conversion/programa-para-formato";
import { BOTON, CAMPO } from "./estilo";

const ESTADO: Record<EstadoForma, string> = { listo: "Listo", instalable: "Se puede instalar", "en-otra-neurona": "En otra neurona", "no-posible": "No disponible aquí" };
/** A lo que se ve bien en la ventana, primero. */
const VISIBLES = ["pdf", "png", "jpg", "html", "md", "txt", "mp4", "mp3", "glb"];

export function PanelFormas({ archivo, alEnviar }: { archivo: ArchivoEntrante; /** Lleva a «Compartir» con esa neurona buscada. */ alEnviar: (neurona: string) => void }) {
    const [formas, setFormas] = useState<FormaDeAbrir[]>([]);
    const [consulta, setConsulta] = useState<ConsultaDestinos | null>(null);
    const [a, setA] = useState("");
    const [ocupado, setOcupado] = useState<string | null>(null);
    const [aviso, setAviso] = useState<string | null>(null);
    /** Cómo acabó el último programa. Se queda aunque la ventana pase al archivo que ese programa cambió. */
    const [final, setFinal] = useState<(ResultadoForma & { nombre: string }) | null>(null);
    /** Forma que espera el sí de la persona porque el archivo sale del aparato. */
    const [porConfirmar, setPorConfirmar] = useState<FormaDeAbrir | null>(null);

    useEffect(() => {
        let vivo = true;
        setConsulta(null);
        setFormas([]);
        setAviso(null);
        setPorConfirmar(null);
        setA("");
        void formasPara({ nombre: archivo.nombre, mime: archivo.mime, tamano: archivo.bytes, ruta: archivo.ruta }).then((f) => vivo && setFormas(f));
        void consultarDestinos(archivo.nombre).then((c) => {
            if (!vivo) return;
            setConsulta(c);
            const d = c.destinos?.destinos ?? [];
            setA(VISIBLES.find((v) => d.includes(v)) ?? d[0] ?? "");
        });
        return () => {
            vivo = false;
        };
    }, [archivo]);

    const hacer = async (id: string, f: () => Promise<void>) => {
        setOcupado(id);
        setAviso(null);
        try {
            await f();
        } catch (e) {
            setAviso(e instanceof Error ? e.message : "No se pudo.");
        } finally {
            setOcupado(null);
        }
    };
    const abrir = (f: FormaDeAbrir, confirmado: boolean) => {
        if (saleDelAparato(f) && !confirmado) return setPorConfirmar(f);
        setPorConfirmar(null);
        setFinal(null);
        void hacer(f.titulo, async () => {
            const r = await abrirConForma(f, { nombre: archivo.nombre, mime: archivo.mime, tamano: archivo.bytes, ruta: archivo.ruta, leer: () => archivo.archivo() }, confirmado);
            // El archivo abierto va primero: es el que la ventana enseña al volver.
            const cambiados = [...new Set([...(r.cambiado ? [r.cambiado] : []), ...(r.cambiados ?? [])])];
            setFinal({ ...r, cambiados, nombre: archivo.nombre });
            agregarElegidos(cambiados.flatMap((c) => (c.blob ? [new File([c.blob], c.nombre, { type: c.blob.type })] : [])));
        });
    };
    const listos = [...(consulta?.destinos?.destinos ?? [])].sort((x, y) => (VISIBLES.indexOf(x) + 1 || 99) - (VISIBLES.indexOf(y) + 1 || 99));
    const sug = sugerirProgramas(archivo.nombre, plataformaDe(typeof navigator === "undefined" ? "" : navigator.userAgent));

    return (
        <div className="flex flex-col gap-4 text-sm">
            {formas.length > 0 && (
                <ul className="flex flex-col gap-1.5" aria-label="Programas">
                    {formas.map((f, i) => (
                        <li key={`${i}:${f.motor}:${f.titulo}`} className="flex min-w-0 flex-col gap-2 rounded-xl border border-white/10 px-2.5 py-2">
                            <div className="flex min-w-0 items-center gap-2">
                                <span className="min-w-0 flex-1 break-words">
                                    <span className="block text-white">{f.titulo}{f.recomendada ? " · recomendada" : ""}</span>
                                    <span className="block text-xs text-white/55">{[ESTADO[f.estado], f.lugar && f.lugar.tipo !== "aqui" ? f.lugar.nombre : "", f.motivo].filter(Boolean).join(" · ")}</span>
                                </span>
                                {f.motor === "otra-neurona" && (
                                    <button type="button" className={BOTON} onClick={() => alEnviar(f.lugar?.nombre ?? "")}><Send className="h-3.5 w-3.5" aria-hidden /> Enviárselo</button>
                                )}
                                {f.estado === "instalable" && f.enlace && (
                                    <a className={BOTON} href={f.enlace} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-3.5 w-3.5" aria-hidden /> Página oficial</a>
                                )}
                                {(f.estado === "listo" || (f.estado === "en-otra-neurona" && f.motor !== "otra-neurona")) && (
                                    <button type="button" className={BOTON} disabled={!!ocupado} onClick={() => abrir(f, false)}>
                                        {ocupado === f.titulo ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <SquareArrowOutUpRight className="h-3.5 w-3.5" aria-hidden />} Abrir
                                    </button>
                                )}
                            </div>
                            {f.orden && <p className="text-xs text-white/60">En la terminal: <code className="select-all break-all rounded bg-black/40 px-1.5 py-0.5">{f.orden}</code></p>}
                            {porConfirmar === f && (
                                <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-white/80">
                                    <p className="min-w-0 flex-1 basis-48">Para abrirlo así, el archivo sale de este aparato y va a {f.lugar?.nombre || "otra de tus neuronas"}.</p>
                                    <button type="button" className={BOTON} onClick={() => abrir(f, true)}>Enviar y abrir</button>
                                    <button type="button" className={BOTON} onClick={() => setPorConfirmar(null)}>Cancelar</button>
                                </div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
            {final && (
                <div role="status" className="flex min-w-0 flex-col gap-1 rounded-xl border border-white/10 px-2.5 py-2 text-xs text-white/75">
                    <p className="break-words text-white">{final.nombre}: {final.ok ? "el programa terminó bien." : "no terminó bien."}</p>
                    {final.motivo && <pre className="max-h-40 overflow-auto whitespace-pre-wrap break-words font-mono">{final.motivo}</pre>}
                    {final.cambiados?.map((c) => <p key={c.ruta ?? c.nombre} className="break-all">{c.nombre}{c.ruta ? ` · guardado en ${c.ruta}` : " · añadido a esta ventana"}</p>)}
                </div>
            )}
            <div className="flex flex-col gap-2">
                <h3 className="text-xs text-white/60">Convertirlo y verlo aquí</h3>
                {!consulta && <p className="flex items-center gap-2 text-xs text-white/60"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Mirando a qué formatos sale…</p>}
                {consulta && listos.length === 0 && <p className="text-xs text-white/60">{consulta.motivo ?? "El conversor no conoce este formato."}</p>}
                {listos.length > 0 && (
                    <div className="flex min-w-0 gap-2">
                        <select className={CAMPO} aria-label="Formato de destino" value={a} onChange={(e) => setA(e.target.value)}>{listos.map((f) => <option key={f} value={f}>{etiquetaFormato(f)}</option>)}</select>
                        <button type="button" className={BOTON} disabled={!!ocupado || !a} onClick={() => void hacer("convertir", async () => {
                            const r = await convertirBlob(await archivo.archivo(), archivo.nombre, a);
                            agregarElegidos([new File([r.blob], r.nombre, { type: r.blob.type })]);
                        })}>
                            {ocupado === "convertir" ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <Replace className="h-3.5 w-3.5" aria-hidden />} Convertir
                        </button>
                    </div>
                )}
            </div>
            {sug.programas.length > 0 && (
                <div className="flex flex-col gap-1">
                    <h3 className="text-xs text-white/60">Programas que lo abren en este aparato</h3>
                    <ul className="text-xs text-white/75">{sug.programas.map((p) => <li key={p.nombre}>{p.nombre}{p.libre ? " · libre" : ""}{p.nota ? ` · ${p.nota}` : ""}</li>)}</ul>
                </div>
            )}
            {aviso && <p role="alert" className="text-xs text-rose-200">{aviso}</p>}
        </div>
    );
}
