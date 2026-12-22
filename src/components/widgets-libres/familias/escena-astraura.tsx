"use client";
/**
 * El escenario común de los diseños del widget de Astraura (WAS1222A): la Protomolécula grande,
 * el estado, el contenido propio de cada diseño y el pie. Reparte con `repartirEscena` (medidas
 * reales), así que nada se sale del widget: lo que no cabe entero no se pinta a medias.
 */
import * as React from "react";
import { AstrauraForma } from "./astraura-forma";
import { textoDeEstado } from "@/lib/widgets/astraura/estado-forma";
import type { Diseno, PropsDiseno } from "@/lib/widgets/astraura/disenos";
import { HUECO, repartirEscena, type Escena } from "@/lib/widgets/astraura/escena";
import { acentosDe } from "@/lib/widgets/astraura/apariencia";

export interface EscenaAstrauraProps {
    diseno: Diseno;
    props: PropsDiseno;
    pie?: React.ReactNode;
    /** Contenido propio; recibe el espacio que queda. */
    cuerpo?: (e: Escena) => React.ReactNode;
}

export function EscenaAstraura({ diseno, props, pie, cuerpo }: EscenaAstrauraProps) {
    const { ancho = 380, alto = 300, tactil, estado, paleta = "astraura" } = props;
    const e = repartirEscena({ ancho, alto, tactil, diseno });
    const [acento] = acentosDe(paleta);
    const ladoAjustes = tactil ? 44 : 28;
    const contenido = cuerpo && e.altoCuerpo > 0 ? cuerpo(e) : null;
    const conDetalle = !!props.detalle && e.anchoCuerpo >= 230;

    return (
        <div data-diseno={diseno} data-escena={e.apaisado ? "apaisada" : "columna"}
            className={`relative flex h-full w-full overflow-hidden text-foreground ${e.apaisado ? "flex-row items-center" : "flex-col items-center justify-center"}`}
            style={{ gap: e.apaisado ? HUECO * 2 : HUECO }}>
            <AstrauraForma estado={estado} tam={e.tam} onClick={() => props.onAbrirChat()} forma={props.forma} paleta={paleta} visible={props.visible} />

            <div className={`flex min-w-0 flex-col ${e.apaisado ? "h-full flex-1 justify-center" : "w-full"}`} style={{ gap: HUECO }}>
                {e.altoTitulo > 0 && (
                    <div className={`flex min-w-0 shrink-0 items-center gap-2 ${e.apaisado ? "" : "justify-center"}`}
                        style={{ height: e.altoTitulo, paddingRight: e.apaisado && props.conAjustes ? ladoAjustes + 4 : 0 }}>
                        <span aria-hidden className="size-2 shrink-0 rounded-full" data-acento="true" style={{ background: acento, boxShadow: `0 0 10px ${acento}` }} />
                        <p role="status" className={`shrink-0 truncate font-semibold text-foreground ${tactil ? "text-[17px]" : "text-[14px]"}`}>
                            {textoDeEstado(estado)}
                        </p>
                        {conDetalle && <span className={`min-w-0 truncate text-muted-foreground ${tactil ? "text-[14px]" : "text-[12px]"}`} title={props.detalle}>{props.detalle}</span>}
                    </div>
                )}
                {contenido && <div className="min-h-0 w-full min-w-0 overflow-hidden" style={{ maxHeight: e.altoCuerpo }}>{contenido}</div>}
                {pie && e.altoPie > 0 && <div className="flex w-full min-w-0 shrink-0 items-stretch" style={{ height: e.altoPie }}>{pie}</div>}
            </div>

            {props.aviso && <div className="absolute inset-x-0 z-10 flex justify-center" style={{ bottom: e.altoPie ? e.altoPie + HUECO : 0 }}>{props.aviso}</div>}
        </div>
    );
}
