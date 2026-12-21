/**
 * LAB1220G · la matriz de pruebas conectada a lo REAL de un aparato: topología, canal de la orden universal, historial
 * local, calidad para el radar, resumen de fallos para la Mac y la tarea programada de madrugada.
 *
 * Sin `node:*`: todo lo pesado se carga a demanda con `import()` (lo importa la sección «Pruebas» de MetaGenesis, que
 * va al navegador). Las costuras (`DepsPruebasReal`) solo las sustituyen las pruebas.
 *
 * Decisiones (ver architecture/pruebas/matriz-pruebas-1221.md):
 *   · Historial en `localStorage` de ESTA neurona (`starseed.pruebas-malla.historial.v1`), los 600 más nuevos.
 *   · Versión = `OS_VERSION` (os-release.ts), más «nativa <NATIVE_VERSION>» si corre dentro de la app nativa.
 *   · Ronda abierta del banco: solo se sabe en la Mac (GET /api/banco-llamadas: una orden en el buzón o una serie
 *     armada). En cualquier otro sitio es «no se sabe» y la tarea programada NO corre. Además viene apagada.
 *   · El resumen de fallos va por la ruta local del banco (`tipo: "resumen-fallos"` → `fallos-matriz.json`); fuera de
 *     la Mac esa ruta no escribe y se dice.
 */

import { generarMatriz, type EntradaMatriz, type MatrizPruebas, type TopologiaPruebas } from "./generador-matriz";
import { ejecutarOrdenUniversal, type OrdenUniversal } from "./orden-universal";
import type { Lanzamiento } from "./orden-universal-malla";
import { publicarCalidadEnlaces } from "./calidad-enlaces-pruebas";
import {
    calidadPorEnlace,
    debeCorrerProgramada,
    ejecutarTanda,
    MAX_HISTORIAL,
    resumenFallos,
    ultimosResultados,
    type AvanceTanda,
    type MotivoProgramada,
    type RegistroPrueba,
} from "./tandas-pruebas";
import { topologiaDesdeFuentes } from "./topologia-pruebas";
import { NATIVE_VERSION, OS_VERSION } from "@/lib/version/os-release";

export const CLAVE_HISTORIAL = "starseed.pruebas-malla.historial.v1";
export const CLAVE_PROGRAMADA = "starseed.pruebas-malla.programada.v1";
/** Cada cuánto mira la tarea programada si toca. */
export const MIRAR_PROGRAMADA_MS = 10 * 60_000;

/* ═════════════════════════════ almacén local ═════════════════════════════ */

function almacen(): Storage | null {
    try {
        return typeof window !== "undefined" ? window.localStorage : null;
    } catch {
        return null;
    }
}

export function leerHistorial(): RegistroPrueba[] {
    try {
        const t = almacen()?.getItem(CLAVE_HISTORIAL);
        const j = t ? (JSON.parse(t) as unknown) : [];
        return Array.isArray(j) ? (j.filter((r) => r && typeof r === "object" && typeof (r as RegistroPrueba).clave === "string") as RegistroPrueba[]) : [];
    } catch {
        return [];
    }
}

export function anadirAlHistorial(nuevos: readonly RegistroPrueba[]): RegistroPrueba[] {
    const todo = [...leerHistorial(), ...nuevos].sort((a, b) => a.t - b.t).slice(-MAX_HISTORIAL);
    try {
        almacen()?.setItem(CLAVE_HISTORIAL, JSON.stringify(todo));
    } catch {
        /* sin almacenamiento: la tanda sigue valiendo para esta sesión */
    }
    publicarCalidadEnlaces(calidadPorEnlace(todo));
    return todo;
}

export interface Programada {
    activada: boolean;
    ultimaTanda: number | null;
    ultimoMotivo?: MotivoProgramada;
}

export function leerProgramada(): Programada {
    try {
        const j = JSON.parse(almacen()?.getItem(CLAVE_PROGRAMADA) ?? "null") as Partial<Programada> | null;
        return { activada: j?.activada === true, ultimaTanda: typeof j?.ultimaTanda === "number" ? j.ultimaTanda : null, ...(j?.ultimoMotivo ? { ultimoMotivo: j.ultimoMotivo } : {}) };
    } catch {
        return { activada: false, ultimaTanda: null };
    }
}

export function guardarProgramada(p: Programada): void {
    try {
        almacen()?.setItem(CLAVE_PROGRAMADA, JSON.stringify(p));
    } catch {
        /* sin almacenamiento: queda apagada al recargar */
    }
}

/** La versión con la que se prueba: la del OS y, dentro de la app nativa, la de la app. */
export function versionApp(): string {
    // Misma comprobación que `esAppNativa()` de nativa/puente.ts (sin importar el puente entero).
    const w = typeof window !== "undefined" ? (window as unknown as { __TAURI__?: { core?: { invoke?: unknown } } }) : null;
    return typeof w?.__TAURI__?.core?.invoke === "function" ? `${OS_VERSION}+nativa-${NATIVE_VERSION}` : OS_VERSION;
}

/* ═════════════════════════════ lo real, a demanda ═════════════════════════════ */

export interface DepsPruebasReal {
    topologia: () => Promise<TopologiaPruebas>;
    yo: () => string;
    /** Lanza por el canal de la orden universal (o, si el origen es esta neurona, aquí mismo). null = canal sin arrancar. */
    lanzador: () => Promise<Lanzar | null>;
    rondaAbierta: () => Promise<boolean | null>;
    enviarFallos: (cuerpo: unknown) => Promise<boolean>;
    ahora: () => number;
}

async function topologiaReal(): Promise<TopologiaPruebas> {
    const [neuronas, malla, transporte, relevo, puerta] = await Promise.all([
        import("@/lib/neurons/neurons"),
        import("@/lib/network/malla-neuronas"),
        import("@/lib/malla/transporte-universal"),
        import("@/lib/malla/relevo/real").catch(() => null),
        import("@/lib/malla/puerta/servicio").catch(() => null),
    ]);
    const yo = neuronas.thisDeviceId();
    const filas = malla.snapshotMallaNeuronas().misDispositivos;
    return topologiaDesdeFuentes({
        yo,
        neuronas: filas.map((f) => ({ neuronId: f.neuronId, nombre: f.nombre })),
        enlaces: await transporte.enlacesDisponibles().catch(() => []),
        relevos: relevo?.estadoRelevo().destinos ?? [],
        puertas: puerta?.estadoPuerta().puertas ?? [],
    });
}

type Lanzar = (u: OrdenUniversal, opc?: { esperaMs?: number }) => Promise<Lanzamiento>;

async function lanzadorReal(): Promise<Lanzar | null> {
    const real = await import("./orden-universal-real");
    const neuronas = await import("@/lib/neurons/neurons");
    const yo = neuronas.thisDeviceId().toLowerCase();
    const nodo = real.nodoOrdenUniversal();
    return async (u, opc) => {
        if (u.origen === yo) {
            // La prueba sale de esta neurona: se ejecuta aquí con el mundo real del banco, el mismo código que el canal.
            const mundo = (await import("./app")).mundoMallaReal();
            const ej = await ejecutarOrdenUniversal(u, mundo);
            return { veredicto: ej.veredicto, ...(ej.resultado ? { resultado: ej.resultado } : {}) };
        }
        if (!nodo) return { veredicto: { id: u.id, estado: "sin-respuesta", verde: false, motivo: "canal-sin-arrancar", criterios: [] } };
        return nodo.lanzar(u, opc);
    };
}

/** ¿Hay una ronda abierta del banco? true/false solo en la Mac (servidor local con la carpeta del banco); si no, null. */
export async function rondaAbiertaBanco(f: typeof fetch = fetch): Promise<boolean | null> {
    try {
        const r = await f("/api/banco-llamadas", { cache: "no-store" });
        if (!r.ok) return null;
        const j = (await r.json()) as { disponible?: boolean; orden?: unknown; app?: { armada?: unknown } | null };
        if (!j.disponible) return null;
        if (j.orden) return true;
        if (j.app && j.app.armada) return true;
        const app = await import("./app").catch(() => null);
        return app?.estadoBanco() ? true : false;
    } catch {
        return null;
    }
}

const DEPS_REALES: DepsPruebasReal = {
    topologia: topologiaReal,
    yo: () => {
        try {
            return (window.localStorage.getItem("starseed.neuron.device-id") ?? "").toLowerCase();
        } catch {
            return "";
        }
    },
    lanzador: lanzadorReal,
    rondaAbierta: () => rondaAbiertaBanco(),
    enviarFallos: async (cuerpo) => {
        const r = await fetch("/api/banco-llamadas", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(cuerpo), cache: "no-store" }).catch(() => null);
        return !!r?.ok;
    },
    ahora: () => Date.now(),
};

/* ═════════════════════════════ tandas ═════════════════════════════ */

export interface EstadoPruebas {
    corriendo: boolean;
    avance: AvanceTanda | null;
    mensaje: string | null;
}
let estado: EstadoPruebas = { corriendo: false, avance: null, mensaje: null };
const oyentes = new Set<() => void>();
let pararPedido = false;
function publicar(p: Partial<EstadoPruebas>): void {
    estado = { ...estado, ...p };
    for (const cb of Array.from(oyentes)) cb();
}
export const estadoPruebas = (): EstadoPruebas => estado;
export function suscribirPruebas(cb: () => void): () => void {
    oyentes.add(cb);
    return () => oyentes.delete(cb);
}
export function pararTanda(): void {
    pararPedido = true;
}

/** Genera la matriz desde la topología real y el historial de esta neurona (no lanza nada). */
export async function generarMatrizReal(d: DepsPruebasReal = DEPS_REALES): Promise<MatrizPruebas & { topologia: TopologiaPruebas }> {
    const topologia = await d.topologia();
    const m = generarMatriz(topologia, { ahora: d.ahora(), historial: ultimosResultados(leerHistorial()) });
    return { ...m, topologia };
}

export interface ResultadoTanda {
    registros: RegistroPrueba[];
    motivo: "ok" | "ocupado" | "canal-sin-arrancar" | "vacia";
    fallosEnviados: boolean | null;
}

/** Corre una tanda (una prueba elegida a mano o «probar todo»). Una tanda a la vez. */
export async function correrTanda(entradas: readonly EntradaMatriz[], d: DepsPruebasReal = DEPS_REALES): Promise<ResultadoTanda> {
    if (estado.corriendo) return { registros: [], motivo: "ocupado", fallosEnviados: null };
    if (entradas.length === 0) return { registros: [], motivo: "vacia", fallosEnviados: null };
    const lanzar = await d.lanzador();
    if (!lanzar) {
        publicar({ mensaje: "El canal de órdenes no está arrancado en esta neurona." });
        return { registros: [], motivo: "canal-sin-arrancar", fallosEnviados: null };
    }
    pararPedido = false;
    const version = versionApp();
    const sello = d.ahora().toString(36);
    publicar({ corriendo: true, mensaje: null, avance: { hechas: 0, total: entradas.length, actual: null, ultimo: null } });
    try {
        const registros = await ejecutarTanda(entradas, {
            lanzar,
            ahora: d.ahora,
            version,
            idOrden: (i) => `LAB-G-${sello}-${i}`,
            alAvance: (a) => publicar({ avance: a }),
            parar: () => pararPedido,
        });
        const historial = anadirAlHistorial(registros);
        const resumen = resumenFallos(historial, { version, ahora: d.ahora() });
        const fallosEnviados = resumen.fallos.length > 0 ? await d.enviarFallos({ tipo: "resumen-fallos", resumen }).catch(() => false) : null;
        publicar({ mensaje: pararPedido ? "Tanda parada: lo que no se lanzó no cuenta como hecho." : null });
        return { registros, motivo: "ok", fallosEnviados };
    } finally {
        publicar({ corriendo: false });
    }
}

/** «Probar todo»: la matriz entera (con sus topes) de una vez. */
export async function probarTodo(d: DepsPruebasReal = DEPS_REALES): Promise<ResultadoTanda> {
    const m = await generarMatrizReal(d);
    return correrTanda(m.entradas, d);
}

/** Mira una vez si toca la tanda de madrugada y, si toca, la corre. */
export async function mirarProgramada(d: DepsPruebasReal = DEPS_REALES): Promise<MotivoProgramada> {
    const p = leerProgramada();
    const ahora = d.ahora();
    const rondaAbierta = p.activada ? await d.rondaAbierta() : null;
    const decision = debeCorrerProgramada({ activada: p.activada, horaLocal: new Date(ahora).getHours(), ultimaTanda: p.ultimaTanda, ahora, rondaAbierta });
    guardarProgramada({ ...p, ultimoMotivo: decision.motivo });
    if (!decision.correr || estado.corriendo) return decision.motivo;
    guardarProgramada({ ...p, ultimaTanda: ahora, ultimoMotivo: "ok" });
    await probarTodo(d);
    return "ok";
}

let relojProgramada: ReturnType<typeof setInterval> | null = null;
/** Arranca la vigilancia de la tarea programada (idempotente). Apagada por defecto: sin activar no hace nada. */
export function iniciarTareaProgramada(d: DepsPruebasReal = DEPS_REALES): () => void {
    if (relojProgramada || typeof window === "undefined") return () => undefined;
    relojProgramada = setInterval(() => void mirarProgramada(d).catch(() => undefined), MIRAR_PROGRAMADA_MS);
    return () => {
        if (relojProgramada) clearInterval(relojProgramada);
        relojProgramada = null;
    };
}

/** El id de esta neurona (el mismo que usa la topología). Vacío si no se sabe. */
export const yoReal = (): string => DEPS_REALES.yo();

/** ¿Está arrancado aquí el canal de la orden universal? Sin él solo se pueden lanzar pruebas que salen de esta neurona. */
export async function canalOrdenesListo(): Promise<boolean> {
    try {
        const m = await import("./orden-universal-real");
        return m.nodoOrdenUniversal() !== null;
    } catch {
        return false;
    }
}
