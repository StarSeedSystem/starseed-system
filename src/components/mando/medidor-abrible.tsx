"use client";

/**
 * Medidor abrible — la pastilla de la cabecera que ahora se abre (2026-09-15).
 *
 * Antes cada medidor decía un número y te dejaba solo: «23 bloqueadas» y a
 * buscarte la vida. Ahora se abre y enseña cuáles, por qué, y qué puedes hacer
 * con cada una.
 *
 * Decisiones que no son de gusto:
 *   · El detalle se pide SOLO al abrir. Ocho peticiones al montar la página es lo
 *     contrario de «que no ocupe muchos recursos».
 *   · Confirmación en dos pasos en el propio botón, nunca `window.confirm`: ese
 *     bloquea el hilo y congela todo Genesis mientras está abierto.
 *   · Un reintento sin describir el cambio no se puede enviar. Sería el mismo
 *     intento y fallaría exactamente igual.
 *   · Título, valor y botones CENTRADOS (lo pidió Alex). Las filas del panel van
 *     alineadas a la izquierda a propósito: son datos que se leen en columna y
 *     centrarlos los vuelve ilegibles. No lo «arregles».
 */

import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { ChevronDown, Loader2 } from "lucide-react";

import { BloqueadasPanel, itemDesdeFilaMedidor } from "@/components/mando/bloqueadas-panel";
import { BloqueadasGrupos, CadenasBloqueadas } from "@/components/mando/bloqueadas-grupos";
import { InterruptorAutopublicacion } from "@/components/mando/interruptor-autopublicacion";
import { EnMarchaAhora } from "@/components/mando/en-marcha-ahora"; // MED1111E
import type { EnMarcha } from "@/lib/mando/en-marcha"; // MED1111E
import { PanelImaginacion } from "@/components/mando/panel-imaginacion";
import { PanelVersiones } from "@/components/mando/panel-versiones";
import { PanelPruebas } from "@/components/mando/panel-pruebas"; // PRB1111V
import { SugerenciasPotentes } from "@/components/mando/sugerencias-potentes";
import { BotonReparar, ResultadoReparacion, useReparacion } from "@/components/mando/reparar-medidor";
import { ResumenUsb } from "@/components/mando/resumen-usb"; // USV1223B
import { SeccionPlegable } from "@/components/mando/seccion-plegable";
import type { AccionMedidor, ClaveMedidor, DetalleMedidor, FilaMedidor } from "@/lib/mando/medidores";
import type { AmbitoPropuesta } from "@/lib/mando/imaginacion-tipos";

export type TonoMedidor = "normal" | "aviso" | "peligro" | "ok";

/** Salud de una fila, cuando el servidor la trae: nota de 1 a 10 más el porqué. */
type SaludFila = {
    salud?: number;
    senal?: "bien" | "vigilar" | "mal";
    motivo?: string;
};

const PUNTO_SENAL: Record<NonNullable<SaludFila["senal"]>, string> = {
    bien: "bg-emerald-400",
    vigilar: "bg-amber-400",
    mal: "bg-rose-400",
};

/** «hace 3 min» a partir de una fecha ISO; «—» si no es hora válida. */
function haceMinutos(iso: string | null | undefined): string | null {
    if (!iso) return null;
    const ms = Date.parse(iso);
    if (Number.isNaN(ms)) return null;
    const min = Math.max(0, Math.round((Date.now() - ms) / 60_000));
    return min < 1 ? "hace menos de 1 min" : `hace ${min} min`;
}

const NEON: Record<TonoMedidor, string> = {
    normal: "mc-neon",
    aviso: "mc-neon--aviso",
    peligro: "mc-neon--peligro",
    ok: "mc-neon--ok",
};

const TEXTO: Record<TonoMedidor, string> = {
    normal: "text-white/85",
    aviso: "text-amber-200",
    peligro: "text-rose-200",
    ok: "text-emerald-200",
};

/** Un botón de acción: rojo y a dos clics si borra; con campo si pide texto. */
function BotonAccion({
    accion,
    fila,
    alAccionar,
}: {
    accion: AccionMedidor;
    fila?: FilaMedidor;
    alAccionar: (a: AccionMedidor, f: FilaMedidor | undefined, texto: string) => Promise<void>;
}) {
    const [confirmando, setConfirmando] = useState(false);
    const [pidiendo, setPidiendo] = useState(false);
    const [texto, setTexto] = useState("");
    const [ocupado, setOcupado] = useState(false);

    const ejecutar = useCallback(async () => {
        setOcupado(true);
        try {
            await alAccionar(accion, fila, texto);
        } finally {
            setOcupado(false);
            setConfirmando(false);
            setPidiendo(false);
            setTexto("");
        }
    }, [accion, alAccionar, fila, texto]);

    if (accion.pideTexto && pidiendo) {
        return (
            <span className="inline-flex flex-wrap items-center gap-1.5">
                <input
                    autoFocus
                    value={texto}
                    onChange={(e) => setTexto(e.target.value)}
                    placeholder={accion.pideTexto}
                    aria-label={accion.pideTexto}
                    className="min-w-56 flex-1 rounded-md border border-white/15 bg-black/40 px-2 py-1 text-[11px] text-white/90 outline-none focus:border-cyan-300/50"
                />
                <button
                    type="button"
                    disabled={!texto.trim() || ocupado}
                    onClick={() => void ejecutar()}
                    className="mc-alzar cursor-pointer rounded-md border border-cyan-300/40 bg-cyan-400/10 px-2 py-1 text-[11px] text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    Enviar
                </button>
                <button
                    type="button"
                    onClick={() => setPidiendo(false)}
                    className="cursor-pointer rounded-md border border-white/10 px-2 py-1 text-[11px] text-white/50"
                >
                    Cancelar
                </button>
            </span>
        );
    }

    const peligrosa = accion.destructiva;
    return (
        <button
            type="button"
            disabled={ocupado}
            onClick={() => {
                if (accion.pideTexto) return setPidiendo(true);
                if (peligrosa && !confirmando) return setConfirmando(true);
                void ejecutar();
            }}
            onBlur={() => setConfirmando(false)}
            className={`mc-alzar mc-centrado cursor-pointer rounded-md border px-2 py-1 text-[11px] ${
                peligrosa
                    ? confirmando
                        ? "border-rose-400/70 bg-rose-500/25 text-rose-100"
                        : "border-rose-400/30 bg-rose-500/10 text-rose-200"
                    : "border-white/15 bg-white/5 text-white/75"
            }`}
        >
            {ocupado ? "…" : confirmando ? "¿Seguro?" : accion.texto}
        </button>
    );
}

/**
 * LA PASTILLA. Solo la tarjeta: ni abre nada por su cuenta ni contiene el panel.
 *
 * (2026-09-15) Antes el panel colgaba DENTRO de la pastilla, y la pastilla vivía en
 * una fila que se envuelve. Al abrir uno, la tarjeta pasaba de 8 rem a 30 y
 * reorganizaba toda la cabecera: huecos enormes, medidores saltando de sitio. El
 * panel ahora se pinta UNA vez, debajo de la rejilla entera, y a lo ancho.
 */
export function PastillaMedidor({
    clave,
    titulo,
    valor,
    detalle,
    tono = "normal",
    abierto = false,
    alPulsar,
    alClic,
    cargando = false,
    valorLargo = false,
}: {
    /** Sin `clave` la pastilla NO se abre: es informativa y se nota (no lleva chevrón). */
    clave?: ClaveMedidor;
    titulo: string;
    valor: string;
    detalle?: string;
    tono?: TonoMedidor;
    abierto?: boolean;
    alPulsar?: (clave: ClaveMedidor) => void;
    /** Acción propia para las pastillas que no abren panel (p. ej. abrir Drive). */
    alClic?: () => void;
    /** (2026-09-23) Algo está en marcha detrás (p. ej. publicando): giro junto al valor. */
    cargando?: boolean;
    /** PRB1111V: el valor es una frase (el resumen de las pruebas): se parte en líneas en vez de cortarse. */
    valorLargo?: boolean;
}) {
    const pulsable = Boolean(clave || alClic);
    const contenido = (
        <>
            <span className="max-w-full truncate text-[10px] uppercase tracking-wider text-white/45">{titulo}</span>
            {/* (2026-10-09) Un valor largo (el título entero de una ola) hacía una pastilla cuatro
                veces más alta que sus vecinas: el valor va en una línea y lo largo, al detalle. */}
            <span
                title={valorLargo ? valor : undefined}
                className={
                    valorLargo
                        ? `line-clamp-3 max-w-full break-words text-center text-sm font-semibold leading-tight ${TEXTO[tono]}`
                        : `inline-flex max-w-full items-center gap-1.5 truncate text-lg font-semibold leading-tight ${TEXTO[tono]}`
                }
            >
                {cargando ? <Loader2 className="h-3.5 w-3.5 animate-spin text-cyan-200" aria-label="en marcha" /> : null}
                {valor}
            </span>
            {detalle ? (
                <span className="line-clamp-2 text-[10px] leading-snug text-white/45">{detalle}</span>
            ) : null}
            {clave ? (
                <ChevronDown
                    aria-hidden
                    className={`h-3 w-3 shrink-0 text-white/30 transition-transform duration-200 ${abierto ? "rotate-180" : ""}`}
                />
            ) : null}
        </>
    );
    const clases = `mc-cristal mc-centrado flex h-full min-h-[5.5rem] w-full flex-col items-center justify-center gap-0.5 px-3 py-2 ${
        pulsable ? "mc-alzar cursor-pointer" : ""
    } ${abierto ? "ring-1 ring-cyan-300/40" : ""} ${NEON[tono]}`;

    if (!pulsable) return <div className={clases}>{contenido}</div>;

    return (
        <button
            type="button"
            {...(clave ? { "aria-expanded": abierto, "aria-controls": "panel-medidor" } : {})}
            onClick={() => (clave ? alPulsar?.(clave) : alClic?.())}
            className={clases}
        >
            {contenido}
        </button>
    );
}

/** Estados que piden atención: su chip y su «porqué» van en ámbar o rojo, el resto en neutro. */
const ESTADO_PROBLEMA = /sin escribir|sin proceso|sin salida|fallo|rechaz|conflicto|caíd|muert|colgad|agotad|sin cupo|interrumpid/i;

/**
 * Color del chip de estado. (2026-10-09) Todos los chips eran grises: «escribiendo» y «sin
 * proceso» se leían igual. Verde = trabaja, cian = comprueba, gris = espera, ámbar/rojo = mirar.
 */
function claseDeEstado(estado: string): string {
    if (/^(escribiendo|corrigiendo|vivo|integrada|hecho|ok|soñando|trabajando fuera)/i.test(estado))
        return "border-emerald-300/30 bg-emerald-400/10 text-emerald-200";
    if (/comprobando|verificando|probando|revisando|en curso/i.test(estado)) return "border-cyan-300/30 bg-cyan-400/10 text-cyan-100";
    if (/sin proceso|fallo|rechaz|conflicto|caíd|muert|sin salida/i.test(estado)) return "border-rose-300/35 bg-rose-400/10 text-rose-200";
    if (ESTADO_PROBLEMA.test(estado)) return "border-amber-300/35 bg-amber-400/10 text-amber-200";
    return "border-white/10 text-white/50";
}

/** Un grupo de filas del panel por estado (UIG1029E). */
export interface GrupoDeFilas<T extends { estado?: string } = FilaMedidor> {
    estado: string;
    titulo: string;
    resumen: string;
    filas: T[];
}

/** «en curso» → «En curso»: el estado tal y como lo lee una persona. */
function capitalizar(texto: string): string {
    return texto.charAt(0).toUpperCase() + texto.slice(1);
}

/** Id estable para `aria-controls` y `localStorage`: sin espacios ni acentos. */
export function slugEstado(estado: string): string {
    return estado
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "") || "sin-estado";
}

/**
 * Agrupa las filas por su estado, que es lo que las separa de verdad: en una
 * misma ventana conviven lo que escribe, lo que espera y lo que falló. Primero
 * lo que pide atención; después, lo más numeroso. El orden dentro del grupo no
 * se toca: viene del servidor con el turno real.
 */
export function agruparFilasPorEstado<T extends { estado?: string } = FilaMedidor>(
    filas: readonly T[],
): GrupoDeFilas<T>[] {
    const porEstado = new Map<string, T[]>();
    for (const fila of filas) {
        const estado = (fila.estado ?? "").trim() || "sin estado";
        const lista = porEstado.get(estado) ?? [];
        lista.push(fila);
        porEstado.set(estado, lista);
    }
    return [...porEstado.entries()]
        .map(([estado, grupo]) => ({
            estado,
            titulo: capitalizar(estado),
            resumen: `${grupo.length} ${grupo.length === 1 ? "fila" : "filas"} en ${estado}`,
            filas: grupo,
        }))
        .sort((a, b) => {
            const problema =
                Number(ESTADO_PROBLEMA.test(b.estado)) - Number(ESTADO_PROBLEMA.test(a.estado));
            return problema || b.filas.length - a.filas.length || a.estado.localeCompare(b.estado, "es");
        });
}

function FichaFila({
    f,
    ejecutar,
}: {
    f: FilaMedidor;
    ejecutar: (a: AccionMedidor, f: FilaMedidor | undefined, texto: string) => Promise<void>;
}) {
    return (
        <li className="rounded-lg border border-white/10 bg-black/25 p-2 text-left">
            <p className="flex flex-wrap items-baseline gap-1.5">
                <span className="font-mono text-[11px] text-cyan-200/90">{f.id}</span>
                {f.estado ? (
                    <span className={`rounded-full border px-1.5 text-[10px] ${claseDeEstado(f.estado)}`}>
                        {f.estado}
                    </span>
                ) : null}
            </p>
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-white/80">{f.titulo}</p>

            {typeof f.porcentaje === "number" ? (
                <p className="mt-1 flex items-center gap-1.5">
                    <span
                        className="mc-barra h-1 flex-1 overflow-hidden rounded-full bg-white/10"
                        role="progressbar"
                        aria-valuenow={f.porcentaje}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`Avance de ${f.id}`}
                    >
                        <i
                            className={`block h-full rounded-full ${
                                f.porcentaje === 0 ? "bg-white/25" : "bg-cyan-400/80"
                            }`}
                            style={{ transform: `scaleX(${Math.max(0.02, f.porcentaje / 100)})` }}
                        />
                    </span>
                    {/* (2026-10-09) «17 %» a secas no decía nada: si hay etapa, se dice la etapa. */}
                    {f.etapa ? (
                        <span className="shrink-0 text-[10px] text-cyan-200/70">{f.etapa}</span>
                    ) : (
                        <span className="w-14 shrink-0 text-right text-[10px] tabular-nums text-white/55">
                            {f.porcentaje} %
                        </span>
                    )}
                </p>
            ) : null}

            {(() => {
                const s = f as FilaMedidor & SaludFila;
                return typeof s.salud === "number" ? (
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-white/60">
                        <span
                            aria-hidden
                            className={`inline-block h-1.5 w-1.5 rounded-full ${PUNTO_SENAL[s.senal ?? "vigilar"]}`}
                        />
                        <span className="tabular-nums">salud {s.salud}/10</span>
                        {s.motivo ? <span className="text-white/40">· {s.motivo}</span> : null}
                    </p>
                ) : null;
            })()}
            {f.porque ? (
                <p
                    className={`mt-0.5 text-[10px] leading-relaxed ${
                        ESTADO_PROBLEMA.test(f.estado ?? "") ? "text-amber-200/80" : "text-white/55"
                    }`}
                >
                    {f.porque}
                </p>
            ) : null}
            {f.quien || f.desde ? (
                <p className="mt-0.5 text-[10px] text-white/35">
                    {[f.quien, f.desde].filter(Boolean).join(" · ")}
                </p>
            ) : null}
            <FichaDesplegable f={f} />
            {f.acciones.length ? (
                <p className="mt-1.5 flex flex-wrap gap-1.5">
                    {f.acciones.map((a) => (
                        <BotonAccion key={`${f.id}-${a.clase}`} accion={a} fila={f} alAccionar={ejecutar} />
                    ))}
                </p>
            ) : null}
        </li>
    );
}

/** Las sub-líneas de la ficha: sangradas bajo la etiqueta que las encabeza. */
const SANGRADAS = new Set(["·", "✓", "↳ no pudo"]);

/**
 * La ficha de una fila, CERRADA por defecto.
 *
 * (2026-09-22, pedido por Alex) Cada agente y cada tarea traen ahora una ficha larga:
 * modelo, entorno, worktree, rama, archivos que toca, enrutado, historial… Son muchas
 * líneas, y la lista tiene que seguir leyéndose de un vistazo, así que se despliega a
 * petición con un `<details>` nativo: sin estado en React, sin JavaScript, y accesible
 * con teclado desde el primer día.
 */
function FichaDesplegable({ f }: { f: FilaMedidor }) {
    // Los datos llegan del detalle del medidor; no inventamos nada: si no hay
    // ficha, no se pinta nada aunque llegue historial: la fila debe conservar
    // exactamente su aspecto anterior cuando no trae el detalle ampliado.
    const ficha = f.ficha ?? [];
    const historial = f.historial ?? [];
    if (!ficha.length) return null;
    return (
        <details className="group mt-1">
            <summary className="cursor-pointer list-none text-[10px] text-cyan-200/60 transition hover:text-cyan-200/90">
                <span className="inline-block transition group-open:rotate-90" aria-hidden>
                    ▸
                </span>{" "}
                {`ficha (${ficha.length})`}
                {historial.length ? ` · ${historial.length} en el historial` : ""}
            </summary>

            {ficha.length ? (
                // Cada par etiqueta/valor se pinta con `<dl>` porque es semánticamente
                // una lista de definiciones: «etiqueta: valor» sin inventar formato.
                <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2 gap-y-0.5 text-[10px] leading-relaxed">
                    {ficha.map((dato, i) => {
                        // Las sub-líneas («·», «✓», «↳ no pudo») se sangran con pl-3
                        // para que se lean como continuaciones de la etiqueta de arriba.
                        const sangrada = SANGRADAS.has(dato.etiqueta);
                        // Los avisos usan el mismo rojo de peligro que las acciones destructivas
                        // de Genesis, para que su significado visual no cambie dentro de la ficha.
                        const tono = dato.aviso ? "text-rose-200" : "text-white/70";
                        return (
                            <Fragment key={`${f.id}-ficha-${i}-${dato.etiqueta}`}>
                                <dt
                                    className={`${sangrada ? "pl-3 text-white/25" : "text-white/40"} whitespace-nowrap`}
                                >
                                    {dato.etiqueta}:
                                </dt>
                                <dd className={`${tono} break-words`}>
                                    {/* Si hay enlace, abrimos en pestaña nueva con rel seguro. */}
                                    {dato.enlace ? (
                                        <a
                                            href={dato.enlace}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                            className="cursor-pointer underline decoration-dotted underline-offset-2 hover:text-cyan-200"
                                        >
                                            {dato.valor}
                                        </a>
                                    ) : (
                                        dato.valor
                                    )}
                                </dd>
                            </Fragment>
                        );
                    })}
                </dl>
            ) : null}

            {historial.length ? (
                // El historial va ordenado con lo más reciente primero (viene así
                // del servicio). Mostramos hora, autor y texto sin acortar.
                <ul className="mt-1.5 space-y-1 border-t border-white/5 pt-1.5">
                    {historial.map((h, i) => (
                        <li key={`${f.id}-hist-${i}`} className="text-[10px] leading-relaxed">
                            <span className="text-white/30">{h.t.replace("T", " ").slice(0, 16)}</span>{" "}
                            <span className="text-cyan-200/60">{h.de}</span>
                            <span className="block text-white/55">{h.texto}</span>
                        </li>
                    ))}
                </ul>
            ) : null}
        </details>
    );
}

/**
 * (MAG1120) «Almacenamiento»: el disco libre de cada nodo y de qué medio se midió.
 * Un solo medio medido no es redundancia, y se dice: si el único nodo se llena, el OS
 * se queda sin sitio para escribir. Se pinta aparte de la lista genérica porque aquí
 * lo que importa es la cifra y su origen, no el estado de una tarea.
 */
function PanelAlmacenamiento({ datos }: { datos: DetalleMedidor }) {
    if (!datos.filas.length) {
        return <p className="mc-centrado mt-2 text-[11px] leading-relaxed text-white/45">{datos.vacio}</p>;
    }
    const medios = new Set(datos.filas.map((f) => f.detalle?.origen ?? "desconocido"));
    return (
        <div className="mt-2 grid gap-2" data-testid="medidor-almacenamiento">
            {medios.size === 1 ? (
                <p
                    role="status"
                    className="rounded-md border border-amber-300/35 bg-amber-400/10 px-2 py-1.5 text-[11px] leading-snug text-amber-100"
                >
                    {datos.aviso ?? "Medio único: solo hay un medio con disco medido; no hay otro nodo donde repartir."}
                </p>
            ) : null}
            <ul className="grid gap-1.5 md:grid-cols-2 xl:grid-cols-3">
                {datos.filas.map((f) => {
                    const libre = f.detalle?.discoLibres;
                    const tono =
                        typeof libre !== "number"
                            ? "border-white/10 text-white/50"
                            : libre < 5
                              ? "border-rose-300/35 bg-rose-400/10 text-rose-200"
                              : libre < 15
                                ? "border-amber-300/35 bg-amber-400/10 text-amber-200"
                                : "border-emerald-300/30 bg-emerald-400/10 text-emerald-200";
                    return (
                        <li key={f.id} className="rounded-lg border border-white/10 bg-black/25 p-2 text-left">
                            <p className="flex flex-wrap items-baseline justify-between gap-1.5">
                                <span className="font-mono text-[11px] text-cyan-200/90">{f.titulo}</span>
                                <span className={`rounded-full border px-1.5 text-[10px] ${tono}`}>{f.estado}</span>
                            </p>
                            <p
                                className={`mt-1 text-sm font-semibold tabular-nums ${
                                    typeof libre === "number" && libre < 15 ? "text-amber-200" : "text-white/85"
                                }`}
                            >
                                {typeof libre === "number" ? `${libre} GB libres` : "sin disco medido"}
                            </p>
                            <p className="mt-0.5 text-[10px] leading-snug text-white/40">
                                origen: {f.detalle?.origen ?? "desconocido"}
                                {f.detalle?.almacen?.length
                                    ? ` · ${f.detalle.almacen.slice(0, 3).join(", ")}`
                                    : ""}
                            </p>
                            {f.id === "usb-viva" ? <ResumenUsb /> : null}
                        </li>
                    );
                })}
            </ul>
        </div>
    );
}

/**
 * EL PANEL. Uno solo, debajo de la rejilla y a todo el ancho. Pide su detalle al
 * abrirse (nunca al montar: ocho peticiones que nadie ha pedido son lo contrario
 * de «que no ocupe muchos recursos»).
 */
export function PanelMedidor({
    clave,
    alAccionar,
    alIrA,
    alCerrar,
    ambito,
    alCambiar,
    alAbrirMedidor,
}: {
    clave: ClaveMedidor | "capacidad";
    /** PRB1111V: abre otro medidor (el panel «Versiones» lleva a «Pruebas»). */
    alAbrirMedidor?: (clave: ClaveMedidor) => void;
    alAccionar?: (clave: ClaveMedidor, a: AccionMedidor, f: FilaMedidor | undefined, texto: string) => Promise<string>;
    alIrA?: (destino: string) => void;
    alCerrar: () => void;
    /** (IMG1024B) El ámbito del pulso (`?ambito=`): hoy solo lo usa «Imaginación». */
    ambito?: AmbitoPropuesta;
    /** (IMG1024B) Algo cambió dentro del panel propio de un medidor: relee la pastilla. */
    alCambiar?: () => void;
}) {
    const [datos, setDatos] = useState<DetalleMedidor | null>(null);
    const [enMarcha, setEnMarcha] = useState<EnMarcha | null | undefined>(undefined); // MED1111E
    const [cargando, setCargando] = useState(false);
    /**
     * Lo que contestó la ÚLTIMA acción que pulsaste.
     *
     * (2026-09-22) Aquí estaba la razón de «los botones no funcionan». Este panel se
     * recarga solo cada 5 s, y esa recarga hacía `setAviso(null)`: la respuesta del botón
     * se borraba antes de que diera tiempo a leerla — y, como `ejecutar` recargaba justo
     * después de accionar, se borraba EN EL ACTO. Medido hoy: pulsar «Buscar contenedores
     * en la nube» volvía a medir de verdad (el inventario se reescribió a los 3 s), pero en
     * pantalla no pasaba absolutamente nada. Un botón que trabaja en silencio es, para
     * quien lo pulsa, un botón roto. Por eso ahora la respuesta de la acción y el error de
     * lectura son DOS estados distintos: la recarga solo puede tocar el suyo.
     */
    const [respuesta, setRespuesta] = useState<string | null>(null);
    const [errorLectura, setErrorLectura] = useState<string | null>(null);
    /** Última comprobación de directores (GET /api/mando/comprobar). */
    const [ultimaComprobacion, setUltimaComprobacion] = useState<string | null>(null);
    /**
     * Si la última comprobación TERMINÓ. (2026-09-22) Antes se enseñaba
     * `terminado ?? empezado`, así que una comprobación lanzada y nunca cerrada salía como
     * «última comprobación: hace 1069 min» —diecisiete horas— cuando en realidad era una
     * que se quedó colgada la noche anterior. Una cosa es cuándo se miró y otra cuándo se
     * intentó mirar, y confundirlas es lo que hacía parecer que el botón funcionaba.
     */
    const [comprobacionCerrada, setComprobacionCerrada] = useState(true);
    const [comprobando, setComprobando] = useState(false);
    /**
     * (2026-09-23) Lo que ENCONTRÓ la comprobación. Alex: «no funciona la autoverificación».
     * La comprobación sí terminaba —en 17 s—, pero este panel preguntaba UNA vez justo al
     * lanzarla, veía «sin terminar» y no volvía a preguntar; y aunque hubiera vuelto, solo
     * enseñaba la hora, nunca el veredicto. Un botón que comprueba y no dice qué encontró
     * es, para quien lo pulsa, un botón que no hace nada.
     */
    const [veredictos, setVeredictos] = useState<{ proceso: string; estado: string; detalle: string }[]>([]);
    const [resumenComprobacion, setResumenComprobacion] = useState<string | null>(null);
    /** Estado del reintento: cuándo fue el último y cuánto falta. */
    const [reintento, setReintento] = useState<{ ultimo: number; faltan: number } | null>(null);
    const [mostrandoReintentar, setMostrandoReintentar] = useState(false);

    /** Cuándo se comprobó por última vez; nunca se esconde: «nunca» también se dice. */
    const cargarComprobacion = useCallback(async (): Promise<boolean> => {
        try {
            const r = await fetch(`/api/mando/comprobar?medidor=${encodeURIComponent(clave)}`, { cache: "no-store" });
            const d = (await r.json()) as {
                comprobacion?: {
                    terminado?: string | null;
                    empezado?: string;
                    resumen?: string;
                    veredictos?: { proceso: string; estado: string; detalle: string }[];
                } | null;
            };
            const terminada = Boolean(d.comprobacion?.terminado);
            setUltimaComprobacion(d.comprobacion?.terminado ?? d.comprobacion?.empezado ?? null);
            setComprobacionCerrada(terminada);
            setVeredictos(terminada ? (d.comprobacion?.veredictos ?? []) : []);
            setResumenComprobacion(terminada ? (d.comprobacion?.resumen ?? null) : null);
            return terminada;
        } catch {
            setUltimaComprobacion(null);
            setComprobacionCerrada(true);
            return true;
        }
    }, [clave]);

    // `primera` distingue la carga inicial de los refrescos: en un refresco NO se pinta el
    // esqueleto, o la lista parpadearía cada cinco segundos y sería ilegible.
    const cargar = useCallback(async (primera = false) => {
        if (primera) setCargando(true);
        try {
            const deAmbito = ambito ? `&ambito=${encodeURIComponent(ambito)}` : "";
            const r = await fetch(`/api/mando/medidores?clave=${encodeURIComponent(clave)}${deAmbito}`, { cache: "no-store" });
            if (!r.ok) {
                let motivo = "Sin respuesta de Genesis";
                try {
                    const e = await r.json();
                    motivo = e.motivo ?? e.error ?? e.mensaje ?? e.text ?? JSON.stringify(e);
                } catch {
                    motivo = "respuesta rota";
                }
                setErrorLectura(`Sin respuesta de Genesis desde ${haceMinutos(new Date().toISOString()) ?? "ahora"} (motivo: ${motivo})`);
                setDatos(prev => prev ?? { vacio: "No hay datos disponibles", filas: [] } as unknown as DetalleMedidor | null);
                if (primera) setCargando(false);
                return;
            }
            const d = (await r.json()) as { detalle?: DetalleMedidor; enMarcha?: EnMarcha | null };
            setDatos(d.detalle ?? { vacio: "No hay datos disponibles", filas: [] } as unknown as DetalleMedidor | null);
            setEnMarcha(d.enMarcha ?? null); // MED1111E
            setErrorLectura(null);
        } catch (e: any) {
            if (e.name === "AbortError" || e.name === "TimeoutError") {
                setErrorLectura(`Sin respuesta de Genesis desde ${haceMinutos(new Date().toISOString()) ?? "ahora"} (motivo: tiempo agotado)`);
            } else {
                setErrorLectura(`Sin respuesta de Genesis desde ${haceMinutos(new Date().toISOString()) ?? "ahora"} (motivo: ${e.message ?? e.toString()})`);
            }
            setDatos(prev => prev ?? { vacio: "No hay datos disponibles", filas: [] } as unknown as DetalleMedidor | null);
        }
        if (primera) setCargando(false);
    }, [clave, ambito, haceMinutos]);

    // Auto-retry cada 15 s cuando hay error de "sin respuesta de Genesis"
    useEffect(() => {
        if (!errorLectura || !errorLectura.startsWith("Sin respuesta de Genesis")) return;
        if (mostrandoReintentar) return;
        const id = window.setInterval(() => {
            void cargar();
        }, 15_000);
        setMostrandoReintentar(true);
        return () => {
            window.clearInterval(id);
            setMostrandoReintentar(false);
        };
    }, [errorLectura, cargar, mostrandoReintentar]);

    /** POST /api/mando/comprobar y luego recarga panel y fecha de comprobación. */
    const comprobarAhora = useCallback(async () => {
        setComprobando(true);
        try {
            await fetch("/api/mando/comprobar", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ medidor: clave }),
            });
        } finally {
            // Se pregunta hasta que termine (tope: 3 min). La comprobación vuelve a medir por
            // otro camino —GitHub, git, procesos— y eso tarda de 2 a 40 s.
            const hasta = Date.now() + 180_000;
            while (!(await cargarComprobacion()) && Date.now() < hasta) {
                await new Promise((listo) => window.setTimeout(listo, 2_000));
            }
            await cargar();
            setComprobando(false);
        }
    }, [clave, cargar, cargarComprobacion]);

    // (2026-10-23) «Reparar» junto a «Comprobar ahora»: al terminar se releen el panel y la comprobación.
    const recargarTodo = useCallback(() => {
        void cargar();
        void cargarComprobacion();
    }, [cargar, cargarComprobacion]);
    const reparacion = useReparacion(clave, recargarTodo);

    useEffect(() => {
        setRespuesta(null);
        setErrorLectura(null);
        void cargar(true);
        void cargarComprobacion();
    }, [cargar, cargarComprobacion]);

    /**
     * El panel se REFRESCA mientras está abierto.
     *
     * Hasta ahora pedía los datos una sola vez, al abrirse, y nunca volvía a preguntar: las
     * barras de avance se congelaban en el instante en que lo abrías. Alex lo dijo mirando la
     * pantalla —«sigue sin actualizarse las líneas de progreso»— mientras los agentes sí
     * avanzaban por detrás. Una barra de progreso que no se mueve es peor que no tenerla:
     * hace creer que el trabajo está parado.
     *
     * Cinco segundos es el ritmo del latido del orquestador (~20 s de escritura, fases de
     * minutos); más rápido no aporta nada y solo gasta. Y se PARA cuando la pestaña no se ve:
     * en una Mac de 8 GB con el enjambre escribiendo, una pestaña olvidada en segundo plano
     * no tiene por qué pedir nada.
     */
    useEffect(() => {
        let id: number | null = null;
        const arrancar = () => {
            if (id === null && !document.hidden) id = window.setInterval(() => void cargar(), 5_000);
        };
        const parar = () => {
            if (id !== null) window.clearInterval(id);
            id = null;
        };
        const alCambiarVisibilidad = () => {
            if (document.hidden) parar();
            else {
                void cargar(); // al volver, lo primero es ponerse al día
                arrancar();
            }
        };
        arrancar();
        document.addEventListener("visibilitychange", alCambiarVisibilidad);
        return () => {
            parar();
            document.removeEventListener("visibilitychange", alCambiarVisibilidad);
        };
    }, [cargar]);

    useEffect(() => {
        const alPulsar = (e: KeyboardEvent) => {
            if (e.key === "Escape") alCerrar();
        };
        window.addEventListener("keydown", alPulsar);
        return () => window.removeEventListener("keydown", alPulsar);
    }, [alCerrar]);

    const ejecutar = useCallback(
        async (a: AccionMedidor, f: FilaMedidor | undefined, texto: string) => {
            if (a.clase === "ir-a") {
                if (a.destino) alIrA?.(a.destino);
                return;
            }
            if (!alAccionar) return;
            // Se recarga ANTES de contestar y la recarga ya no toca la respuesta: así el
            // panel enseña el estado nuevo Y lo que dijo el botón, en vez de uno sin otro.
            setRespuesta("…");
            const dicho = await alAccionar(clave as ClaveMedidor, a, f, texto);
            await cargar();
            setRespuesta(dicho);
        },
        [alAccionar, alIrA, clave, cargar],
    );

    return (
        <section
            id="panel-medidor"
            role="region"
            aria-label={`Detalle de ${datos?.titulo ?? clave}`}
            className="mc-cristal mc-desplegar mt-2 w-full p-3"
        >
            <header className="mc-centrado flex flex-wrap items-baseline justify-center gap-2">
                <h3 className="text-[11px] font-semibold uppercase tracking-wider text-white/70">
                    {datos?.titulo ?? "…"}
                </h3>
                <span className="text-[11px] text-white/45">{datos?.resumen ?? ""}</span>
                {/* El avance del conjunto, para no tener que sumar las filas a ojo. */}
                {typeof datos?.porcentajeMedio === "number" ? (
                    <span className="inline-flex items-center gap-1.5">
                        <span
                            className="mc-barra h-1 w-20 overflow-hidden rounded-full bg-white/10"
                            role="progressbar"
                            aria-valuenow={datos.porcentajeMedio}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Avance medio"
                        >
                            <i
                                className="block h-full rounded-full bg-cyan-400/80"
                                style={{ transform: `scaleX(${Math.max(0.02, datos.porcentajeMedio / 100)})` }}
                            />
                        </span>
                        <span className="text-[10px] tabular-nums text-white/55">{datos.porcentajeMedio} % medio</span>
                    </span>
                ) : null}
                <button
                    type="button"
                    disabled={comprobando}
                    onClick={() => void comprobarAhora()}
                    className="ml-2 inline-flex cursor-pointer items-center gap-1 rounded-md border border-cyan-300/40 bg-cyan-400/10 px-2 py-0.5 text-[10px] text-cyan-100 disabled:cursor-not-allowed disabled:opacity-40"
                >
                    {comprobando ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden /> : null}
                    Comprobar ahora
                </button>
                <BotonReparar reparando={reparacion.reparando} alPulsar={() => void reparacion.reparar()} />
                <button
                    type="button"
                    onClick={alCerrar}
                    className="ml-2 cursor-pointer rounded-md border border-white/10 px-2 py-0.5 text-[10px] text-white/50"
                >
                    Cerrar
                </button>
            </header>

            <p className="mc-centrado mt-1 text-[10px] text-white/40">
                {ultimaComprobacion
                    ? comprobacionCerrada
                        ? `última comprobación: ${haceMinutos(ultimaComprobacion) ?? "desconocida"}`
                        : `lanzada ${haceMinutos(ultimaComprobacion) ?? "hace un momento"} y SIN TERMINAR`
                    : "nunca se ha comprobado"}
            </p>
            {/* (2026-10-09) Una comprobación de hace una hora pintaba en rojo «NO COINCIDEN» junto
                a datos de ahora: dos momentos distintos leídos como uno. Lo viejo no se enseña como
                actual: pasados 15 min solo se dice cuándo fue, y «Comprobar ahora» lo renueva. */}
            {comprobacionCerrada && veredictos.length && ultimaComprobacion &&
            Date.now() - Date.parse(ultimaComprobacion) > 15 * 60_000 ? (
                <p className="mc-centrado mt-1 text-[10px] text-white/40" data-testid="comprobacion-antigua">
                    esa comprobación ya no vale para lo de ahora: pulsa «Comprobar ahora»
                </p>
            ) : comprobacionCerrada && veredictos.length ? (
                <div className="mc-centrado mt-1 flex flex-col items-center gap-0.5" data-testid="veredictos-comprobacion">
                    {resumenComprobacion ? (
                        <p className="text-[10px] font-semibold text-white/60">{resumenComprobacion}</p>
                    ) : null}
                    <ul className="flex flex-col gap-0.5 text-[10px]">
                        {veredictos.map((v) => (
                            <li
                                key={`${v.proceso}-${v.detalle}`}
                                className={
                                    v.estado === "vivo"
                                        ? "text-emerald-300/80"
                                        : v.estado === "muerto"
                                          ? "text-rose-300"
                                          : v.estado === "colgado"
                                            ? "text-amber-300"
                                            : "text-white/45"
                                }
                            >
                                ● {v.proceso}: {v.detalle}
                            </li>
                        ))}
                    </ul>
                </div>
            ) : null}

            <ResultadoReparacion reparacion={reparacion.reparacion} />

            {clave === "agentes" || clave === "en-curso" ? (
                // (MED1111E) Alex: «reporta los procesos activos, ya que en MetaGenesis siguen sin aparecer».
                // Arriba, en orden: el carril de Claude, la puerta de integración y la publicación.
                enMarcha === undefined ? null : <div className="mt-2"><EnMarchaAhora datos={enMarcha} /></div>
            ) : null}

            {clave === "sin-publicar" ? (
                // (2026-10-08) Alex: «añade el ajuste de publicación automática dentro del medidor».
                <div className="mt-2" data-testid="autopublicacion-en-medidor">
                    <InterruptorAutopublicacion compacto />
                </div>
            ) : null}

            {datos?.aviso ? (
                <p
                    role="alert"
                    data-testid="aviso-medidor"
                    className="mc-centrado mt-2 rounded-md border border-rose-300/30 bg-rose-400/10 px-2 py-1.5 text-[11px] leading-snug text-rose-100"
                >
                    {datos.aviso}
                </p>
            ) : null}

            {datos?.cargando ? (
                // (2026-09-23) Alex: «en el medidor de sin publicar agrega un indicador de
                // carga al igual que cuando esté cargando las comprobaciones». Mismo giro que
                // «Comprobar ahora», más el paso en que va y su barra: el panel se relee cada
                // 5 s, así que avanza solo hasta que la publicación acaba.
                <div
                    role="status"
                    aria-live="polite"
                    data-testid="indicador-carga-medidor"
                    className="mc-centrado mt-2 flex flex-col items-center gap-1 rounded-md border border-cyan-300/25 bg-cyan-400/10 px-2 py-1.5"
                >
                    <p className="flex items-center gap-2 text-[11px] text-cyan-100">
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
                        {datos.cargando.texto}
                    </p>
                    {typeof datos.cargando.progreso === "number" ? (
                        <span
                            className="mc-barra h-1 w-40 overflow-hidden rounded-full bg-white/10"
                            role="progressbar"
                            aria-valuenow={datos.cargando.progreso}
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-label="Avance de la publicación"
                        >
                            <i
                                className="block h-full rounded-full bg-cyan-400/80 transition-transform duration-500"
                                style={{
                                    transform: `scaleX(${Math.max(0.03, datos.cargando.progreso / 100)})`,
                                    transformOrigin: "left",
                                }}
                            />
                        </span>
                    ) : null}
                </div>
            ) : null}

            {cargando && !datos && clave !== "imaginacion" ? (
                <p className="mt-2 flex items-center justify-center gap-2 text-[11px] text-white/50">
                    <Loader2 className="h-3 w-3 animate-spin" aria-hidden />
                    Leyendo…
                </p>
            ) : null}

            {(clave as ClaveMedidor | "capacidad") === "capacidad" ? (
                <SugerenciasPotentes />
            ) : clave === "pruebas" ? (
                <PanelPruebas />
            ) : clave === "versiones" ? (
                <PanelVersiones alAbrirPruebas={alAbrirMedidor ? () => alAbrirMedidor("pruebas") : undefined} />
            ) : clave === "imaginacion" ? (
                // (IMG1024B) «Imaginación» tiene su panel propio: propuestas libres, integrar, reimaginar,
                // lote y el automático, contra `/api/mando/imaginacion`. Lee sus datos por su cuenta (si el
                // medidor no contesta, el panel sigue funcionando) y, tras cada decisión, relee la cabecera.
                <PanelImaginacion
                    ambito={ambito ?? "metagenesis"}
                    otrosAmbitos={datos?.imaginacion?.otrosAmbitos}
                    alCambio={() => {
                        void cargar();
                        alCambiar?.();
                    }}
                />
            ) : datos && clave === "en-cadena" ? (
                // (2026-10-20) Las esperas normales de una cadena, en su propio medidor y agrupadas
                // por la tarea a la que esperan: no son un problema, se desbloquean solas.
                <CadenasBloqueadas detalle={datos} />
            ) : datos && clave === "almacenamiento" ? (
                <PanelAlmacenamiento datos={datos} />
            ) : datos ? (clave === "bloqueadas" ? (
                // (Ola 1005Z · BLQ1005C) El medidor «Bloqueadas» ya no pinta la lista
                // genérica: la ÚNICA lista de bloqueadas es `BloqueadasPanel`, con la
                // causa, el cambio automático editable y los botones de reparar/escalar
                // contra la API única `/api/mando/reintentar`.
                // (2026-10-10, OPB1011) En tres grupos: en cadena, transformadas hoy y necesitan a
                // Alex; las atascadas siguen en `BloqueadasPanel`, dentro de `BloqueadasGrupos`.
                datos.filas.length || datos.bloqueadas?.transformadas.length ? (
                    datos.bloqueadas ? (
                        <BloqueadasGrupos detalle={datos} alHecho={() => void cargar()} />
                    ) : (
                        <BloqueadasPanel
                            items={datos.filas.map((f) => itemDesdeFilaMedidor(f, datos.filas.map((x) => x.id)))}
                            alHecho={() => void cargar()}
                        />
                    )
                ) : (
                    <p className="mc-centrado mt-2 text-[11px] leading-relaxed text-white/45">{datos.vacio}</p>
                )
            ) : (() => {
                const operativas = datos.filas.filter((f) => !f.historica);
                const historicas = datos.filas.filter((f) => f.historica);

                if (datos.filas.length === 0) {
                    return <p className="mc-centrado mt-2 text-[11px] leading-relaxed text-white/45">{datos.vacio}</p>;
                }

                return (
                    <>
                        {operativas.length > 0 ? (
                            <div className="mt-2 grid gap-3" data-testid="medidor-grupos-estado">
                                {agruparFilasPorEstado(operativas).map((grupo) => (
                                    <SeccionPlegable
                                        key={grupo.estado}
                                        id={`medidor-${clave}-${slugEstado(grupo.estado)}`}
                                        titulo={grupo.titulo}
                                        contador={`${grupo.filas.length}`}
                                        resumen={grupo.resumen}
                                    >
                                        <ul className="mt-1 grid gap-1.5 md:grid-cols-2 xl:grid-cols-3">
                                            {grupo.filas.map((f) => (
                                                <FichaFila key={f.id} f={f} ejecutar={ejecutar} />
                                            ))}
                                        </ul>
                                    </SeccionPlegable>
                                ))}
                            </div>
                        ) : (
                            <p className="mc-centrado mt-2 text-[11px] leading-relaxed text-white/45">{datos.vacio}</p>
                        )}

                        {historicas.length > 0 ? (
                            <div className="mt-3">
                                <SeccionPlegable
                                    id={`medidor-${clave}-cerradas`}
                                    titulo="De olas cerradas"
                                    contador={`${historicas.length}`}
                                    resumen={`${historicas.length} ${historicas.length === 1 ? "fila" : "filas"} de olas cerradas`}
                                    abiertaPorDefecto={false}
                                >
                                    <ul className="mt-1 grid gap-1.5 md:grid-cols-2 xl:grid-cols-3">
                                        {historicas.map((f) => (
                                            <FichaFila key={f.id} f={f} ejecutar={ejecutar} />
                                        ))}
                                    </ul>
                                </SeccionPlegable>
                            </div>
                        ) : null}
                    </>
                );
            })()) : null}

            {datos?.acciones.length && clave !== "bloqueadas" ? (
                <p className="mc-centrado mt-2.5 flex flex-wrap justify-center gap-1.5 border-t border-white/10 pt-2.5">
                    {datos.acciones.map((a) => (
                        <BotonAccion key={a.clase} accion={a} alAccionar={ejecutar} />
                    ))}
                </p>
            ) : null}

            {respuesta ? (
                <p
                    role="status"
                    data-testid="respuesta-accion"
                    className="mc-centrado mt-2 flex items-center justify-center gap-2 rounded-md border border-cyan-300/25 bg-cyan-400/10 px-2 py-1 text-[10px] text-cyan-100"
                >
                    {/* (2026-10-05) «Buscar más capacidad» contesta una línea por medio. */}
                    <span className="whitespace-pre-line text-left">{respuesta}</span>
                    <button
                        type="button"
                        onClick={() => setRespuesta(null)}
                        aria-label="Descartar el mensaje"
                        className="cursor-pointer rounded px-1 text-cyan-200/70 hover:text-cyan-100"
                    >
                        ✕
                    </button>
                </p>
            ) : null}

            {errorLectura ? (
                <p className="mc-centrado mt-2 rounded-md border border-rose-300/25 bg-rose-400/10 px-2 py-1 text-[10px] text-rose-100 flex flex-col items-center gap-1">
                    <span>{errorLectura}</span>
                    {errorLectura.startsWith("Sin respuesta de Genesis") && (
                        <button
                            type="button"
                            onClick={() => {
                                void cargar();
                                setMostrandoReintentar(false);
                            }}
                            className="cursor-pointer rounded-md border border-cyan-300/40 bg-cyan-400/10 px-2 py-0.5 text-[10px] text-cyan-100"
                        >
                            Reintentar
                        </button>
                    )}
                </p>
            ) : null}
        </section>
    );
}
