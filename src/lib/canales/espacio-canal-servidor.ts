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
    mediosDe,
    nombreProhibido,
    seAbreComoTexto,
    tipoDeArchivo,
    visibleEnRaiz,
    type AnalisisRuta,
    type MedioArchivo,
    type TipoArchivo,
} from "./espacio-canal";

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

async function capaReal(): Promise<CapaLectura> {
    const m = await import("@/lib/library/capas-personales");
    return {
        listar: (ruta) => m.listarCarpetaCapa(ruta),
        leer: (ruta) => m.leerArchivoCapa(ruta),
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
