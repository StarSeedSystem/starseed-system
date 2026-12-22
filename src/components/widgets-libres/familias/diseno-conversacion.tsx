"use client";
/**
 * Diseño «Conversación»: la Protomolécula y lo último que hablasteis. Enseña los turnos que caben
 * enteros (los más viejos se retiran primero); la charla completa está en el chat.
 */
import * as React from "react";
import { EscenaAstraura } from "./escena-astraura";
import { recortarPalabras } from "./comun";
import { haceCuanto } from "./inicio-piezas";
import { repartirHilo } from "@/lib/widgets/astraura/escena";
import { acentosDe } from "@/lib/widgets/astraura/apariencia";
import type { PropsDiseno } from "@/lib/widgets/astraura/disenos";

export default function DisenoConversacion(props: PropsDiseno) {
    const { hilo, ahora, tactil, paleta = "astraura" } = props;
    const [acento] = acentosDe(paleta);
    return (
        <EscenaAstraura diseno="conversacion" props={{ ...props, detalle: undefined }} pie={props.preguntar}
            cuerpo={({ altoCuerpo, apaisado }) => {
                if (!hilo.length) return (
                    <p className="text-[13px] text-muted-foreground" title="Aún no habéis hablado. Pregúntale lo que quieras."
                        style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", overflow: "hidden", WebkitLineClamp: Math.max(1, Math.floor(altoCuerpo / 18)), lineHeight: "18px", textAlign: apaisado ? "left" : "center" }}>
                        Aún no habéis hablado. Pregúntale lo que quieras.
                    </p>
                );
                const { turnos, lineasUltimo } = repartirHilo(altoCuerpo, hilo.length);
                const vista = hilo.slice(-turnos);
                return (
                    <ol className="flex min-w-0 flex-col gap-2" aria-label="Última conversación">
                        {vista.map((e, i) => {
                            const mio = e.rol === "user", ultimo = i === vista.length - 1;
                            return (
                                <li key={`${e.ts}-${i}`} className="min-w-0 border-l-2 pl-2.5" style={{ borderColor: mio ? "color-mix(in srgb, currentColor 30%, transparent)" : acento }}>
                                    <p className="flex h-3.5 items-center gap-1.5 text-[11px] leading-none text-muted-foreground">
                                        <span className="font-semibold">{mio ? "Tú" : "Astraura"}</span>
                                        {ultimo && <span>{haceCuanto(e.ts, ahora)}</span>}
                                    </p>
                                    <p className={`overflow-hidden text-foreground ${tactil ? "text-[14px]" : "text-[13px]"}`} title={e.texto}
                                        style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: ultimo ? lineasUltimo : 2, lineHeight: "18px" }}>
                                        {recortarPalabras(e.texto, ultimo ? 600 : 110)}
                                    </p>
                                </li>
                            );
                        })}
                    </ol>
                );
            }} />
    );
}
