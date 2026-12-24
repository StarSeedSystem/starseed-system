// ════════════════════════════════════════════════════════════════════════════
// «Abrir con StarSeed OS» · los archivos que esperan a la persona (ABR1223)
// Cuatro puertas a la misma lista: la app nativa, la PWA (file_handlers), «Compartir» de Android con la PWA
// (share_target, lo guarda el service worker) y elegir o soltar en la propia ventana.
// Los archivos viven solo en este aparato y en la memoria de la pestaña: aquí no se sube nada.
// ════════════════════════════════════════════════════════════════════════════

import { abrirConNativo, type ArchivoAbiertoNativo } from "./nativo";
import { BYTES_MUESTRA, mimeDe } from "./logica";

/** Igual que en public/sw-logica.js (una prueba lo vigila). */
export const CACHE_COMPARTIDO = "starseed-compartido-v1";
export const PREFIJO_COMPARTIDO = "/__starseed/compartido/";

export type OrigenEntrada = "app" | "pwa" | "compartido" | "elegido" | "cerebro";

export interface DatoArchivo {
    etiqueta: string;
    valor: string;
    enlace?: string;
}

export interface ArchivoEntrante {
    id: string;
    nombre: string;
    bytes: number;
    mime: string;
    origen: OrigenEntrada;
    /** Ruta en el aparato, si la app la conoce (la usa quien lo abra con otro programa). */
    ruta?: string;
    /** De dónde viene y dónde más está, para enseñarlo junto al archivo. */
    datos?: DatoArchivo[];
    muestra(): Promise<Uint8Array>;
    archivo(): Promise<File>;
    descartar(): Promise<void>;
}

let lista: ArchivoEntrante[] = [];
const oyentes = new Set<() => void>();

function fijar(nueva: ArchivoEntrante[]): void {
    lista = nueva;
    for (const f of oyentes) f();
}

export const leerEntrantes = (): ArchivoEntrante[] => lista;
export function suscribirEntrantes(cb: () => void): () => void {
    oyentes.add(cb);
    return () => void oyentes.delete(cb);
}

function agregar(nuevos: ArchivoEntrante[]): void {
    const hay = new Set(lista.map((a) => a.id));
    const faltan = nuevos.filter((a) => !hay.has(a.id));
    if (faltan.length) fijar([...faltan, ...lista]);
}

function deFile(f: File, origen: OrigenEntrada, id: string, alDescartar?: () => Promise<unknown>): ArchivoEntrante {
    return {
        id, nombre: f.name || "archivo", bytes: f.size, mime: f.type || mimeDe(f.name), origen,
        muestra: async () => new Uint8Array(await f.slice(0, BYTES_MUESTRA).arrayBuffer()),
        archivo: async () => f,
        descartar: async () => void (await alDescartar?.()),
    };
}

let serie = 0;
export function agregarElegidos(archivos: Iterable<File>, origen: OrigenEntrada = "elegido"): void {
    agregar([...archivos].map((f) => deFile(f, origen, `${origen}-${Date.now().toString(36)}-${serie++}`)));
}

/** Un archivo que vive en un cerebro o en otra neurona: se lee cuando hace falta, el principio primero. */
export function agregarRemoto(a: {
    id: string; nombre: string; bytes: number; datos?: DatoArchivo[];
    leer: (rango?: { desde: number; hasta: number }) => Promise<Blob>;
}): void {
    const mime = mimeDe(a.nombre);
    let leido: Promise<File> | null = null;
    const nuevo: ArchivoEntrante = {
        id: a.id, nombre: a.nombre, bytes: a.bytes, mime, origen: "cerebro", datos: a.datos,
        muestra: async () => a.bytes === 0 ? new Uint8Array() : new Uint8Array(await (await a.leer({ desde: 0, hasta: Math.min(BYTES_MUESTRA, a.bytes) - 1 })).arrayBuffer()),
        archivo: () => (leido ??= a.leer().then((b) => new File([b], a.nombre, { type: mime })).catch((e) => {
            leido = null;
            throw e;
        })),
        descartar: async () => undefined,
    };
    // El que se acaba de abrir va primero, también si ya estaba.
    fijar([nuevo, ...lista.filter((x) => x.id !== a.id)]);
}

function deNativo(a: ArchivoAbiertoNativo): ArchivoEntrante {
    const n = abrirConNativo();
    let leido: Promise<File> | null = null;
    return {
        id: a.id, nombre: a.nombre, bytes: a.bytes, mime: mimeDe(a.nombre), origen: "app", ruta: a.ruta,
        async muestra() {
            const r = await n.leer(a.id, 0, BYTES_MUESTRA);
            if (!r.ok) throw new Error(r.motivo);
            return r.valor;
        },
        // Una sola lectura para verlo, guardarlo y compartirlo; si falla, se puede reintentar.
        archivo: () => (leido ??= n.archivo(a, mimeDe(a.nombre)).catch((e) => {
            leido = null;
            throw e;
        })),
        descartar: async () => void (await n.descartar([a.id])),
    };
}

/** Pregunta a la app qué hay esperando. Devuelve cuántos archivos NUEVOS llegaron. */
export async function recogerDeLaApp(): Promise<number> {
    const n = abrirConNativo();
    if (!n.disponible) return 0;
    const r = await n.lista();
    if (!r.ok || !Array.isArray(r.valor)) return 0;
    const hay = new Set(lista.map((a) => a.id));
    const nuevos = r.valor.filter((a) => !hay.has(a.id));
    agregar(nuevos.map(deNativo));
    return nuevos.length;
}

/** Lo que «Compartir» dejó en este navegador (lo guarda el service worker sin mandarlo a ningún servidor). */
export async function recogerCompartidos(): Promise<number> {
    if (typeof caches === "undefined" || !(await caches.has(CACHE_COMPARTIDO))) return 0;
    const c = await caches.open(CACHE_COMPARTIDO);
    const nuevos: ArchivoEntrante[] = [];
    for (const req of await c.keys()) {
        const id = new URL(req.url).pathname;
        if (!id.startsWith(PREFIJO_COMPARTIDO) || lista.some((a) => a.id === id)) continue;
        const r = await c.match(req);
        if (!r) continue;
        const nombre = decodeURIComponent(r.headers.get("X-Nombre") || "archivo");
        const f = new File([await r.blob()], nombre, { type: r.headers.get("Content-Type") || mimeDe(nombre) });
        nuevos.push(deFile(f, "compartido", id, () => c.delete(req)));
    }
    agregar(nuevos);
    return nuevos.length;
}

interface LaunchParams { files?: Array<{ getFile(): Promise<File> }> }
interface LaunchQueue { setConsumer(cb: (p: LaunchParams) => void): void }

/** «Abrir con» de la PWA instalada en Chrome o Edge de escritorio. */
export function escucharPwa(alLlegar: () => void): void {
    const cola = (globalThis as { launchQueue?: LaunchQueue }).launchQueue;
    cola?.setConsumer((p) => {
        if (!p.files?.length) return;
        void Promise.allSettled(p.files.map((h) => h.getFile())).then((rs) => {
            const ok = rs.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
            if (!ok.length) return;
            agregarElegidos(ok, "pwa");
            alLlegar();
        });
    });
}

/** Quita uno de la lista. El original de la persona no se toca nunca; solo se borran las copias de StarSeed OS. */
export async function quitarEntrante(id: string): Promise<void> {
    const a = lista.find((x) => x.id === id);
    fijar(lista.filter((x) => x.id !== id));
    await a?.descartar().catch(() => undefined);
}
