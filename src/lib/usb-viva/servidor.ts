/**
 * USB StarSeed Viva · lectura de sus archivos desde la Mac donde está conectada (USV1223B). SOLO servidor.
 *
 * Nunca escribe en la USB. Si no está conectada, lee la copia de la Mac (la carpeta de origen) y, si tampoco
 * existe, enseña la lista que dejó la última pasada de `usb_viva.py`. Las claves y la bóveda no se sirven nunca.
 */
import { constants, createReadStream, promises as fs } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { mimeDe } from "@/lib/abrir-con/logica";
import { raizDelProyecto } from "@/lib/mando/raiz";
import {
    estaCerrado, madreDe, nombreDe, NOMBRE_VOLUMEN, rutaLimpia,
    type BusquedaUsb, type CarpetaUsb, type ClaveVolumen, type EntradaUsb, type EstadoUsb, type OrigenUsb,
} from "./tipos";

const TOPE_ENTRADAS = 2000;
const TOPE_BUSQUEDA = 200;
const MAX_APERTURAS = 30;
const VOLUMENES: ClaveVolumen[] = ["viva", "kit"];

export interface Entorno {
    /** `~/.starseed/usb-viva` */
    local: string;
    casa: string;
    config: string;
    /** Dónde aparece cada volumen, o null si no está conectado. */
    montaje: (clave: ClaveVolumen) => Promise<string | null>;
}

interface Config {
    carpetas?: { origen: string; destino: string }[];
    cerebro?: { carpetas?: { ruta: string; que: string; tambien_en: string[] }[] };
    modelos?: { archivo: string; para_preguntar?: boolean; nombre?: string }[];
}
/** carpeta → [nombre, bytes, modificado en segundos] de sus archivos y nombres de sus subcarpetas. */
interface Lista { t: number; carpetas: Record<string, { d: string[]; f: [string, number, number][] }> }

async function leerJson<T>(ruta: string): Promise<T | null> {
    try {
        return JSON.parse(await fs.readFile(ruta, "utf8")) as T;
    } catch {
        return null;
    }
}

/** Un volumen vale solo si es otro disco: si se desenchufa, `/Volumes/X` puede quedar como carpeta vacía. */
async function montajeReal(clave: ClaveVolumen): Promise<string | null> {
    const ruta = path.join("/Volumes", NOMBRE_VOLUMEN[clave]);
    try {
        const [v, raiz] = await Promise.all([fs.lstat(ruta), fs.stat("/Volumes")]);
        if (!v.isDirectory() || v.dev === raiz.dev) return null;
        if (clave === "viva") await fs.access(path.join(ruta, ".starseed", "almacen.json"));
        return ruta;
    } catch {
        return null;
    }
}

export function entornoReal(): Entorno {
    const casa = os.homedir();
    return { casa, local: path.join(casa, ".starseed", "usb-viva"), config: path.join(raizDelProyecto(), "config", "usb-viva.json"), montaje: montajeReal };
}

let listaVista: { ruta: string; marca: number; lista: Lista } | null = null;
async function leerLista(e: Entorno): Promise<Lista | null> {
    const ruta = path.join(e.local, "indice.json");
    try {
        const marca = (await fs.stat(ruta)).mtimeMs;
        if (listaVista?.ruta === ruta && listaVista.marca === marca) return listaVista.lista;
        const lista = await leerJson<Lista>(ruta);
        if (lista?.carpetas) listaVista = { ruta, marca, lista };
        return lista?.carpetas ? lista : null;
    } catch {
        return null;
    }
}

/** La ruta de verdad dentro de `base`, siguiendo enlaces; null si no existe o si acaba fuera. */
async function dentroDe(base: string, resto: string): Promise<string | null> {
    try {
        const [raiz, real] = await Promise.all([fs.realpath(base), fs.realpath(path.join(base, resto))]);
        return real === raiz || real.startsWith(raiz + path.sep) ? real : null;
    } catch {
        return null;
    }
}

/** Dónde se lee ahora mismo una ruta: la USB si está; si no, la carpeta de la Mac de la que sale la copia. */
async function resolver(e: Entorno, ruta: string): Promise<{ real: string; origen: Exclude<OrigenUsb, "lista"> } | null> {
    const [clave, ...partes] = ruta.split("/");
    const resto = partes.join("/");
    const usb = await e.montaje(clave as ClaveVolumen);
    if (usb) {
        const real = await dentroDe(usb, resto);
        return real ? { real, origen: "usb" } : null;
    }
    if (clave !== "viva") return null;
    const cfg = await leerJson<Config>(e.config);
    const pares = [{ origen: path.join(path.dirname(path.dirname(e.config)), "starseed_memory_root"), destino: "5-MetaGenesis/memoria" }, ...(cfg?.carpetas ?? [])];
    for (const { origen, destino } of pares) {
        if (resto !== destino && !resto.startsWith(`${destino}/`)) continue;
        if (!origen.startsWith("~") && !path.isAbsolute(origen)) continue; // vive en otro equipo
        const real = await dentroDe(origen.replace(/^~/, e.casa), resto.slice(destino.length));
        if (real) return { real, origen: "mac" };
    }
    return null;
}

const orden = (a: EntradaUsb, b: EntradaUsb): number =>
    (a.tipo === b.tipo ? 0 : a.tipo === "carpeta" ? -1 : 1) || a.nombre.localeCompare(b.nombre, "es", { numeric: true });

function entrada(ruta: string, tipo: EntradaUsb["tipo"], bytes: number, modificadoMs: number): EntradaUsb {
    return { nombre: nombreDe(ruta), ruta, tipo, bytes, modificadoMs, ...(estaCerrado(ruta) ? { cerrado: true } : {}) };
}

async function contexto(e: Entorno, ruta: string): Promise<Pick<CarpetaUsb, "que" | "tambienEn">> {
    const cfg = await leerJson<Config>(e.config);
    const c = cfg?.cerebro?.carpetas?.find((x) => ruta === `viva/${x.ruta}` || ruta.startsWith(`viva/${x.ruta}/`));
    return { ...(c ? { que: c.que } : {}), tambienEn: c?.tambien_en ?? [] };
}

export async function verCarpeta(cruda: string | null, e: Entorno = entornoReal()): Promise<CarpetaUsb | null> {
    const ruta = rutaLimpia(cruda);
    if (ruta === null) return null;
    const lista = async () => leerLista(e);
    if (ruta === "") {
        const montados = await Promise.all(VOLUMENES.map((v) => e.montaje(v)));
        return {
            ruta, origen: montados.some(Boolean) ? "usb" : "lista", tambienEn: [],
            entradas: VOLUMENES.map((v) => ({ ...entrada(v, "carpeta", 0, 0), nombre: NOMBRE_VOLUMEN[v] })),
        };
    }
    const ctx = await contexto(e, ruta);
    const sitio = await resolver(e, ruta);
    if (sitio) {
        const s = await fs.stat(sitio.real);
        if (s.isFile()) return { ruta, origen: sitio.origen, archivo: entrada(ruta, "archivo", s.size, s.mtimeMs), entradas: [], ...ctx };
        const hijos = (await fs.readdir(sitio.real, { withFileTypes: true })).filter((h) => !h.name.startsWith(".") || /^\.(env|github|agent|claude)/.test(h.name));
        hijos.sort((a, b) => Number(b.isDirectory()) - Number(a.isDirectory()) || a.name.localeCompare(b.name, "es", { numeric: true }));
        const entradas = await Promise.all(hijos.slice(0, TOPE_ENTRADAS).map(async (h): Promise<EntradaUsb | null> => {
            // Un enlace solo se enseña si no se sale: `resolver` lo vuelve a comprobar al abrirlo.
            const s2 = await fs.stat(path.join(sitio.real, h.name)).catch(() => null);
            if (!s2 || (!s2.isDirectory() && !s2.isFile())) return null;
            return entrada(`${ruta}/${h.name}`, s2.isDirectory() ? "carpeta" : "archivo", s2.isFile() ? s2.size : 0, s2.mtimeMs);
        }));
        return {
            ruta, origen: sitio.origen, entradas: entradas.filter((x): x is EntradaUsb => x !== null).sort(orden),
            ...(hijos.length > TOPE_ENTRADAS ? { recortada: true } : {}), ...ctx,
        };
    }
    // Conectada y sin esa ruta: no existe. Desconectada: lo que había la última vez.
    if (await e.montaje(ruta.split("/")[0] as ClaveVolumen)) return null;
    const l = await lista();
    if (!l) return null;
    const c = l.carpetas[ruta];
    if (!c) {
        const f = l.carpetas[madreDe(ruta)]?.f.find(([n]) => n === nombreDe(ruta));
        return f ? { ruta, origen: "lista", archivo: entrada(ruta, "archivo", f[1], f[2] * 1000), entradas: [], listaDe: l.t * 1000, ...ctx } : null;
    }
    const entradas = [...c.d.map((n) => entrada(`${ruta}/${n}`, "carpeta", 0, 0)), ...c.f.map(([n, b, t]) => entrada(`${ruta}/${n}`, "archivo", b, t * 1000))].sort(orden);
    return { ruta, origen: "lista", entradas: entradas.slice(0, TOPE_ENTRADAS), listaDe: l.t * 1000, ...(entradas.length > TOPE_ENTRADAS ? { recortada: true } : {}), ...ctx };
}

const llano = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Busca por nombre en la lista guardada: no recorre el disco. */
export async function buscar(consulta: string, e: Entorno = entornoReal()): Promise<BusquedaUsb> {
    const palabras = llano(consulta).split(/\s+/).filter(Boolean);
    const l = await leerLista(e);
    if (!l || palabras.length === 0) return { entradas: [], recortada: false, listaDe: l ? l.t * 1000 : null };
    const entradas: EntradaUsb[] = [];
    const casa = (n: string) => palabras.every((p) => n.includes(p));
    for (const [ruta, c] of Object.entries(l.carpetas)) {
        for (const n of c.d) if (casa(llano(n))) entradas.push(entrada(`${ruta}/${n}`, "carpeta", 0, 0));
        for (const [n, b, t] of c.f) if (casa(llano(n))) entradas.push(entrada(`${ruta}/${n}`, "archivo", b, t * 1000));
        if (entradas.length > TOPE_BUSQUEDA) break;
    }
    return { entradas: entradas.slice(0, TOPE_BUSQUEDA).sort(orden), recortada: entradas.length > TOPE_BUSQUEDA, listaDe: l.t * 1000 };
}

/** `bytes=a-b` → [a, b] dentro del archivo; null sin cabecera; "mal" si no se puede servir. */
export function rangoDe(cabecera: string | null, total: number): [number, number] | null | "mal" {
    if (!cabecera) return null;
    const m = cabecera.match(/^bytes=(\d*)-(\d*)$/);
    if (!m || (!m[1] && !m[2])) return "mal";
    const desde = m[1] ? Number(m[1]) : Math.max(0, total - Number(m[2]));
    const hasta = m[1] && m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
    return desde > hasta || desde >= total ? "mal" : [desde, hasta];
}

let cola: Promise<void> = Promise.resolve();
/** Las últimas aperturas, para el medidor. Se quedan en la Mac. */
export function anotarApertura(ruta: string, e: Entorno = entornoReal(), ahora = Date.now()): Promise<void> {
    cola = cola.then(async () => {
        const f = path.join(e.local, "aperturas.json");
        const previas = (await leerJson<{ ruta: string; t: number }[]>(f)) ?? [];
        const lista = [{ ruta, t: ahora }, ...(Array.isArray(previas) ? previas : []).filter((a) => a.ruta !== ruta)].slice(0, MAX_APERTURAS);
        await fs.mkdir(e.local, { recursive: true });
        await fs.writeFile(`${f}.tmp`, JSON.stringify(lista));
        await fs.rename(`${f}.tmp`, f);
    }).catch(() => undefined);
    return cola;
}

const sinCache = { "Cache-Control": "no-store" };
const fallo = (estado: number, error: string): Response => Response.json({ error }, { status: estado, headers: sinCache });

/** El archivo por flujo, entero o por trozos. */
export async function servirArchivo(cruda: string | null, rango: string | null, e: Entorno = entornoReal()): Promise<Response> {
    const ruta = rutaLimpia(cruda);
    if (!ruta) return fallo(400, "Ruta no válida.");
    if (estaCerrado(ruta)) return fallo(403, "Las claves y la bóveda no se abren desde aquí.");
    const sitio = await resolver(e, ruta);
    if (!sitio) return fallo(404, "Ese archivo no está disponible ahora: la USB no está conectada o ya no existe.");
    // Un enlace con nombre inocente puede apuntar a una clave: se mira también a dónde llega.
    if (sitio.real.split(path.sep).some((p) => p === "6-Boveda-cifrada") || estaCerrado(`viva/${nombreDe(sitio.real)}`)) {
        return fallo(403, "Las claves y la bóveda no se abren desde aquí.");
    }
    let mano: fs.FileHandle;
    try {
        mano = await fs.open(sitio.real, constants.O_RDONLY | constants.O_NOFOLLOW);
    } catch {
        return fallo(404, "No se pudo leer el archivo.");
    }
    const s = await mano.stat();
    const r = s.isFile() ? rangoDe(rango, s.size) : "mal";
    if (!s.isFile() || r === "mal") {
        await mano.close();
        return s.isFile() ? new Response(null, { status: 416, headers: { ...sinCache, "Content-Range": `bytes */${s.size}` } }) : fallo(400, "Es una carpeta.");
    }
    if (!r) void anotarApertura(ruta, e);
    const [desde, hasta] = r ?? [0, s.size - 1];
    const cabeceras: Record<string, string> = {
        ...sinCache,
        "Content-Type": mimeDe(nombreDe(ruta)) || "application/octet-stream",
        "Content-Length": String(Math.max(0, hasta - desde + 1)),
        "Accept-Ranges": "bytes",
        // Se descarga, no se ejecuta: quien lo enseña es la ventana «Abrir con StarSeed OS».
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(nombreDe(ruta))}`,
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'",
        ...(r ? { "Content-Range": `bytes ${desde}-${hasta}/${s.size}` } : {}),
    };
    if (s.size === 0) {
        await mano.close();
        return new Response(null, { headers: cabeceras });
    }
    const flujo = createReadStream(sitio.real, { fd: mano, start: desde, end: hasta });
    return new Response(Readable.toWeb(flujo) as ReadableStream<Uint8Array>, { status: r ? 206 : 200, headers: cabeceras });
}

interface EstadoCrudo {
    ultima_conexion?: number;
    haciendo?: string;
    volumenes?: Partial<Record<ClaveVolumen, { libre_gb?: number; total_gb?: number; cifrado?: boolean }>>;
    trabajos?: Record<string, { resultado?: string; detalle?: string; t?: number }>;
    uso?: Record<string, { bytes: number; archivos: number }>;
}

const NOMBRE_TRABAJO: Record<string, string> = {
    guias: "Guías", repos: "Repositorios de GitHub", codigo: "Código de los programas", instaladores: "Instaladores", memoria: "Memoria de MetaGenesis",
    estado: "Ajustes cifrados", base: "Base de datos cifrada", carpetas: "Carpetas de trabajo", modelos: "Modelos de IA", drive: "Google Drive", verificar: "Comprobación de archivos",
    revision: "Revisión de lo que sobra",
};

export async function verEstado(e: Entorno = entornoReal()): Promise<EstadoUsb> {
    const [crudo, cfg, aperturas, viva, kit, lista] = await Promise.all([
        leerJson<EstadoCrudo>(path.join(e.local, "estado.json")), leerJson<Config>(e.config),
        leerJson<{ ruta: string; t: number }[]>(path.join(e.local, "aperturas.json")), e.montaje("viva"), e.montaje("kit"),
        fs.stat(path.join(e.local, "indice.json")).catch(() => null),
    ]);
    const conectada = Boolean(viva && kit);
    return {
        conocida: crudo !== null || conectada,
        conectada,
        cifrada: crudo?.volumenes?.viva?.cifrado ?? null,
        ultimaConexionMs: crudo?.ultima_conexion ? crudo.ultima_conexion * 1000 : null,
        haciendo: conectada && crudo?.haciendo ? NOMBRE_TRABAJO[crudo.haciendo] ?? crudo.haciendo : null,
        volumenes: VOLUMENES.flatMap((clave) => {
            const v = crudo?.volumenes?.[clave];
            return v ? [{ clave, nombre: NOMBRE_VOLUMEN[clave], libreGb: v.libre_gb ?? 0, totalGb: v.total_gb ?? 0 }] : [];
        }),
        carpetas: (cfg?.cerebro?.carpetas ?? []).map((c) => {
            const u = crudo?.uso?.[`viva/${c.ruta}`];
            return { ruta: `viva/${c.ruta}`, que: c.que, tambienEn: c.tambien_en, bytes: u?.bytes ?? null, archivos: u?.archivos ?? null };
        }),
        trabajos: Object.entries(crudo?.trabajos ?? {}).map(([id, t]) => ({
            id, nombre: NOMBRE_TRABAJO[id] ?? id, resultado: t.resultado ?? "", detalle: (t.detalle ?? "").slice(0, 200), t: (t.t ?? 0) * 1000,
        })).sort((a, b) => b.t - a.t),
        aperturas: (Array.isArray(aperturas) ? aperturas : []).slice(0, 8),
        modelos: (cfg?.modelos ?? []).map((m) => m.archivo).filter((a) => a.endsWith(".gguf")),
        listaDe: lista ? lista.mtimeMs : null,
    };
}
