"use client";

/**
 * CTL1117B · el estado vivo del medio del control: la elección guardada por aparato controlado, los caminos que hay ahora,
 * lo que de verdad usan las órdenes y la pantalla, y el envío de las órdenes por el medio elegido.
 *
 * No abre antenas ni permisos, no firma ni arma nada: solo elige entre los enlaces que YA existen. Si el medio elegido no está,
 * la orden NO sale por otro: se avisa y la persona decide (`pasar a automático`).
 */

import { useCallback, useEffect, useSyncExternalStore } from "react";
import {
    CLAVE_MEDIO, canalDatosPermitido, conEleccion, cumpleEleccion, eleccionDe, esMedioElegido, filtrarSdp, leerElecciones, lineaRegistroMedio, medioDeEnlaceUsado,
    medioDeEstadisticas, opcionesDeMedio, planOrdenes, planOrdenesCuenta, politicaIce, serializarElecciones, SIN_DETERMINAR,
    type ContextoMedio, type EleccionesGuardadas, type MedioElegido, type MedioReal, type OpcionMedio, type PoliticaIce,
} from "./medio";
import { enlacesAuto, elegirOrdenesAuto, lineaCambioMedio, tocaReevaluar, type AutoPrevio, type EnlaceAuto } from "./auto-enlace";
import { planificarAntenasSimultaneas, resumenPlanAntenas, type AntenaDisponible, type PerfilConciencia } from "./multicapa-antenas";
import type { CandidatoMedio } from "@/lib/mensajeria/medios/tipos";
import {
    CONFIG_DEFECTO, actualizarEstadoElector, elegirCarrilesParaControl, esSinRouter, estadoElectorInicial, generarRegistroSesion, lanaReal, penalizarRouter,
    reevaluarConHistesis, type EstadoElector,
} from "@/lib/malla/elector-caminos";
import type { EnlaceDisponible } from "@/lib/malla/eleccion-enlace";

export const EVENTO_MEDIO = "starseed:control-medio-cambio";
const REFRESCO_MS = 4000;
const MEDIDA_PAR_MS = 2500;
/** Cuánto se conserva, «comprobando…», el último camino conocido de la pantalla al reconectar. */
export const PLAZO_CONOCIDO_MS = 15_000;

export interface EstadoMedio {
    elegido: MedioElegido;
    opciones: OpcionMedio[];
    /** Lo último que usaron las órdenes por el canal de la malla. */
    ordenes: MedioReal;
    /** Lo que usan los gestos y teclas si van por la conexión de vídeo; null = van por el canal de la malla. */
    /** El camino que usaría AHORA un gesto o una tecla con el medio elegido (el canal de datos de la pantalla solo si cumple lo elegido). */
    entrada: MedioReal;
    /** ¿Ese camino es la conexión de la pantalla (true) o el canal de órdenes de la malla (false)? */
    entradaPorPantalla: boolean;
    /** Lo que se enseña es el último valor conocido y se está volviendo a medir. */
    comprobandoEntrada: boolean;
    comprobandoPantalla: boolean;
    pantalla: MedioReal;
    pantallaForzada: boolean;
    /** El medio elegido dejó de estar disponible (o no se cumple): hay que decirlo, no cambiarlo. */
    perdido: boolean;
}

interface Interno {
    ctx: ContextoMedio;
    ordenes: MedioReal;
    par: MedioReal | null;
    /** Último par medido con éxito: solo para enseñar mientras se vuelve a medir (nunca para decidir). */
    parConocido: MedioReal | null;
    /** Hasta cuándo vale `parConocido` si no se vuelve a medir (ms de reloj); 0 = sin plazo. */
    parConocidoHasta: number;
    /** La elección cambió y aún no ha salido una orden por ella. */
    ordenesViejas: boolean;
    canalAbierto: () => boolean;
    peer: { getStats(): Promise<{ forEach(cb: (v: Record<string, unknown>) => void): void }> } | null;
    ordenFallo: boolean;
    giro: number;
    snap: EstadoMedio | null;
    ultimaLinea: string;
    /** CTL1118M · «automático» inteligente: el enlace directo que lleva las órdenes, cuándo se miró por última vez y los que acaban de fallar. */
    autoPrevio: AutoPrevio | null;
    autoMirado: number;
    autoFallidos: Map<string, number>;
    autoEnlace: EnlaceAuto | null;
    ultimoLogMulticapa: string;
    /** MAL1201A · lo último que planificó el elector de caminos (para el registro). */
    elector: EstadoElector;
}

const CTX_VACIO: ContextoMedio = { candidatos: [], relevoPorNodo: null, hayTurn: null, wifiDirecto: null };

let elecciones: EleccionesGuardadas | null = null;
const internos = new Map<string, Interno>();
/**
 * CTL1220A · forzados de una ORDEN de prueba (`prueba-control … via=`). Viven solo en memoria y solo mientras dura esa
 * prueba: nunca se escriben en la elección guardada de la persona. «cuenta» = solo el canal de la cuenta.
 */
export type MedioDePrueba = MedioElegido | "cuenta";
/**
 * 1221 · una pila por aparato: cada prueba pone su forzado con su propia ficha y al deshacer quita SOLO el suyo. Manda el
 * último puesto que siga vivo, así que pruebas solapadas vuelven al estado correcto con cualquier orden de deshacer.
 * Un «auto» de prueba = sin forzar (manda lo guardado), como antes.
 */
const forzadosPrueba = new Map<string, { ficha: number; m: MedioDePrueba }[]>();
let siguienteFicha = 1;

function forzadoDe(neurona: string): MedioDePrueba | null {
    const pila = forzadosPrueba.get(neurona);
    const m = pila?.length ? pila[pila.length - 1].m : null;
    return m && m !== "auto" ? m : null;
}
/** CTL1220A · el enlace por el que salió de verdad la última orden hacia cada aparato (para decir el carril real). */
const ultimoEnlace = new Map<string, string>();
const oyentes = new Set<() => void>();

function leerGuardado(): EleccionesGuardadas {
    if (elecciones) return elecciones;
    try {
        elecciones = leerElecciones(typeof window !== "undefined" ? window.localStorage.getItem(CLAVE_MEDIO) : null);
    } catch {
        elecciones = {};
    }
    return elecciones;
}

function guardar(m: EleccionesGuardadas): void {
    elecciones = m;
    try {
        window.localStorage.setItem(CLAVE_MEDIO, serializarElecciones(m));
    } catch {
        /* sin almacenamiento: la elección vale en esta sesión */
    }
}

function de(n: string): Interno {
    let i = internos.get(n);
    if (!i) {
        i = { ctx: CTX_VACIO, ordenes: SIN_DETERMINAR, par: null, parConocido: null, parConocidoHasta: 0, ordenesViejas: false, canalAbierto: () => false, peer: null, ordenFallo: false, giro: 0, snap: null, ultimaLinea: "", autoPrevio: null, autoMirado: 0, autoFallidos: new Map(), autoEnlace: null, ultimoLogMulticapa: "", elector: estadoElectorInicial() };
        internos.set(n, i);
    }
    return i;
}

export function eleccionActual(neurona: string): MedioElegido {
    const f = forzadoDe(neurona);
    // «cuenta» solo fuerza las órdenes; la pantalla negocia por la cuenta y su camino lo decide el ICE de siempre.
    if (f) return f === "cuenta" ? "auto" : f;
    return eleccionDe(leerGuardado(), neurona);
}

/**
 * CTL1220A · fuerza el medio SOLO para una orden de prueba y devuelve cómo deshacerlo. No toca lo guardado por la persona
 * (antes la prueba usaba `fijarEleccion`, que lo escribía en `localStorage`). Deshacer dos veces no hace nada.
 */
export function forzarMedioDePrueba(neurona: string, m: MedioDePrueba): () => void {
    if (m !== "cuenta" && !esMedioElegido(m)) return () => undefined;
    const ficha = siguienteFicha++;
    const pila = forzadosPrueba.get(neurona) ?? [];
    pila.push({ ficha, m });
    forzadosPrueba.set(neurona, pila);
    // 1221 · el carril de una orden de ANTES no es el de esta prueba: hasta que salga una, no se sabe.
    ultimoEnlace.delete(neurona);
    const i = de(neurona);
    i.ordenFallo = false;
    i.ordenesViejas = true;
    publicar(neurona);
    let hecho = false;
    return () => {
        if (hecho) return;
        hecho = true;
        const actual = forzadosPrueba.get(neurona);
        if (actual) {
            const resto = actual.filter((x) => x.ficha !== ficha);
            if (resto.length) forzadosPrueba.set(neurona, resto);
            else forzadosPrueba.delete(neurona);
        }
        de(neurona).ordenFallo = false;
        publicar(neurona);
    };
}

/** CTL1220A · id del enlace por el que salió la última orden hacia ese aparato (`cuenta:…`, `nativo:…`, `relevo:…`), o null. */
export function enlaceUltimaOrden(neurona: string): string | null {
    return ultimoEnlace.get(neurona) ?? null;
}

function anotar(linea: string): void {
    void import("@/lib/llamadas/voz-datos/diagnostico").then((m) => m.anotarLlamada("banco", null, linea)).catch(() => undefined);
    try {
        console.info(`[control-neuronas] ${linea}`);
    } catch {
        /* nada */
    }
}

function calcular(neurona: string): EstadoMedio {
    const i = de(neurona);
    const elegido = eleccionActual(neurona);
    const opciones = opcionesDeMedio(i.ctx);
    const pol = politicaIce(elegido, i.ctx);
    // Igual que la guarda de `pantalla-destino` (`canalDatosOk`): el canal de datos solo si está abierto y su par real cumple lo elegido.
    const viaPantalla = i.canalAbierto() && canalDatosPermitido(elegido, i.par ?? SIN_DETERMINAR);
    const enseñadoPar = i.par ?? i.parConocido ?? SIN_DETERMINAR;
    const comprobandoPantalla = i.par === null && i.parConocido !== null;
    const entrada = viaPantalla ? enseñadoPar : i.ordenes;
    const comprobandoEntrada = viaPantalla ? comprobandoPantalla : i.ordenesViejas && i.ordenes.camino !== "sin-determinar";
    const disponible = opciones.find((o) => o.id === elegido)?.disponible ?? true;
    // «Perdido»: lo elegido ya no sirve (no hay camino, un envío falló por eso, o el camino real de la conexión no lo cumple).
    const parIncumple = elegido !== "auto" && pol.forzada && !!i.par && i.par.camino !== "sin-determinar" && !cumpleEleccion(elegido, i.par);
    const perdido = elegido !== "auto" && (!disponible || i.ordenFallo || parIncumple);
    return { elegido, opciones, ordenes: i.ordenes, entrada, entradaPorPantalla: viaPantalla, comprobandoEntrada, comprobandoPantalla, pantalla: enseñadoPar, pantallaForzada: pol.forzada, perdido };
}

function clave(e: EstadoMedio): unknown[] {
    return [e.elegido, e.opciones, e.ordenes, e.entrada, e.entradaPorPantalla, e.comprobandoEntrada, e.comprobandoPantalla, e.pantalla, e.pantallaForzada, e.perdido];
}

function igual(a: EstadoMedio, b: EstadoMedio): boolean {
    return JSON.stringify(clave(a)) === JSON.stringify(clave(b));
}

function publicar(neurona: string): void {
    const i = de(neurona);
    const n = calcular(neurona);
    if (i.snap && igual(i.snap, n)) return;
    i.snap = n;
    const linea = lineaRegistroMedio({ elegido: n.elegido, ordenes: n.ordenes, entrada: n.entrada, pantalla: n.pantalla, pantallaForzada: n.pantallaForzada });
    if (linea !== i.ultimaLinea) {
        i.ultimaLinea = linea;
        anotar(linea);
    }
    for (const f of Array.from(oyentes)) {
        try {
            f();
        } catch {
            /* un oyente roto no tumba a los demás */
        }
    }
}

export function instantaneaMedio(neurona: string): EstadoMedio {
    const i = de(neurona);
    if (!i.snap) i.snap = calcular(neurona);
    return i.snap;
}

export function fijarEleccion(neurona: string, e: MedioElegido): void {
    if (!esMedioElegido(e)) return;
    const antes = eleccionActual(neurona);
    guardar(conEleccion(leerGuardado(), neurona, e));
    const i = de(neurona);
    i.ordenFallo = false;
    i.ordenesViejas = true;
    publicar(neurona);
    try {
        window.dispatchEvent(new CustomEvent(EVENTO_MEDIO, { detail: { neurona, antes, ahora: e } }));
    } catch {
        /* sin ventana */
    }
}

/** ¿Hay que reconectar el vídeo al pasar de un medio a otro? (la política de la pantalla cambia). */
export function cambiaLaPantalla(neurona: string, antes: MedioElegido, ahora: MedioElegido): boolean {
    const ctx = de(neurona).ctx;
    return politicaIce(antes, ctx).clave !== politicaIce(ahora, ctx).clave;
}

// ── los caminos que hay ahora ────────────────────────────────────────────────────────────────

export async function refrescarContexto(neurona: string): Promise<void> {
    const i = de(neurona);
    try {
        const [t, el, mm, wf, ice] = await Promise.all([
            import("@/lib/malla/transporte-universal"),
            import("@/lib/malla/eleccion-enlace"),
            import("@/lib/mensajeria/medios/medios"),
            import("@/lib/malla/enlace-wifi-orquestacion"),
            import("@/lib/llamadas/ice").catch(() => null),
        ]);
        const enlaces = await t.enlacesDisponibles();
        const destino = { neuronDeviceId: neurona };
        const candidatos: CandidatoMedio[] = mm.candidatosDesdeEnlaces(enlaces as Parameters<typeof mm.candidatosDesdeEnlaces>[0], (e) => el.alcanzaDestino(e as Parameters<typeof el.alcanzaDestino>[0], destino));
        let relevoPorNodo: boolean | null = null;
        try {
            const r = await import("@/lib/malla/relevo/real");
            relevoPorNodo = r.estadoRelevo().destinos.some((d) => d.neurona === neurona && d.por !== null);
        } catch {
            relevoPorNodo = null;
        }
        let hayTurn: boolean | null = i.ctx.hayTurn;
        if (ice && hayTurn === null) {
            try {
                hayTurn = ice.contieneTurn((await ice.obtenerIceServidores()).iceServers);
            } catch {
                hayTurn = null;
            }
        }
        let mallaCuenta: boolean | null = null;
        try {
            mallaCuenta = (await import("@/lib/network/lan-sync")).getSharedMesh() !== null;
        } catch {
            mallaCuenta = null;
        }
        const enl = wf.enlaceWifiDe(neurona);
        i.ctx = { candidatos, relevoPorNodo, hayTurn, wifiDirecto: enl ? { ipOtro: enl.ipOtro } : null, esWifiDirecto: (id) => wf.esEnlaceWifiDirecto(id), mallaCuenta };
        const antenas = candidatosAAntenaDisponible(candidatos);
        if (antenas.length > 0) {
            const perfil: PerfilConciencia = { nombre: "equilibrado", prioridad: ["video", "entrada", "ordenes", "telemetria"], umbralLatenciaMs: 100, umbralAnchoBandaKbps: 2000 };
            try {
                const plan = planificarAntenasSimultaneas(antenas, perfil);
                const lineaMulticapa = `control-multicapa ${resumenPlanAntenas(plan)}`;
                if (lineaMulticapa !== i.ultimoLogMulticapa) {
                    i.ultimoLogMulticapa = lineaMulticapa;
                    anotar(lineaMulticapa);
                }
            } catch {
                /* sin plan: no se registra */
            }
        }
        await registrarPlanDeCaminos(i, enlaces.filter((e) => el.alcanzaDestino(e, destino)), neurona).catch(() => undefined);
    } catch {
        /* sin transporte: las opciones quedan como estaban */
    }
    publicar(neurona);
}

/** MAL1201A · ¿este enlace va entre los dos aparatos sin pasar por el router? */
function sinRouter(i: Interno, id: string, tipo = id.split(":")[0]): boolean {
    return esSinRouter(lanaReal(id, tipo, i.ctx.esWifiDirecto));
}

/**
 * MAL1201A · registro honesto: qué carriles hay, con qué medida (la que ya trae cada enlace; lo que falta se dice «sin medir»)
 * y qué carril tocaría a cada función. Es un PLAN: por dónde salió de verdad cada orden lo dice `control-medio cambio`.
 */
async function registrarPlanDeCaminos(i: Interno, enlaces: EnlaceDisponible[], neurona: string): Promise<void> {
    if (!enlaces.length && !i.elector.ultimaEleccion) return;
    const eleccion = await elegirCarrilesParaControl(enlaces, { neuronDeviceId: neurona }, async (e) => ({
        rttMs: e.rttMs ?? null,
        caudalKbps: e.capacidadKbps ?? null,
        perdidaPct: null,
        medidoEn: Date.now(),
        directo: sinRouter(i, e.id, e.tipo),
        lana: lanaReal(e.id, e.tipo, i.ctx.esWifiDirecto),
    }));
    const ahora = Date.now();
    const cambio = reevaluarConHistesis(i.elector, eleccion, ahora, CONFIG_DEFECTO);
    if (!cambio) return;
    actualizarEstadoElector(i.elector, cambio, ahora);
    anotar(`control-elector ${generarRegistroSesion(cambio).split("\n").filter(Boolean).join(" | ")}`);
}

function candidatosAAntenaDisponible(candidatos: readonly CandidatoMedio[]): AntenaDisponible[] {
    return candidatos
        .filter((c) => c.abierto && c.llega)
        .map((c) => ({
            id: c.enlaceId,
            tipo: medioAAntena(c.medio, c.ruta),
            latenciaMs: typeof c.rttMs === "number" && Number.isFinite(c.rttMs) ? c.rttMs : 400,
            anchoBandaKbps: typeof c.capacidadKbps === "number" && c.capacidadKbps > 0 ? c.capacidadKbps : caudalNominalPorMedio(c.medio),
        }));
}

function medioAAntena(medio: CandidatoMedio["medio"], ruta: CandidatoMedio["ruta"]): AntenaDisponible["tipo"] {
    if (medio === "bluetooth") return "bluetooth";
    if (medio === "turn") return "turn";
    if (medio === "rele" || medio === "servidor") return "servidor";
    if (medio === "local" || medio === "wifi-local") return ruta === "wifi-directo" ? "wifi-directo" : "wifi-router";
    if (medio === "p2p-internet") return ruta === "misma-red-local" ? "wifi-router" : "malla";
    return "malla";
}

function caudalNominalPorMedio(medio: CandidatoMedio["medio"]): number {
    switch (medio) {
        case "bluetooth": return 120;
        case "local":
        case "wifi-local": return 20_000;
        case "p2p-internet": return 4_000;
        case "turn": return 1_500;
        case "rele":
        case "servidor": return 300;
        case "lora": return 5;
        default: return 1_000;
    }
}

// ── la pantalla: configuración ICE, filtros y medida del par ─────────────────────────────────

export function politicaDe(neurona: string): PoliticaIce {
    return politicaIce(eleccionActual(neurona), de(neurona).ctx);
}

/** Lo que pide la conexión de vídeo: `RTCConfiguration` con la política de transporte del medio elegido. */
export function configuracionIce(neurona: string, iceServers: RTCIceServer[]): RTCConfiguration {
    const p = politicaDe(neurona);
    return p.iceTransportPolicy === "relay" ? { iceServers, iceTransportPolicy: "relay" } : { iceServers };
}

export function permitirCandidato(neurona: string, candidato: string): boolean {
    return politicaDe(neurona).permitir(candidato);
}

export function filtrarRespuesta(neurona: string, sdp: string): string {
    const p = politicaDe(neurona);
    return p.forzada ? filtrarSdp(sdp, p.permitir) : sdp;
}

/** ¿Pueden los gestos y las teclas ir por el canal de datos de la conexión de vídeo con el medio elegido? */
export function canalDatosOk(neurona: string): boolean {
    const i = de(neurona);
    return canalDatosPermitido(eleccionActual(neurona), i.par ?? SIN_DETERMINAR);
}

const relojes = new Map<string, ReturnType<typeof setInterval>>();

/** La conexión de vídeo se registra para medir su par. Devuelve la función que la quita. */
export function registrarConexion(neurona: string, peer: NonNullable<Interno["peer"]>, canalAbierto: () => boolean): () => void {
    const i = de(neurona);
    i.peer = peer;
    i.canalAbierto = canalAbierto;
    i.par = null; // la conexión nueva aún no está medida: para DECIDIR (canal de datos) vale «sin medir»; para ENSEÑAR se conserva el último valor
    if (i.parConocido) i.parConocidoHasta = Date.now() + PLAZO_CONOCIDO_MS;
    const medir = async () => {
        if (i.peer !== peer) return;
        let m: MedioReal | null = null;
        try {
            const st = await peer.getStats();
            m = medioDeEstadisticas(st as unknown as Parameters<typeof medioDeEstadisticas>[0], Date.now(), { ipOtroWifiDirecto: i.ctx.wifiDirecto?.ipOtro ?? null });
        } catch {
            m = null;
        }
        if (m && m.camino !== "sin-determinar") {
            i.par = m;
            i.parConocido = m;
            i.parConocidoHasta = 0;
        } else {
            // No se pudo medir ahora: se conserva lo conocido «comprobando…» un rato; pasado el plazo, de verdad no se sabe.
            i.par = null;
            if (i.parConocido && i.parConocidoHasta > 0 && Date.now() > i.parConocidoHasta) i.parConocido = null;
        }
        publicar(neurona);
    };
    const viejo = relojes.get(neurona);
    if (viejo) clearInterval(viejo);
    relojes.set(neurona, setInterval(() => void medir(), MEDIDA_PAR_MS));
    void medir();
    return () => {
        if (i.peer !== peer) return;
        i.peer = null;
        i.par = null;
        i.canalAbierto = () => false;
        // Sesión cerrada: el último valor solo se conserva el plazo de una reconexión; si nadie vuelve a registrarse, se olvida.
        if (i.parConocido) {
            i.parConocidoHasta = Date.now() + PLAZO_CONOCIDO_MS;
            setTimeout(() => {
                if (!i.peer && i.parConocido && i.parConocidoHasta > 0 && Date.now() >= i.parConocidoHasta) {
                    i.parConocido = null;
                    publicar(neurona);
                }
            }, PLAZO_CONOCIDO_MS + 50);
        }
        const r = relojes.get(neurona);
        if (r) clearInterval(r);
        relojes.delete(neurona);
        publicar(neurona);
    };
}

// ── las órdenes por el canal de la malla ─────────────────────────────────────────────────────

type Transporte = typeof import("@/lib/malla/transporte-universal");
export interface ResultadoOrdenMedio {
    ok: boolean;
    motivo?: string;
}

function realDeResultado(i: Interno, r: { enlace?: { id: string; tipo: string } | null; relevo?: { neurona: string; nombre: string | null } | null }): MedioReal {
    if (r.relevo) return { camino: "capa", medio: "nodo", nota: r.relevo.nombre ? `por relevo de ${r.relevo.nombre}` : undefined };
    if (!r.enlace) return SIN_DETERMINAR;
    const c = i.ctx.candidatos.find((x) => x.enlaceId === r.enlace?.id);
    if (c) return medioDeEnlaceUsado(c, i.ctx.esWifiDirecto);
    if (r.enlace.id.startsWith("relevo:")) return { camino: "capa", medio: "nodo" };
    // Sin ruta medida del enlace: se dice lo que se sabe por su tipo y nada más.
    const t = r.enlace.tipo;
    if (t === "ble") return { camino: "directo", medio: "bluetooth" };
    if (t === "nativo" || t === "local") return medioDeEnlaceUsado({ enlaceId: r.enlace.id, medio: "local" }, i.ctx.esWifiDirecto);
    if (t === "cuenta" || t === "par") return { camino: "directo", medio: null, nota: "ruta sin medir" };
    if (t === "rele") return { camino: "capa", medio: "servidor" };
    return SIN_DETERMINAR;
}

/**
 * Manda una orden ya sellada por el medio elegido para ese aparato. «Automático» es el envío de siempre.
 * Con otra elección, solo por los enlaces de ese medio; si no hay ninguno, NO sale por otro: `medio-no-disponible`.
 */
/** CTL1118M · lo que dura el castigo de un enlace que acaba de fallar en «automático». */
export const CASTIGO_FALLO_MS = 15_000;
/** CTL1118M · cuánto se espera, como mucho, a que la red local nativa saluda al otro aparato antes de irse por relevo. */
export const ESPERA_SALUDO_MS = 1500;

/**
 * CTL1118M · «automático» inteligente de las órdenes. Antes: el transporte probaba los enlaces que YA existían y, si el enlace local nativo aún no se
 * había creado (el faro oye al otro aparato pero nadie lo había saludado: solo la Mensajería lo hacía), iba directo al relevo por otra neurona aunque
 * hubiera red local (`ordenes=capa:nodo`). Ahora: se saluda al otro aparato (acotado), se elige el directo de menor latencia con histéresis, se manda
 * ESE primero y solo si no queda ninguno directo se cae al transporte (que puede usar el relevo). Se reevalúa solo cada pocos segundos y al fallar.
 */
async function ordenAutoInteligente(t: Pick<Transporte, "enviarMensaje"> & { prepararEnlaceNativo?: Transporte["prepararEnlaceNativo"] }, i: Interno, para: string, canal: string, cuerpo: unknown): Promise<ResultadoOrdenMedio | null> {
    const ahora = Date.now();
    for (const [k, hasta] of i.autoFallidos) if (hasta <= ahora) i.autoFallidos.delete(k);
    const fallo = i.autoFallidos.size > 0 || i.ordenFallo;
    const vista = (): EnlaceAuto[] => enlacesAuto(i.ctx.candidatos, { ahora, esWifiDirecto: i.ctx.esWifiDirecto, fallidos: new Set(i.autoFallidos.keys()) });
    if (tocaReevaluar(i.autoMirado, ahora, fallo) || !i.autoPrevio) {
        await refrescarContexto(para);
        i.autoMirado = ahora;
    }
    let lista = vista();
    if (!lista.some((x) => x.directo) && typeof t.prepararEnlaceNativo === "function") {
        // Nadie ha saludado todavía a ese aparato por la red local: se hace ya y se espera un momento (acotado).
        await t.prepararEnlaceNativo(para, ESPERA_SALUDO_MS).catch(() => null);
        await refrescarContexto(para);
        lista = vista();
    }
    // MAL1201A · directo primero: para COMPARAR, el router pesa más; solo gana si es claramente mejor.
    const comparada = penalizarRouter(lista, (id) => sinRouter(i, id) || lista.some((x) => x.enlaceId === id && x.medio === "wifi-directo"));
    const el = elegirOrdenesAuto(comparada, i.autoPrevio, { ahora, esWifiDirecto: i.ctx.esWifiDirecto, fallidos: new Set(i.autoFallidos.keys()) });
    // Se registra y se envía con las medidas reales, no con las de comparar.
    const elegido = lista.find((x) => x.enlaceId === el.enlace?.enlaceId) ?? null;
    if (el.cambia) {
        anotar(lineaCambioMedio({ de: i.autoEnlace ?? (i.ordenes.camino === "sin-determinar" ? null : i.ordenes), a: elegido, causa: el.causa, ms: elegido?.rttMs ?? null, kbps: elegido?.kbpsMedido ? elegido.kbps : null }));
    }
    i.autoPrevio = el.previo;
    i.autoEnlace = elegido;
    if (!elegido) return null;
    const r = await t.enviarMensaje({ neuronDeviceId: para, enlaceId: elegido.enlaceId }, canal, cuerpo);
    if (r.ok) {
        ultimoEnlace.set(para, elegido.enlaceId);
        i.ordenFallo = false;
        i.ordenes = realDeResultado(i, r);
        i.ordenesViejas = false;
        publicar(para);
        return { ok: true };
    }
    i.autoFallidos.set(elegido.enlaceId, Date.now() + CASTIGO_FALLO_MS);
    i.autoMirado = 0; // al fallar, la próxima orden vuelve a elegir
    return null;
}

/** CTL1220A · cuánto se espera, como mucho, a que el canal de la cuenta con ese aparato se abra antes de decir que no hay. */
export const ESPERA_CANAL_CUENTA_MS = 4000;

type TransporteCuenta = Pick<Transporte, "enviarMensaje"> & { prepararEnlaceCuenta?: (neurona: string, esperaMs?: number) => Promise<unknown> };

/**
 * CTL1220A · vía «cuenta» de una orden de prueba: SOLO por el canal de la cuenta (`cuenta:<aparato>`). Si aún no está
 * abierto se pide abrirlo (acotado); si no hay, el motivo dice por qué (`cuenta-sin-par` / `cuenta-sin-malla`). Nunca sale
 * por la red local ni por un relevo a escondidas.
 */
async function ordenPorCuenta(t: TransporteCuenta, i: Interno, para: string, canal: string, cuerpo: unknown, o: { sinRefrescar?: boolean }): Promise<ResultadoOrdenMedio> {
    if (!o.sinRefrescar) await refrescarContexto(para);
    let plan = planOrdenesCuenta(i.ctx);
    if (plan.motivo === "cuenta-sin-par" && typeof t.prepararEnlaceCuenta === "function") {
        await t.prepararEnlaceCuenta(para, ESPERA_CANAL_CUENTA_MS).catch(() => null);
        if (!o.sinRefrescar) await refrescarContexto(para);
        plan = planOrdenesCuenta(i.ctx);
    }
    for (const paso of plan.pasos) {
        const r = await t.enviarMensaje({ neuronDeviceId: para, enlaceId: paso.enlaceId }, canal, cuerpo);
        if (r.ok) {
            const antes = ultimoEnlace.get(para);
            ultimoEnlace.set(para, paso.enlaceId);
            i.ordenFallo = false;
            i.ordenes = medioDeEnlaceUsado(paso, i.ctx.esWifiDirecto);
            i.ordenesViejas = false;
            if (antes !== paso.enlaceId) anotar(`control-medio via=cuenta orden=ok enlace=cuenta ruta=${paso.ruta ?? "sin-medir"}`);
            publicar(para);
            return { ok: true };
        }
    }
    const motivo = plan.motivo ?? "cuenta-envio-fallido";
    i.ordenFallo = true;
    anotar(`control-medio via=cuenta orden=fallo motivo=${motivo}`);
    publicar(para);
    return { ok: false, motivo };
}

export async function enviarOrdenPorMedio(t: Pick<Transporte, "enviarMensaje">, para: string, canal: string, cuerpo: unknown, o: { sinRefrescar?: boolean } = {}): Promise<ResultadoOrdenMedio> {
    const i = de(para);
    if (forzadoDe(para) === "cuenta") return ordenPorCuenta(t as TransporteCuenta, i, para, canal, cuerpo, o);
    const e = eleccionActual(para);
    if (e === "auto") {
        if (typeof (t as { prepararEnlaceNativo?: unknown }).prepararEnlaceNativo === "function") {
            const dir = await ordenAutoInteligente(t as Parameters<typeof ordenAutoInteligente>[0], i, para, canal, cuerpo).catch(() => null);
            if (dir) return dir;
        }
        let r = await t.enviarMensaje({ neuronDeviceId: para }, canal, cuerpo);
        // PSP0102I · ningún enlace abierto: se abre el canal de la cuenta y se intenta UNA vez más. El 02-01, recién
        // recargados, los dos Android se llamaban por el servidor y la orden moría «sin-enlace» sin haber pedido ninguno.
        const abrirCuenta = (t as TransporteCuenta).prepararEnlaceCuenta;
        if (!r.ok && typeof abrirCuenta === "function") {
            const c = (await abrirCuenta(para, ESPERA_CANAL_CUENTA_MS).catch(() => null)) as { estado?: string } | null;
            if (c?.estado === "abierto") r = await t.enviarMensaje({ neuronDeviceId: para }, canal, cuerpo);
        }
        if (r.ok) {
            // 1221 · sin enlace en la respuesta no se sabe por dónde salió: se olvida el de antes (no se repite «cuenta»).
            if (r.enlace?.id) ultimoEnlace.set(para, r.enlace.id);
            else ultimoEnlace.delete(para);
            i.ordenFallo = false;
            i.ordenes = realDeResultado(i, r);
            i.ordenesViejas = false;
            publicar(para);
        }
        return { ok: r.ok, ...(r.ok ? {} : { motivo: "sin-enlace" }) };
    }
    if (!o.sinRefrescar) await refrescarContexto(para);
    const plan = planOrdenes(e, i.ctx, i.giro++);
    if (plan.porNodo) {
        try {
            const [{ enviarPorRelevo }, { identidadDispositivo }] = await Promise.all([import("@/lib/malla/relevo/real"), import("@/lib/network/identidad-dispositivo")]);
            const sobre = { t: "tu.msg" as const, v: 1 as const, id: crypto.randomUUID(), c: canal, b: cuerpo, de: { s: identidadDispositivo().syncDeviceId } };
            const r = await enviarPorRelevo({ neuronDeviceId: para }, sobre, { esperarRuta: false });
            if (r?.ok && r.relevo) {
                ultimoEnlace.set(para, "relevo:nodo");
                i.ordenFallo = false;
                i.ordenes = { camino: "capa", medio: "nodo", ...(r.relevo.nombre ? { nota: `por relevo de ${r.relevo.nombre}` } : {}) };
                i.ordenesViejas = false;
                publicar(para);
                return { ok: true };
            }
        } catch {
            /* sin relevo */
        }
    }
    for (const paso of plan.pasos) {
        const r = await t.enviarMensaje({ neuronDeviceId: para, enlaceId: paso.enlaceId }, canal, cuerpo);
        if (r.ok) {
            ultimoEnlace.set(para, paso.enlaceId);
            i.ordenFallo = false;
            i.ordenes = medioDeEnlaceUsado(paso, i.ctx.esWifiDirecto);
            i.ordenesViejas = false;
            publicar(para);
            return { ok: true };
        }
    }
    i.ordenFallo = true;
    publicar(para);
    return { ok: false, motivo: "medio-no-disponible" };
}

/** Solo para pruebas: fija lo que hay ahora entre dos aparatos. */
export function __fijarContexto(neurona: string, ctx: ContextoMedio): void {
    de(neurona).ctx = ctx;
    publicar(neurona);
}

/** Solo para pruebas: olvida todo el estado. */
export function __olvidarMedio(): void {
    for (const r of relojes.values()) clearInterval(r);
    relojes.clear();
    elecciones = null;
    internos.clear();
    forzadosPrueba.clear();
    ultimoEnlace.clear();
}

// ── React ────────────────────────────────────────────────────────────────────────────────────

export function usarMedioControl(neurona: string | null) {
    const suscribir = useCallback((cb: () => void) => {
        oyentes.add(cb);
        return () => void oyentes.delete(cb);
    }, []);
    const n = neurona ?? "";
    const snap = useSyncExternalStore(
        suscribir,
        () => instantaneaMedio(n),
        () => instantaneaMedio(n),
    );
    useEffect(() => {
        if (!neurona) return;
        void refrescarContexto(neurona);
        const id = setInterval(() => void refrescarContexto(neurona), REFRESCO_MS);
        return () => clearInterval(id);
    }, [neurona]);
    return snap;
}
