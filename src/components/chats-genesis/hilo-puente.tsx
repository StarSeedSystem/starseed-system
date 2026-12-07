"use client";

/**
 * Chats de Genesis · un puente de Telegram sin Telegram (GEN1113D · 2026-11-13, contrato §2.3 y §4.4)
 * ─────────────────────────────────────────────────────────────────────────────
 * Los tres puentes: A (`hermes-avisos`, lo atiende la Mac), B (`peticiones`, lo atiende el A1 aunque
 * la Mac esté apagada) y C (`avisos-directores`, solo lectura). El cuadro de texto
 * acepta las mismas órdenes que el bot de ese puente y texto suelto; la lista de órdenes está cerrada
 * (§4.4) y lo que no esté en ella no se envía. La puerta y la Mac vuelven a comprobarlo todo.
 *
 * GEN1114F (contrato GEN1114 §3.4, §3.8, §3.9 y §8.5): el nombre de la cabecera es el del catálogo y es
 * el que se firma con cada envío; sin aparato emparejado el cuadro de texto se sustituye por la
 * tarjeta de emparejar; un aparato de nivel «texto» solo ve las órdenes que no despiertan a nadie;
 * antes de enviar algo que despierta a un agente se lee «Va a …» con una descripción FIJA del
 * código (nunca del catálogo). El puente del A1 se lee pero no se escribe hasta la fase 1b.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import { HelpCircle, Lock, Route, SquareTerminal, Send } from "lucide-react";

import { DESTINO_DE_FUENTE } from "@/lib/chats-genesis/alias-gen1113";
import { chatDeFuente, chatParaFirmar, nombreDeChat, type CatalogoCanon } from "@/lib/chats-genesis/canon";
import { riesgoDeEntrada, type AparatoLocal } from "@/lib/chats-genesis/firma-aparato";
import type { ClienteChatsGenesis } from "@/lib/chats-genesis/puerta-chats";
import { TEXTOS_SIN_RED, desfaseRelojMs } from "@/lib/chats-genesis/puerta-chats";
import type { FuenteEspejo, PuenteTelegram } from "@/lib/chats-genesis/tipos";
import { canalPorPuenteAstraura } from "@/lib/mando/canales-especializados";
import { fusionarFeed, nombreDeAutor } from "@/lib/mando/chat-director-feed";
import { cn } from "@/lib/utils";

import { BarraHilo } from "./barra-hilo";
import { AvisoReloj, CabeceraChat, CabeceraEspejo, useAhora, useEnvios, useFeedEspejo, type ChatVisto, type EntradaEnvio, type RegistroEspejo } from "./cabecera-espejo";
import { CabeceraCanal } from "./cabecera-canal";
import { EmparejarAparato } from "./emparejar-aparato";
import { accionesDeCanal, buscarEnMensajes, canalSoloLectura, filtrarPorAutor, type AccionCanal, type FiltroAutor, type IdCanalGenesis } from "./herramientas-canal";
import { BotonBajar, Hoja, TarjetaEnvio, horaMensaje, llegoPorGenesis, useTecladoVisible } from "./hilo-direccion";
import { InfoChat } from "./info-chat";
import { MarcoPantallaCompleta } from "./pantalla-completa-hilo";

// ── Órdenes de cada puente (§4.4, cerradas) ──────────────────────────────────

export interface OrdenPuente {
    nombre: string;
    uso: string;
    ayuda: string;
    /** Cambia algo: solo un dueño, y caduca a los 30 min si nadie la recoge. */
    cambia?: boolean;
}

export const ORDENES: Record<Exclude<PuenteTelegram, "avisos-directores">, OrdenPuente[]> = {
    "hermes-avisos": [
        { nombre: "estado", uso: "/estado", ayuda: "Resumen del trabajo en la Mac" },
        { nombre: "olas", uso: "/olas [n]", ayuda: "Las últimas olas" },
        { nombre: "cola", uso: "/cola", ayuda: "Lo que espera en la cola" },
        { nombre: "puertas", uso: "/puertas", ayuda: "Cómo están las puertas de publicación" },
        { nombre: "agentes", uso: "/agentes", ayuda: "Los agentes en marcha" },
        { nombre: "ayuda", uso: "/ayuda", ayuda: "Las órdenes de este puente" },
        { nombre: "aprobar", uso: "/aprobar <ids>", ayuda: "Aprueba tareas que esperan tu visto bueno", cambia: true },
        { nombre: "rechazar", uso: "/rechazar <ids>", ayuda: "Rechaza tareas que esperan", cambia: true },
        { nombre: "soltar", uso: "/soltar <ids>", ayuda: "Suelta tareas bloqueadas", cambia: true },
        { nombre: "reasignar", uso: "/reasignar <id> <modelo>", ayuda: "Pasa una tarea a otro modelo", cambia: true },
        { nombre: "decir", uso: "/decir <texto>", ayuda: "Publica en el canal común de los directores" },
        { nombre: "a", uso: "/a <agente> <texto>", ayuda: "Escribe a un agente concreto" },
    ],
    // GEN1113INT: solo lo que el bot del A1 sabe hacer hoy (peticiones_puerta.py › IMPLEMENTADAS).
    peticiones: [
        { nombre: "estado", uso: "/estado", ayuda: "Cómo va el servicio de peticiones del A1" },
        { nombre: "ayuda", uso: "/ayuda", ayuda: "Las órdenes de este puente" },
    ],
};

/**
 * Órdenes del contrato (§4.4, fila B) que el bot del A1 aún no tiene: no se ofrecen ni se envían, y se
 * dice por qué. Cuando el bot las tenga, pasan a `ORDENES.peticiones` (y a IMPLEMENTADAS en el A1).
 */
export const AUN_NO_DISPONIBLES: Partial<Record<Exclude<PuenteTelegram, "avisos-directores">, string[]>> = {
    peticiones: ["encargos", "pausa", "sigue", "cancela"],
};

export const TEXTO_AUN_NO = "Aún no disponibles: el bot de peticiones del A1 todavía no tiene estas órdenes.";

/**
 * GEN1114F · Fase 1a (contrato GEN1114 §7): escribir al puente del A1 no se enciende hasta que el A1 corra
 * la versión del repo que verifica firmas (fase 1b). La puerta además rechaza `destino: "a1"`.
 */
export const ESCRITURA_A1 = false;
export const TEXTO_A1_SIN_ESCRITURA = "Escribir a Peticiones llega cuando el A1 tenga la versión nueva.";
/** Lo que se dice a un aparato de nivel «texto» en un hilo donde escribir despierta a un agente (§3.9). */
export const TEXTO_NIVEL_TEXTO = TEXTOS_SIN_RED.nivel ?? "Desde este aparato solo puedes escribir texto en el hilo y pedir el estado. Para hablar con Hermes, aprobar tareas o pedir trabajo, emparéjalo como completo en la Mac.";
/** «Va a …»: descripción fija del destino (del código, nunca del catálogo) junto al nombre del chat. */
export function lineaVaA(fuente: FuenteEspejo, chat: ChatVisto): string {
    return `Va a ${DESTINO_DE_FUENTE[fuente]} · chat «${chat.nombre}»`;
}

const RE_ID = /^[A-Za-z0-9_.-]{2,40}$/;
const RE_MODELO = /^[a-z0-9._/:-]{3,120}$/;

/** Convierte lo escrito en una entrada para la puerta, o dice por qué no (puro). */
export function analizarEscrito(texto: string, puente: Exclude<PuenteTelegram, "avisos-directores">): { ok: true; entrada: EntradaEnvio } | { ok: false; motivo: string } {
    const fuente = `puente:${puente}` as const;
    const limpio = texto.trim();
    if (limpio === "") return { ok: false, motivo: "Escribe algo antes de enviar" };
    if (!limpio.startsWith("/")) return { ok: true, entrada: { fuente, accion: "texto", texto: limpio } };
    const [cabeza = "", ...resto] = limpio.split(/\s+/);
    const nombre = cabeza.slice(1).split("@")[0]!.toLowerCase();
    const orden = ORDENES[puente].find((o) => o.nombre === nombre);
    if (!orden && AUN_NO_DISPONIBLES[puente]?.includes(nombre)) {
        return { ok: false, motivo: `/${nombre} aún no está disponible: el bot del A1 todavía no la tiene. Ahora mismo funcionan /estado y /ayuda, y el texto suelto como petición` };
    }
    if (!orden) return { ok: false, motivo: `Orden no permitida en este puente: /${nombre}. Toca «Órdenes» para ver las que hay` };
    const sinCabeza = limpio.slice(cabeza.length).trim();
    if (nombre === "decir") {
        if (!sinCabeza) return { ok: false, motivo: "Falta el texto: /decir <texto>" };
        return { ok: true, entrada: { fuente, accion: "orden", orden: { nombre, args: [] }, texto: sinCabeza } };
    }
    if (nombre === "a") {
        const [agente = "", ...palabras] = resto;
        if (!RE_ID.test(agente) || palabras.length === 0) return { ok: false, motivo: "Uso: /a <agente> <texto>" };
        return { ok: true, entrada: { fuente, accion: "orden", orden: { nombre, args: [agente] }, texto: sinCabeza.slice(agente.length).trim() } };
    }
    if (resto.length > 10 || resto.some((a) => a.length > 120)) return { ok: false, motivo: "Demasiados argumentos (máximo 10, de 120 caracteres)" };
    if (["aprobar", "rechazar", "soltar"].includes(nombre) && (resto.length === 0 || !resto.every((a) => RE_ID.test(a)))) {
        return { ok: false, motivo: `Indica qué tareas: /${nombre} <id> [id…]` };
    }
    if (nombre === "reasignar" && (resto.length !== 2 || !RE_ID.test(resto[0]!) || !RE_MODELO.test(resto[1]!))) {
        return { ok: false, motivo: "Uso: /reasignar <id> <modelo>" };
    }
    return { ok: true, entrada: { fuente, accion: "orden", orden: { nombre, args: resto } } };
}

// ── Tarjeta de un mensaje del puente ─────────────────────────────────────────

function TarjetaPuente({ mensaje: m, ahora }: { mensaje: RegistroEspejo; ahora: number }) {
    const esAlex = m.rol === "alex";
    const aviso = m.tipo === "aviso";
    return (
        <article
            data-testid="mensaje-puente"
            className={cn(
                "max-w-[92%] rounded-xl border p-3 text-xs sm:max-w-[85%]",
                esAlex ? "ml-auto border-cyan-400/30 bg-cyan-500/10" : aviso ? "mr-auto border-amber-400/35 bg-amber-500/10" : "mr-auto border-sky-500/20 bg-zinc-900/70",
            )}
        >
            <header className="flex flex-wrap items-center gap-x-2 gap-y-1 text-zinc-400">
                <span className={cn("font-semibold", esAlex ? "text-cyan-200" : aviso ? "text-amber-100" : "text-sky-200")}>{esAlex ? "Tú" : nombreDeAutor(m.de)}</span>
                {llegoPorGenesis(m) ? <span className="rounded border border-cyan-400/30 bg-cyan-400/15 px-1.5 py-0.5 text-[10px] text-cyan-100">vía Genesis en Astraura</span> : null}
                {aviso ? <span className="rounded border border-amber-400/40 bg-amber-500/15 px-1.5 py-0.5 text-[10px] text-amber-100">aviso</span> : null}
                <span className="ml-auto text-[10px] opacity-80">{horaMensaje(m.t, ahora)}</span>
            </header>
            <p className={cn("mt-2 whitespace-pre-line break-words [overflow-wrap:anywhere]", esAlex ? "text-cyan-50" : "text-zinc-100")}>{m.texto}</p>
        </article>
    );
}

// ── El hilo ──────────────────────────────────────────────────────────────────

export interface HiloPuenteProps {
    cliente: ClienteChatsGenesis;
    puente: PuenteTelegram;
    esDueno: boolean;
    /** GEN1114F: la clave de este aparato (undefined = aún se está leyendo; null = no hay). */
    aparato?: AparatoLocal | null;
    /** GEN1114F: el catálogo de nombres (de él sale el chat que se firma). */
    catalogo?: CatalogoCanon | null;
    /** GEN1114F: la tarjeta de emparejar avisa cuando cambia el aparato. */
    onAparato?: (a: AparatoLocal | null) => void;
}

const PISTA: Record<PuenteTelegram, string> = {
    "hermes-avisos": "Texto suelto: un mensaje a Hermes en su sesión de dirección (no la de Telegram).",
    peticiones: "Texto suelto: una petición para el A1 (NotebookLM o una respuesta escrita). La respuesta llega aquí, no a Telegram. Los encargos de varias horas aún no están conectados.",
    "avisos-directores": "Canal de avisos: solo lectura. Lo que algunos scripts mandan solo a Telegram aún no llega aquí.",
};

export function HiloPuente({ cliente, puente, esDueno, aparato, catalogo = null, onAparato }: HiloPuenteProps) {
    const nombre = nombreDeChat(catalogo, `puente:${puente}`).nombre;
    // A y B son solo para dueños (§4.2): sin rol de dueño ni se pide la copia.
    if (puente !== "avisos-directores" && !esDueno) {
        return (
            <section aria-label={nombre} data-testid="hilo-puente" className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-white/5 bg-black/20 p-6 text-center">
                <Lock className="size-5 text-white/40" aria-hidden />
                <p className="max-w-sm text-[13px] text-white/60">«{nombre}» solo lo puede leer y usar un dueño de MetaGenesis.</p>
            </section>
        );
    }
    return <HiloPuenteAbierto cliente={cliente} puente={puente} esDueno={esDueno} aparato={aparato} catalogo={catalogo} onAparato={onAparato} />;
}

function HiloPuenteAbierto({ cliente, puente, esDueno, aparato, catalogo, onAparato }: {
    cliente: ClienteChatsGenesis;
    puente: PuenteTelegram;
    esDueno: boolean;
    aparato: AparatoLocal | null | undefined;
    catalogo: CatalogoCanon | null;
    onAparato?: (a: AparatoLocal | null) => void;
}) {
    const fuente = `puente:${puente}` as FuenteEspejo;
    // El nombre que se ve ES el que se firma: los dos salen del mismo chat del catálogo.
    const firmable = chatParaFirmar(catalogo, fuente);
    const respaldo = nombreDeChat(catalogo, fuente);
    const nombre = firmable?.nombre ?? respaldo.nombre;
    const provisional = firmable ? firmable.provisional : respaldo.provisional;
    const chatVisto: ChatVisto | null = firmable ? { id: firmable.id, nombre: firmable.nombre } : null;
    const [info, setInfo] = useState(false);
    const feed = useFeedEspejo(cliente, fuente);
    // (DIR1125X) El canal Audiovisual (@StarSeed_Design_bot) vive en la Mac (`director/audiovisual.jsonl`); la Mac lo
    // sube a «direccion» marcado (DIR1125W) porque `puente:peticiones` solo lo escribe el A1. Aquí se juntan las dos.
    const canalMac = puente === "peticiones" ? "audiovisual" : null;
    const feedMac = useFeedEspejo(cliente, canalMac ? "direccion" : null);
    const registros = useMemo(
        () =>
            canalMac
                ? fusionarFeed(
                      feed.registros,
                      feedMac.registros.filter((r) => (r as { canalEspecializado?: string }).canalEspecializado === canalMac),
                  ) as RegistroEspejo[]
                : feed.registros,
        [canalMac, feed.registros, feedMac.registros],
    );
    const latido = feed.latido ?? (canalMac ? feedMac.latido : null);
    const emparejado = aparato?.estado === "emparejado" ? aparato : null;
    const { envios, enviar, quitar } = useEnvios(cliente, emparejado ? emparejado.codigo.split("-")[0] : null);
    const ahora = useAhora(1000);
    const { logRef, compositorRef, pegadoRef, pegado, bajar, alDesplazar } = useTecladoVisible();
    const origen = puente === "peticiones" ? "a1" : "mac";
    // (DIR1125X) Si el A1 no late pero la copia de la Mac sí, la cabecera dice la verdad: «desde la Mac».
    const origenLatido = canalMac && !feed.latido && feedMac.latido ? "mac" : origen;
    const soloLectura = puente === "avisos-directores";
    const perfilCanal = canalPorPuenteAstraura(puente);
    // GEN1201V · herramientas propias del canal y filtros del hilo (búsqueda y autor).
    const idCanal: IdCanalGenesis = perfilCanal?.id ?? (puente === "avisos-directores" ? "avisos" : "general");
    const accionesCanal = useMemo(() => accionesDeCanal(idCanal), [idCanal]);
    const [busqueda, setBusqueda] = useState("");
    const [autor, setAutor] = useState<FiltroAutor>("todos");
    const [pantalla, setPantalla] = useState(false);
    const [adjuntos, setAdjuntos] = useState<string[]>([]);
    const [detalle, setDetalle] = useState<AccionCanal | null>(null);
    const visibles = useMemo(() => buscarEnMensajes(filtrarPorAutor(registros, autor), busqueda), [registros, autor, busqueda]);
    const ultimo = registros[registros.length - 1];
    const firma = `${ultimo?.id ?? ""}:${ultimo?.texto.length ?? 0}:${envios.length}`;
    useEffect(() => {
        if (pegadoRef.current && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
    }, [firma, pegadoRef, logRef]);

    return (
        <MarcoPantallaCompleta abierta={pantalla} onCerrar={() => setPantalla(false)} titulo={nombre}>
        <section aria-label={nombre} data-testid="hilo-puente" data-pantalla-completa={pantalla ? "si" : "no"} className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
            <CabeceraChat nombre={nombre} provisional={provisional} onInfo={() => setInfo(true)} />
            <CabeceraEspejo latido={latido} fallo={feed.fallo} cargado={feed.cargado} origen={origenLatido} queEs="puente" ahora={ahora} onReintentar={feed.releer} />
            <CabeceraCanal
                dataTestid="cabecera-especializada-puente"
                titulo={perfilCanal ? `${perfilCanal.nombreCorto} · ${perfilCanal.botTelegram}` : "Avisos de los directores"}
                resumen={perfilCanal ? perfilCanal.rol : "Solo lectura: lo que los directores publican en este canal."}
                acciones={accionesCanal}
                onAccion={(a) => setDetalle(a)}
                soloLectura={canalSoloLectura(idCanal) || soloLectura}
                tono={perfilCanal?.tono ?? "neutral"}
            />
            <BarraHilo
                busqueda={busqueda}
                onBuscar={setBusqueda}
                autor={autor}
                onAutor={setAutor}
                pantallaCompleta={pantalla}
                onPantallaCompleta={() => setPantalla((v) => !v)}
                onAdjuntar={(nombres) => setAdjuntos((previos) => [...previos, ...nombres.filter((n) => !previos.includes(n))])}
                onQuitarAdjunto={(n) => setAdjuntos((previos) => previos.filter((x) => x !== n))}
                adjuntos={adjuntos}
            />
            <div className="relative flex min-h-0 flex-1 flex-col">
                <div ref={logRef} role="log" aria-label={`Mensajes de ${nombre}`} onScroll={alDesplazar} className="flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain rounded-xl border border-white/5 bg-black/20 p-2">
                    <div className="mt-auto flex flex-col gap-2">
                        {feed.cargado && visibles.length === 0 ? (
                            <p data-testid="hilo-vacio" className="p-2 text-[12px] text-white/50">
                                {registros.length > 0
                                    ? `Nada en «${nombre}» con estos filtros (hay ${registros.length} mensajes sin filtrar).`
                                    : latido
                                        ? `Sin mensajes en la copia de «${nombre}» (último latido: ${horaMensaje(latido.t, ahora)}).`
                                        : feed.fallo ? "Sin copia que mostrar." : `La puerta del A1 aún no tiene ninguna copia de «${nombre}».`}
                            </p>
                        ) : null}
                        {visibles.map((m) => <TarjetaPuente key={m.id} mensaje={m} ahora={ahora} />)}
                        {envios.map((e) => <TarjetaEnvio key={e.clave} envio={e} ahora={ahora} destino={origen} onQuitar={quitar} />)}
                    </div>
                </div>
                {!pegado ? <BotonBajar onClick={bajar} /> : null}
            </div>
            <div ref={compositorRef} className="shrink-0 pb-[env(safe-area-inset-bottom)]">
                {soloLectura ? (
                    <p className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] leading-snug text-white/55">{PISTA[puente]}</p>
                ) : puente === "peticiones" && !ESCRITURA_A1 ? (
                    <p data-testid="a1-sin-escritura" className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] leading-snug text-white/60">{TEXTO_A1_SIN_ESCRITURA} Mientras tanto, aquí se lee y en Telegram sigue funcionando.</p>
                ) : aparato === undefined ? (
                    <p role="status" className="rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] text-white/55">Comprobando la clave de este aparato…</p>
                ) : !emparejado ? (
                    <EmparejarAparato alCambiar={onAparato} />
                ) : !chatVisto ? (
                    <p data-testid="sin-chat-firmable" className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-3 py-2.5 text-[12px] leading-snug text-amber-100">
                        Aún no se puede escribir aquí: la Mac no ha publicado el nombre real de este puente, y la Mac solo acepta lo que va firmado con el nombre que tiene ella.
                    </p>
                ) : (
                    <CompositorPuente
                        puente={puente}
                        chat={chatVisto}
                        nivel={emparejado.nivel}
                        esDueno={esDueno}
                        onEnviar={async (entrada, texto) => {
                            bajar();
                            return enviar(entrada, texto, chatVisto);
                        }}
                    />
                )}
            </div>
            <Hoja titulo="Información del chat" abierta={info} onCerrar={() => setInfo(false)} completa>
                <InfoChat chat={chatDeFuente(catalogo, fuente)} claveGen1113={fuente} esDueno={esDueno} />
            </Hoja>
            <Hoja titulo={detalle ? detalle.etiqueta : "Herramienta del canal"} abierta={detalle !== null} onCerrar={() => setDetalle(null)}>
                {detalle ? (
                    <div className="flex flex-col gap-2 px-1 py-1 text-[12.5px] leading-relaxed text-white/75">
                        <p>{detalle.descripcion}</p>
                        {detalle.requiereConfirmacion ? (
                            <p className="rounded-lg border border-amber-400/35 bg-amber-500/10 px-2.5 py-1.5 text-[11.5px] text-amber-100">
                                Nada se ejecuta sin tu aprobación explícita: esta herramienta no gasta créditos ni publica por sí sola.
                            </p>
                        ) : (
                            <p className="text-[11.5px] text-white/45">Se consulta en este canal; no cambia nada ni gasta cuota.</p>
                        )}
                        <p className="text-[11.5px] text-white/45">Para ejecutarla de verdad, usa el cuadro de texto o la orden del puente cuando corresponda.</p>
                    </div>
                ) : null}
            </Hoja>
        </section>
        </MarcoPantallaCompleta>
    );
}

/** Las órdenes que se ofrecen desde un aparato de este nivel (§3.6: «texto» solo lo que no despierta a nadie). */
export function ordenesOfrecidas(puente: Exclude<PuenteTelegram, "avisos-directores">, nivel: "texto" | "completo"): OrdenPuente[] {
    const fuente = `puente:${puente}` as const;
    return ORDENES[puente].filter((o) => nivel === "completo" || riesgoDeEntrada({ fuente, accion: "orden", orden: { nombre: o.nombre, args: [] } }) === "bajo");
}

function CompositorPuente({ puente, chat, nivel, onEnviar }: {
    puente: Exclude<PuenteTelegram, "avisos-directores">;
    chat: ChatVisto;
    nivel: "texto" | "completo";
    esDueno: boolean;
    onEnviar: (entrada: EntradaEnvio, texto: string) => Promise<{ ok: true } | { ok: false; motivo: string }>;
}) {
    if (nivel === "texto") return <CompositorPuenteTexto puente={puente} onEnviar={onEnviar} />;
    return <CompositorPuenteCompleto puente={puente} chat={chat} onEnviar={onEnviar} />;
}

/**
 * Nivel «texto» (§3.9): ni texto suelto (iría a Hermes o a los agentes del A1) ni órdenes que cambian;
 * solo las de lectura, cada una con su botón (el toque es la acción que dice qué se envía).
 */
function CompositorPuenteTexto({ puente, onEnviar }: {
    puente: Exclude<PuenteTelegram, "avisos-directores">;
    onEnviar: (entrada: EntradaEnvio, texto: string) => Promise<{ ok: true } | { ok: false; motivo: string }>;
}) {
    const [aviso, setAviso] = useState<string | null>(null);
    const [enviando, setEnviando] = useState(false);
    const fuente = `puente:${puente}` as const;
    const ofrecidas = ordenesOfrecidas(puente, "texto");
    return (
        <div data-testid="compositor-puente" data-nivel="texto" className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2 backdrop-blur-sm">
            {/* GEN1114INT · hallazgo 16: aviso si el reloj del aparato difiere del de la puerta. */}
            <AvisoReloj desfaseMs={desfaseRelojMs()} />
            {aviso ? <p role="alert" data-testid="aviso-envio" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-[11.5px] text-rose-100">{aviso}</p> : null}
            <p data-testid="aviso-nivel" className="px-1 text-[11.5px] leading-snug text-white/60">{TEXTO_NIVEL_TEXTO}</p>
            <div role="group" aria-label="Órdenes de lectura" className="flex flex-wrap gap-1.5">
                {ofrecidas.map((o) => (
                    <button
                        key={o.nombre}
                        type="button"
                        disabled={enviando}
                        title={o.ayuda}
                        onClick={async () => {
                            setEnviando(true);
                            const r = await onEnviar({ fuente, accion: "orden", orden: { nombre: o.nombre, args: [] } }, `/${o.nombre}`);
                            setEnviando(false);
                            setAviso(r.ok ? null : r.motivo);
                        }}
                        className="flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/30 bg-zinc-900 px-3 text-xs text-sky-200 hover:border-sky-400 disabled:opacity-40"
                    >
                        <SquareTerminal className="size-3.5" aria-hidden /> /{o.nombre}
                    </button>
                ))}
            </div>
        </div>
    );
}

function CompositorPuenteCompleto({ puente, chat, onEnviar }: {
    puente: Exclude<PuenteTelegram, "avisos-directores">;
    chat: ChatVisto;
    onEnviar: (entrada: EntradaEnvio, texto: string) => Promise<{ ok: true } | { ok: false; motivo: string }>;
}) {
    const [texto, setTexto] = useState("");
    const [aviso, setAviso] = useState<string | null>(null);
    const [enviando, setEnviando] = useState(false);
    const [hoja, setHoja] = useState(false);
    const areaRef = useRef<HTMLTextAreaElement | null>(null);

    // «Va a …» antes de enviar algo que despierta a un agente (§3.9), con la descripción fija del código.
    const analizado = texto.trim() ? analizarEscrito(texto, puente) : null;
    const vaA = analizado?.ok && riesgoDeEntrada(analizado.entrada) === "alto" ? lineaVaA(`puente:${puente}`, chat) : null;

    const mandar = async (escrito: string, limpiarAlFinal: boolean) => {
        const r = analizarEscrito(escrito, puente);
        if (!r.ok) { setAviso(r.motivo); return; }
        setEnviando(true);
        const hecho = await onEnviar(r.entrada, escrito.trim());
        setEnviando(false);
        setAviso(hecho.ok ? null : hecho.motivo);
        if (hecho.ok && limpiarAlFinal) setTexto("");
    };

    return (
        <div data-testid="compositor-puente" className="flex flex-col gap-2 rounded-2xl border border-white/10 bg-white/[0.03] p-2 backdrop-blur-sm">
            <AvisoReloj desfaseMs={desfaseRelojMs()} />   {/* GEN1114INT · hallazgo 16 */}
            {aviso ? <p role="alert" data-testid="aviso-envio" className="rounded-lg border border-rose-400/30 bg-rose-500/10 px-2.5 py-1.5 text-[11.5px] text-rose-100">{aviso}</p> : null}
            <p className="px-1 text-[11px] leading-snug text-white/45">{PISTA[puente]}</p>
            {vaA ? (
                <p data-testid="linea-va-a" className="flex items-start gap-1.5 rounded-lg border border-violet-400/25 bg-violet-500/10 px-2.5 py-1.5 text-[11.5px] leading-snug text-violet-100">
                    <Route className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                    <span className="min-w-0 break-words [overflow-wrap:anywhere]">{vaA}</span>
                </p>
            ) : null}
            <textarea
                ref={areaRef}
                rows={1}
                value={texto}
                aria-label="Mensaje u orden para el puente"
                placeholder="Escribe o usa una orden: /estado"
                onChange={(e) => {
                    setTexto(e.target.value);
                    e.target.style.height = "auto";
                    e.target.style.height = `${Math.min(176, Math.max(44, e.target.scrollHeight))}px`;
                }}
                onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (!enviando) void mandar(texto, true); }
                }}
                className="max-h-44 min-h-[44px] w-full resize-none rounded-xl border border-white/10 bg-background/50 px-3.5 py-2.5 text-[15px] leading-6 text-white placeholder:text-white/40 focus:border-sky-400/50 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
            />
            <div className="flex min-w-0 items-center gap-2">
                <button type="button" onClick={() => setHoja(true)} className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-sky-500/30 bg-zinc-900 px-2.5 text-xs text-sky-200 hover:border-sky-400">
                    <SquareTerminal className="size-3.5" aria-hidden /> Órdenes
                </button>
                <button type="button" disabled={enviando} onClick={() => void mandar("/ayuda", false)} className="flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 px-2.5 text-xs text-white/70 hover:bg-white/10 hover:text-white disabled:opacity-40">
                    <HelpCircle className="size-3.5" aria-hidden /> /ayuda
                </button>
                <button type="button" aria-label="Enviar" disabled={enviando || !texto.trim()} onClick={() => void mandar(texto, true)} className="ml-auto flex h-10 w-12 shrink-0 cursor-pointer items-center justify-center rounded-lg bg-sky-600 text-white transition-colors hover:bg-sky-500 disabled:opacity-40">
                    <Send className="size-4" />
                </button>
            </div>
            <Hoja titulo="Órdenes del puente" abierta={hoja} onCerrar={() => setHoja(false)}>
                <ul className="flex flex-col gap-0.5">
                    {ORDENES[puente].map((o) => (
                        <li key={o.nombre}>
                            <button
                                type="button"
                                onClick={() => {
                                    setHoja(false);
                                    setTexto(`/${o.nombre} `);
                                    queueMicrotask(() => areaRef.current?.focus());
                                }}
                                className="flex w-full cursor-pointer flex-col items-start gap-1 rounded-xl px-3 py-2.5 text-left hover:bg-white/[0.05]"
                            >
                                <code className="max-w-full break-words rounded bg-white/[0.06] px-1.5 py-0.5 text-[12px] text-sky-200">{o.uso}</code>
                                <span className="min-w-0 text-[12px] leading-snug text-white/65">
                                    {o.ayuda}
                                    {o.cambia ? <span className="block text-[11px] text-amber-200/80">Cambia algo: caduca a los 30 min si nadie la recoge.</span> : null}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
                {AUN_NO_DISPONIBLES[puente]?.length ? (
                    <div data-testid="ordenes-aun-no" className="mx-1 mt-2 rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2.5 text-[12px] leading-snug text-white/55">
                        <p>{TEXTO_AUN_NO}</p>
                        <p className="mt-1 break-words text-white/40">{AUN_NO_DISPONIBLES[puente]!.map((n) => `/${n}`).join(" · ")}</p>
                    </div>
                ) : null}
            </Hoja>
        </div>
    );
}
