/**
 * LAB1220F · la «orden de prueba universal» (laboratorio-pruebas-malla-1220.md §4).
 *
 * Una prueba es un JSON que se ejecuta igual en el banco simulado y en los aparatos reales. Este módulo es PURO
 * (sin `node:*`, sin red, sin disco ni reloj propio): valida la orden con topes y caducidad corta, la traduce a la
 * orden del banco que ya existe (`prueba-mensaje|archivo|llamada`, BAN1130M) para ejecutarla con
 * `ejecutarOrdenMalla` tal cual, y decide el veredicto según los criterios pedidos.
 *
 * Honestidad: lo que el banco aún no sabe hacer (vídeo, control, internet, capa pública,
 * vetar un carril concreto, fragmentos fijos) se marca «no soportado aún» con su motivo, nunca se finge. Un dato que no se midió deja
 * su criterio «sin medir» y la prueba no es verde. Las condiciones que solo puede cumplir una persona son una lista
 * cerrada, quedan como «paso a mano» y la orden no se ejecuta hasta que la persona dice que están hechas.
 *
 * La firma, la cuenta, el anti-repetición y la frecuencia son de `orden-universal-firma.ts`; el viaje por la malla,
 * de `orden-universal-malla.ts`.
 */

import { BYTES_DEFECTO, BYTES_MAX, MAX_RELEVOS_ORDEN, VIAS, ejecutarOrdenMalla, esViaMalla, leerOrdenMalla, type MundoMalla, type OrdenMalla, type ResultadoMalla, type ViaMalla } from "./ordenes-malla";

/** Una orden universal vive como mucho 2 h (la firma de la cuenta no vale para siempre). */
export const VIDA_MAX_MS = 2 * 60 * 60_000;
/** Duración máxima de una carga con tiempo (llamada, vídeo, internet): 15 min, como el banco. */
export const DURACION_MAX_S = 900;
/** LAB1220C · el mismo tope que la orden del banco y el motor de relevo (techo de la cadena). */
export const MAX_RELEVOS = MAX_RELEVOS_ORDEN;
export const FRAGMENTOS_MAX = 1024;
export const LATENCIA_MAX_PEDIBLE_MS = 600_000;
export const KBPS_MAX_PEDIBLE = 10_000_000;

export const TIPOS_CARGA = ["mensaje", "archivo", "llamada", "video", "control", "internet"] as const;
export type TipoCarga = (typeof TIPOS_CARGA)[number];
export const CAPAS = ["privada", "publica", "cuenta"] as const;
export type Capa = (typeof CAPAS)[number];
/** Lo que se puede vetar: el camino directo entero o un carril concreto. */
export const VETABLES = ["directo", "lan-tcp", "ble-gatt", "ble-l2cap", "wifi-direct", "wifi-aware"] as const;
export type Vetable = (typeof VETABLES)[number];

const ROLES = ["origen", "destino", "relevo"] as const;
const ACCIONES_ROL: Record<string, string> = {
    "sin-internet-en": "Quitar internet en",
    "sin-wifi-en": "Apagar el Wi-Fi en",
    "sin-bluetooth-en": "Apagar el Bluetooth en",
    "pantalla-encendida-en": "Dejar la pantalla encendida en",
    "app-abierta-en": "Dejar StarSeed OS abierto en primer plano en",
};
const NOMBRE_ROL: Record<(typeof ROLES)[number], string> = { origen: "el aparato de origen", destino: "el aparato de destino", relevo: "el aparato que hace de relevo" };

/** Lista CERRADA de condiciones que solo puede cumplir una persona. Una que no esté aquí se rechaza. */
export const CONDICIONES_A_MANO: Readonly<Record<string, string>> = Object.freeze({
    ...Object.fromEntries(
        Object.entries(ACCIONES_ROL).flatMap(([accion, texto]) => ROLES.map((rol) => [`${accion}:${rol}`, `${texto} ${NOMBRE_ROL[rol]}`])),
    ),
    "router-apagado": "Apagar el router de la casa",
    "aparatos-separados": "Separar los aparatos (fuera del alcance del Bluetooth)",
});

export interface RutaUniversal {
    via: ViaMalla;
    relevos: string[];
    vetar: Vetable[];
    capa: Capa;
}
export interface CargaUniversal {
    tipo: TipoCarga;
    bytes?: number;
    duracionS?: number;
    fragmentos: "auto" | number;
    cifrado: "obligatorio";
}
export interface CriteriosUniversal {
    acuse?: boolean;
    huellaIgual?: boolean;
    latenciaMaxMs?: number;
    kbpsMin?: number;
    sinDuplicados?: boolean;
    /**
     * LAB1220E · fragmentación cifrada verificable: los testigos (relevos, carriles, puerta, destino) comprueban que el
     * relevo no tuvo la clave, que los trozos llegan con la misma huella, sin perdidos y nada en claro. Sin datos de
     * testigo queda «sin medir», nunca verde.
     */
    fragmentosVerificados?: boolean;
}
export interface OrdenUniversal {
    v: 1;
    id: string;
    firma: "cuenta";
    /** ISO 8601. Obligatoria y como mucho 2 h por delante. */
    caduca: string;
    /** Neurona (id UUID) que ejecuta la prueba. */
    origen: string;
    /** Neurona (UUID), aparato (huella hex de 64) o, solo para internet, una URL https. */
    destino: string;
    ruta: RutaUniversal;
    carga: CargaUniversal;
    criterios: CriteriosUniversal;
    condiciones: string[];
}

export type LecturaOrden = { ok: true; orden: OrdenUniversal } | { ok: false; motivo: string };

const RE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_HUELLA = /^[0-9a-f]{64}$/i;
const RE_NOMBRE_RELEVO = /^[^\s/]{1,64}$/;
/** El relevo que acepta la orden del banco (LAB1220A): uuid o sus 8 primeros hex. */
const RE_RELEVO_BANCO = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{8})$/i;
const CAMPOS = new Set(["v", "id", "firma", "caduca", "origen", "destino", "ruta", "carga", "criterios", "condiciones"]);
const CAMPOS_RUTA = new Set(["via", "relevos", "vetar", "capa"]);
const CAMPOS_CARGA = new Set(["tipo", "bytes", "duracionS", "fragmentos", "cifrado"]);
const CAMPOS_CRITERIOS = new Set(["acuse", "huellaIgual", "latenciaMaxMs", "kbpsMin", "sinDuplicados", "fragmentosVerificados"]);
const CON_BYTES: readonly TipoCarga[] = ["archivo", "video", "internet"];
const CON_DURACION: readonly TipoCarga[] = ["llamada", "video", "internet"];

function esObjeto(x: unknown): x is Record<string, unknown> {
    return !!x && typeof x === "object" && !Array.isArray(x);
}
function desconocido(o: Record<string, unknown>, permitidos: Set<string>, prefijo = ""): string | null {
    for (const k of Object.keys(o)) if (!permitidos.has(k)) return `campo-desconocido:${prefijo}${k}`;
    return null;
}
function entero(x: unknown, min: number, max: number): "ok" | "forma" | "tope" {
    if (typeof x !== "number" || !Number.isInteger(x)) return "forma";
    return x < min || x > max ? "tope" : "ok";
}

/**
 * Valida una orden universal con forma ESTRICTA (campos desconocidos fuera), topes y caducidad obligatoria y corta.
 * Rellena los valores por defecto (vía «auto», capa «privada», fragmentos «auto», cifrado «obligatorio»). Nunca lanza.
 */
export function leerOrdenUniversal(x: unknown, opc: { ahora: number }): LecturaOrden {
    const no = (motivo: string): LecturaOrden => ({ ok: false, motivo });
    if (!esObjeto(x)) return no("forma");
    const d = desconocido(x, CAMPOS);
    if (d) return no(d);
    if (x.v !== 1) return no("forma:v");
    if (typeof x.id !== "string" || !RE_ID.test(x.id)) return no("forma:id");
    if (x.firma !== "cuenta") return no("forma:firma");

    if (x.caduca === undefined) return no("caduca-falta");
    const caduca = typeof x.caduca === "string" ? Date.parse(x.caduca) : NaN;
    if (!Number.isFinite(caduca)) return no("forma:caduca");
    if (caduca <= opc.ahora) return no("caducada");
    if (caduca - opc.ahora > VIDA_MAX_MS) return no("caducidad-larga");

    if (typeof x.origen !== "string" || !RE_UUID.test(x.origen)) return no("forma:origen");

    // carga
    if (!esObjeto(x.carga)) return no("forma:carga");
    const c = x.carga;
    const dc = desconocido(c, CAMPOS_CARGA, "carga.");
    if (dc) return no(dc);
    if (typeof c.tipo !== "string" || !(TIPOS_CARGA as readonly string[]).includes(c.tipo)) return no("forma:carga.tipo");
    const tipo = c.tipo as TipoCarga;
    const carga: CargaUniversal = { tipo, fragmentos: "auto", cifrado: "obligatorio" };
    if (c.bytes !== undefined) {
        if (!CON_BYTES.includes(tipo)) return no("campo-no-aplica:bytes");
        const e = entero(c.bytes, 1, BYTES_MAX);
        if (e !== "ok") return no(`${e}:bytes`);
        carga.bytes = c.bytes as number;
    } else if (tipo === "archivo") carga.bytes = BYTES_DEFECTO;
    if (c.duracionS !== undefined) {
        if (!CON_DURACION.includes(tipo)) return no("campo-no-aplica:duracionS");
        const e = entero(c.duracionS, 1, DURACION_MAX_S);
        if (e !== "ok") return no(`${e}:duracionS`);
        carga.duracionS = c.duracionS as number;
    }
    if (c.fragmentos !== undefined && c.fragmentos !== "auto") {
        const e = entero(c.fragmentos, 1, FRAGMENTOS_MAX);
        if (e !== "ok") return no(`${e}:fragmentos`);
        carga.fragmentos = c.fragmentos as number;
    }
    if (c.cifrado !== undefined && c.cifrado !== "obligatorio") return no("forma:carga.cifrado");

    // destino (una URL solo para internet, y solo https)
    if (typeof x.destino !== "string") return no("forma:destino");
    if (tipo === "internet") {
        let url: URL | null = null;
        try {
            url = new URL(x.destino);
        } catch {
            url = null;
        }
        if (!url || url.protocol !== "https:" || x.destino.length > 512) return no("forma:destino");
    } else if (!(RE_UUID.test(x.destino) || RE_HUELLA.test(x.destino))) return no("forma:destino");
    const destino = tipo === "internet" ? x.destino : x.destino.toLowerCase();
    if (destino === x.origen.toLowerCase()) return no("forma:destino");

    // ruta
    const r = x.ruta === undefined ? {} : x.ruta;
    if (!esObjeto(r)) return no("forma:ruta");
    const dr = desconocido(r, CAMPOS_RUTA, "ruta.");
    if (dr) return no(dr);
    const via = r.via === undefined ? "auto" : r.via;
    if (!esViaMalla(via)) return no("forma:ruta.via");
    const capa = r.capa === undefined ? "privada" : r.capa;
    if (typeof capa !== "string" || !(CAPAS as readonly string[]).includes(capa)) return no("forma:ruta.capa");
    const relevos = r.relevos === undefined ? [] : r.relevos;
    if (!Array.isArray(relevos)) return no("forma:ruta.relevos");
    if (relevos.length > MAX_RELEVOS) return no("tope:relevos");
    if (!relevos.every((v) => typeof v === "string" && RE_NOMBRE_RELEVO.test(v)) || new Set(relevos).size !== relevos.length) return no("forma:ruta.relevos");
    const vetar = r.vetar === undefined ? [] : r.vetar;
    if (!Array.isArray(vetar) || !vetar.every((v) => (VETABLES as readonly string[]).includes(v)) || new Set(vetar).size !== vetar.length) return no("forma:ruta.vetar");
    if (capa === "cuenta" && via !== "auto" && via !== "cuenta") return no("ruta-contradictoria");
    if (via === "cuenta" && capa !== "cuenta" && capa !== "privada") return no("ruta-contradictoria");
    if (vetar.includes(via)) return no("ruta-contradictoria");
    const ruta: RutaUniversal = { via, relevos: relevos as string[], vetar: vetar as Vetable[], capa: capa as Capa };

    // criterios
    const k = x.criterios === undefined ? {} : x.criterios;
    if (!esObjeto(k)) return no("forma:criterios");
    const dk = desconocido(k, CAMPOS_CRITERIOS, "criterios.");
    if (dk) return no(dk);
    const criterios: CriteriosUniversal = {};
    for (const b of ["acuse", "huellaIgual", "sinDuplicados", "fragmentosVerificados"] as const) {
        if (k[b] === undefined) continue;
        if (typeof k[b] !== "boolean") return no(`forma:criterios.${b}`);
        criterios[b] = k[b] as boolean;
    }
    if (k.latenciaMaxMs !== undefined) {
        const e = entero(k.latenciaMaxMs, 1, LATENCIA_MAX_PEDIBLE_MS);
        if (e !== "ok") return no(`forma:criterios.latenciaMaxMs`);
        criterios.latenciaMaxMs = k.latenciaMaxMs as number;
    }
    if (k.kbpsMin !== undefined) {
        const e = entero(k.kbpsMin, 1, KBPS_MAX_PEDIBLE);
        if (e !== "ok") return no(`forma:criterios.kbpsMin`);
        criterios.kbpsMin = k.kbpsMin as number;
    }
    if (criterios.huellaIgual && tipo !== "archivo") return no("criterio-no-aplica:huellaIgual");

    // condiciones «paso a mano» (lista cerrada)
    const cond = x.condiciones === undefined ? [] : x.condiciones;
    if (!Array.isArray(cond) || cond.length > 8) return no("forma:condiciones");
    for (const cc of cond) {
        if (typeof cc !== "string") return no("forma:condiciones");
        if (!Object.prototype.hasOwnProperty.call(CONDICIONES_A_MANO, cc)) return no(`condicion-desconocida:${cc.slice(0, 64)}`);
    }
    if (new Set(cond).size !== cond.length) return no("forma:condiciones");

    return {
        ok: true,
        orden: { v: 1, id: x.id, firma: "cuenta", caduca: new Date(caduca).toISOString(), origen: x.origen.toLowerCase(), destino, ruta, carga, criterios, condiciones: cond as string[] },
    };
}

/** Las condiciones de la orden con su texto para la persona. Todas son «paso a mano»: la orden nunca las cumple sola. */
export function pasosAMano(u: OrdenUniversal): Array<{ id: string; pasoAMano: true; texto: string }> {
    return u.condiciones.map((id) => ({ id, pasoAMano: true as const, texto: CONDICIONES_A_MANO[id] ?? id }));
}

export type Traduccion = { ok: true; orden: OrdenMalla } | { ok: false; motivo: "no-soportado-aun" | "no-traducible"; detalle: string };

/**
 * Convierte la universal en la orden del banco de hoy. Lo que el banco aún no hace se dice («no-soportado-aun» y
 * qué), en vez de ejecutar otra cosa en su lugar. Un relevo elegido y el veto del directo sí llegan al transporte
 * (LAB1220A); una cadena de varios relevos o vetar un carril concreto, todavía no.
 */
export function aOrdenMalla(u: OrdenUniversal): Traduccion {
    const sin = (detalle: string): Traduccion => ({ ok: false, motivo: "no-soportado-aun", detalle });
    if (u.carga.tipo === "video" || u.carga.tipo === "control" || u.carga.tipo === "internet") return sin(`carga-${u.carga.tipo}`);
    // La capa pública exige el permiso del dueño del aparato y un contenedor aislado (regla del 14-11): aún no existe.
    if (u.ruta.capa === "publica") return sin("capa-publica");
    if (u.carga.fragmentos !== "auto") return sin("fragmentos-fijos");
    // Ruta forzada (LAB1220A la lleva al transporte del banco): un relevo elegido y/o el directo vetado van como via
    // «rele» + relevo + vetar; (LAB1220C) una cadena de varios relevos va entera en `relevos`. Lo que el banco aún no hace
    // se dice: vetar un carril concreto, un relevo con el primer salto por un carril fijo y un relevo dentro de la capa de la cuenta.
    const { relevos, vetar } = u.ruta;
    if (vetar.some((v) => v !== "directo")) return sin("vetar-carril");
    const forzada = relevos.length > 0 || vetar.length > 0;
    if (forzada && u.ruta.capa === "cuenta") return sin("relevo-en-capa-cuenta");
    if (forzada && u.ruta.via !== "auto" && u.ruta.via !== "rele") return sin("relevo-con-carril-fijo");
    const via: ViaMalla = u.ruta.capa === "cuenta" ? "cuenta" : forzada ? "rele" : u.ruta.via;
    // El banco valida el relevo (uuid u 8 hex de la cuenta); un nombre suelto no se resuelve aquí: «no-traducible».
    if (!relevos.every((r) => RE_RELEVO_BANCO.test(r))) return { ok: false, motivo: "no-traducible", detalle: "ruta.relevos" };
    const base = {
        v: 1 as const,
        id: u.id,
        origen: u.origen,
        destino: u.destino,
        caduca_ms: Date.parse(u.caduca),
        via,
        ...(relevos.length === 1 ? { relevo: relevos[0].toLowerCase() } : {}),
        ...(relevos.length > 1 ? { relevos: relevos.map((r) => r.toLowerCase()) } : {}),
        ...(vetar.length > 0 ? { vetar: ["directo"] } : {}),
        ...(u.criterios.fragmentosVerificados ? { testigo: true } : {}), // LAB1220E
    };
    const cruda =
        u.carga.tipo === "archivo"
            ? { ...base, tipo: "prueba-archivo", bytes: u.carga.bytes ?? BYTES_DEFECTO }
            : u.carga.tipo === "llamada"
              ? { ...base, tipo: "prueba-llamada", ...(u.carga.duracionS ? { duracion_ms: u.carga.duracionS * 1000 } : {}) }
              : { ...base, tipo: "prueba-mensaje" };
    const orden = leerOrdenMalla(cruda);
    return orden ? { ok: true, orden } : { ok: false, motivo: "no-traducible", detalle: u.carga.tipo };
}

/* ═════════════════════════════ criterios y veredicto ═════════════════════════════ */

export type NombreCriterio = "acuse" | "huellaIgual" | "latenciaMaxMs" | "kbpsMin" | "sinDuplicados" | "fragmentosVerificados";
export type EstadoCriterio = "ok" | "fallo" | "sin-medir";
export interface CriterioEvaluado {
    nombre: NombreCriterio;
    estado: EstadoCriterio;
    pedido: boolean | number;
    medido?: boolean | number | string;
}
export type EstadoVeredicto = "ok" | "fallo" | "sin-medir" | "no-soportado" | "paso-a-mano" | "rechazada" | "sin-respuesta";
export interface Veredicto {
    id: string;
    estado: EstadoVeredicto;
    /** Solo «ok» es verde: todo lo pedido se midió y se cumplió. */
    verde: boolean;
    motivo: string;
    criterios: CriterioEvaluado[];
    pasosAMano?: string[];
}
/** El resultado del banco, más lo que algunos mundos ya saben medir (p. ej. el simulador cuenta duplicados). */
export type ResultadoUniversal = ResultadoMalla & { duplicados?: number };

const ORDEN_CRITERIOS: readonly NombreCriterio[] = ["acuse", "huellaIgual", "latenciaMaxMs", "kbpsMin", "sinDuplicados", "fragmentosVerificados"];

function evaluarUno(nombre: NombreCriterio, pedido: boolean | number, tipo: TipoCarga, r: ResultadoUniversal): CriterioEvaluado {
    const sinMedir: CriterioEvaluado = { nombre, estado: "sin-medir", pedido };
    switch (nombre) {
        case "acuse": {
            if (tipo === "mensaje") {
                if (r.motivo === "sin-acuse") return { nombre, estado: "fallo", pedido, medido: false };
                return r.ok ? { nombre, estado: "ok", pedido, medido: true } : sinMedir;
            }
            if (tipo === "archivo") {
                // El acuse de un archivo es la huella que DEVUELVE el destino: sin ella no hay acuse medido.
                return typeof r.huellaDestino === "string" && RE_HUELLA.test(r.huellaDestino) ? { nombre, estado: "ok", pedido, medido: true } : sinMedir;
            }
            if (tipo === "llamada") return r.ok && r.medio ? { nombre, estado: "ok", pedido, medido: r.medio } : sinMedir;
            return sinMedir;
        }
        case "huellaIgual": {
            const a = r.huellaOrigen;
            const b = r.huellaDestino;
            if (typeof a !== "string" || typeof b !== "string" || !RE_HUELLA.test(a) || !RE_HUELLA.test(b)) return sinMedir;
            return { nombre, estado: a.toLowerCase() === b.toLowerCase() ? "ok" : "fallo", pedido, medido: a.toLowerCase() === b.toLowerCase() };
        }
        case "latenciaMaxMs":
            if (typeof r.ms !== "number" || !Number.isFinite(r.ms)) return sinMedir;
            return { nombre, estado: r.ms <= (pedido as number) ? "ok" : "fallo", pedido, medido: r.ms };
        case "kbpsMin":
            if (typeof r.kbps !== "number" || !Number.isFinite(r.kbps)) return sinMedir;
            return { nombre, estado: r.kbps >= (pedido as number) ? "ok" : "fallo", pedido, medido: r.kbps };
        case "sinDuplicados":
            if (typeof r.duplicados !== "number" || !Number.isFinite(r.duplicados)) return sinMedir;
            return { nombre, estado: r.duplicados === 0 ? "ok" : "fallo", pedido, medido: r.duplicados };
        case "fragmentosVerificados": {
            // LAB1220E · solo lo que devolvieron los testigos; sin bloque o «sin-medir», nunca verde.
            const t = r.testigo;
            if (!t || t.estado === "sin-medir") return { ...sinMedir, ...(t ? { medido: t.motivo } : {}) };
            return { nombre, estado: t.estado === "ok" ? "ok" : "fallo", pedido, medido: t.motivo };
        }
    }
}

/**
 * Decide ok/fallo según los criterios. El fallo de la ejecución manda (con su motivo); después, el primer criterio
 * que falla («criterio:<nombre>»); después, el primero sin medir («sin-medir:<nombre>»), que nunca es verde.
 */
export function evaluarCriterios(u: OrdenUniversal, r: ResultadoUniversal): Veredicto {
    const criterios: CriterioEvaluado[] = [];
    for (const nombre of ORDEN_CRITERIOS) {
        const pedido = u.criterios[nombre];
        if (pedido === undefined || pedido === false) continue;
        criterios.push(evaluarUno(nombre, pedido, u.carga.tipo, r));
    }
    const base = { id: u.id, criterios };
    if (!r.ok) return { ...base, estado: "fallo", verde: false, motivo: r.motivo || "fallo" };
    const falla = criterios.find((c) => c.estado === "fallo");
    if (falla) return { ...base, estado: "fallo", verde: false, motivo: `criterio:${falla.nombre}` };
    const falta = criterios.find((c) => c.estado === "sin-medir");
    if (falta) return { ...base, estado: "sin-medir", verde: false, motivo: `sin-medir:${falta.nombre}` };
    return { ...base, estado: "ok", verde: true, motivo: "ok" };
}

export interface EjecucionUniversal {
    veredicto: Veredicto;
    /** Solo si se ejecutó algo de verdad. */
    resultado?: ResultadoUniversal;
}

/**
 * El MISMO camino en el simulador y en los aparatos: traducir → `ejecutarOrdenMalla` con el mundo que toque →
 * `evaluarCriterios`. Con condiciones «paso a mano» no se ejecuta nada hasta que la persona diga que están hechas
 * (`pasosAManoHechos`); nunca se da por hecho por ella.
 */
export async function ejecutarOrdenUniversal(
    u: OrdenUniversal,
    mundo: MundoMalla,
    opc: { pasosAManoHechos?: (pasos: string[]) => boolean | Promise<boolean>; topeLlamadaExtraMs?: number } = {},
): Promise<EjecucionUniversal> {
    const t = aOrdenMalla(u);
    if (!t.ok) return { veredicto: { id: u.id, estado: "no-soportado", verde: false, motivo: `${t.motivo}:${t.detalle}`, criterios: [] } };
    if (u.condiciones.length > 0) {
        const hechos = opc.pasosAManoHechos ? await opc.pasosAManoHechos([...u.condiciones]) : false;
        if (hechos !== true) return { veredicto: { id: u.id, estado: "paso-a-mano", verde: false, motivo: "espera-paso-a-mano", criterios: [], pasosAMano: [...u.condiciones] } };
    }
    // Lo que el mundo mide de más (hoy: duplicados contados en el destino) se conserva; `ejecutarOrdenMalla` no lo copia.
    let duplicados: number | undefined;
    const anotarExtra = <T>(r: T): T => {
        const d = (r as { duplicados?: unknown } | null)?.duplicados;
        if (typeof d === "number" && Number.isFinite(d) && d >= 0) duplicados = d;
        return r;
    };
    // Integración LAB1220A: el destino y el plan de la orden pasan tal cual, y lo opcional del mundo (reloj, cuenta,
    // puerta) también; sin ello el envoltorio borraría la caducidad, la cuenta y el carril forzado.
    const observado: MundoMalla = {
        carrilDisponible: (via, destino, plan) => mundo.carrilDisponible(via, destino, plan),
        enviarMensaje: (d, plan) => mundo.enviarMensaje(d, plan).then(anotarExtra),
        enviarArchivo: (d, b, plan) => mundo.enviarArchivo(d, b, plan).then(anotarExtra),
        hacerLlamada: (d, ms) => mundo.hacerLlamada(d, ms).then(anotarExtra),
        ...(mundo.ahora ? { ahora: () => mundo.ahora!() } : {}),
        ...(mundo.esDeMiCuenta ? { esDeMiCuenta: (n: string) => mundo.esDeMiCuenta!(n) } : {}),
        ...(mundo.mismaCuenta ? { mismaCuenta: (n: string) => mundo.mismaCuenta!(n) } : {}),
        ...(mundo.pedirInternet ? { pedirInternet: (p: string, u: string, o: { relevo?: string; via?: ViaMalla }) => mundo.pedirInternet!(p, u, o) } : {}),
        // LAB1220E · los testigos de la orden: sin pasarlos, el criterio quedaría siempre «sin medir».
        ...(mundo.armarTestigo ? { armarTestigo: (x: Parameters<NonNullable<MundoMalla["armarTestigo"]>>[0]) => mundo.armarTestigo!(x) } : {}),
        ...(mundo.informeTestigo ? { informeTestigo: (id: string, ctx: { huellaArchivoIgual: boolean | null }) => mundo.informeTestigo!(id, ctx) } : {}),
    };
    const base = await ejecutarOrdenMalla(t.orden, observado, opc.topeLlamadaExtraMs !== undefined ? { topeLlamadaExtraMs: opc.topeLlamadaExtraMs } : {});
    const resultado: ResultadoUniversal = duplicados === undefined ? base : { ...base, duplicados };
    return { veredicto: evaluarCriterios(u, resultado), resultado };
}

/** Para quien quiera listar las vías válidas de una orden universal (las mismas del banco). */
export const VIAS_UNIVERSAL: readonly ViaMalla[] = VIAS;
