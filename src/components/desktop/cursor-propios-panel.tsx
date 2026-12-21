'use client';

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Tus cursores (CUR1221C)
// ----------------------------------------------------------------
// Dentro del configurador del cursor: subir un archivo de cursor (.cur,
// .ani, .ico, .svg, .png, .gif, .webp o un paquete .starseed-cursor.json),
// diseñarlo con Astraura, ajustar sus ajustes en la Protomolécula, instalar
// desde tu Biblioteca o la Librería pública, y guardar, exportar o publicar
// los tuyos (también tus ajustes del Cursor StarSeed como preajuste).
// Antes de guardar uno nuevo se elige su punta tocando el píxel que hace clic.
// ════════════════════════════════════════════════════════════════

import React, { useEffect, useRef, useState } from "react";
import { Atom, Download, Library, Loader2, Share2, Sparkles, Trash2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { PublishDialog } from "@/components/library/finder/publish-dialog";
import { AvisoSesion } from "@/components/auth/aviso-sesion";
import { abrirGuia } from "@/lib/onboarding/guia-acceso";
import { readLibrarySnapshot, useMyLibraryDestinations, type SavedItem } from "@/lib/library/entity-library";
import { editarAjustesCursor, leerAjustesCursor, resolverAjustesCursor, type AjustesCursor, type AmbitoCursor } from "@/lib/desktop/cursor-ajustes";
import {
    EXTENSION_PAQUETE, MIME_PAQUETE, borrarCursorPropio, guardarCursorPropio, importarArchivo, necesitaReducir, opcionDePropio,
    paqueteATexto, paqueteDeCursor, paqueteDePreset, uriDePropio, useCursoresPropios, type CursorPropio, type PaqueteCursor, type PresetStarseed,
} from "@/lib/desktop/cursores/propios";
import { LADO_NAVEGADOR } from "@/lib/desktop/cursores/formatos";
import { guardarCursorEnBiblioteca, listarCursoresGuardados, listarCursoresPublicos, tituloDe, type ElementoCursor } from "@/lib/desktop/cursores/biblioteca";
import { ID_MOLECULA_CURSOR, ajustesDesdeMolecula, moleculaDesdeCursor } from "@/lib/protomolecula/atomos/cursor-starseed";
import type { Molecula } from "@/lib/protomolecula/tipos";
import type { CursorOption } from "./cursor-fx";

const ACEPTA = ".cur,.ani,.ico,.svg,.png,.gif,.webp,.json";
const tarjeta = "rounded-2xl border border-white/10 bg-white/[0.04] p-3";
const boton = "inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-[12px] hover:bg-white/[0.08] disabled:opacity-50";

function descargar(texto: string, nombre: string, mime: string): void {
    const url = URL.createObjectURL(new Blob([texto], { type: mime }));
    const a = document.createElement("a");
    a.href = url; a.download = nombre; a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Reduce una imagen demasiado grande para un cursor (lado ≤ 64), escalando también la punta. */
async function reducir(c: CursorPropio): Promise<CursorPropio | null> {
    const escala = 64 / Math.max(c.ancho, c.alto);
    const ancho = Math.max(1, Math.round(c.ancho * escala)), alto = Math.max(1, Math.round(c.alto * escala));
    const uno = (src: string) => new Promise<string | null>((ok) => {
        const img = new Image();
        img.onload = () => {
            const lienzo = document.createElement("canvas");
            lienzo.width = ancho; lienzo.height = alto;
            const ctx = lienzo.getContext("2d");
            if (!ctx) return ok(null);
            ctx.imageSmoothingQuality = "high";
            ctx.drawImage(img, 0, 0, ancho, alto);
            ok(lienzo.toDataURL("image/png"));
        };
        img.onerror = () => ok(null);
        img.src = src;
    });
    const frames = c.frames ? await Promise.all(c.frames.map(uno)) : undefined;
    const imagen = frames ? frames[0] : c.imagen ? await uno(c.imagen) : null;
    if (!imagen || frames?.some((f) => !f)) return null;
    return { ...c, formato: "png", imagen, ...(frames ? { frames: frames as string[] } : {}), ancho, alto, hx: Math.min(ancho - 1, Math.round(c.hx * escala)), hy: Math.min(alto - 1, Math.round(c.hy * escala)) };
}

/** Lee la molécula del cursor y aplica a la cuenta lo que cambie en la Protomolécula. */
function useVueltaProtomolecula(): void {
    useEffect(() => {
        let ultima = 0;
        let vivo = true;
        let quitar = () => { };
        void import("@/lib/protomolecula/almacen-moleculas").then(({ almacenNavegador, cargarMolecula }) => {
            if (!vivo) return;
            const leer = () => {
                const a = almacenNavegador();
                const m = a ? cargarMolecula(a, ID_MOLECULA_CURSOR) : null;
                return m && "atomos" in m && "capas" in m && "valores" in m && typeof m.actualizadaEn === "number"
                    ? (m as Molecula) : null;
            };
            ultima = leer()?.actualizadaEn ?? 0;
            const revisar = () => {
                const m = leer();
                if (!m || m.actualizadaEn <= ultima) return;
                ultima = m.actualizadaEn;
                const ajustes = ajustesDesdeMolecula(m);
                if (ajustes && Object.keys(ajustes).length) editarAjustesCursor("cuenta", ajustes);
            };
            const alAlmacen = (e: StorageEvent) => { if (e.key === null || e.key?.includes(ID_MOLECULA_CURSOR)) revisar(); };
            window.addEventListener("storage", alAlmacen);
            // La Protomolécula guarda en esta misma pestaña (sin evento «storage»): un vistazo cada 1,5 s.
            const t = window.setInterval(revisar, 1500);
            quitar = () => { window.removeEventListener("storage", alAlmacen); window.clearInterval(t); };
        }).catch(() => { /* sin Protomolécula */ });
        return () => { vivo = false; quitar(); };
    }, []);
}

export interface CursorPropiosPanelProps {
    /** Dónde se aplica lo que se instala (la cuenta o una neurona). */
    ambito: AmbitoCursor;
    /** El cursor elegido ahora en ese ámbito. */
    actual: CursorOption | undefined;
    onElegir: (opcion: CursorOption) => void;
    onElegirClic: (clic: string) => void;
}

export function CursorPropiosPanel({ ambito, actual, onElegir, onElegirClic }: CursorPropiosPanelProps): React.ReactElement {
    const propios = useCursoresPropios();
    const { destinations } = useMyLibraryDestinations();
    const refPropia = destinations[0]?.ref;
    const [pendiente, setPendiente] = useState<CursorPropio | null>(null);
    const [avisos, setAvisos] = useState<string[]>([]);
    const [descripcion, setDescripcion] = useState("");
    const [pidiendo, setPidiendo] = useState(false);
    const [estadoIA, setEstadoIA] = useState("");
    const [catalogo, setCatalogo] = useState<{ cargando: boolean; elementos: ElementoCursor[]; nota?: string } | null>(null);
    const [publicar, setPublicar] = useState<SavedItem | null>(null);
    const entrada = useRef<HTMLInputElement>(null);
    const cancelar = useRef<AbortController | null>(null);
    useVueltaProtomolecula();

    const ajustesAqui = (): AjustesCursor => resolverAjustesCursor(leerAjustesCursor(), ambito === "cuenta" ? null : ambito.neurona).ajustes;

    const preparar = async (c: CursorPropio, notas: string[] = []) => {
        let listo: CursorPropio | null = c;
        if (necesitaReducir(c)) {
            listo = await reducir(c);
            notas = [...notas, listo ? `Medía ${c.ancho}×${c.alto}; se redujo a ${listo.ancho}×${listo.alto} (los navegadores aceptan hasta ${LADO_NAVEGADOR} px).` : "No se pudo reducir la imagen."];
        }
        setAvisos(notas);
        setPendiente(listo);
    };

    const instalarPreset = (p: PresetStarseed, nombre: string) => {
        editarAjustesCursor(ambito, p.ajustes);
        onElegir("starseed-ojo");
        if (p.click) onElegirClic(p.click);
        toast.success(`Preajuste «${nombre}» aplicado al Cursor StarSeed.`);
    };

    const alSubir = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const archivo = e.target.files?.[0];
        e.target.value = "";
        if (!archivo) return;
        const r = importarArchivo(new Uint8Array(await archivo.arrayBuffer()), archivo.name);
        if (!r.ok) { toast.error(r.motivo); return; }
        if (r.tipo === "preset") instalarPreset(r.preset, r.nombre);
        else await preparar(r.cursor, r.avisos ?? []);
    };

    const guardarPendiente = () => {
        if (!pendiente) return;
        const r = guardarCursorPropio(pendiente);
        if (!r.ok) { toast.error(r.motivo); return; }
        onElegir(opcionDePropio(r.id) as CursorOption);
        toast.success(`«${pendiente.nombre}» guardado y en uso.`);
        setPendiente(null); setAvisos([]);
    };

    const disenar = async () => {
        cancelar.current?.abort();
        const ctl = new AbortController();
        cancelar.current = ctl;
        setPidiendo(true); setEstadoIA("");
        try {
            const { pedirCursorAstraura } = await import("@/lib/desktop/cursores/ia");
            const r = await pedirCursorAstraura({ descripcion, color: ajustesAqui().aura }, { signal: ctl.signal, onEstado: setEstadoIA });
            if (!r.ok) { toast.error(r.motivo); return; }
            await preparar(r.cursor, [...r.avisos, ...(r.via ? [`Diseñado con ${r.via}.`] : [])]);
        } finally {
            setPidiendo(false); setEstadoIA("");
        }
    };

    const abrirEnProtomolecula = async () => {
        const { almacenNavegador, guardarMolecula } = await import("@/lib/protomolecula/almacen-moleculas");
        const { PROTO_ORB_ABRIR_EVENT } = await import("@/lib/protomolecula/orbe-bus");
        const a = almacenNavegador();
        const m = moleculaDesdeCursor(resolverAjustesCursor(leerAjustesCursor(), null).ajustes, Date.now());
        if (!a || !guardarMolecula(a, m)) { toast.error("Este navegador no deja guardar la molécula."); return; }
        let atendido = false;
        try { atendido = !window.dispatchEvent(new CustomEvent(PROTO_ORB_ABRIR_EVENT, { cancelable: true, detail: { molecula: m.id } })); } catch { /* sin ventana */ }
        if (atendido) toast.success("Abierto en la Protomolécula: lo que cambies allí vuelve al cursor de todas tus neuronas.");
        else toast.message("La orbe de la Protomolécula está apagada: actívala en Ajustes › Protomolécula y vuelve a pulsar. La molécula ya está guardada.");
    };

    const cargarCatalogo = async () => {
        setCatalogo({ cargando: true, elementos: [] });
        const [mios, publicos] = await Promise.all([
            refPropia ? listarCursoresGuardados(refPropia).catch(() => null) : Promise.resolve(null),
            listarCursoresPublicos().catch(() => null),
        ]);
        const elementos = [...(mios?.elementos ?? []), ...(publicos?.elementos ?? [])];
        const nota = [
            refPropia && mios?.soloLocal ? "Tu Biblioteca no respondió: se muestra la copia de este aparato." : "",
            publicos === null ? "La Librería pública no respondió." : "",
        ].filter(Boolean).join(" ");
        setCatalogo({ cargando: false, elementos, nota: nota || undefined });
    };

    const instalar = (e: ElementoCursor) => {
        if (e.lectura.tipo === "preset") { instalarPreset(e.lectura.preset, e.nombre); return; }
        const r = guardarCursorPropio(e.lectura.cursor);
        if (!r.ok) { toast.error(r.motivo); return; }
        onElegir(opcionDePropio(r.id) as CursorOption);
        toast.success(`«${e.nombre}» instalado y en uso.`);
    };

    const guardarYCompartir = async (paquete: PaqueteCursor, compartir: boolean) => {
        if (!refPropia) {
            toast.error("Inicia sesión para guardar en tu Biblioteca.", {
                action: { label: "Conoce StarSeed", onClick: () => abrirGuia({ desde: "aviso" }) },
            });
            return;
        }
        const r = await guardarCursorEnBiblioteca(refPropia, paquete);
        if (!r.ok) { toast.error(r.error); return; }
        if (compartir) setPublicar(r.item);
        else toast.success(`«${paquete.nombre}» guardado en tu Biblioteca.`);
    };

    const presetActual = (): PaqueteCursor => {
        const a = ajustesAqui();
        return paqueteDePreset(`Cursor StarSeed ${a.aura}`, { ajustes: { tamano: a.tamano, aura: a.aura, mirada: a.mirada, estados: a.estados, parpadeoOcioso: a.parpadeoOcioso, agitar: a.agitar } });
    };

    return (
        <section className={cn(tarjeta, "space-y-3")} aria-label="Tus cursores" data-cursor-propios>
            <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground">
                    <Upload className="size-3.5" /> Tus cursores
                </h4>
                <span className="text-[10px] text-muted-foreground">{propios.length} guardados · viajan a todas tus neuronas</span>
            </div>

            {propios.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {propios.map((c) => {
                        const activa = actual === opcionDePropio(c.id);
                        return (
                            <div key={c.id} className={cn("group relative flex flex-col items-center gap-1 rounded-2xl border p-2", activa ? "border-sky-400/60 bg-sky-400/10" : "border-white/10 bg-white/[0.04]")}>
                                <button type="button" aria-pressed={activa} aria-label={`Usar «${c.nombre}»`} title={`Usar «${c.nombre}»`} onClick={() => onElegir(opcionDePropio(c.id) as CursorOption)}
                                    className="flex w-full flex-col items-center gap-1" style={{ cursor: `url("${uriDePropio(c)}") ${c.hx} ${c.hy}, auto` }}>
                                    <span className="grid size-10 place-items-center rounded-xl bg-black/30">
                                        <img src={uriDePropio(c)} alt="" className="max-h-8 max-w-8" draggable={false} />
                                    </span>
                                    <span className="w-full truncate text-center text-[11px] font-bold">{c.nombre}</span>
                                    {c.frames && <span className="text-[9px] text-muted-foreground">animado · {c.frames.length} cuadros</span>}
                                </button>
                                <div className="flex gap-1">
                                    <button type="button" aria-label={`Exportar «${c.nombre}»`} title="Descargar el paquete"
                                        onClick={() => descargar(paqueteATexto(paqueteDeCursor(c)), tituloDe(c.nombre), MIME_PAQUETE)} className="rounded-md p-1 hover:bg-white/10"><Download className="size-3.5" /></button>
                                    <button type="button" aria-label={`Guardar «${c.nombre}» en la Biblioteca`} title="Guardar en tu Biblioteca"
                                        onClick={() => void guardarYCompartir(paqueteDeCursor(c), false)} className="rounded-md p-1 hover:bg-white/10"><Library className="size-3.5" /></button>
                                    <button type="button" aria-label={`Compartir «${c.nombre}» en la Librería`} title="Compartir en la Librería pública"
                                        onClick={() => void guardarYCompartir(paqueteDeCursor(c), true)} className="rounded-md p-1 hover:bg-white/10"><Share2 className="size-3.5" /></button>
                                    <button type="button" aria-label={`Borrar «${c.nombre}»`} title="Borrar"
                                        onClick={() => { const r = borrarCursorPropio(c.id); if (r.ok && activa) onElegir("starseed-ojo"); }} className="rounded-md p-1 hover:bg-white/10"><Trash2 className="size-3.5" /></button>
                                </div>
                            </div>
                        );
                    })}
                </div>
            )}

            {pendiente && (
                <PuntaEditor cursor={pendiente} avisos={avisos} onCambiar={setPendiente} onGuardar={guardarPendiente} onCancelar={() => { setPendiente(null); setAvisos([]); }} />
            )}

            <div className="flex flex-wrap gap-2">
                <input ref={entrada} type="file" accept={ACEPTA} className="hidden" onChange={(e) => void alSubir(e)} aria-label="Archivo de cursor" />
                <button type="button" className={boton} onClick={() => entrada.current?.click()}><Upload className="size-3.5" /> Subir archivo de cursor</button>
                <button type="button" className={boton} onClick={() => void cargarCatalogo()}><Library className="size-3.5" /> Instalar de la Biblioteca o la Librería</button>
                <button type="button" className={boton} onClick={() => void abrirEnProtomolecula()}><Atom className="size-3.5" /> Ajustar en la Protomolécula</button>
            </div>
            <p className="text-[10px] text-muted-foreground">Sirven .cur y .ani de Windows, .ico, .svg, .png, .gif, .webp y los paquetes {EXTENSION_PAQUETE} que exporta StarSeed.</p>

            <div className="space-y-1.5">
                <label className="text-[12px] font-bold" htmlFor="cursor-astraura">Diseñar con Astraura</label>
                <div className="flex flex-wrap gap-2">
                    <input id="cursor-astraura" value={descripcion} onChange={(e) => setDescripcion(e.target.value)} maxLength={400}
                        placeholder="p. ej. una flecha de cristal con una semilla de luz en la punta"
                        className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-[12px]" />
                    <button type="button" className={boton} disabled={pidiendo} onClick={() => void disenar()}>
                        {pidiendo ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} {pidiendo ? "Dibujando…" : "Diseñar"}
                    </button>
                    {pidiendo && <button type="button" className={boton} onClick={() => cancelar.current?.abort()}><X className="size-3.5" /> Cancelar</button>}
                </div>
                {estadoIA && <p className="text-[10px] text-muted-foreground" role="status">{estadoIA}</p>}
                <p className="text-[10px] text-muted-foreground">Usa solo modelos gratuitos o locales, como mucho 6 por hora. Lo que dibuja pasa por el filtro de seguridad.</p>
            </div>

            <div className="flex flex-wrap gap-2 border-t border-white/10 pt-2">
                <span className="w-full text-[11px] text-muted-foreground">Tus ajustes del Cursor StarSeed (tamaño, aura, mirada…) como preajuste:</span>
                <button type="button" className={boton} onClick={() => { const p = presetActual(); descargar(paqueteATexto(p), tituloDe(p.nombre), MIME_PAQUETE); }}><Download className="size-3.5" /> Exportar</button>
                <button type="button" className={boton} onClick={() => void guardarYCompartir(presetActual(), false)}><Library className="size-3.5" /> Guardar en la Biblioteca</button>
                <button type="button" className={boton} onClick={() => void guardarYCompartir(presetActual(), true)}><Share2 className="size-3.5" /> Compartir</button>
            </div>

            {catalogo && (
                <div className="space-y-2 border-t border-white/10 pt-2" aria-label="Cursores para instalar">
                    <div className="flex items-center justify-between">
                        <span className="text-[12px] font-bold">Para instalar</span>
                        <button type="button" aria-label="Cerrar" onClick={() => setCatalogo(null)} className="rounded-md p-1 hover:bg-white/10"><X className="size-3.5" /></button>
                    </div>
                    {catalogo.cargando ? (
                        <p className="flex items-center gap-2 text-[11px] text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Buscando cursores…</p>
                    ) : catalogo.elementos.length === 0 ? (
                        <p className="text-[11px] text-muted-foreground">Aún no hay cursores en tu Biblioteca ni en «Cursores y clics» de la Librería. Comparte el tuyo para estrenarla.</p>
                    ) : (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                            {catalogo.elementos.map((e) => (
                                <button key={`${e.origen}-${e.id}`} type="button" onClick={() => instalar(e)}
                                    className="flex items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] p-2 text-left hover:bg-white/[0.08]">
                                    <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-black/30">
                                        {e.lectura.tipo === "cursor"
                                            ? <img src={uriDePropio(e.lectura.cursor)} alt="" className="max-h-6 max-w-6" />
                                            : <span className="size-4 rounded-full" style={{ background: e.lectura.preset.ajustes.aura ?? "#00f0ff" }} />}
                                    </span>
                                    <span className="min-w-0">
                                        <span className="block truncate text-[11px] font-bold">{e.nombre}</span>
                                        <span className="block text-[10px] text-muted-foreground">{e.origen === "biblioteca" ? "Tu Biblioteca" : "Librería"} · {e.lectura.tipo === "preset" ? "preajuste" : "cursor"}</span>
                                    </span>
                                </button>
                            ))}
                        </div>
                    )}
                    {!refPropia && <AvisoSesion compacto texto="Inicia sesión para ver tu Biblioteca." />}
                    {catalogo.nota && <p className="text-[10px] text-amber-200/80">{catalogo.nota}</p>}
                </div>
            )}

            {publicar && refPropia && (
                <PublishDialog mode="item" item={publicar} open onOpenChange={(v) => { if (!v) setPublicar(null); }}
                    entityRef={refPropia} doc={readLibrarySnapshot(refPropia)} defaultCategory="cursores" />
            )}
        </section>
    );
}

/** Antes de guardar: nombre y punta (se toca el píxel que hace clic en la imagen ampliada). */
function PuntaEditor({ cursor, avisos, onCambiar, onGuardar, onCancelar }: {
    cursor: CursorPropio; avisos: string[]; onCambiar: (c: CursorPropio) => void; onGuardar: () => void; onCancelar: () => void;
}): React.ReactElement {
    const zoom = Math.max(2, Math.floor(160 / Math.max(cursor.ancho, cursor.alto)));
    const alTocar = (e: React.MouseEvent<HTMLDivElement>) => {
        const r = e.currentTarget.getBoundingClientRect();
        const hx = Math.max(0, Math.min(cursor.ancho - 1, Math.floor((e.clientX - r.left) / zoom)));
        const hy = Math.max(0, Math.min(cursor.alto - 1, Math.floor((e.clientY - r.top) / zoom)));
        onCambiar({ ...cursor, hx, hy });
    };
    return (
        <div className="space-y-2 rounded-xl border border-sky-400/30 bg-sky-400/[0.06] p-3" aria-label="Cursor nuevo">
            <div className="flex flex-wrap items-start gap-3">
                <div role="button" tabIndex={0} aria-label={`Punta en ${cursor.hx}, ${cursor.hy}. Toca para moverla`}
                    onClick={alTocar} onKeyDown={(e) => {
                        const d: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
                        const m = d[e.key];
                        if (!m) return;
                        e.preventDefault();
                        onCambiar({ ...cursor, hx: Math.max(0, Math.min(cursor.ancho - 1, cursor.hx + m[0])), hy: Math.max(0, Math.min(cursor.alto - 1, cursor.hy + m[1])) });
                    }}
                    className="relative shrink-0 rounded-lg bg-[repeating-conic-gradient(#ffffff14_0_25%,transparent_0_50%)] bg-[length:12px_12px]"
                    style={{ width: cursor.ancho * zoom, height: cursor.alto * zoom, cursor: "crosshair" }}>
                    <img src={uriDePropio(cursor)} alt="" draggable={false} className="pointer-events-none size-full" style={{ imageRendering: "pixelated" }} />
                    <span className="pointer-events-none absolute rounded-full border-2 border-rose-400 bg-rose-400/40"
                        style={{ left: cursor.hx * zoom + zoom / 2 - 6, top: cursor.hy * zoom + zoom / 2 - 6, width: 12, height: 12 }} />
                </div>
                <div className="min-w-0 flex-1 space-y-2">
                    <label className="block text-[11px]">Nombre
                        <input value={cursor.nombre} maxLength={60} onChange={(e) => onCambiar({ ...cursor, nombre: e.target.value })}
                            className="mt-1 w-full rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-[12px]" />
                    </label>
                    <p className="text-[11px] text-muted-foreground">Toca en la imagen el punto que hace clic (la punta), o muévelo con las flechas del teclado. Ahora: {cursor.hx}, {cursor.hy}.</p>
                    {avisos.map((a) => <p key={a} className="text-[10px] text-amber-200/80">{a}</p>)}
                    <div className="flex gap-2">
                        <button type="button" className={boton} onClick={onGuardar} disabled={!cursor.nombre.trim()}>Guardar y usar</button>
                        <button type="button" className={boton} onClick={onCancelar}>Descartar</button>
                    </div>
                </div>
            </div>
        </div>
    );
}
