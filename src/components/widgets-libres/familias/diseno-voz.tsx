"use client";
/**
 * Diseño «Voz»: la Protomolécula grande y un botón ancho para hablar. El botón SOLO maneja la voz
 * (el chat se abre tocando la Protomolécula o la última respuesta). Texto de 14 px o más: se mira
 * de lejos y con las manos ocupadas.
 */
import * as React from "react";
import { EscenaAstraura } from "./escena-astraura";
import type { PropsDiseno } from "@/lib/widgets/astraura/disenos";

export default function DisenoVoz(props: PropsDiseno) {
    const { voz, ultima } = props;
    return (
        <EscenaAstraura diseno="voz" props={{ ...props, detalle: voz ? props.detalle : undefined }}
            pie={voz
                ? <div className="flex w-full [&>button]:!h-full [&>button]:w-full [&>button]:!text-[17px] [&_svg]:!size-5">{props.botonVoz}</div>
                : props.preguntar}
            cuerpo={({ altoCuerpo }) => {
                if (!voz) return <p className="text-center text-[14px] leading-snug text-foreground">La voz no está disponible en este aparato</p>;
                const lineas = Math.min(6, Math.floor(altoCuerpo / 22));
                if (!ultima || lineas < 1) return null;
                return (
                    <button type="button" onClick={() => props.onAbrirChat()} aria-label="Ver la última respuesta en el chat" title={ultima.texto}
                        className="block w-full cursor-pointer text-center text-[16px] text-muted-foreground transition-colors duration-200 hover:text-foreground">
                        <span className="overflow-hidden" style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: lineas, lineHeight: "22px" }}>{ultima.texto}</span>
                    </button>
                );
            }} />
    );
}
