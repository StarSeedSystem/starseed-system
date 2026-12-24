'use client';

// ════════════════════════════════════════════════════════════════
// Pulso económico — el valor de partida de la Semilla y lo que vale cada grano (Ola 0929, paquete B).
// ----------------------------------------------------------------
// La Semilla NO cotiza: el valor de partida es 100 Semillas = 1 USD de capacidad de servidor y no
// se cambian por dinero (Maggasukha, 23-12-2026; architecture/servidores-starseed-semillas-1223.md).
// Por eso se retiraron el precio en euros, la curva y la variación de la «Bolsa de la Semilla»
// simulada. Lo que queda es real: el catálogo de granos (`grain_types`, semillas por 100 g).
// Comparte la lectura con la Cartera (misma clave), sin sondeo ni tiempo real.
//
//   micro      → 100 semillas = 1 USD.
//   s          → el valor de partida.
//   m          → + los tres granos de más valor.
//   panorámico → valor de partida a la izquierda, granos a la derecha.
//   torre / l  → valor de partida, granos y la calculadora «¿Cuánto vale?» (l).
//   xl         → valor de partida y calculadora a la izquierda, granos a la derecha.
// Estados honestos: cargando, error con reintento y catálogo vacío.
// ════════════════════════════════════════════════════════════════

import { useId, useRef, useState, type ReactNode } from "react";
import { Coins, RefreshCw, Sprout } from "lucide-react";
import { WidgetShell, WidgetErrorState, WidgetSkeleton, useMarcoUnificado, type ElementSize } from "../kit";
import { cn } from "@/lib/utils";
import { SEMILLAS_POR_USD } from "@/lib/servidores-starseed/tarifas";
import { useDatoCompartido, type ResultadoDato } from "./gen2/_paquete-b/cache-compartida";
import { RUTA_SEMILLAS, cargarGranos, entero, type GranoTipo } from "./gen2/_paquete-b/datos-economia";
import { AccionB, MicroB, RaizB, RotuloB, estilosB, haloB, useLienzoB, useVisibleB, type LienzoB } from "./gen2/_paquete-b/piezas-b";
import { SemillaGlifo } from "./gen2/_paquete-b/piezas-economia";

const FAMILIA = { acento: "#10b981", acento2: "#7c5cff" };

export function EconomicOverviewWidget() {
    const marco = useMarcoUnificado();
    const granos = useDatoCompartido<GranoTipo[]>("granos.v1", cargarGranos);
    return (
        <WidgetShell
            title="Pulso económico"
            subtitle="Semillas y granos"
            icon={Coins}
            bare={marco?.base === "micro"}
            actions={
                <button type="button" onClick={granos.recargar} aria-label="Actualizar los granos"
                    className="grid size-7 cursor-pointer place-items-center rounded-full ss-redondo text-white/70 transition-colors hover:text-white">
                    <RefreshCw className={cn("size-3.5", granos.estado === "cargando" && "animate-spin motion-reduce:animate-none")} aria-hidden />
                </button>
            }
        >
            {(size) => <Cuerpo size={size} granos={granos} />}
        </WidgetShell>
    );
}

function Cuerpo({ size, granos }: { size: ElementSize; granos: ResultadoDato<GranoTipo[]> }) {
    const lienzo = useLienzoB(size, FAMILIA);
    const ref = useRef<HTMLDivElement>(null);
    const visible = useVisibleB(ref);
    const b = lienzo.base;
    let contenido: ReactNode;
    if (b === "micro") {
        contenido = (
            <MicroB cifra={`${entero(SEMILLAS_POR_USD)} = 1 USD`} rotulo="semillas"
                etiqueta={`${entero(SEMILLAS_POR_USD)} semillas equivalen de partida a 1 USD de servidor.`} />
        );
    } else if (b === "s") {
        contenido = <div className="flex h-full min-h-0 flex-col justify-center"><ValorFijo lienzo={lienzo} /></div>;
    } else if (granos.dato) {
        contenido = <Composicion granos={granos.dato} lienzo={lienzo} />;
    } else {
        contenido = granos.estado === "error"
            ? <WidgetErrorState message={granos.error ?? "No se pudo leer el catálogo de granos."} onRetry={granos.recargar} />
            : <WidgetSkeleton variant="block" />;
    }
    return <RaizB ref={ref} lienzo={lienzo} visible={visible}>{contenido}</RaizB>;
}

/** El valor de la Semilla: de partida, de uso y no convertible en dinero. */
function ValorFijo({ lienzo, detalle }: { lienzo: LienzoB; detalle?: boolean }) {
    const xl = lienzo.base === "xl";
    const estrecho = lienzo.base === "s" || lienzo.clase === "torre";
    return (
        <div className="flex items-center gap-3">
            <SemillaGlifo lado={xl ? 52 : estrecho ? 30 : 40} color={lienzo.acento} />
            <div className="min-w-0">
                {lienzo.base !== "s" && <RotuloB>Valor de partida</RotuloB>}
                <p className={cn("whitespace-nowrap font-light tabular-nums leading-tight text-white", xl ? "text-[22px]" : estrecho ? "text-[14px]" : "text-[18px]")}>{entero(SEMILLAS_POR_USD)} semillas = 1 USD</p>
                <p className="text-[11px] leading-snug text-white/60">de servidor{lienzo.base === "s" ? ", valor de partida" : ""}.{detalle && " No cotizan ni se cambian por dinero."}</p>
            </div>
        </div>
    );
}

function Composicion({ granos, lienzo }: { granos: GranoTipo[]; lienzo: LienzoB }) {
    const b = lienzo.base;
    const pie = <AccionB href={RUTA_SEMILLAS} icono={Sprout} color={lienzo.acento2} tactil={lienzo.tactil}>Qué son las Semillas</AccionB>;

    if (lienzo.clase === "panoramico") {
        return (
            <div className="grid h-full min-h-0 items-center gap-4" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.4fr)" }}>
                <ValorFijo lienzo={lienzo} />
                <Cambio granos={granos} max={2} />
            </div>
        );
    }
    if (b === "xl") {
        return (
            <div className="grid h-full min-h-0 gap-4" style={{ gridTemplateColumns: "minmax(0, 1.1fr) minmax(0, 1fr)" }}>
                <div className="flex min-h-0 flex-col gap-4">
                    <ValorFijo lienzo={lienzo} detalle />
                    <Calculadora granos={granos} lienzo={lienzo} />
                    <div className="mt-auto">{pie}</div>
                </div>
                <div className="flex min-h-0 flex-col gap-3 border-l border-white/[0.08] pl-4"><Cambio granos={granos} max={8} /></div>
            </div>
        );
    }
    const mediano = b === "m" && lienzo.clase !== "torre";
    return (
        <div className="flex h-full min-h-0 flex-col gap-3">
            <ValorFijo lienzo={lienzo} detalle={!mediano} />
            <Cambio granos={granos} max={lienzo.clase === "torre" ? 5 : 3} />
            {b === "l" && <Calculadora granos={granos} lienzo={lienzo} />}
            {!mediano && <div className="mt-auto">{pie}</div>}
        </div>
    );
}

/** Lo que vale cada grano: 100 g → semillas. */
function Cambio({ granos, max }: { granos: GranoTipo[]; max: number }) {
    if (granos.length === 0) return <p className="text-[11px] text-white/50">Sin granos en el catálogo todavía.</p>;
    const ordenados = [...granos].sort((a, b) => b.semillasPor100g - a.semillasPor100g);
    const tope = Math.max(...ordenados.map((g) => g.semillasPor100g), 1);
    return (
        <div className="flex min-h-0 flex-col gap-1">
            <RotuloB>100 g de cada grano</RotuloB>
            <ul className="flex flex-col gap-1" aria-label="Cambio de los granos">
                {ordenados.slice(0, max).map((g) => (
                    <li key={g.id} className="grid items-center gap-2 text-[12px]" style={{ gridTemplateColumns: "minmax(0, 1fr) auto" }}>
                        <span className="min-w-0">
                            <span className="flex items-center gap-1.5">
                                <span className="size-2 shrink-0 rounded-full" style={{ background: g.color }} aria-hidden />
                                <span className="text-white/85 line-clamp-1" title={g.nombre}>{g.nombre}</span>
                            </span>
                            <span className="mt-0.5 block h-[3px] overflow-hidden rounded-full bg-white/[0.07]" aria-hidden>
                                <span className={cn("block h-full rounded-full", estilosB.crecer)} style={{ width: `${(g.semillasPor100g / tope) * 100}%`, background: g.color }} />
                            </span>
                        </span>
                        <span className="text-right tabular-nums">
                            <b className="font-semibold text-white">{entero(g.semillasPor100g)}</b> <span className="text-white/55">sem.</span>
                        </span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

/** ¿Cuánto vale? — gramos de un grano en semillas, al instante (sin red). */
function Calculadora({ granos, lienzo }: { granos: GranoTipo[]; lienzo: LienzoB }) {
    const [gramos, setGramos] = useState("250");
    const [id, setId] = useState(granos[0]?.id ?? "");
    const campo = useId().replace(/:/g, "");
    const g = granos.find((x) => x.id === id) ?? granos[0];
    if (!g) return null;
    const n = Math.max(0, Number(gramos.replace(",", ".")) || 0);
    const semillas = (n / 100) * g.semillasPor100g;
    const alto = lienzo.tactil ? "min-h-11" : "min-h-8";
    return (
        <form className="flex flex-col gap-1.5" onSubmit={(e) => e.preventDefault()} aria-label="¿Cuánto vale?">
            <RotuloB>¿Cuánto vale?</RotuloB>
            <div className="flex flex-wrap items-center gap-1.5">
                <label className="sr-only" htmlFor={`${campo}-gramos`}>Gramos</label>
                <input id={`${campo}-gramos`} inputMode="decimal" value={gramos} onChange={(e) => setGramos(e.target.value)}
                    className={cn(estilosB.foco, alto, "w-20 rounded-full ss-redondo bg-white/[0.06] px-3 text-[12px] tabular-nums text-white outline-none")} />
                <span className="text-[12px] text-white/60">g de</span>
                <label className="sr-only" htmlFor={`${campo}-grano`}>Grano</label>
                <select id={`${campo}-grano`} value={g.id} onChange={(e) => setId(e.target.value)}
                    className={cn(estilosB.foco, alto, "min-w-0 flex-1 cursor-pointer rounded-full ss-redondo bg-white/[0.06] px-3 text-[12px] text-white outline-none")}>
                    {granos.map((x) => <option key={x.id} value={x.id} className="bg-slate-900">{x.nombre}</option>)}
                </select>
            </div>
            <p className="rounded-[14px] px-3 py-2 text-[13px] tabular-nums text-white" style={haloB(g.color, 0.1, 0.3)} role="status">
                = <b className="font-semibold">{entero(semillas)}</b> semillas
            </p>
        </form>
    );
}
