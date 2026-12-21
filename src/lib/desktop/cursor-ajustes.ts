// ════════════════════════════════════════════════════════════════
// StarSeed OS — Ajustes del cursor por neurona (CUR1221B)
// ----------------------------------------------------------------
// Capas: fábrica ⊕ cuenta (todas tus neuronas) ⊕ esta neurona. Cada neurona
// guarda solo lo que cambia respecto de la cuenta, bajo su id de aparato
// (thisDeviceId), así que la misma config viaja por la malla y cada aparato
// aplica la suya. También puede fijar su propio cursor y animación de clic,
// que pisan los de `starseed.cursorfx.v1` solo en ese aparato.
// Lo puro (resolver, migrar, sanear, acciones, agitar) va exportado para pruebas.
// ════════════════════════════════════════════════════════════════

import { useSyncExternalStore } from "react";

export type AccionClicCentral = "ninguna" | "astraura" | "protomolecula" | "editor" | "buscar" | "captura";

export interface AjustesCursor {
    /** Alto del cursor vivo en px (20–64). */
    tamano: number;
    /** Color del aura, la órbita y las pestañas (#rrggbb). */
    aura: string;
    /** El iris sigue la dirección del movimiento. */
    mirada: boolean;
    /** Cambia según lo que hay debajo (enlace, cargando, prohibido…). Con no, solo flecha y texto. */
    estados: boolean;
    /** Parpadea solo de vez en cuando, en reposo. */
    parpadeoOcioso: boolean;
    /** Agitar el ratón agranda el cursor un momento para encontrarlo. */
    agitar: boolean;
    /** Qué hace el clic central (la rueda). */
    clicCentral: AccionClicCentral;
}

/** Lo que una capa puede fijar: los ajustes y, por neurona, el cursor y el clic. */
export interface CapaCursor extends Partial<AjustesCursor> {
    cursor?: string;
    click?: string;
}

export interface AlmacenAjustesCursor {
    v: 1;
    cuenta: CapaCursor;
    neuronas: Record<string, CapaCursor>;
}

export const AJUSTES_CURSOR_FABRICA: AjustesCursor = {
    tamano: 30,
    aura: "#00f0ff",
    mirada: true,
    estados: true,
    parpadeoOcioso: true,
    agitar: true,
    clicCentral: "ninguna",
};

export const TAMANO_MIN = 20;
export const TAMANO_MAX = 64;
export const CLAVE_AJUSTES_CURSOR = "starseed.cursor.ajustes.v1";
export const EVENTO_AJUSTES_CURSOR = "starseed:cursor-ajustes";

export const ACCIONES_CLIC_CENTRAL: readonly { id: AccionClicCentral; nombre: string }[] = [
    { id: "ninguna", nombre: "Lo de siempre" },
    { id: "astraura", nombre: "Abrir Astraura" },
    { id: "protomolecula", nombre: "Abrir la Protomolécula" },
    { id: "editor", nombre: "Abrir el editor universal" },
    { id: "buscar", nombre: "Buscar en la red" },
    { id: "captura", nombre: "Captura (Cámara)" },
];

/** Colores sugeridos para el aura (paleta Trinity). */
export const AURAS_SUGERIDAS: readonly string[] = ["#00f0ff", "#007fff", "#7c3aed", "#ff2bd6", "#39ff14", "#ffbf00", "#f8f9fa"];

const HEX = /^#[0-9a-f]{6}$/;

/** Un color #rrggbb en minúsculas, o null. Nada más entra en el SVG. */
export function colorValido(valor: unknown): string | null {
    if (typeof valor !== "string") return null;
    const v = valor.trim().toLowerCase();
    if (HEX.test(v)) return v;
    if (/^#[0-9a-f]{3}$/.test(v)) return `#${v[1]}${v[1]}${v[2]}${v[2]}${v[3]}${v[3]}`;
    return null;
}

const ACCIONES_VALIDAS = new Set<string>(ACCIONES_CLIC_CENTRAL.map((a) => a.id));

/** Limpia una capa que llega del almacén o de otra neurona: lo inválido se suelta. */
export function sanearCapa(entrada: unknown): CapaCursor {
    if (!entrada || typeof entrada !== "object") return {};
    const e = entrada as Record<string, unknown>;
    const capa: CapaCursor = {};
    if (typeof e.tamano === "number" && Number.isFinite(e.tamano)) {
        capa.tamano = Math.round(Math.min(TAMANO_MAX, Math.max(TAMANO_MIN, e.tamano)));
    }
    const aura = colorValido(e.aura);
    if (aura) capa.aura = aura;
    for (const k of ["mirada", "estados", "parpadeoOcioso", "agitar"] as const) {
        if (typeof e[k] === "boolean") capa[k] = e[k] as boolean;
    }
    if (typeof e.clicCentral === "string" && ACCIONES_VALIDAS.has(e.clicCentral)) {
        capa.clicCentral = e.clicCentral as AccionClicCentral;
    }
    if (typeof e.cursor === "string" && e.cursor.length > 0 && e.cursor.length < 200) capa.cursor = e.cursor;
    if (typeof e.click === "string" && e.click.length > 0 && e.click.length < 60) capa.click = e.click;
    return capa;
}

export function almacenVacio(): AlmacenAjustesCursor {
    return { v: 1, cuenta: {}, neuronas: {} };
}

/** Lee el almacén guardado (JSON o ya parseado) con todo saneado. */
export function leerAlmacen(entrada: unknown): AlmacenAjustesCursor {
    let valor = entrada;
    if (typeof valor === "string") {
        try { valor = JSON.parse(valor); } catch { return almacenVacio(); }
    }
    if (!valor || typeof valor !== "object") return almacenVacio();
    const v = valor as Record<string, unknown>;
    const neuronas: Record<string, CapaCursor> = {};
    if (v.neuronas && typeof v.neuronas === "object") {
        for (const [id, capa] of Object.entries(v.neuronas as Record<string, unknown>)) {
            if (id && id.length < 120) neuronas[id] = sanearCapa(capa);
        }
    }
    return { v: 1, cuenta: sanearCapa(v.cuenta), neuronas };
}

export interface CursorResuelto {
    ajustes: AjustesCursor;
    /** Cursor y clic que fija esta neurona (pisan los de la cuenta), si los fija. */
    cursor?: string;
    click?: string;
    /** Qué claves vienen de la capa de esta neurona. */
    propiasDeNeurona: (keyof CapaCursor)[];
}

/** fábrica ⊕ cuenta ⊕ neurona. Pura. */
export function resolverAjustesCursor(almacen: AlmacenAjustesCursor, neuronaId: string | null): CursorResuelto {
    const deNeurona = (neuronaId && almacen.neuronas[neuronaId]) || {};
    const { cursor: _c, click: _k, ...cuenta } = almacen.cuenta;
    const { cursor, click, ...propios } = deNeurona;
    return {
        ajustes: { ...AJUSTES_CURSOR_FABRICA, ...cuenta, ...propios },
        cursor,
        click,
        propiasDeNeurona: Object.keys(deNeurona) as (keyof CapaCursor)[],
    };
}

/** Ámbito de una edición: «cuenta» o el id de una neurona. */
export type AmbitoCursor = "cuenta" | { neurona: string };

/** Aplica un cambio a una capa. `undefined` en un campo lo quita de la capa (vuelve a heredar). Pura. */
export function cambiarCapa(almacen: AlmacenAjustesCursor, ambito: AmbitoCursor, cambio: CapaCursor): AlmacenAjustesCursor {
    const actual = ambito === "cuenta" ? almacen.cuenta : almacen.neuronas[ambito.neurona] ?? {};
    const junto: Record<string, unknown> = { ...actual };
    for (const [k, valor] of Object.entries(cambio)) {
        if (valor === undefined) delete junto[k];
        else junto[k] = valor;
    }
    const capa = sanearCapa(junto);
    if (ambito === "cuenta") return { ...almacen, cuenta: capa };
    const neuronas = { ...almacen.neuronas };
    if (Object.keys(capa).length === 0) delete neuronas[ambito.neurona];
    else neuronas[ambito.neurona] = capa;
    return { ...almacen, neuronas };
}

/** Quita todo lo propio de una neurona: vuelve a seguir a la cuenta. Pura. */
export function olvidarNeurona(almacen: AlmacenAjustesCursor, neuronaId: string): AlmacenAjustesCursor {
    const neuronas = { ...almacen.neuronas };
    delete neuronas[neuronaId];
    return { ...almacen, neuronas };
}

// ── Acciones del clic central ────────────────────────────────────
export type DestinoAccion =
    | { tipo: "evento"; nombre: string; detalle?: Record<string, unknown> }
    | { tipo: "ruta"; ruta: string }
    | null;

/** A dónde lleva cada acción. Los nombres de evento son los de los buses del OS. Pura. */
export function destinoClicCentral(accion: AccionClicCentral): DestinoAccion {
    switch (accion) {
        case "astraura": return { tipo: "evento", nombre: "starseed:open-aurora-exocortex" };
        case "protomolecula": return { tipo: "evento", nombre: "starseed:protomolecula-abrir", detalle: {} };
        case "editor": return { tipo: "evento", nombre: "starseed:open-editor", detalle: {} };
        case "buscar": return { tipo: "ruta", ruta: "/hub?tab=buscador" };
        case "captura": return { tipo: "ruta", ruta: "/camara" };
        case "ninguna": return null;
        default: {
            const nunca: never = accion;
            return nunca;
        }
    }
}

// ── Agitar para encontrar el cursor ──────────────────────────────
/** Muestra de movimiento horizontal: instante (ms) y desplazamiento en x. */
export interface MuestraMovimiento { t: number; dx: number }

/**
 * ¿Se está agitando el ratón? Al menos 4 cambios de sentido en x dentro de
 * `ventanaMs`, cada tramo de al menos `tramoMin` px. Pura.
 */
export function detectarAgitar(muestras: readonly MuestraMovimiento[], ahora: number, ventanaMs = 600, tramoMin = 40): boolean {
    let giros = 0;
    let sentido = 0;
    let tramo = 0;
    for (const m of muestras) {
        if (ahora - m.t > ventanaMs || m.dx === 0) continue;
        const s = Math.sign(m.dx);
        if (s === sentido) {
            tramo += Math.abs(m.dx);
        } else {
            if (sentido !== 0 && tramo >= tramoMin) giros++;
            sentido = s;
            tramo = Math.abs(m.dx);
        }
    }
    if (tramo >= tramoMin && sentido !== 0) giros++;
    return giros >= 5;
}

// ── Almacén en el navegador ──────────────────────────────────────
function enCliente(): boolean {
    return typeof window !== "undefined" && typeof localStorage !== "undefined";
}

let cache: { raw: string; valor: AlmacenAjustesCursor } = { raw: "", valor: almacenVacio() };
const VACIO = almacenVacio();

export function leerAjustesCursor(): AlmacenAjustesCursor {
    if (!enCliente()) return VACIO;
    let raw = "";
    try { raw = localStorage.getItem(CLAVE_AJUSTES_CURSOR) ?? ""; } catch { raw = ""; }
    if (raw === cache.raw) return cache.valor;
    cache = { raw, valor: raw ? leerAlmacen(raw) : almacenVacio() };
    return cache.valor;
}

export function guardarAjustesCursor(almacen: AlmacenAjustesCursor): void {
    if (!enCliente()) return;
    try { localStorage.setItem(CLAVE_AJUSTES_CURSOR, JSON.stringify(almacen)); } catch { /* cuota llena */ }
    try { window.dispatchEvent(new Event(EVENTO_AJUSTES_CURSOR)); } catch { /* noop */ }
}

/** Cambia una capa y guarda. */
export function editarAjustesCursor(ambito: AmbitoCursor, cambio: CapaCursor): void {
    guardarAjustesCursor(cambiarCapa(leerAjustesCursor(), ambito, cambio));
}

function suscribir(cb: () => void): () => void {
    if (!enCliente()) return () => { };
    const alAlmacen = (e: StorageEvent) => { if (e.key === CLAVE_AJUSTES_CURSOR || e.key === null) cb(); };
    window.addEventListener(EVENTO_AJUSTES_CURSOR, cb);
    window.addEventListener("storage", alAlmacen);
    return () => {
        window.removeEventListener(EVENTO_AJUSTES_CURSOR, cb);
        window.removeEventListener("storage", alAlmacen);
    };
}

export function useAlmacenAjustesCursor(): AlmacenAjustesCursor {
    return useSyncExternalStore(suscribir, leerAjustesCursor, () => VACIO);
}

/** La clave del id de este aparato (la misma que usa lib/neurons). */
const CLAVE_ID_APARATO = "starseed.neuron.device-id";

/** El id de este aparato si ya tiene uno; no lo crea (eso lo hace lib/neurons). */
export function idEsteAparato(): string | null {
    if (!enCliente()) return null;
    try { return localStorage.getItem(CLAVE_ID_APARATO) || null; } catch { return null; }
}
