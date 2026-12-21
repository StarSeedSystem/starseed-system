'use client';

// ════════════════════════════════════════════════════════════════
// StarSeed OS — Configurador del cursor y del clic (CUR1221B)
// ----------------------------------------------------------------
// Vive en Cuenta › Personalización (#cursor), en el Estudio de Diseño y se
// abre desde el editor universal y la función «Cursor y clic» del dock.
// «Tus cursores» (CUR1221C): archivos, Biblioteca, Astraura y Protomolécula.
// Arriba se elige DÓNDE se aplica: todas tus neuronas (la cuenta), esta
// neurona o cualquier otra de tu malla. Una neurona solo guarda lo que
// cambia; «Igual que la cuenta» lo devuelve a heredar.
// ════════════════════════════════════════════════════════════════

import React, { useEffect, useMemo, useState } from "react";
import { Eye, Globe, Laptop, MousePointer2, MousePointerClick, RotateCcw, Sparkles, Wand2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
    ACCIONES_CLIC_CENTRAL,
    AURAS_SUGERIDAS,
    TAMANO_MAX,
    TAMANO_MIN,
    colorValido,
    editarAjustesCursor,
    guardarAjustesCursor,
    leerAjustesCursor,
    olvidarNeurona,
    resolverAjustesCursor,
    type AccionClicCentral,
    type AjustesCursor,
    type AmbitoCursor,
    type CapaCursor,
} from "@/lib/desktop/cursor-ajustes";
import { useAlmacenAjustesCursor } from "@/lib/desktop/cursor-ajustes-gancho";
import { svgCursorStarseed, type EstadoCursor } from "@/lib/desktop/cursor-starseed";
import { CSS_CURSOR_STARSEED } from "@/lib/desktop/cursor-starseed-css";
import { CURSOR_LISTINGS, GESTURE_ANIMATION_LISTINGS } from "./desktop-listings";
import { CursorPropiosPanel } from "./cursor-propios-panel";
import { CursorSistemaPanel } from "./cursor-sistema-panel";
import { CursorOrillasPanel } from "./cursor-orillas-panel";
import {
    CursorSettingsPanel,
    cursorFxEfectivo,
    cursorPreviewUri,
    setCursorFxConfig,
    useCursorFxConfig,
    useIdEsteAparato,
    type ClickFxOption,
    type CursorOption,
} from "./cursor-fx";

/** Una neurona que se puede configurar desde aquí. */
export interface NeuronaElegible {
    id: string;
    nombre: string;
    esta: boolean;
}

/** Los estados que se ven en la vista previa, con su nombre. */
export const ESTADOS_VISTA: readonly { estado: EstadoCursor; nombre: string }[] = [
    { estado: "reposo", nombre: "Reposo" },
    { estado: "enlace", nombre: "Enlace" },
    { estado: "cargando", nombre: "Cargando" },
    { estado: "astraura", nombre: "Astraura" },
    { estado: "prohibido", nombre: "No se puede" },
    { estado: "precision", nombre: "Precisión" },
    { estado: "mover", nombre: "Mover" },
    { estado: "remoto", nombre: "Remoto" },
];

/** El SVG de un estado para la vista previa, con el aura elegida. Pura. */
export function svgVistaPrevia(estado: EstadoCursor, aura: string, ocioso: boolean): string {
    const color = colorValido(aura) ?? "#00f0ff";
    return svgCursorStarseed({ alto: 46, clases: `ssc e-${estado}${ocioso ? "" : " sin-ocio"}` }).replace(/#00F0FF/gi, color);
}

const tarjeta = "rounded-2xl border border-white/10 bg-white/[0.04] p-3";
const titulo = "flex items-center gap-2 text-[11px] font-black uppercase tracking-[0.18em] text-muted-foreground";

export function CursorConfigurador({ className }: { className?: string }): React.ReactElement {
    const almacen = useAlmacenAjustesCursor();
    const cuentaFx = useCursorFxConfig();
    const idAparato = useIdEsteAparato();
    const [neuronas, setNeuronas] = useState<NeuronaElegible[]>([]);
    const [ambitoId, setAmbitoId] = useState<string>("cuenta");

    // Las neuronas de tu malla (sin bloquear: si no hay red, queda «esta neurona»).
    useEffect(() => {
        let vivo = true;
        import("@/lib/neurons/neurons")
            .then(async (m) => {
                const nombre = (() => { try { return m.nombreEsteAparato(); } catch { return "Esta neurona"; } })();
                const lista = await m.listNeurons().catch(() => []);
                if (!vivo) return;
                const propias: NeuronaElegible[] = lista.map((n) => ({ id: n.id, nombre: n.name, esta: Boolean(n.isThisDevice) }));
                const id = idEsteAparatoSeguro(m.thisDeviceId);
                if (id && !propias.some((n) => n.id === id)) propias.unshift({ id, nombre, esta: true });
                setNeuronas(propias.sort((a, b) => Number(b.esta) - Number(a.esta)));
            })
            .catch(() => { /* sin módulo de neuronas: solo la cuenta */ });
        return () => { vivo = false; };
    }, []);

    const ambito: AmbitoCursor = ambitoId === "cuenta" ? "cuenta" : { neurona: ambitoId };
    const capaPropia: CapaCursor = ambito === "cuenta" ? almacen.cuenta : almacen.neuronas[ambito.neurona] ?? {};
    const resuelto = resolverAjustesCursor(almacen, ambito === "cuenta" ? null : ambito.neurona);
    const aj: AjustesCursor = resuelto.ajustes;
    const fx = ambito === "cuenta" ? cuentaFx : cursorFxEfectivo(cuentaFx, resuelto);
    const enNeurona = ambito !== "cuenta";
    const hereda = (k: keyof CapaCursor) => enNeurona && !(k in capaPropia);
    const marca = (k: keyof CapaCursor): Marca => (!enNeurona ? "nada" : k in capaPropia ? "propio" : "hereda");

    const cambiar = (cambio: CapaCursor) => editarAjustesCursor(ambito, cambio);
    const elegirCursor = (id: CursorOption | undefined) => {
        if (enNeurona) cambiar({ cursor: id });
        else if (id) setCursorFxConfig({ cursor: id });
    };
    const elegirClic = (id: ClickFxOption | undefined) => {
        if (enNeurona) cambiar({ click: id });
        else if (id) setCursorFxConfig({ click: id });
    };
    const restablecer = () => {
        if (enNeurona) guardarAjustesCursor(olvidarNeurona(leerAjustesCursor(), ambito.neurona));
        else {
            guardarAjustesCursor({ ...leerAjustesCursor(), cuenta: {} });
            setCursorFxConfig({ cursor: "starseed-ojo", click: "parpadeo" });
        }
    };

    const neuronaActual = neuronas.find((n) => n.id === ambitoId);
    const vistas = useMemo(
        () => ESTADOS_VISTA.map((e) => ({ ...e, svg: svgVistaPrevia(e.estado, aj.aura, aj.parpadeoOcioso) })),
        [aj.aura, aj.parpadeoOcioso],
    );

    return (
        <div className={cn("space-y-4", className)} data-cursor-configurador>
            <style>{CSS_CURSOR_STARSEED}</style>

            {/* ── Dónde se aplica ── */}
            <section className="space-y-2" aria-label="Dónde se aplica">
                <h4 className={titulo}><Globe className="size-3.5" /> Dónde se aplica</h4>
                <div className="flex flex-wrap gap-1.5" role="radiogroup">
                    <BotonAmbito activo={ambitoId === "cuenta"} onClick={() => setAmbitoId("cuenta")} icono={<Globe className="size-3.5" />}>
                        Todas mis neuronas
                    </BotonAmbito>
                    {neuronas.map((n) => (
                        <BotonAmbito key={n.id} activo={ambitoId === n.id} onClick={() => setAmbitoId(n.id)} icono={<Laptop className="size-3.5" />}>
                            {n.esta ? `Esta neurona · ${n.nombre}` : n.nombre}
                            {almacen.neuronas[n.id] && <span className="ml-1 size-1.5 rounded-full bg-sky-400" aria-label="con ajustes propios" />}
                        </BotonAmbito>
                    ))}
                </div>
                <p className="text-[11px] text-muted-foreground">
                    {enNeurona
                        ? `Solo cambia ${neuronaActual?.esta || ambitoId === idAparato ? "esta neurona" : `«${neuronaActual?.nombre ?? "esa neurona"}»`}. Lo marcado «de la cuenta» sigue a todas tus neuronas.`
                        : "Lo que elijas aquí se aplica en todas tus neuronas, salvo en las que tengan su propio ajuste."}
                </p>
            </section>

            {/* ── Vista previa ── */}
            <section className={cn(tarjeta, "space-y-2")} aria-label="Vista previa">
                <h4 className={titulo}><Eye className="size-3.5" /> Así se ve</h4>
                {fx.cursor === "starseed-ojo" ? (
                    <div className="grid grid-cols-4 gap-2 sm:grid-cols-8">
                        {vistas.map((v) => (
                            <figure key={v.estado} className="flex flex-col items-center gap-1 rounded-xl bg-black/30 px-1 py-2" data-cursor={v.estado}>
                                <span className="grid h-14 place-items-center" dangerouslySetInnerHTML={{ __html: v.svg }} />
                                <figcaption className="text-[10px] text-muted-foreground">{v.nombre}</figcaption>
                            </figure>
                        ))}
                    </div>
                ) : (
                    <p className="text-[11px] text-muted-foreground">Los ajustes de abajo dan vida al Cursor StarSeed; los demás cursores son imágenes fijas.</p>
                )}
                <p className="text-[11px] text-muted-foreground">Pasa el ratón por cada recuadro para probar el estado, y haz clic para ver el parpadeo.</p>
            </section>

            {/* ── Cursor ── */}
            <section className="space-y-2" aria-label="Cursor">
                <h4 className={titulo}><MousePointer2 className="size-3.5" /> Cursor</h4>
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    {enNeurona && (
                        <OpcionHeredar activa={hereda("cursor")} onClick={() => elegirCursor(undefined)} />
                    )}
                    {CURSOR_LISTINGS.slice(0, 7).map((c) => {
                        const uri = cursorPreviewUri(c.id as CursorOption);
                        const activa = enNeurona ? capaPropia.cursor === c.id : fx.cursor === c.id;
                        return (
                            <button key={c.id} type="button" title={c.descripcion} aria-pressed={activa}
                                onClick={() => elegirCursor(c.id as CursorOption)}
                                className={cn("flex flex-col items-center gap-1.5 rounded-2xl border p-2.5 transition-all", activa ? "border-sky-400/60 bg-sky-400/10" : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]")}>
                                <span className="grid size-9 place-items-center rounded-xl bg-black/30">
                                    {uri ? <img src={uri} alt="" className="size-6" draggable={false} /> : <MousePointer2 className="size-5" />}
                                </span>
                                <span className="text-center text-[11px] font-bold leading-tight">{c.nombre}</span>
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* ── Tus cursores: archivos, Biblioteca, Astraura y Protomolécula (CUR1221C) ── */}
            <CursorPropiosPanel ambito={ambito} actual={(enNeurona ? capaPropia.cursor : fx.cursor) as CursorOption | undefined}
                onElegir={(o) => elegirCursor(o)} onElegirClic={(c) => elegirClic(c as ClickFxOption)} />

            {/* ── El cursor StarSeed fuera de StarSeed: Windows, macOS, Linux (CUR1221D) ── */}
            <CursorSistemaPanel />

            {/* ── Pasar el cursor a otra neurona por la orilla (CUR1221E) ── */}
            <CursorOrillasPanel aparato={enNeurona ? ambito.neurona : idAparato} />

            {/* ── Clic ── */}
            <section className="space-y-2" aria-label="Animación de clic">
                <h4 className={titulo}><MousePointerClick className="size-3.5" /> Animación de clic</h4>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {enNeurona && <OpcionHeredar activa={hereda("click")} onClick={() => elegirClic(undefined)} />}
                    {GESTURE_ANIMATION_LISTINGS.map((g) => {
                        const activa = enNeurona ? capaPropia.click === g.id : fx.click === g.id;
                        return (
                            <button key={g.id} type="button" title={g.descripcion} aria-pressed={activa}
                                onClick={() => elegirClic(g.id as ClickFxOption)}
                                className={cn("flex items-center gap-2 rounded-2xl border p-2.5 text-left transition-all", activa ? "border-emerald-400/50 bg-emerald-400/10" : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]")}>
                                <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-black/30">{g.preview}</span>
                                <span className="truncate text-[11px] font-bold">{g.nombre}</span>
                            </button>
                        );
                    })}
                </div>
            </section>

            {/* ── Ajustes del Cursor StarSeed ── */}
            <section className={cn(tarjeta, "space-y-3")} aria-label="Ajustes del Cursor StarSeed">
                <h4 className={titulo}><Sparkles className="size-3.5" /> Cursor StarSeed</h4>
                <Fila etiqueta="Tamaño" marca={marca("tamano")} onHeredar={() => cambiar({ tamano: undefined })}>
                    <input type="range" min={TAMANO_MIN} max={TAMANO_MAX} step={2} value={aj.tamano}
                        aria-label="Tamaño del cursor" className="w-40 accent-sky-400"
                        onChange={(e) => cambiar({ tamano: Number(e.target.value) })} />
                    <span className="w-10 text-right text-[11px] tabular-nums">{aj.tamano} px</span>
                </Fila>
                <Fila etiqueta="Color del aura" marca={marca("aura")} onHeredar={() => cambiar({ aura: undefined })}>
                    <div className="flex items-center gap-1.5">
                        {AURAS_SUGERIDAS.map((c) => (
                            <button key={c} type="button" aria-label={`Aura ${c}`} aria-pressed={aj.aura === c}
                                onClick={() => cambiar({ aura: c })}
                                className={cn("size-5 rounded-full border", aj.aura === c ? "border-white ring-2 ring-white/40" : "border-white/20")}
                                style={{ background: c }} />
                        ))}
                        <input type="color" aria-label="Otro color" value={aj.aura}
                            onChange={(e) => cambiar({ aura: e.target.value })}
                            className="size-6 cursor-pointer rounded border-0 bg-transparent p-0" />
                    </div>
                </Fila>
                <Interruptor etiqueta="El ojo mira hacia donde vas" valor={aj.mirada} marca={marca("mirada")}
                    onCambiar={(v) => cambiar({ mirada: v })} onHeredar={() => cambiar({ mirada: undefined })} />
                <Interruptor etiqueta="Cambia con lo que hay debajo (enlace, carga, no se puede…)" valor={aj.estados} marca={marca("estados")}
                    onCambiar={(v) => cambiar({ estados: v })} onHeredar={() => cambiar({ estados: undefined })} />
                <Interruptor etiqueta="Parpadea de vez en cuando en reposo" valor={aj.parpadeoOcioso} marca={marca("parpadeoOcioso")}
                    onCambiar={(v) => cambiar({ parpadeoOcioso: v })} onHeredar={() => cambiar({ parpadeoOcioso: undefined })} />
                <Interruptor etiqueta="Agitar el ratón lo agranda para encontrarlo" valor={aj.agitar} marca={marca("agitar")}
                    onCambiar={(v) => cambiar({ agitar: v })} onHeredar={() => cambiar({ agitar: undefined })} />
            </section>

            {/* ── Acciones ── */}
            <section className={cn(tarjeta, "space-y-2")} aria-label="Acciones del cursor">
                <h4 className={titulo}><Wand2 className="size-3.5" /> Acciones</h4>
                <Fila etiqueta="Clic central (rueda)" marca={marca("clicCentral")} onHeredar={() => cambiar({ clicCentral: undefined })}>
                    <select value={aj.clicCentral} aria-label="Acción del clic central"
                        onChange={(e) => cambiar({ clicCentral: e.target.value as AccionClicCentral })}
                        className="rounded-lg border border-white/15 bg-black/40 px-2 py-1 text-[12px]">
                        {ACCIONES_CLIC_CENTRAL.map((a) => <option key={a.id} value={a.id}>{a.nombre}</option>)}
                    </select>
                </Fila>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-2">
                <button type="button" onClick={restablecer}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 px-3 py-1.5 text-[12px] hover:bg-white/[0.08]">
                    <RotateCcw className="size-3.5" />
                    {enNeurona ? "Que esta neurona siga a la cuenta" : "Volver a lo de fábrica"}
                </button>
            </div>

            <details className={tarjeta}>
                <summary className="cursor-pointer text-[12px] font-bold">Más cursores: el Mausbot de Astraura y tus diseños propios</summary>
                <CursorSettingsPanel className="mt-3" />
            </details>
        </div>
    );
}

function idEsteAparatoSeguro(f: () => string): string | null {
    try { return f() || null; } catch { return null; }
}

function BotonAmbito({ activo, onClick, icono, children }: { activo: boolean; onClick: () => void; icono: React.ReactNode; children: React.ReactNode }) {
    return (
        <button type="button" role="radio" aria-checked={activo} onClick={onClick}
            className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[12px] transition-all", activo ? "border-sky-400/60 bg-sky-400/15 text-sky-100" : "border-white/10 bg-white/[0.04] hover:bg-white/[0.08]")}>
            {icono}{children}
        </button>
    );
}

function OpcionHeredar({ activa, onClick }: { activa: boolean; onClick: () => void }) {
    return (
        <button type="button" aria-pressed={activa} onClick={onClick}
            className={cn("flex flex-col items-center justify-center gap-1 rounded-2xl border border-dashed p-2.5 text-center text-[11px] font-bold", activa ? "border-sky-400/60 bg-sky-400/10" : "border-white/15 hover:bg-white/[0.06]")}>
            <Globe className="size-4" /> Igual que la cuenta
        </button>
    );
}

type Marca = "nada" | "hereda" | "propio";

function Fila({ etiqueta, marca, onHeredar, children }: { etiqueta: string; marca: Marca; onHeredar: () => void; children: React.ReactNode }) {
    return (
        <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[12px]">
                {etiqueta}
                <MarcaHerencia marca={marca} onHeredar={onHeredar} />
            </span>
            <span className="flex items-center gap-2">{children}</span>
        </div>
    );
}

function Interruptor({ etiqueta, valor, marca, onCambiar, onHeredar }: { etiqueta: string; valor: boolean; marca: Marca; onCambiar: (v: boolean) => void; onHeredar: () => void }) {
    return (
        <Fila etiqueta={etiqueta} marca={marca} onHeredar={onHeredar}>
            <button type="button" role="switch" aria-checked={valor} aria-label={etiqueta} onClick={() => onCambiar(!valor)}
                className={cn("relative h-5 w-9 rounded-full transition-colors", valor ? "bg-sky-500" : "bg-white/20")}>
                <span className={cn("absolute top-0.5 size-4 rounded-full bg-white transition-all", valor ? "left-[18px]" : "left-0.5")} />
            </button>
        </Fila>
    );
}

/** En una neurona: «de la cuenta» si hereda, o «propio» con un botón para volver a heredar. */
function MarcaHerencia({ marca, onHeredar }: { marca: Marca; onHeredar: () => void }) {
    if (marca === "hereda") return <span className="ml-2 rounded-full bg-white/10 px-1.5 py-0.5 text-[10px] text-muted-foreground">de la cuenta</span>;
    if (marca === "propio") {
        return (
            <button type="button" onClick={onHeredar} title="Volver a lo de la cuenta"
                className="ml-2 rounded-full bg-sky-400/15 px-1.5 py-0.5 text-[10px] text-sky-200 hover:bg-sky-400/25">
                solo aquí · deshacer
            </button>
        );
    }
    return null;
}
