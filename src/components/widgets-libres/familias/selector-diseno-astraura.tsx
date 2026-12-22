"use client";
/**
 * Opciones del widget de Astraura (ASW1116A, rehecho en WAS1222A): un botón de icono en la esquina
 * y un panel flotante que se abre FUERA del widget y siempre cabe en la pantalla. Diseño, forma y
 * colores de la Protomolécula y atajos propios. Cada elección se aplica al momento, con el panel
 * abierto, para verla en el widget. Teclado: flechas dentro de cada grupo, Escape cierra.
 */
import * as React from "react";
import { DISENOS, type Diseno, type EleccionDiseno } from "@/lib/widgets/astraura/disenos";
import { ATAJOS_DEFECTO, FORMAS_ASTRAURA, MAX_ATAJOS, MAX_LETRAS_ATAJO, PALETAS_ASTRAURA } from "@/lib/widgets/astraura/apariencia";
import { PALETAS } from "@/lib/protomolecula/orbe4d/coreografia";
import { ProtomoleculaLigera } from "@/components/protomolecula/protomolecula-ligera";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { Check, SlidersHorizontal, X } from "lucide-react";
import type { AparienciaAstraura } from "./use-diseno-astraura";

export interface SelectorDisenoAstrauraProps {
    valor: EleccionDiseno;
    onCambiar: (e: EleccionDiseno) => void;
    /** El widget es tan pequeño que se ve Mínimo aunque se haya elegido otro. */
    degradado: boolean;
    /** Lo que se ve ahora mismo (para decir qué eligió «Automático»). */
    actual?: Diseno;
    apariencia?: AparienciaAstraura;
    tactil?: boolean;
}

const ANCHO_PANEL = 340;

/** Al lado del widget si hay sitio, para ver el cambio mientras se elige; si no, debajo del botón. */
function lugarDelPanel(boton: HTMLElement | null): { side: "right" | "left" | "bottom"; sideOffset: number } {
    const widget = boton?.closest("[data-widget-astraura]")?.getBoundingClientRect();
    if (!boton || !widget) return { side: "bottom", sideOffset: 6 };
    const hueco = 12, necesita = ANCHO_PANEL + hueco * 2, b = boton.getBoundingClientRect();
    if (window.innerWidth - widget.right >= necesita) return { side: "right", sideOffset: widget.right - b.right + hueco };
    if (widget.left >= necesita) return { side: "left", sideOffset: b.left - widget.left + hueco };
    return { side: "bottom", sideOffset: 6 };
}

/** Miniatura del reparto de cada diseño. */
function Miniatura({ id }: { id: EleccionDiseno }) {
    const barra = (x: number, y: number, w: number, h = 3, o = 0.55) => <rect x={x} y={y} width={w} height={h} rx={h / 2} fill="currentColor" opacity={o} />;
    const orbe = (cx: number, cy: number, r: number) => <><circle cx={cx} cy={cy} r={r} fill="currentColor" opacity={0.18} /><path d={`M${cx} ${cy - r}L${cx + r * 0.87} ${cy + r / 2}H${cx - r * 0.87}Z M${cx} ${cy + r}L${cx + r * 0.87} ${cy - r / 2}H${cx - r * 0.87}Z`} fill="none" stroke="currentColor" strokeWidth={1} /></>;
    return (
        <svg aria-hidden viewBox="0 0 48 32" className="h-8 w-12 shrink-0">
            {id === "minimo" && <>{orbe(24, 12, 9)}{barra(12, 26, 24, 4)}</>}
            {id === "conversacion" && <>{orbe(10, 16, 7)}{barra(22, 5, 14)}{barra(22, 11, 22)}{barra(22, 17, 18)}{barra(22, 25, 24, 4, 0.8)}</>}
            {id === "acciones" && <>{orbe(11, 16, 8)}{barra(24, 3, 22, 5)}{barra(24, 10, 22, 5)}{barra(24, 17, 22, 5)}{barra(24, 26, 22, 4, 0.8)}</>}
            {id === "voz" && <>{orbe(24, 10, 9)}{barra(6, 23, 36, 8, 0.8)}</>}
            {id === "auto" && <>{orbe(12, 16, 8)}{orbe(36, 9, 5)}{barra(26, 20, 20)}{barra(26, 26, 14)}</>}
        </svg>
    );
}

/** Grupo de radios con foco itinerante: una sola parada de tabulador y flechas para moverse. */
function Grupo<T extends string>({ nombre, valor, opciones, onElegir, className, clase, pintar }: {
    nombre: string; valor: T; opciones: readonly { id: T; nombre: string; ayuda?: string }[]; onElegir: (v: T) => void;
    className?: string; clase: (elegida: boolean, id: T) => string; pintar: (o: { id: T; nombre: string; ayuda?: string }, elegida: boolean) => React.ReactNode;
}) {
    const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
    const mover = (e: React.KeyboardEvent, i: number) => {
        const paso = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
        if (!paso) return;
        e.preventDefault();
        const n = (i + paso + opciones.length) % opciones.length;
        refs.current[n]?.focus();
        onElegir(opciones[n]!.id);
    };
    return (
        <div role="radiogroup" aria-label={nombre} className={className}>
            {opciones.map((o, i) => {
                const elegida = o.id === valor;
                return (
                    <button key={o.id} ref={(el) => { refs.current[i] = el; }} type="button" role="radio" aria-checked={elegida} aria-label={o.nombre}
                        title={o.ayuda ?? o.nombre} tabIndex={elegida ? 0 : -1} onClick={() => onElegir(o.id)} onKeyDown={(e) => mover(e, i)}
                        className={cn("cursor-pointer outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring", clase(elegida, o.id))}>
                        {pintar(o, elegida)}
                    </button>
                );
            })}
        </div>
    );
}

const Titulo = ({ children }: { children: React.ReactNode }) => <h3 className="text-[13px] font-semibold text-foreground">{children}</h3>;

function EditorAtajos({ atajos, onCambiar }: { atajos: string[]; onCambiar: (a: string[]) => void }) {
    const [borrador, setBorrador] = React.useState<string[]>(() => Array.from({ length: MAX_ATAJOS }, (_, i) => atajos[i] ?? ""));
    const pendiente = React.useRef(false);
    const ultimo = React.useRef({ borrador, onCambiar });
    React.useEffect(() => { ultimo.current = { borrador, onCambiar }; });
    const guardar = React.useCallback(() => {
        if (!pendiente.current) return;
        pendiente.current = false;
        ultimo.current.onCambiar(ultimo.current.borrador);
    }, []);
    // Cerrar el panel (Escape, tocar fuera) con un atajo a medio escribir también lo guarda.
    React.useEffect(() => guardar, [guardar]);
    return (
        <section className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
                <Titulo>Tus atajos</Titulo>
                <button type="button" className="min-h-8 cursor-pointer text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    onClick={() => { pendiente.current = false; setBorrador([...ATAJOS_DEFECTO]); onCambiar([...ATAJOS_DEFECTO]); }}>
                    Volver a los de fábrica
                </button>
            </div>
            {borrador.map((t, i) => (
                <input key={i} value={t} maxLength={MAX_LETRAS_ATAJO} aria-label={`Atajo ${i + 1}`} placeholder="Escribe algo que le pidas a menudo"
                    onChange={(e) => { const v = e.target.value; pendiente.current = true; setBorrador((b) => b.map((x, j) => (j === i ? v : x))); }}
                    onBlur={guardar} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); guardar(); } }}
                    className="h-9 w-full rounded-lg border border-border bg-background/40 px-2.5 text-[13px] text-foreground outline-none placeholder:text-muted-foreground/70 focus-visible:ring-2 focus-visible:ring-ring" />
            ))}
        </section>
    );
}

export function SelectorDisenoAstraura({ valor, onCambiar, degradado, actual, apariencia, tactil }: SelectorDisenoAstrauraProps) {
    const [abierto, setAbierto] = React.useState(false);
    // El panel cuelga del widget en React: sin esto, arrastrar o mover el puntero sobre él movería el widget.
    const aislar = (e: React.SyntheticEvent) => e.stopPropagation();
    const opciones: { id: EleccionDiseno; nombre: string; ayuda: string }[] = [
        { id: "auto", nombre: "Automático", ayuda: actual ? `Elige según el tamaño y la charla. Ahora: ${DISENOS[actual].nombre}` : "Elige según el tamaño y la charla" },
        ...(Object.keys(DISENOS) as Diseno[]).map((id) => ({ id, nombre: DISENOS[id].nombre, ayuda: DISENOS[id].sirvePara })),
    ];
    const boton = React.useRef<HTMLButtonElement>(null);
    const [lugar, setLugar] = React.useState<{ side: "right" | "left" | "bottom"; sideOffset: number }>({ side: "bottom", sideOffset: 6 });
    const alCambiar = (abre: boolean) => { if (abre) setLugar(lugarDelPanel(boton.current)); setAbierto(abre); };
    return (
        <Popover open={abierto} onOpenChange={alCambiar}>
            <PopoverTrigger asChild>
                <button ref={boton} type="button" aria-label="Diseño y opciones del widget de Astraura" title="Diseño y opciones"
                    className={cn("ss-no-arrastre ss-redondo grid cursor-pointer place-items-center rounded-full text-foreground/70 outline-none transition-colors duration-200 hover:bg-foreground/10 hover:text-foreground focus-visible:ring-2 focus-visible:ring-violet-300 data-[state=open]:bg-foreground/10", tactil ? "size-11" : "size-7")}>
                    <SlidersHorizontal aria-hidden className={tactil ? "size-5" : "size-4"} />
                </button>
            </PopoverTrigger>
            <PopoverContent align={lugar.side === "bottom" ? "end" : "start"} side={lugar.side} sideOffset={lugar.sideOffset} collisionPadding={12} aria-label="Diseño y opciones del widget de Astraura"
                className="ss-no-arrastre z-[120] rounded-2xl p-0" style={{ width: ANCHO_PANEL }}>
                <div className="flex flex-col gap-4 p-4" onPointerMove={aislar} onPointerDown={aislar} onMouseDown={aislar} onTouchStart={aislar} onClick={aislar}>
                    <section className="flex flex-col gap-2">
                        <div className="flex items-center justify-between">
                            <Titulo>Diseño</Titulo>
                            <button type="button" aria-label="Cerrar" onClick={() => setAbierto(false)}
                                className="-mr-2 -mt-2 grid size-9 cursor-pointer place-items-center rounded-full text-muted-foreground transition-colors duration-200 hover:bg-foreground/10 hover:text-foreground">
                                <X aria-hidden className="size-4" />
                            </button>
                        </div>
                        <Grupo nombre="Diseño" valor={valor} opciones={opciones} onElegir={onCambiar} className="flex flex-col gap-1"
                            clase={(si) => cn("flex min-h-12 w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left", si ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:bg-foreground/5")}
                            pintar={(o, si) => (
                                <>
                                    <Miniatura id={o.id} />
                                    <span className="min-w-0 flex-1">
                                        <span className="block text-[13.5px] font-semibold text-foreground">{o.nombre}</span>
                                        <span className="block text-[12px] leading-snug text-muted-foreground">{o.ayuda}</span>
                                    </span>
                                    <Check aria-hidden className={cn("size-4 shrink-0", !si && "invisible")} />
                                </>
                            )} />
                        {degradado && (
                            <p role="status" className="text-[12px] leading-snug text-muted-foreground">
                                Este tamaño es pequeño: solo cabe la Protomolécula. Agranda el widget para ver el diseño elegido.
                            </p>
                        )}
                    </section>

                    {apariencia && (
                        <>
                            <section className="flex flex-col gap-2">
                                <Titulo>Forma de la Protomolécula</Titulo>
                                <Grupo nombre="Forma de la Protomolécula" valor={apariencia.forma} opciones={FORMAS_ASTRAURA.map((f) => ({ id: f.id, nombre: f.nombre, ayuda: f.sentido }))}
                                    onElegir={apariencia.elegirForma} className="grid grid-cols-4 gap-1"
                                    clase={(si) => cn("flex min-w-0 flex-col items-center gap-1 rounded-xl px-0.5 py-1.5", si ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:bg-foreground/5")}
                                    pintar={(o) => (
                                        <>
                                            <ProtomoleculaLigera estado="calma" tam={44} animada={o.id === "auto"} forma={o.id === "auto" ? "merkaba" : o.id} paleta={apariencia.paleta} />
                                            <span className="line-clamp-2 text-center text-[11px] leading-tight">{o.nombre}</span>
                                        </>
                                    )} />
                            </section>
                            <section className="flex flex-col gap-2">
                                <Titulo>Colores</Titulo>
                                <Grupo nombre="Colores" valor={apariencia.paleta} opciones={PALETAS_ASTRAURA} onElegir={apariencia.elegirPaleta} className="grid grid-cols-2 gap-1"
                                    clase={(si) => cn("flex min-h-10 min-w-0 items-center gap-2 rounded-xl px-2", si ? "bg-foreground/10 text-foreground" : "text-muted-foreground hover:bg-foreground/5")}
                                    pintar={(o) => (
                                        <>
                                            <span aria-hidden className="size-5 shrink-0 rounded-full" style={{ background: `conic-gradient(${[...PALETAS[o.id].colores, PALETAS[o.id].colores[0]].join(",")})` }} />
                                            <span className="truncate text-[12px]">{o.nombre}</span>
                                        </>
                                    )} />
                            </section>
                            <EditorAtajos atajos={apariencia.atajos} onCambiar={apariencia.cambiarAtajos} />
                        </>
                    )}
                </div>
            </PopoverContent>
        </Popover>
    );
}
