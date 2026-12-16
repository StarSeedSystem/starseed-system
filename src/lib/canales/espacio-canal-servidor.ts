/**
 * Espacio de trabajo de cada canal · lado servidor (SOLO servidor: usa disco y `git`).
 * Contrato: `architecture/canales-espacios-de-trabajo-1212.md`.
 *
 * Tres lecturas, todas ligeras y de solo lectura: lista de una carpeta, contenido de un archivo de texto y
 * versiones de un archivo (`git log --follow`). Todo pasa por `analizarRuta` y, además, por una comprobación de
 * enlaces simbólicos contra el disco. La puerta de acceso (`guardianMando`) la pone la ruta `/api/mando/*`.
 */
import { execFile } from "node:child_process";
import { lstat, open, readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import {
    analizarRuta,
    enlaceCommit,
    esCanalEspacio,
    raicesDe,
    mediosDe,
    nombreProhibido,
    seAbreComoTexto,
    tipoDeArchivo,
    visibleEnRaiz,
    type AnalisisRuta,
    type MedioArchivo,
    type TipoArchivo,
} from "./espacio-canal";
import { tipoImagenBytes } from "./archivo-en-herramienta";
import { agruparPorArchivo, normalizarConsulta, parsearGrep, TOPE_COINCIDENCIAS } from "./buscar-canal";
import { contarCambios, diffLineas } from "./propuesta-cambio";

export const TOPE_ENTRADAS = 500;
export const TOPE_BYTES_ARCHIVO = 200 * 1024;
export const TOPE_VERSIONES = 20;

export interface EntradaEspacio {
    nombre: string;
    ruta: string;
    tipo: "carpeta" | "archivo";
    clase?: TipoArchivo;
    tamano?: number;
    modificado?: string;
    enlaceDrive?: string;
}

export interface VersionArchivo {
    sha: string;
    corto: string;
    autor: string;
    fecha: string;
    asunto: string;
    enlace: string;
}

export interface CapaLectura {
    listar(ruta: string): Promise<{ items: Array<{ nombre: string; tipo: "folder" | "file"; ruta: string; tamaño?: number; modificado?: string; driveLink?: string }> }>;
    leer(ruta: string): Promise<{ contenido: string; tipo: string; nombre: string; driveLink?: string }>;
}

export interface DepsEspacio {
    /** Carpeta raíz del repo. */
    raizRepo: string;
    /** Ejecuta `git` con argumentos en lista (nunca una cadena de shell) y devuelve la salida. */
    git?: (args: string[], cwd: string) => Promise<string>;
    /** Lectura de la capa «Producción StarSeed» (por defecto, la de la Biblioteca). */
    capa?: CapaLectura;
}

export interface Respuesta {
    status: number;
    cuerpo: Record<string, unknown>;
}

const NO_DISPONIBLE: Respuesta = { status: 403, cuerpo: { ok: false, error: "Esa ruta no está disponible en este canal." } };
const falla = (status: number, error: string): Respuesta => ({ status, cuerpo: { ok: false, error } });

function gitReal(args: string[], cwd: string): Promise<string> {
    return new Promise((resolve, reject) => {
        execFile(
            "git",
            args,
            { cwd, timeout: 5000, maxBuffer: 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" } },
            (err, salida) => (err ? reject(err) : resolve(String(salida))),
        );
    });
}

/**
 * La capa «Producción StarSeed» se lee con la MISMA fuente que la Biblioteca (`produccion-capa-servidor`: copia local de
 * la Maggabox, manifiesto y notas de MetaGenesis). Antes se leía con `capas-personales`, que pide `capa.json` a una
 * neurona en `NEURONA_URL` (localhost:8765, que no corre) y, si falla, devuelve un índice vacío sin decirlo: el canal
 * enseñaba «Esta carpeta está vacía» con la capa llena (visto el 13-12 en /metagenesis, DIR1212AG).
 */
async function capaReal(): Promise<CapaLectura> {
    const m = await import("@/lib/library/produccion-capa-servidor");
    const raizNotas = m.raizNotasMetaGenesis();
    return {
        listar: (ruta) => m.listarCarpetaCapaReal(ruta, { raizNotas }),
        leer: (ruta) => m.leerArchivoCapaReal(ruta, { raizNotas }),
    };
}

/** ¿`destino` (ya resuelto) queda dentro de `base` (ya resuelto)? */
function dentroDe(base: string, destino: string): boolean {
    return destino === base || destino.startsWith(base + path.sep);
}

/** Ruta absoluta y real (sin enlaces) de un elemento del repo, o null si sale de su raíz o no existe. */
async function resolverEnRepo(deps: DepsEspacio, analisis: Extract<AnalisisRuta, { ok: true }>): Promise<string | null> {
    try {
        const baseRaiz = await realpath(path.join(deps.raizRepo, analisis.raiz.ruta));
        const real = await realpath(path.join(deps.raizRepo, analisis.ruta));
        return dentroDe(baseRaiz, real) ? real : null;
    } catch {
        return null;
    }
}

function relativaCapa(analisis: Extract<AnalisisRuta, { ok: true }>): string {
    return analisis.relativa;
}

/* ───────────────────────────────── Lista ───────────────────────────────── */

export async function listarEspacio(canal: string, ruta: string, deps: DepsEspacio): Promise<Respuesta> {
    const a = analizarRuta(canal, ruta);
    if (!a.ok) return NO_DISPONIBLE;
    const medios: MedioArchivo[] = mediosDe(a.raiz, a.ruta, true);

    if (a.raiz.fuente === "capa") {
        try {
            const capa = deps.capa ?? (await capaReal());
            const dentro = await capa.listar(relativaCapa(a));
            const entradas = dentro.items
                .filter((i) => !nombreProhibido(i.nombre))
                .map((i): EntradaEspacio => {
                    const carpeta = i.tipo === "folder";
                    return {
                        nombre: i.nombre,
                        ruta: `${a.raiz.ruta}/${i.ruta.replace(/^\/+/, "")}`,
                        tipo: carpeta ? "carpeta" : "archivo",
                        clase: carpeta ? undefined : tipoDeArchivo(i.nombre),
                        tamano: i.tamaño,
                        modificado: i.modificado,
                        enlaceDrive: i.driveLink,
                    };
                });
            return ordenarYRecortar(a.ruta, entradas, medios);
        } catch {
            return falla(502, "No pude leer la capa de producción ahora. Prueba otra vez en un momento.");
        }
    }

    const real = await resolverEnRepo(deps, a);
    if (!real) return falla(404, "Esa carpeta no existe.");
    try {
        if (!(await stat(real)).isDirectory()) return falla(400, "Eso no es una carpeta.");
        const nombres = (await readdir(real)).filter((n) => visibleEnRaiz(a.raiz, a.relativa, n));
        const baseRaiz = await realpath(path.join(deps.raizRepo, a.raiz.ruta));
        const entradas: EntradaEspacio[] = [];
        // Lotes pequeños: no se bloquea el servidor con cientos de lecturas a la vez.
        for (let i = 0; i < nombres.length; i += 64) {
            const lote = await Promise.all(
                nombres.slice(i, i + 64).map(async (nombre): Promise<EntradaEspacio | null> => {
                    const abs = path.join(real, nombre);
                    try {
                        const l = await lstat(abs);
                        let s = l;
                        if (l.isSymbolicLink()) {
                            const destino = await realpath(abs);
                            if (!dentroDe(baseRaiz, destino)) return null;
                            s = await stat(abs);
                        }
                        const esCarpeta = s.isDirectory();
                        if (!esCarpeta && !s.isFile()) return null;
                        return {
                            nombre,
                            ruta: `${a.ruta}/${nombre}`,
                            tipo: esCarpeta ? "carpeta" : "archivo",
                            clase: esCarpeta ? undefined : tipoDeArchivo(nombre),
                            tamano: esCarpeta ? undefined : s.size,
                            modificado: s.mtime.toISOString(),
                        };
                    } catch {
                        return null;
                    }
                }),
            );
            for (const e of lote) if (e) entradas.push(e);
        }
        return ordenarYRecortar(a.ruta, entradas, medios);
    } catch {
        return falla(500, "No pude leer esa carpeta.");
    }
}

function ordenarYRecortar(ruta: string, entradas: EntradaEspacio[], medios: MedioArchivo[]): Respuesta {
    entradas.sort((x, y) =>
        x.tipo !== y.tipo ? (x.tipo === "carpeta" ? -1 : 1) : x.nombre.localeCompare(y.nombre, "es", { sensitivity: "base" }),
    );
    const truncado = entradas.length > TOPE_ENTRADAS;
    return {
        status: 200,
        cuerpo: { ok: true, ver: "lista", ruta, entradas: entradas.slice(0, TOPE_ENTRADAS), total: entradas.length, truncado, medios },
    };
}

/* ──────────────────────────────── Archivo ──────────────────────────────── */

export async function leerArchivoEspacio(canal: string, ruta: string, deps: DepsEspacio): Promise<Respuesta> {
    const a = analizarRuta(canal, ruta);
    if (!a.ok || a.relativa === "") return NO_DISPONIBLE;
    const nombre = a.ruta.split("/").pop() ?? a.ruta;
    const clase = tipoDeArchivo(nombre);
    const medios = mediosDe(a.raiz, a.ruta, false);

    if (a.raiz.fuente === "capa") {
        try {
            const capa = deps.capa ?? (await capaReal());
            if (!seAbreComoTexto(clase)) {
                return { status: 200, cuerpo: { ok: true, ver: "archivo", ruta: a.ruta, nombre, clase, binario: true, medios } };
            }
            const f = await capa.leer(relativaCapa(a));
            const recortado = f.contenido.length > TOPE_BYTES_ARCHIVO;
            const enlaceDrive = f.driveLink;
            return {
                status: 200,
                cuerpo: {
                    ok: true, ver: "archivo", ruta: a.ruta, nombre, clase, binario: false, recortado,
                    texto: recortado ? f.contenido.slice(0, TOPE_BYTES_ARCHIVO) : f.contenido,
                    enlaceDrive, medios,
                },
            };
        } catch {
            return falla(404, "No encontré ese archivo en la capa de producción.");
        }
    }

    const real = await resolverEnRepo(deps, a);
    if (!real) return falla(404, "Ese archivo no existe.");
    try {
        const s = await stat(real);
        if (!s.isFile()) return falla(400, "Eso no es un archivo.");
        const datos = { ok: true, ver: "archivo", ruta: a.ruta, nombre, clase, tamano: s.size, modificado: s.mtime.toISOString(), medios };
        if (!seAbreComoTexto(clase)) return { status: 200, cuerpo: { ...datos, binario: true } };
        const fh = await open(real, "r");
        try {
            const buf = Buffer.alloc(Math.min(s.size, TOPE_BYTES_ARCHIVO + 1));
            const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
            const util = buf.subarray(0, bytesRead);
            if (util.subarray(0, 8000).includes(0)) return { status: 200, cuerpo: { ...datos, binario: true } };
            const recortado = bytesRead > TOPE_BYTES_ARCHIVO;
            const texto = util.subarray(0, Math.min(bytesRead, TOPE_BYTES_ARCHIVO)).toString("utf8");
            return { status: 200, cuerpo: { ...datos, binario: false, recortado, texto } };
        } finally {
            await fh.close();
        }
    } catch {
        return falla(500, "No pude abrir ese archivo.");
    }
}

/* ───────────────────────────── Bytes de imagen ───────────────────────────── */

export const TOPE_BYTES_IMAGEN = 8 * 1024 * 1024;

export type RespuestaBytes =
    | { status: 200; tipo: string; bytes: Buffer }
    | { status: number; cuerpo: { ok: false; error: string } };

const falloBytes = (status: number, error: string): RespuestaBytes => ({ status, cuerpo: { ok: false, error } });

/** Bytes de una imagen del repo (png, jpg, webp, gif, avif; hasta 8 MB). Misma validación de ruta que `leerArchivoEspacio`. */
export async function leerBytesEspacio(canal: string, ruta: string, deps: DepsEspacio): Promise<RespuestaBytes> {
    const a = analizarRuta(canal, ruta);
    if (!a.ok || a.relativa === "") return falloBytes(403, "Esa ruta no está disponible en este canal.");
    const nombre = a.ruta.split("/").pop() ?? a.ruta;
    const tipo = tipoImagenBytes(nombre);
    if (!tipo) return falloBytes(415, "Solo se sirven imágenes png, jpg, webp, gif o avif.");
    if (a.raiz.fuente === "capa") return falloBytes(415, "Las imágenes de la capa se ven en la Biblioteca.");
    const real = await resolverEnRepo(deps, a);
    if (!real) return falloBytes(404, "Ese archivo no existe.");
    try {
        const s = await stat(real);
        if (!s.isFile()) return falloBytes(400, "Eso no es un archivo.");
        if (s.size > TOPE_BYTES_IMAGEN) return falloBytes(413, "La imagen pesa más de 8 MB: no se abre aquí.");
        const fh = await open(real, "r");
        try {
            const buf = Buffer.alloc(s.size);
            const { bytesRead } = await fh.read(buf, 0, buf.length, 0);
            return { status: 200, tipo, bytes: buf.subarray(0, bytesRead) };
        } finally {
            await fh.close();
        }
    } catch {
        return falloBytes(500, "No pude abrir esa imagen.");
    }
}

/* ─────────────────────────────── Historial ─────────────────────────────── */

export function parsearHistorial(salida: string): VersionArchivo[] {
    const versiones: VersionArchivo[] = [];
    for (const linea of salida.split("\n")) {
        if (!linea.trim()) continue;
        const [sha, autor, fecha, ...asunto] = linea.split("\x1f");
        if (!sha || !/^[0-9a-f]{7,64}$/i.test(sha)) continue;
        versiones.push({
            sha, corto: sha.slice(0, 7), autor: autor ?? "", fecha: fecha ?? "", asunto: asunto.join(" ").trim(), enlace: enlaceCommit(sha),
        });
        if (versiones.length >= TOPE_VERSIONES) break;
    }
    return versiones;
}

export async function historialEspacio(canal: string, ruta: string, deps: DepsEspacio): Promise<Respuesta> {
    const a = analizarRuta(canal, ruta);
    if (!a.ok) return NO_DISPONIBLE;
    if (a.raiz.fuente === "capa") {
        return { status: 200, cuerpo: { ok: true, ver: "historial", ruta: a.ruta, versiones: [], nota: "Esta capa no usa GitHub: su historial vive en la Biblioteca." } };
    }
    try {
        const salida = await (deps.git ?? gitReal)(
            ["log", "--follow", "-n", String(TOPE_VERSIONES), "--format=%H%x1f%an%x1f%aI%x1f%s", "--", a.ruta],
            deps.raizRepo,
        );
        return { status: 200, cuerpo: { ok: true, ver: "historial", ruta: a.ruta, versiones: parsearHistorial(salida) } };
    } catch {
        return { status: 200, cuerpo: { ok: true, ver: "historial", ruta: a.ruta, versiones: [] } };
    }
}

/* ────────────────────────────── Versión ────────────────────────────── */

const SHA_REGEX = /^[0-9a-f]{7,64}$/i;

export async function versionEspacio(canal: string, ruta: string, sha: unknown, deps: DepsEspacio): Promise<Respuesta> {
    const a = analizarRuta(canal, ruta);
    if (!a.ok) return NO_DISPONIBLE;
    if (typeof sha !== "string" || !SHA_REGEX.test(sha)) return falla(400, "Versión no válida.");
    if (a.raiz.fuente === "capa") {
        return { status: 200, cuerpo: { ok: true, ver: "version", ruta: a.ruta, sha, nota: "Esta capa no usa GitHub" } };
    }
    try {
        const salida = await (deps.git ?? gitReal)(["show", `${sha}:${a.ruta}`], deps.raizRepo);
        const recortado = salida.length > TOPE_BYTES_ARCHIVO;
        const texto = recortado ? salida.slice(0, TOPE_BYTES_ARCHIVO) : salida;
        return { status: 200, cuerpo: { ok: true, ver: "version", ruta: a.ruta, sha, recortado, texto } };
    } catch {
        return falla(404, "Esa versión no tiene este archivo.");
    }
}

/* ────────────────────────────── Comparar ────────────────────────────── */

export async function compararEspacio(canal: string, ruta: string, sha: unknown, deps: DepsEspacio): Promise<Respuesta> {
    const version = await versionEspacio(canal, ruta, sha, deps);
    if (version.status !== 200) return version;
    const ahora = await leerArchivoEspacio(canal, ruta, deps);
    if (ahora.status !== 200) return ahora;
    const antes = (version.cuerpo.texto as string) ?? "";
    const despues = (ahora.cuerpo.texto as string) ?? "";
    const lineas = diffLineas(antes, despues).slice(0, 2000);
    const cambios = contarCambios(lineas);
    return { status: 200, cuerpo: { ok: true, ver: "comparar", sha: version.cuerpo.sha, lineas, cambios } };
}

/* ──────────────────────────────── Búsqueda ─────────────────────────────── */

/**
 * Búsqueda de texto (sin shell) en las raíces `repo` del canal: una sola llamada a
 * `git grep -n -I -i -F --max-count=3 -e <consulta> -- <rutas>`.
 * La capa de producción no se busca desde aquí: se busca desde la Biblioteca.
 */
export async function buscarEspacio(canal: string, consulta: unknown, deps: DepsEspacio): Promise<Respuesta> {
    if (!esCanalEspacio(canal)) return falla(400, "Canal desconocido.");
    const q = normalizarConsulta(consulta);
    if (q === null) return falla(400, "Escribe al menos 2 letras.");
    const todas = raicesDe(canal);
    const rutas = todas.filter((r) => r.fuente === "repo").map((r) => r.ruta);
    const tieneCapa = todas.some((r) => r.fuente === "capa");
    const base = {
        ok: true,
        ver: "buscar" as const,
        consulta: q,
        nota: tieneCapa ? "La capa de producción se busca desde la Biblioteca" : undefined,
    };
    if (rutas.length === 0) {
        return { status: 200, cuerpo: { ...base, coincidencias: [], archivos: [], recortado: false } };
    }
    try {
        const salida = await (deps.git ?? gitReal)(
            ["grep", "-n", "-I", "-i", "-F", "--max-count=3", "-e", q, "--", ...rutas],
            deps.raizRepo,
        );
        const coincidencias = parsearGrep(salida, canal);
        return {
            status: 200,
            cuerpo: {
                ...base,
                coincidencias,
                archivos: agruparPorArchivo(coincidencias),
                recortado: coincidencias.length >= TOPE_COINCIDENCIAS,
            },
        };
    } catch {
        return { status: 200, cuerpo: { ...base, coincidencias: [], archivos: [], recortado: false } };
    }
}

/* ────────────────────────────────── Árbol ────────────────────────────────── */

export const TOPE_NODOS_ARBOL = 400;
export const TOPE_HIJOS_ARBOL = 60;
export const PROFUNDIDAD_ARBOL = 3;
export const PROFUNDIDAD_MAX_ARBOL = 4;
/** Leer la capa de producción (Maggabox/Drive) es más caro: no se baja más de dos niveles. */
export const PROFUNDIDAD_CAPA_ARBOL = 2;

export interface NodoArbolServidor {
    raizId: string;
    ruta: string;
    nombre: string;
    esCarpeta: boolean;
    tipo: TipoArchivo | "carpeta";
    tamano?: number;
    modificado?: string;
    /** Solo carpetas: ¿se leyó su contenido? (false = no se bajó a ella por la profundidad o el tope). */
    cargada?: boolean;
}

export interface RaizArbolServidor {
    id: string;
    nombre: string;
    ruta: string;
    descripcion: string;
    nodos: NodoArbolServidor[];
    /** Hasta qué nivel se bajó en esta raíz. */
    profundidad: number;
    /** Si esta raíz no se pudo leer (no existe aquí, la capa no responde…), el motivo en llano. */
    error?: string;
}

function profundidadValida(v: number | undefined): number {
    if (v === undefined || !Number.isFinite(v)) return PROFUNDIDAD_ARBOL;
    return Math.min(PROFUNDIDAD_MAX_ARBOL, Math.max(1, Math.trunc(v)));
}

/**
 * Árbol de las carpetas del canal: para cada raíz (o solo la pedida), sus carpetas y archivos hasta `profundidad`.
 * Cada carpeta se lee con `listarEspacio`, así que pasa por las mismas reglas que `ver=lista` (ruta permitida,
 * nombres prohibidos, prefijos de la raíz, enlaces que salen del repo). Se baja por niveles y todas las raíces a la
 * vez, para que una carpeta enorme no deje sin árbol a las demás. Topes duros: 400 nodos y 60 hijos por carpeta.
 */
export async function arbolEspacio(
    canal: string,
    opciones: { raizId?: string; profundidad?: number },
    deps: DepsEspacio,
): Promise<Respuesta> {
    if (!esCanalEspacio(canal)) return falla(400, "Canal desconocido.");
    const todas = raicesDe(canal);
    const elegidas = opciones.raizId ? todas.filter((r) => r.id === opciones.raizId) : todas;
    if (opciones.raizId && elegidas.length === 0) return falla(400, "Esa carpeta de arranque no existe en este canal.");
    const profundidad = profundidadValida(opciones.profundidad);

    const salida: RaizArbolServidor[] = elegidas.map((r) => ({
        id: r.id, nombre: r.nombre, ruta: r.ruta, descripcion: r.descripcion, nodos: [],
        profundidad: Math.min(profundidad, r.fuente === "capa" ? PROFUNDIDAD_CAPA_ARBOL : PROFUNDIDAD_MAX_ARBOL),
    }));
    const faltan: Record<string, number> = {};
    let total = 0;
    let recortado = false;
    let frontera: Array<{ i: number; ruta: string }> = salida.map((r, i) => ({ i, ruta: r.ruta }));

    for (let nivel = 1; nivel <= profundidad && frontera.length > 0; nivel++) {
        const siguiente: Array<{ i: number; ruta: string }> = [];
        const lecturas: Array<{ i: number; ruta: string; r: Respuesta }> = [];
        for (let k = 0; k < frontera.length; k += 6) {
            const lote = await Promise.all(
                frontera.slice(k, k + 6).map(async (f) => ({ ...f, r: await listarEspacio(canal, f.ruta, deps) })),
            );
            lecturas.push(...lote);
        }
        for (const { i, ruta, r } of lecturas) {
            const raiz = salida[i];
            const carpetaPadre = raiz.nodos.find((n) => n.ruta === ruta);
            if (r.status !== 200) {
                if (nivel === 1) raiz.error = String(r.cuerpo.error ?? "No pude leer esta carpeta.");
                continue;
            }
            if (carpetaPadre) carpetaPadre.cargada = true;
            const entradas = (r.cuerpo.entradas as EntradaEspacio[]) ?? [];
            let admitidas = entradas.slice(0, TOPE_HIJOS_ARBOL);
            const libres = Math.max(0, TOPE_NODOS_ARBOL - total);
            if (admitidas.length > libres) admitidas = admitidas.slice(0, libres);
            const sobran = Math.max(entradas.length, Number(r.cuerpo.total ?? 0)) - admitidas.length;
            if (sobran > 0) {
                faltan[ruta] = sobran;
                recortado = true;
            }
            for (const e of admitidas) {
                const esCarpeta = e.tipo === "carpeta";
                raiz.nodos.push({
                    raizId: raiz.id,
                    ruta: e.ruta,
                    nombre: e.nombre,
                    esCarpeta,
                    tipo: esCarpeta ? "carpeta" : (e.clase ?? tipoDeArchivo(e.nombre)),
                    tamano: e.tamano,
                    modificado: e.modificado,
                    ...(esCarpeta ? { cargada: false } : {}),
                });
                total++;
                if (esCarpeta && nivel < raiz.profundidad) siguiente.push({ i, ruta: e.ruta });
            }
        }
        frontera = siguiente;
    }
    return {
        status: 200,
        cuerpo: {
            ok: true, ver: "arbol", profundidad, raices: salida, total, recortado, faltan,
            topeNodos: TOPE_NODOS_ARBOL, topeHijos: TOPE_HIJOS_ARBOL,
        },
    };
}
