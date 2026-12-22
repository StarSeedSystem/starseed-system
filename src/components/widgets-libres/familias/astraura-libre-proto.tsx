"use client";

import * as React from "react";
import Link from "next/link";
import { WidgetLibre } from "@/components/widgets-libres/widget-libre";
import { readAuroraChatEntries, AURORA_CHATLOG_CHANGE_EVENT, AURORA_CHATLOG_KEY, type AuroraChatLogEntry } from "@/lib/aurora/aurora-chat-log";
import { AURORA_EXOCORTEX_OPEN_EVENT } from "@/lib/aurora/aurora-orb-bus";
import { openAurora } from "@/lib/aurora/open-aurora";
import { Accion, esTactil, haceCuanto, useClaseForzada, useDispositivo, useEnPantalla } from "./inicio-piezas";
import { SelectorDisenoAstraura } from "./selector-diseno-astraura";
import { DisenoAcciones } from "./diseno-acciones";
import DisenoMinimo from "./diseno-minimo";
import DisenoConversacion from "./diseno-conversacion";
import DisenoVoz from "./diseno-voz";
import { resolverDiseno, tamanoDe, type Diseno, type PropsDiseno } from "@/lib/widgets/astraura/disenos";
import { esDiminuto } from "@/lib/widgets/astraura/escena";
import { acentosDe } from "@/lib/widgets/astraura/apariencia";
import { useAparienciaAstraura, useDisenoAstraura } from "./use-diseno-astraura";
import { useEstadoAstraura } from "./use-estado-astraura";
import { MessageCircle, Mic, MicOff, Send } from "lucide-react";
import type { DashboardWidget } from "@/components/dashboard/dashboard-types";

const DISENO: Record<Diseno, React.ComponentType<PropsDiseno>> = {
    minimo: DisenoMinimo, conversacion: DisenoConversacion, acciones: DisenoAcciones, voz: DisenoVoz,
};

function abrirChat() {
    try { window.dispatchEvent(new CustomEvent(AURORA_EXOCORTEX_OPEN_EVENT)); } catch { /* defensivo */ }
}

type EstadoEnvio = "listo" | "enviando" | "enviado" | "sin-aurora";

/** Una sola vía para preguntar: el campo y los atajos dicen lo mismo cuando algo no sale. */
function usePregunta() {
    const [texto, setTexto] = React.useState("");
    const [envio, setEnvio] = React.useState<EstadoEnvio>("listo");
    const enCurso = React.useRef(false);
    React.useEffect(() => {
        if (envio !== "enviado") return;
        const t = window.setTimeout(() => setEnvio("listo"), 3000);
        return () => window.clearTimeout(t);
    }, [envio]);
    const enviar = React.useCallback(async (pregunta: string) => {
        const p = pregunta.trim();
        if (!p || enCurso.current) return;
        enCurso.current = true;
        setEnvio("enviando");
        let ok = false;
        try { ok = await openAurora({ prompt: p, reveal: true }); } catch { /* se dice abajo */ }
        enCurso.current = false;
        setTexto(ok ? "" : p);
        setEnvio(ok ? "enviado" : "sin-aurora");
    }, []);
    const escribir = React.useCallback((t: string) => { setTexto(t); setEnvio((e) => (e === "sin-aurora" ? "listo" : e)); }, []);
    return { texto, envio, enviar, escribir };
}

function BotonPie({ tactil, etiqueta, onClick, children }: { tactil: boolean; etiqueta: string; onClick: () => void; children: React.ReactNode }) {
    return (
        <button type="button" aria-label={etiqueta} title={etiqueta} onClick={onClick}
            className={`ss-redondo grid shrink-0 cursor-pointer place-items-center rounded-full text-foreground/75 transition-colors duration-200 hover:bg-foreground/10 hover:text-foreground ${tactil ? "size-11" : "size-7"}`}>
            {children}
        </button>
    );
}

function Preguntar({ pregunta, tactil, estrecho, corto, acentos: [a, b], voz, chat }: {
    pregunta: ReturnType<typeof usePregunta>; tactil: boolean; estrecho: boolean; corto: boolean; acentos: [string, string];
    voz?: { escuchando: boolean; alternar: () => void }; chat: boolean;
}) {
    const { texto, envio, enviar, escribir } = pregunta;
    const hayTexto = !!texto.trim();
    const icono = tactil ? "size-5" : "size-4";
    return (
        <form onSubmit={(e) => { e.preventDefault(); void enviar(texto); }}
            className={`ss-redondo flex h-full w-full min-w-0 items-center rounded-full pl-3.5 transition-shadow duration-200 ${tactil ? "" : "pr-1"}`}
            style={{ background: `${a}14`, boxShadow: `inset 0 0 0 1px ${a}55` }}>
            <input value={texto} onChange={(e) => escribir(e.target.value)} placeholder={corto ? "Pregúntale…" : "Pregúntale a Astraura…"} aria-label="Pregunta para Astraura"
                className={`h-full min-w-0 flex-1 bg-transparent text-foreground placeholder:text-muted-foreground focus:outline-none ${tactil ? "text-[16px]" : "text-[13px]"}`} />
            {!hayTexto && chat && !estrecho && <BotonPie tactil={tactil} etiqueta="Abrir el chat" onClick={abrirChat}><MessageCircle aria-hidden className={icono} /></BotonPie>}
            {!hayTexto && voz && (
                <BotonPie tactil={tactil} etiqueta={voz.escuchando ? "Dejar de escuchar" : "Hablar con Astraura por voz"} onClick={voz.alternar}>
                    {voz.escuchando ? <MicOff aria-hidden className={icono} /> : <Mic aria-hidden className={icono} />}
                </BotonPie>
            )}
            {(hayTexto || !voz) && (
                <button type="submit" aria-label="Enviar a Astraura" disabled={!hayTexto || envio === "enviando"}
                    className={`ss-redondo grid shrink-0 cursor-pointer place-items-center rounded-full text-foreground transition-transform duration-200 hover:scale-105 disabled:cursor-default disabled:opacity-40 ${tactil ? "size-11" : "size-7"}`}
                    style={{ background: hayTexto ? `linear-gradient(135deg, ${a}88, ${b}88)` : "transparent" }}>
                    <Send aria-hidden className={icono} />
                </button>
            )}
        </form>
    );
}

function Aviso({ envio }: { envio: EstadoEnvio }) {
    if (envio !== "enviado" && envio !== "sin-aurora") return null;
    return (
        <p role="status" className="max-w-full rounded-xl border border-border bg-popover px-3 py-1.5 text-[12px] leading-snug text-popover-foreground shadow-md">
            {envio === "enviado" ? "Enviado: la respuesta llega a su chat." : (
                <>Astraura aún no está despierta en esta pestaña; tu pregunta sigue aquí. <Link href="/agent" className="cursor-pointer font-semibold underline underline-offset-2">Abrir su página</Link></>
            )}
        </p>
    );
}

export function AstrauraLibreProto({ widget, onUpdateSettings }: { widget?: DashboardWidget; onUpdateSettings?: (patch: Record<string, unknown>) => void }) {
    const [entradas, setEntradas] = React.useState<AuroraChatLogEntry[] | null>(null);
    const [ref, visible] = useEnPantalla<HTMLDivElement>();
    const dispositivo = useDispositivo();
    const forzada = useClaseForzada();
    const tactil = esTactil(dispositivo);

    React.useEffect(() => {
        const leer = () => { try { setEntradas(readAuroraChatEntries()); } catch { setEntradas([]); } };
        const alGuardar = (e: StorageEvent) => { if (e.key === AURORA_CHATLOG_KEY) leer(); };
        leer();
        window.addEventListener(AURORA_CHATLOG_CHANGE_EVENT, leer);
        window.addEventListener("storage", alGuardar);
        return () => { window.removeEventListener(AURORA_CHATLOG_CHANGE_EVENT, leer); window.removeEventListener("storage", alGuardar); };
    }, []);

    const ultima = entradas ? [...entradas].reverse().find((e) => e.role === "aurora") : undefined;
    // El estado es el de AHORA (`null`: una respuesta reciente ya no cuenta como «Hablando»).
    const { estado, voz, vozApagada, oyendo, escuchar, callar, encenderVoz } = useEstadoAstraura(visible, null);
    const hilo = (entradas ?? []).slice(-6);

    // La hora de «hace 5 min», al día mientras se ve.
    const [ahora, setAhora] = React.useState(0);
    React.useEffect(() => {
        setAhora(Date.now());
        if (!visible) return;
        const id = window.setInterval(() => setAhora(Date.now()), 60_000);
        return () => window.clearInterval(id);
    }, [entradas, visible]);

    const [diseno, elegir] = useDisenoAstraura(widget, onUpdateSettings);
    const apariencia = useAparienciaAstraura(widget, onUpdateSettings);
    const pregunta = usePregunta();
    const acentos = acentosDe(apariencia.paleta);

    const escuchando = estado === "escuchando";
    const botonVoz = voz ? (
        <Accion icono={escuchando ? MicOff : Mic} color={acentos[0]} principal grande={tactil} onClick={escuchando ? callar : escuchar}
            aria-label={escuchando ? "Dejar de escuchar" : "Hablar con Astraura por voz"}>
            {escuchando ? "Parar" : "Hablar"}
        </Accion>
    ) : vozApagada ? (
        <Accion icono={Mic} color={acentos[0]} grande={tactil} onClick={encenderVoz}>Encender la voz</Accion>
    ) : null;

    const detalle = oyendo || (escuchando ? "Dime lo que necesites" : ultima ? `Última respuesta ${haceCuanto(ultima.ts, ahora || ultima.ts)}` : entradas ? "Aún no habéis hablado" : undefined);

    return (
        <div ref={ref} className="h-full w-full">
            <WidgetLibre forma="ninguna" acento={acentos[0]} acento2={acentos[1]} etiqueta={ultima ? `Astraura dijo: ${ultima.text.slice(0, 80)}` : "Astraura"}>
                {({ clase: medida, ancho, alto }) => {
                    const diminuto = esDiminuto(ancho, alto);
                    const resuelto = resolverDiseno(diseno, {
                        tamano: tamanoDe(forzada ?? medida), tactil, hayVoz: voz, hayConversacion: hilo.length > 0, diminuto,
                    });
                    const Vista = DISENO[resuelto.diseno];
                    return (
                        <div className="relative h-full w-full" data-widget-astraura="">
                            <Vista
                                estado={estado}
                                tam={Math.min(ancho, alto)}
                                ancho={ancho}
                                alto={alto}
                                ultima={ultima ? { texto: ultima.text, ts: ultima.ts } : null}
                                hilo={hilo.map((e) => ({ rol: e.role, texto: e.text, ts: e.ts }))}
                                ahora={ahora || Date.now()}
                                tactil={tactil}
                                voz={voz || vozApagada}
                                detalle={detalle}
                                forma={apariencia.forma}
                                paleta={apariencia.paleta}
                                visible={visible}
                                preguntar={
                                    <Preguntar pregunta={pregunta} tactil={tactil} estrecho={ancho < 220} corto={ancho < 220 || (ancho < 460 && ancho >= alto * 1.2)} acentos={acentos} chat={resuelto.diseno !== "acciones"}
                                        voz={voz ? { escuchando, alternar: escuchando ? callar : escuchar } : undefined} />
                                }
                                botonVoz={botonVoz}
                                aviso={<Aviso envio={pregunta.envio} />}
                                conAjustes
                                sugerencias={apariencia.atajos}
                                onAbrirChat={abrirChat}
                                onSugerencia={(t) => { void pregunta.enviar(t); }}
                            />
                            {/* Fuera del diseño: al cambiar de uno a otro el panel sigue abierto. */}
                            <div className="absolute right-0 top-0 z-20">
                                <SelectorDisenoAstraura valor={diseno} onCambiar={elegir} degradado={resuelto.degradado} actual={resuelto.diseno} apariencia={apariencia} tactil={tactil && !diminuto} />
                            </div>
                        </div>
                    );
                }}
            </WidgetLibre>
        </div>
    );
}

export default AstrauraLibreProto;
