'use client';

// ════════════════════════════════════════════════════════════════
// Cartera StarSeed — tus Semillas, tus granos y tus movimientos (Ola 0929, paquete B).
// ----------------------------------------------------------------
// Datos REALES del proyecto del OS: `wallets` + `economy_ledger` (con sesión, RLS por
// auth.uid()) y el catálogo público de granos `grain_types`. La cartera está en BETA: es
// de solo lectura y ninguna operación mueve valor real — se dice en la interfaz.
// La Semilla tiene un valor fijo y no se cambia por dinero: aquí no hay precio, curva ni
// equivalencia en euros (la «Bolsa de la Semilla» simulada se retiró el 23-12-2026).
// Sin sondeo ni tiempo real: se relee al volver a la pestaña si caducó (10 min) o con
// «Actualizar».
//
//   micro      → la Semilla y tu saldo.
//   s          → tu saldo.
//   m          → + composición en granos.
//   panorámico → saldo · granos · últimos movimientos, en una fila.
//   torre / l  → saldo, granos y movimientos en columna.
//   xl         → saldo y granos a la izquierda; ocho movimientos a la derecha.
// Estados honestos: cargando, error con reintento, sin sesión (qué es y entrar) y
// estado vacío (la cartera existe a 0: se abre al recibir tus primeras semillas).
// ════════════════════════════════════════════════════════════════

import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { Wallet, RefreshCw, LogIn, ArrowDownLeft, ArrowUpRight, Sprout } from "lucide-react";
import { WidgetShell, WidgetErrorState, WidgetSkeleton, useMarcoUnificado, timeAgo, type ElementSize } from "../kit";
import { useCurrentUid } from "@/lib/widget-data/os-live";
import { cn } from "@/lib/utils";
import { useDatoCompartido, type ResultadoDato } from "./gen2/_paquete-b/cache-compartida";
import {
    RUTA_SEMILLAS, cargarCartera, cargarGranos, compacto, composicion, entero,
    type DatosCartera, type GranoTipo,
} from "./gen2/_paquete-b/datos-economia";
import { AccionB, MicroB, RaizB, RotuloB, estilosB, useLienzoB, useVisibleB, type LienzoB } from "./gen2/_paquete-b/piezas-b";
import { EtiquetaBeta, SemillaGlifo } from "./gen2/_paquete-b/piezas-economia";

const FAMILIA = { acento: "#10b981", acento2: "#7c5cff" };

export function CarteraStarseedWidget() {
    const marco = useMarcoUnificado();
    const { uid, ready } = useCurrentUid();
    const granos = useDatoCompartido<GranoTipo[]>("granos.v1", cargarGranos);
    const cargar = useCallback(() => cargarCartera(uid), [uid]);
    const cartera = useDatoCompartido<DatosCartera>(ready ? `cartera.v1.${uid ?? "anon"}` : null, cargar);
    const recargar = useCallback(() => { granos.recargar(); cartera.recargar(); }, [granos, cartera]);
    const micro = marco?.base === "micro";
    return (
        <WidgetShell
            title="Cartera StarSeed"
            subtitle="Tus Semillas, en beta"
            icon={Wallet}
            bare={micro}
            actions={
                <button type="button" onClick={recargar} aria-label="Actualizar la cartera"
                    className="grid size-7 cursor-pointer place-items-center rounded-full ss-redondo text-white/70 transition-colors hover:text-white">
                    <RefreshCw className={cn("size-3.5", (granos.estado === "cargando" || cartera.estado === "cargando") && "animate-spin motion-reduce:animate-none")} aria-hidden />
                </button>
            }
        >
            {(size) => <Cuerpo size={size} uid={uid} granos={granos} cartera={cartera} recargar={recargar} />}
        </WidgetShell>
    );
}

function Cuerpo({ size, uid, granos, cartera, recargar }: {
    size: ElementSize; uid: string | null; granos: ResultadoDato<GranoTipo[]>; cartera: ResultadoDato<DatosCartera>; recargar: () => void;
}) {
    const lienzo = useLienzoB(size, FAMILIA);
    const ref = useRef<HTMLDivElement>(null);
    const visible = useVisibleB(ref);
    let contenido: ReactNode;
    if (!cartera.dato) {
        contenido = cartera.estado === "error"
            ? <WidgetErrorState message={cartera.error ?? "No se pudo leer la cartera."} onRetry={recargar} />
            : <WidgetSkeleton variant={lienzo.base === "micro" ? "rings" : "block"} />;
    } else {
        // El saldo no espera al catálogo: si los granos fallan, se dice en su sitio.
        contenido = <Composicion granos={granos} c={cartera.dato} uid={uid} lienzo={lienzo} />;
    }
    return <RaizB ref={ref} lienzo={lienzo} visible={visible}>{contenido}</RaizB>;
}

function Composicion({ granos, c, uid, lienzo }: { granos: ResultadoDato<GranoTipo[]>; c: DatosCartera; uid: string | null; lienzo: LienzoB }) {
    const comp = useMemo(() => composicion(c.granos, granos.dato ?? []), [c.granos, granos.dato]);
    const b = lienzo.base;
    const conSesion = !!uid;

    if (b === "micro") {
        return (
            <MicroB glifo={(l) => <SemillaGlifo lado={l} color={lienzo.acento} />}
                etiqueta={conSesion ? `Tienes ${entero(c.semillas)} semillas.` : "Entra para ver tus semillas."}
                cifra={conSesion ? compacto(c.semillas) : "—"} rotulo="semillas" />
        );
    }

    const heroe = <Heroe c={c} conSesion={conSesion} lienzo={lienzo} grande={b === "xl"} />;
    const enGranos = (max: number) => <Granos comp={comp} estado={granos.dato ? "listo" : granos.estado === "error" ? "error" : "cargando"} lienzo={lienzo} max={max} />;
    const pie = (
        <div className="flex flex-wrap items-center gap-1.5">
            {b !== "s" && <EtiquetaBeta />}
            {!conSesion && <AccionB href="/login" icono={LogIn} color={lienzo.acento} tono="llena" tactil={lienzo.tactil}>Entra para ver tu cartera</AccionB>}
            {(b === "l" || b === "xl") && <AccionB href={RUTA_SEMILLAS} icono={Sprout} color={lienzo.acento2} tactil={lienzo.tactil}>Qué son las Semillas</AccionB>}
        </div>
    );

    if (!conSesion) {
        return <div className="flex h-full min-h-0 flex-col justify-center gap-3">{heroe}{pie}</div>;
    }
    if (b === "s") {
        return <div className="flex h-full min-h-0 flex-col justify-center gap-2">{heroe}</div>;
    }
    if (lienzo.clase === "panoramico") {
        return (
            <div className="grid h-full min-h-0 items-center gap-3" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.2fr) minmax(0, 1fr)" }}>
                {heroe}
                {enGranos(2)}
                <Movimientos c={c} max={2} lienzo={lienzo} />
            </div>
        );
    }
    if (b === "xl") {
        return (
            <div className="grid h-full min-h-0 gap-4" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1.15fr)" }}>
                <div className="flex min-h-0 flex-col gap-3">
                    {heroe}
                    {enGranos(6)}
                    <div className="mt-auto">{pie}</div>
                </div>
                <div className="flex min-h-0 flex-col gap-2.5 border-l border-white/[0.08] pl-4">
                    <Movimientos c={c} max={8} lienzo={lienzo} />
                </div>
            </div>
        );
    }
    const mediano = b === "m" && lienzo.clase !== "torre";
    return (
        <div className="flex h-full min-h-0 flex-col gap-2.5">
            {heroe}
            {enGranos(4)}
            {!mediano && <Movimientos c={c} max={4} lienzo={lienzo} />}
            <div className="mt-auto">{pie}</div>
        </div>
    );
}

function Heroe({ c, conSesion, lienzo, grande }: { c: DatosCartera; conSesion: boolean; lienzo: LienzoB; grande?: boolean }) {
    const lado = grande ? 56 : lienzo.base === "s" ? 34 : 42;
    return (
        <div className="flex items-center gap-3">
            <SemillaGlifo lado={lado} color={lienzo.acento} />
            {conSesion ? (
                <div className="min-w-0">
                    <p className="flex items-baseline gap-1.5 whitespace-nowrap">
                        <span className={cn("font-light tabular-nums leading-none text-white", grande ? "text-[40px]" : lienzo.tv ? "text-[34px]" : "text-[28px]")}>{entero(c.semillas)}</span>
                        <span className="text-[12px] font-semibold text-white/60">semillas</span>
                    </p>
                    {!c.tieneCartera && <p className="mt-1 text-[11px] text-white/50">Tu cartera se abre al recibir tus primeras semillas.</p>}
                </div>
            ) : (
                <div className="min-w-0">
                    <RotuloB>Tus Semillas</RotuloB>
                    {lienzo.base !== "s" && <p className="mt-0.5 text-[12px] leading-snug text-white/70">Se usan dentro de StarSeed. Su valor es fijo y no se cambian por dinero.</p>}
                </div>
            )}
        </div>
    );
}

function Granos({ comp, estado, lienzo, max }: { comp: ReturnType<typeof composicion>; estado: "listo" | "cargando" | "error"; lienzo: LienzoB; max: number }) {
    if (estado === "error") return <p className="text-[11px] text-white/50">No se pudo leer el catálogo de granos.</p>;
    if (estado === "cargando") return <p className="text-[11px] text-white/50">Leyendo tus granos…</p>;
    if (comp.length === 0) return <p className="text-[11px] text-white/50">Sin granos todavía: cada grano se valora en semillas según el catálogo.</p>;
    return (
        <div className="flex flex-col gap-1.5">
            <RotuloB>En granos</RotuloB>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-white/[0.08]" role="img"
                aria-label={`Composición: ${comp.map((f) => `${f.grano.nombre} ${Math.round(f.pct * 100)} %`).join(", ")}`}>
                {comp.map((f, i) => (
                    <span key={f.grano.id} className={estilosB.crecer} style={{ width: `${f.pct * 100}%`, background: f.grano.color, marginLeft: i ? 1 : 0, animationDelay: `${i * 60}ms` }} />
                ))}
            </div>
            <ul className={cn("grid gap-x-3 gap-y-0.5 text-[11px] tabular-nums text-white/70", lienzo.base === "xl" ? "grid-cols-1" : "grid-cols-2")}>
                {comp.slice(0, max).map((f) => (
                    <li key={f.grano.id} className="flex min-w-0 items-center gap-1.5">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: f.grano.color }} aria-hidden />
                        <span className="min-w-0 flex-1 line-clamp-1" title={f.grano.nombre}>{f.grano.nombre}</span>
                        <span className="shrink-0 text-white/55">{entero(f.gramos)} g</span>
                    </li>
                ))}
            </ul>
        </div>
    );
}

function Movimientos({ c, max, lienzo }: { c: DatosCartera; max: number; lienzo: LienzoB }) {
    if (c.movimientos.length === 0) return <p className="text-[11px] text-white/50">Sin movimientos todavía.</p>;
    return (
        <div className="flex min-h-0 flex-col gap-1">
            <RotuloB>Últimos movimientos</RotuloB>
            <ul className="flex flex-col gap-0.5" aria-label="Últimos movimientos">
                {c.movimientos.slice(0, max).map((mv, i) => {
                    const entra = mv.semillas > 0;
                    const Icono = entra ? ArrowDownLeft : ArrowUpRight;
                    const color = mv.semillas === 0 ? "#94a3b8" : entra ? "#34d399" : "#fb7185";
                    return (
                        <li key={`${mv.ts ?? i}-${i}`} className={cn("flex items-center gap-2", lienzo.tactil ? "min-h-11" : "min-h-7")}>
                            <span className="grid size-6 shrink-0 place-items-center rounded-full" style={{ background: `${color}22` }} aria-hidden>
                                <Icono className="size-3.5" style={{ color }} />
                            </span>
                            <span className="min-w-0 flex-1">
                                <span className="text-[12px] leading-snug text-white/85 line-clamp-1" title={mv.nombre}>{mv.nombre}</span>
                                <span className="block text-[10px] text-white/45">{mv.tipo}{mv.ts ? ` · hace ${timeAgo(mv.ts)}` : ""}</span>
                            </span>
                            <span className="shrink-0 text-[12px] font-semibold tabular-nums" style={{ color }}>
                                {mv.semillas === 0 ? "·" : `${entra ? "+" : "−"}${entero(Math.abs(mv.semillas))}`}
                            </span>
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}
