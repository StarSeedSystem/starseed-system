"use client";
/**
 * Diseño «Acciones» del asistente Astraura (ASW1116A, rehecho en WAS1222A): la Protomolécula
 * grande y los atajos de la persona (hasta 4, cada uno llama a `onSugerencia(texto)`) más «Abrir
 * el chat» cuando sobra sitio. `repartirAtajos` decide cuántos caben enteros; en un widget
 * pequeño quedan como iconos con su nombre accesible.
 */
import * as React from "react";
import { CalendarCheck, ClipboardList, MessageCircle, Radar, Sparkles } from "lucide-react";
import { EscenaAstraura } from "./escena-astraura";
import { Accion } from "./inicio-piezas";
import { repartirAtajos } from "@/lib/widgets/astraura/escena";
import { acentosDe } from "@/lib/widgets/astraura/apariencia";
import type { PropsDiseno } from "@/lib/widgets/astraura/disenos";

/** Icono de lucide para cada atajo, por posición (el texto lo elige la persona). */
const ICONOS = [CalendarCheck, Radar, ClipboardList, Sparkles];

export function DisenoAcciones(props: PropsDiseno) {
    const { tactil, paleta = "astraura" } = props;
    const [acento, acento2] = acentosDe(paleta);
    return (
        <EscenaAstraura diseno="acciones" props={props} pie={props.preguntar}
            cuerpo={({ anchoCuerpo, altoCuerpo }) => {
                const { columnas, caben, soloIconos, altoAtajo } = repartirAtajos(anchoCuerpo, altoCuerpo, tactil);
                if (!caben) return null;
                const atajos = props.sugerencias.slice(0, Math.min(4, caben)).map((texto, i) => ({
                    texto, icono: ICONOS[i % ICONOS.length]!, color: i % 2 ? acento2 : acento, alPulsar: () => props.onSugerencia(texto),
                }));
                if (atajos.length < caben) atajos.push({ texto: "Abrir el chat", icono: MessageCircle, color: acento2, alPulsar: () => props.onAbrirChat() });
                return (
                    <div role="group" aria-label="Atajos para empezar rápido"
                        className={soloIconos ? "flex justify-center gap-1.5" : "grid min-w-0 gap-1.5"}
                        style={soloIconos ? undefined : { gridTemplateColumns: `repeat(${columnas}, minmax(0, 1fr))` }}>
                        {atajos.map(({ texto, icono: Icono, color, alPulsar }) => soloIconos ? (
                            <button key={texto} type="button" aria-label={texto} title={texto} onClick={alPulsar}
                                className="ss-redondo grid shrink-0 cursor-pointer place-items-center rounded-full text-foreground transition-transform duration-200 hover:scale-105"
                                style={{ width: altoAtajo, height: altoAtajo, background: `${color}1f`, boxShadow: `inset 0 0 0 1px ${color}59` }}>
                                <Icono aria-hidden className="size-4" />
                            </button>
                        ) : (
                            <Accion key={texto} icono={Icono} color={color} grande={tactil} onClick={alPulsar} title={texto}
                                className={`w-full min-w-0 !shrink !justify-start overflow-hidden !px-3 text-left [&>span]:truncate ${tactil ? "h-11" : "h-[30px]"}`}>
                                {texto}
                            </Accion>
                        ))}
                    </div>
                );
            }} />
    );
}

export default DisenoAcciones;
