/**
 * PSP1224A · pruebas que antes pedían mirar o tocar la pantalla: `prueba-lectura` (permisos, VPN y medios de una
 * neurona, sin cambiar nada), `prueba-descarga` (un archivo grande por varias neuronas, quitando una a mitad) y
 * `prueba-vpn` (encender, medir y dejarla como estaba). Contrato: `architecture/automejora-pruebas-malla.md` §18.
 *
 * Puro, como `ordenes-malla.ts`: la E/S llega por `MundoMalla`.
 */

export const QUE_LECTURA = ["permisos", "vpn", "medios"] as const;
export type QueLectura = (typeof QUE_LECTURA)[number];
export type TipoOrdenDentro = "prueba-lectura" | "prueba-descarga" | "prueba-vpn";

interface BaseDentro {
    v: 1;
    id: string;
    origen: string;
    destino: string;
    caduca_ms: number;
    /** Neurona que ejecuta la orden. */
    desde?: string;
    via?: undefined;
    relevo?: undefined;
    relevos?: undefined;
    vetar?: undefined;
    testigo?: undefined;
}
export interface OrdenLectura extends BaseDentro {
    tipo: "prueba-lectura";
    que: QueLectura;
}
/** `destino` es la neurona que baja el archivo: la ejecuta ella misma. */
export interface OrdenDescarga extends BaseDentro {
    tipo: "prueba-descarga";
    desde: string;
}
/** `destino` es el aparato cuya VPN se prueba: la ejecuta él mismo. */
export interface OrdenVpn extends BaseDentro {
    tipo: "prueba-vpn";
    desde: string;
    duracion_ms: number;
}
export type OrdenDentro = OrdenLectura | OrdenDescarga | OrdenVpn;

export const DURACION_VPN_MS = 20_000;
export const TOPE_DESCARGA_MS = 8 * 60_000;
/** Lo que puede tardar la VPN en encenderse y volver a como estaba, aparte de lo medido. */
export const TOPE_VPN_EXTRA_MS = 120_000;
const TOPE_LECTURA_MS = 45_000;

export interface MedidaDescarga {
    ok: boolean;
    motivo: string;
    ms: number;
    bytes: number;
    huellaIgual: boolean | null;
    /** Neuronas (8 hex) por las que salió algún trozo, con sus bytes. */
    puertas: Array<{ id: string; bytes: number }>;
    /** La que se quitó a mitad (8 hex) y con cuántos bytes recibidos en total. */
    quitada: { id: string; en: number } | null;
    /** PSP0102A · Si no llegó a empezar: las neuronas que se veían (8 hex), por qué enlace, a cuántos saltos y si van con límite de datos. */
    vistas?: Array<{ id: string; enlace: string; saltos: number; limitada: boolean }>;
}

export interface MedidaVpn {
    ok: boolean;
    motivo: string;
    ms: number;
    antes: string;
    despues: string;
    /** Milisegundos hasta que quedó encendida; null si ya lo estaba o no llegó a encenderse. */
    msEncender: number | null;
    recibidos: number | null;
    enviados: number | null;
    /** ¿Contestó internet con la VPN encendida? null: no se probó. */
    internet: boolean | null;
    /** PSP0102B · Lo que tardó en contestar desde que quedó encendida. */
    msInternet?: number | null;
    /** ¿Quedó como estaba? null: no se tocó. */
    restaurada: boolean | null;
}

export interface MundoDentro {
    leerNeurona?(neurona: string, que: QueLectura): Promise<{ ok: boolean; motivo?: string; datos?: Record<string, unknown> }>;
    descargar?(): Promise<MedidaDescarga>;
    probarVpn?(duracionMs: number): Promise<MedidaVpn>;
}

export interface ResultadoDentro {
    ok: boolean;
    motivo: string;
    durS: number;
    datos: string[];
}

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_NOMBRE = /^[^\s/]{1,64}$/;
const CAMPOS = new Set(["v", "tipo", "id", "origen", "destino", "caduca_ms", "desde", "que", "duracion_ms"]);

export function esTipoDentro(t: unknown): t is TipoOrdenDentro {
    return t === "prueba-lectura" || t === "prueba-descarga" || t === "prueba-vpn";
}

export function leerOrdenDentro(o: Record<string, unknown>): OrdenDentro | null {
    if (o.v !== 1 || !esTipoDentro(o.tipo) || Object.keys(o).some((k) => !CAMPOS.has(k))) return null;
    if (typeof o.id !== "string" || !RE_NOMBRE.test(o.id) || typeof o.origen !== "string" || !RE_NOMBRE.test(o.origen)) return null;
    if (typeof o.destino !== "string" || !RE_UUID.test(o.destino)) return null;
    if (typeof o.caduca_ms !== "number" || !Number.isFinite(o.caduca_ms)) return null;
    if (o.desde !== undefined && (typeof o.desde !== "string" || !RE_UUID.test(o.desde))) return null;
    const destino = o.destino.toLowerCase();
    const desde = typeof o.desde === "string" ? o.desde.toLowerCase() : undefined;
    const base = { v: 1 as const, id: o.id, origen: o.origen, destino, caduca_ms: o.caduca_ms };
    if ((o.que !== undefined) !== (o.tipo === "prueba-lectura") || (o.duracion_ms !== undefined && o.tipo !== "prueba-vpn")) return null;
    if (o.tipo === "prueba-lectura") {
        if (!(QUE_LECTURA as readonly unknown[]).includes(o.que)) return null;
        return { ...base, tipo: "prueba-lectura", que: o.que as QueLectura, ...(desde ? { desde } : {}) };
    }
    if (desde && desde !== destino) return null;
    if (o.tipo === "prueba-descarga") return { ...base, tipo: "prueba-descarga", desde: destino };
    const dur = o.duracion_ms ?? DURACION_VPN_MS;
    if (typeof dur !== "number" || !Number.isInteger(dur) || dur < 10_000 || dur > 120_000) return null;
    return { ...base, tipo: "prueba-vpn", desde: destino, duracion_ms: dur };
}

const limpio = (x: unknown): string => String(x ?? "").replace(/[^A-Za-z0-9._:,-]+/g, "-").slice(0, 60) || "sin-dato";
const siNo = (x: boolean | null | undefined): string => (x === true ? "si" : x === false ? "no" : "sin-medir");
const numero = (x: unknown): string => (typeof x === "number" && Number.isFinite(x) ? String(Math.round(x)) : "sin-medir");

/** `{a:"x",b:{c:1}}` → `a=x b=c:1`. Solo se recorre un nivel: lo demás no cabe en una línea. */
export function datosDeLectura(d: Record<string, unknown>): string[] {
    return Object.entries(d).map(([k, v]) => {
        if (v && typeof v === "object") {
            const dentro = Object.entries(v as Record<string, unknown>).map(([a, b]) => `${limpio(a)}:${b === null ? "sin-dato" : limpio(b)}`);
            return `${limpio(k)}=${dentro.join(",") || "nada"}`;
        }
        return `${limpio(k)}=${typeof v === "boolean" ? siNo(v) : v === null ? "sin-dato" : limpio(v)}`;
    });
}

/** Lo máximo que puede tardar en la neurona que la ejecuta. */
export function topeDentroMs(o: OrdenDentro): number {
    if (o.tipo === "prueba-lectura") return TOPE_LECTURA_MS;
    return o.tipo === "prueba-descarga" ? TOPE_DESCARGA_MS + 30_000 : o.duracion_ms + TOPE_VPN_EXTRA_MS;
}

export async function ejecutarDentro(o: OrdenDentro, m: MundoDentro): Promise<ResultadoDentro> {
    const no = (motivo: string): ResultadoDentro => ({ ok: false, motivo, durS: 0, datos: [] });
    if (o.tipo === "prueba-lectura") {
        if (!m.leerNeurona) return no("lectura-sin-soporte");
        const r = await m.leerNeurona(o.destino, o.que);
        return { ok: r.ok, motivo: r.ok ? "ok" : limpio(r.motivo ?? "fallo"), durS: 0, datos: [`que=${o.que}`, ...datosDeLectura(r.datos ?? {})] };
    }
    if (o.tipo === "prueba-descarga") {
        if (!m.descargar) return no("descarga-sin-soporte");
        const r = await m.descargar();
        const kbps = r.ms > 0 ? Math.round((r.bytes * 8) / r.ms) : null;
        return {
            ok: r.ok,
            motivo: limpio(r.motivo),
            durS: r.ms / 1000,
            datos: [
                `bytes=${r.bytes}`,
                `kbps=${numero(kbps)}`,
                `huella-igual=${siNo(r.huellaIgual)}`,
                `puertas=${r.puertas.map((p) => `${limpio(p.id)}:${p.bytes}`).join(",") || "ninguna"}`,
                `quitada=${r.quitada ? `${limpio(r.quitada.id)}:${r.quitada.en}` : "ninguna"}`,
                ...(r.vistas ? [`vistas=${r.vistas.map((v) => `${limpio(v.id)}:${limpio(v.enlace)}:${v.saltos}:${v.limitada ? "con-limite" : "libre"}`).join(",") || "ninguna"}`] : []),
            ],
        };
    }
    if (!m.probarVpn) return no("vpn-sin-soporte");
    const r = await m.probarVpn(o.duracion_ms);
    return {
        ok: r.ok,
        motivo: limpio(r.motivo),
        durS: r.ms / 1000,
        datos: [
            `antes=${limpio(r.antes)}`,
            `despues=${limpio(r.despues)}`,
            `restaurada=${r.restaurada === null ? "sin-tocar" : siNo(r.restaurada)}`,
            `ms_encender=${numero(r.msEncender)}`,
            `internet=${siNo(r.internet)}`,
            ...(r.msInternet != null ? [`ms_internet=${numero(r.msInternet)}`] : []),
            `recibidos=${numero(r.recibidos)}`,
            `enviados=${numero(r.enviados)}`,
        ],
    };
}
