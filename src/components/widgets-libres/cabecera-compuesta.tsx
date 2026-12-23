"use client";
/**
 * CabeceraCompuesta (EST1222W): las ocho composiciones de la cabecera común.
 *
 * Mismas piezas que `CabeceraMarco` (icono, título, subtítulo, «en vivo» y acciones) en otro sitio y
 * con otra voz. El cuerpo no sabe nada: la hoja de estilos le reserva el hueco (el lomo) y trata sus
 * filas a partir de `data-composicion`, y los widgets se miden solos con lo que les queda.
 */
import * as React from "react";
import { cn } from "@/lib/utils";
import { conAlfa, esHex, normalizarHex, primerPlanoSobre } from "./acentos-categoria";
import { mezclar } from "./familias/comun";
import type { CabeceraMarcoProps } from "./marco-unificado";
import marco from "./marco-unificado.module.css";
import css from "./cabecera-compuesta.module.css";

export function CabeceraCompuesta({ titulo, subtitulo, icono: Icono, acciones, vivo, acento, base, horizontal, espaciado, className, composicion, suelta = false }: CabeceraMarcoProps & {
    composicion: string;
    /** La cabecera va dentro de un cuerpo que ya tiene su margen: sin sangrado propio y con esquinas. */
    suelta?: boolean;
}) {
    const color = esHex(acento) ? normalizarHex(acento) : "#7c5cff";
    const tinta = mezclar(color, "#ffffff", 0.35);
    const grande = base === "l" || base === "xl";
    const bajo = !!horizontal || base === "s";
    const conSubtitulo = !!subtitulo?.trim() && (grande || (base === "m" && !horizontal));

    const glifo = (tam: number, c: string = tinta) => !Icono ? null : (
        <span aria-hidden className="grid shrink-0 place-items-center [&>svg]:size-full" style={{ width: tam, height: tam, color: c }}>
            {React.isValidElement(Icono) ? Icono : <Icono strokeWidth={2} />}
        </span>
    );
    const latido = vivo && (
        <span role="img" aria-label="En vivo" title="En vivo" className="inline-flex shrink-0 items-center">
            <span aria-hidden className={marco.pulso} style={{ background: color, color }} />
        </span>
    );
    const botones = acciones && <div className={cn(marco.acciones, "flex shrink-0 items-center gap-1")}>{acciones}</div>;
    const sub = conSubtitulo && <p className="truncate text-[12px] leading-tight text-white/60">{subtitulo}</p>;
    const raiz = { "data-cabecera-marco": "", "data-composicion": composicion } as Record<string, string>;
    const linea = "relative z-10 flex shrink-0 items-center";
    const aire = suelta ? "gap-2 pb-1.5" : espaciado.cabecera;

    switch (composicion) {
        case "titular":
            return (
                <header {...raiz} className={cn(linea, aire, "items-end", className)}>
                    <div className="min-w-0 flex-1">
                        <h3 title={titulo} className="truncate font-bold leading-[1.1] text-white" style={{ fontSize: bajo ? 15 : grande ? 23 : 18, letterSpacing: "-0.01em" }}>{titulo}</h3>
                        {sub}
                        <span aria-hidden className="mt-1.5 block h-[2px] w-full" style={{ background: `linear-gradient(90deg, ${color} 0 34px, ${conAlfa(color, 0.28)} 34px)` }} />
                    </div>
                    {latido}{botones}
                </header>
            );
        case "lomo":
            return (
                <header {...raiz} className={cn("z-10 shrink-0", className)}>
                    <div className={cn(css.lomo, suelta && css.suelto, suelta && "rounded-[12px]")} style={{ background: conAlfa(color, 0.2), boxShadow: `inset -2px 0 0 ${conAlfa(color, 0.75)}` }}>
                        {glifo(16)}
                        <h3 title={titulo} className={cn(css.vertical, "min-h-0 flex-1 truncate text-[12px] font-semibold text-white/90")}>{titulo}</h3>
                        {latido}
                    </div>
                    {(botones || sub) && <div className={cn("flex min-w-0 items-center gap-2 pb-1", suelta ? undefined : "px-3 pt-2.5")}><div className="min-w-0 flex-1">{sub}</div>{botones}</div>}
                    {!botones && !sub && !suelta && <div className="h-2.5" />}
                </header>
            );
        case "pestana":
            return (
                <header {...raiz} className={cn("relative z-10 flex shrink-0 items-stretch gap-2", !suelta && "pr-2.5", bajo ? "mb-1.5" : "mb-2.5", className)}>
                    <div className={cn("flex min-w-0 items-center gap-2 px-3.5 py-1.5", suelta ? "rounded-[12px]" : "rounded-br-[14px]")} style={{ background: conAlfa(color, 0.26), boxShadow: `inset 0 0 0 1px ${conAlfa(color, 0.35)}` }}>
                        {glifo(15)}
                        <h3 title={titulo} className="truncate text-[13px] font-semibold text-white">{titulo}</h3>
                        {latido}
                    </div>
                    <div className="flex min-w-0 flex-1 items-center justify-end gap-2 pt-1.5"><div className="min-w-0 flex-1">{sub}</div>{botones}</div>
                </header>
            );
        case "medallon":
            // En franjas bajas el medallón se comería el contenido: se queda en una línea centrada.
            if (bajo) {
                return (
                    <header {...raiz} className={cn(linea, aire, "justify-center", className)}>
                        {glifo(16)}<h3 title={titulo} className="truncate text-[13px] font-semibold text-white">{titulo}</h3>{latido}{botones}
                    </header>
                );
            }
            return (
                <header {...raiz} className={cn("relative z-10 flex shrink-0 flex-col items-center gap-1 pb-2 text-center", !suelta && "px-3 pt-3", className)}>
                    {Icono && <span className="ss-redondo grid place-items-center rounded-full" style={{ width: grande ? 46 : 36, height: grande ? 46 : 36, background: `radial-gradient(circle at 35% 25%, ${conAlfa(color, 0.55)}, ${conAlfa(color, 0.16)})`, boxShadow: `0 0 0 1px ${conAlfa(color, 0.6)}, 0 0 0 4px ${conAlfa(color, 0.12)}` }}>
                        {glifo(grande ? 22 : 17, "#ffffff")}
                    </span>}
                    <h3 title={titulo} className="flex max-w-full items-center gap-1.5 text-[14px] font-semibold text-white"><span className="truncate">{titulo}</span>{latido}</h3>
                    {sub && <div className="max-w-full">{sub}</div>}
                    {botones && <div className={cn("absolute max-w-[42%]", suelta ? "right-0 top-0" : "right-2.5 top-2.5")}>{botones}</div>}
                </header>
            );
        case "banda": {
            const frente = `hsl(${primerPlanoSobre(color)})`;
            return (
                <header {...raiz} className={cn("relative z-10 flex shrink-0 items-center gap-2 px-3.5", suelta && "rounded-[12px]", bajo ? "mb-1.5 py-1.5" : "mb-2.5 py-2.5", className)} style={{ background: color, color: frente, textShadow: "none" }}>
                    {glifo(grande ? 20 : 16, frente)}
                    <div className="min-w-0 flex-1">
                        <h3 title={titulo} className="truncate font-bold leading-tight" style={{ fontSize: grande ? 17 : 14 }}>{titulo}</h3>
                        {conSubtitulo && <p className="truncate text-[12px] leading-tight opacity-80">{subtitulo}</p>}
                    </div>
                    {vivo && <span role="img" aria-label="En vivo" title="En vivo" className={marco.pulso} style={{ background: frente, color: frente }} />}
                    {botones && <div className={css.botonesBanda}>{botones}</div>}
                </header>
            );
        }
        case "pie":
            return (
                <header {...raiz} className={cn("relative z-10 mt-auto flex shrink-0 items-center gap-2", suelta ? "pt-2" : "px-3.5 py-2", className)} style={{ borderTop: `1px solid ${conAlfa(color, 0.35)}` }}>
                    {glifo(15)}
                    <h3 title={titulo} className="min-w-0 truncate text-[13px] font-semibold text-white/90">{titulo}</h3>
                    {latido}
                    <div className="min-w-0 flex-1 text-right">{sub}</div>
                    {botones}
                </header>
            );
        case "consola":
            return (
                <header {...raiz} className={cn(linea, aire, "font-mono", className)}>
                    <h3 title={titulo} className="min-w-0 truncate text-[12.5px] font-semibold lowercase" style={{ color: tinta }}><span aria-hidden className="mr-1.5 opacity-70">&gt;</span>{titulo}<span aria-hidden className={css.cursor}>_</span></h3>
                    <span aria-hidden className="h-px min-w-3 flex-1" style={{ background: `repeating-linear-gradient(90deg, ${conAlfa(color, 0.6)} 0 4px, transparent 4px 8px)` }} />
                    {latido}{botones}
                </header>
            );
        default: // discreto
            return (
                <header {...raiz} className={cn("relative z-10 flex shrink-0 items-center gap-2 pb-1", !suelta && "px-3.5 pt-2.5", className)}>
                    <span aria-hidden className="ss-redondo size-2 shrink-0 rounded-full" style={{ background: color }} />
                    <h3 title={titulo} className="min-w-0 flex-1 truncate text-[12px] font-medium text-white/65">{titulo}</h3>
                    {latido}{botones}
                </header>
            );
    }
}
