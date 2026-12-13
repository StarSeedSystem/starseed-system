/**
 * Propuestas de cambio de un archivo del canal · lado servidor (SOLO servidor: usa disco).
 * NUNCA escribe el archivo destino: solo LEE el actual (para comprobar que no cambió) y guarda la propuesta
 * como archivo de estado en `starseed_memory_root/mando/canales/propuestas/<id>.json` (fuera de git).
 * El cambio real lo encarga el director al enjambre, que pasa sus puertas. La puerta de acceso
 * (`guardianMando`) la pone la ruta `/api/mando/*`.
 */
import { createHash, randomBytes } from "node:crypto";
import { mkdir, open, readFile, readdir, realpath, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { analizarRuta, ENLACE_BIBLIOTECA_CAPA, esCanalEspacio, seAbreComoTexto, tipoDeArchivo } from "./espacio-canal";
import {
    contarCambios, diffLineas, diffUnificado, nombreColaDePropuesta, PATRON_ID_PROPUESTA, tareaDePropuesta, textoParaElCanal,
    TOPE_BYTES_EDITAR, TOPE_NOTA,
    type PropuestaGuardada, type ResumenPropuesta, type TareaDePropuesta,
} from "./propuesta-cambio";

export interface DepsPropuesta {
    /** Carpeta raíz del repo (solo se LEE de ella). */
    raizRepo: string;
    /** Carpeta de memoria de MetaGenesis (por defecto `<raizRepo>/starseed_memory_root`). */
    raizMemoria?: string;
    ahora?: () => Date;
    /** Parte aleatoria del id (6 letras o cifras), inyectable en pruebas. */
    azar?: () => string;
    quien?: string;
    /** Validador de colas (por defecto el de `src/lib/mando/colas.ts`); inyectable en pruebas. */
    validarCola?: (nombre: string, bruto: unknown) => { errores: string[] };
    /** Guardado de colas (por defecto `guardarCola` de `colas.ts`, que escribe en `starseed_memory_root/olas`). */
    guardarCola?: (nombre: string, tareas: TareaDePropuesta[], sobrescribir: boolean) => Promise<{ ok: boolean; archivo: string; error?: string }>;
}

export interface Respuesta {
    status: number;
    cuerpo: Record<string, unknown>;
}

const falla = (status: number, error: string, extra: Record<string, unknown> = {}): Respuesta => ({ status, cuerpo: { ok: false, error, ...extra } });
export const CARPETA_PROPUESTAS = "mando/canales/propuestas";
const TOPE_LISTA = 20;
const TOPE_ARCHIVOS_LEIDOS = 200;

function dirPropuestas(deps: DepsPropuesta): string {
    return path.join(deps.raizMemoria ?? path.join(deps.raizRepo, "starseed_memory_root"), CARPETA_PROPUESTAS);
}

function dentroDe(base: string, destino: string): boolean {
    return destino === base || destino.startsWith(base + path.sep);
}

function marca(d: Date): string {
    const p = (n: number, l = 2) => String(n).padStart(l, "0");
    return `${d.getUTCFullYear()}${p(d.getUTCMonth() + 1)}${p(d.getUTCDate())}${p(d.getUTCHours())}${p(d.getUTCMinutes())}${p(d.getUTCSeconds())}`;
}

function azarReal(): string {
    return randomBytes(6).toString("hex").slice(0, 6);
}

interface Cuerpo {
    canal?: unknown; raizId?: unknown; ruta?: unknown; baseSha256?: unknown; nuevo?: unknown; nota?: unknown;
}

export async function crearPropuesta(bruto: unknown, deps: DepsPropuesta): Promise<Respuesta> {
    const c = (bruto && typeof bruto === "object" ? bruto : {}) as Cuerpo;
    if (typeof c.canal !== "string" || !esCanalEspacio(c.canal)) return falla(400, "Canal desconocido.");
    if (typeof c.ruta !== "string") return falla(400, "Falta la ruta.");
    if (typeof c.nuevo !== "string") return falla(400, "Falta el contenido nuevo.");
    if (typeof c.baseSha256 !== "string" || !/^[0-9a-f]{64}$/.test(c.baseSha256)) return falla(400, "Falta la huella del archivo original.");
    const nota = typeof c.nota === "string" ? c.nota : "";
    if (nota.length > TOPE_NOTA) return falla(400, `La nota es muy larga (máximo ${TOPE_NOTA} letras).`);

    const a = analizarRuta(c.canal, c.ruta);
    if (!a.ok || a.relativa === "") return falla(403, "Esa ruta no está disponible en este canal.");
    if (typeof c.raizId === "string" && c.raizId !== a.raiz.id) return falla(400, "La carpeta no coincide con la ruta.");
    if (a.raiz.fuente === "capa") {
        return falla(409, "Este archivo se edita en la Biblioteca.", { enlace: ENLACE_BIBLIOTECA_CAPA });
    }
    const nombre = a.ruta.split("/").pop() ?? a.ruta;
    if (!seAbreComoTexto(tipoDeArchivo(nombre))) return falla(400, "Solo se pueden proponer cambios a archivos de texto o de código.");
    if (Buffer.byteLength(c.nuevo, "utf8") > TOPE_BYTES_EDITAR) return falla(413, "El archivo nuevo pasa de 200 KB: es demasiado grande para proponerlo aquí.");

    // Lee (nunca escribe) el archivo actual para comprobar que no cambió desde que la persona lo abrió.
    let actual: string;
    try {
        const baseRaiz = await realpath(path.join(deps.raizRepo, a.raiz.ruta));
        const real = await realpath(path.join(deps.raizRepo, a.ruta));
        if (!dentroDe(baseRaiz, real)) return falla(404, "Ese archivo no existe.");
        const s = await stat(real);
        if (!s.isFile()) return falla(400, "Eso no es un archivo.");
        if (s.size > TOPE_BYTES_EDITAR) return falla(413, "Este archivo pasa de 200 KB: no se puede editar aquí.");
        const fh = await open(real, "r");
        try {
            const buf = Buffer.alloc(s.size);
            const { bytesRead } = await fh.read(buf, 0, s.size, 0);
            const util = buf.subarray(0, bytesRead);
            if (util.subarray(0, 8000).includes(0)) return falla(400, "Este archivo no es de texto.");
            actual = util.toString("utf8");
        } finally {
            await fh.close();
        }
    } catch {
        return falla(404, "Ese archivo no existe.");
    }
    if (createHash("sha256").update(actual, "utf8").digest("hex") !== c.baseSha256) {
        return falla(409, "El archivo cambió desde que lo abriste. Ábrelo otra vez y repite tu cambio.");
    }
    if (actual === c.nuevo) return falla(400, "No hay cambios que proponer.");

    const diff = diffUnificado(a.ruta, actual, c.nuevo);
    const lineas = contarCambios(diffLineas(actual, c.nuevo)).total;
    const ahora = (deps.ahora ?? (() => new Date()))();
    const id = `PR-${marca(ahora)}-${(deps.azar ?? azarReal)()}`;
    if (!PATRON_ID_PROPUESTA.test(id)) return falla(500, "No pude crear el número de la propuesta.");
    const propuesta: PropuestaGuardada = {
        id, canal: c.canal, ruta: a.ruta, base_sha256: c.baseSha256, diff_unificado: diff, nuevo: c.nuevo,
        nota: nota.trim(), quien: deps.quien ?? "genesis-local", t: ahora.toISOString(), estado: "propuesta",
    };
    try {
        const dir = dirPropuestas(deps);
        await mkdir(dir, { recursive: true });
        const destino = path.join(dir, `${id}.json`);
        const temporal = `${destino}.${process.pid}.tmp`;
        await writeFile(temporal, JSON.stringify(propuesta, null, 2), { encoding: "utf8", flag: "wx" });
        await rename(temporal, destino);
    } catch {
        return falla(500, "No pude guardar la propuesta.");
    }
    return { status: 200, cuerpo: { ok: true, id, lineas, texto: textoParaElCanal(id, a.ruta, nota, lineas) } };
}

/** Propuestas de un archivo (las más nuevas primero, con tope). */
export async function listarPropuestas(canal: string, ruta: string, deps: DepsPropuesta): Promise<Respuesta> {
    if (!esCanalEspacio(canal)) return falla(400, "Canal desconocido.");
    const a = analizarRuta(canal, ruta);
    if (!a.ok) return falla(403, "Esa ruta no está disponible en este canal.");
    const dir = dirPropuestas(deps);
    let nombres: string[];
    try {
        nombres = (await readdir(dir)).filter((n) => n.endsWith(".json") && PATRON_ID_PROPUESTA.test(n.slice(0, -5)));
    } catch {
        return { status: 200, cuerpo: { ok: true, propuestas: [] } };
    }
    nombres.sort().reverse();
    const out: ResumenPropuesta[] = [];
    for (const n of nombres.slice(0, TOPE_ARCHIVOS_LEIDOS)) {
        if (out.length >= TOPE_LISTA) break;
        try {
            const p = JSON.parse(await readFile(path.join(dir, n), "utf8")) as Partial<PropuestaGuardada>;
            if (p.canal !== canal || p.ruta !== a.ruta || typeof p.id !== "string") continue;
            out.push({
                id: p.id, estado: String(p.estado ?? "propuesta"), t: String(p.t ?? ""), nota: String(p.nota ?? ""),
                lineas: contarDeDiff(String(p.diff_unificado ?? "")),
            });
        } catch {
            /* un archivo roto no tapa a los demás */
        }
    }
    return { status: 200, cuerpo: { ok: true, propuestas: out } };
}

function contarDeDiff(diff: string): number {
    let n = 0;
    for (const l of diff.split("\n")) {
        if ((l.startsWith("+") && !l.startsWith("+++")) || (l.startsWith("-") && !l.startsWith("---"))) n++;
    }
    return n;
}

/**
 * Convierte una propuesta guardada en trabajo real: una cola nueva del enjambre con UNA tarea.
 * Usa el validador y el guardado de `src/lib/mando/colas.ts` (el mismo formato, sin lanzar el orquestador) y anota
 * en la propuesta `{encargada: {cola, tarea, t}}`. Una propuesta ya encargada devuelve la cola que ya tenía.
 * Nunca escribe el archivo destino: los agentes lo aplican por la cola, con las puertas de siempre.
 */
export async function encargarPropuesta(id: unknown, deps: DepsPropuesta): Promise<Respuesta> {
    if (typeof id !== "string" || !PATRON_ID_PROPUESTA.test(id)) return falla(400, "El número de la propuesta no es válido.");
    const destino = path.join(dirPropuestas(deps), `${id}.json`);
    let propuesta: PropuestaGuardada;
    try {
        propuesta = JSON.parse(await readFile(destino, "utf8")) as PropuestaGuardada;
    } catch {
        return falla(404, "Esa propuesta no existe.");
    }
    if (!propuesta || propuesta.id !== id) return falla(404, "Esa propuesta no existe.");
    if (propuesta.encargada?.cola && propuesta.encargada.tarea) {
        return { status: 200, cuerpo: { ok: true, yaEncargada: true, cola: propuesta.encargada.cola, tarea: propuesta.encargada.tarea } };
    }
    const r = tareaDePropuesta(propuesta);
    if (!r.ok) return falla(422, r.error);
    const nombre = nombreColaDePropuesta(id);

    let validar = deps.validarCola;
    let guardar = deps.guardarCola;
    if (!validar || !guardar) {
        const colas = await import("@/lib/mando/colas");
        validar = validar ?? colas.validarCola;
        guardar = guardar ?? colas.guardarCola;
    }
    const v = validar(nombre, [r.tarea]);
    if (v.errores.length > 0) return falla(422, `La tarea no pasa el validador de colas: ${v.errores.join(" ")}`);
    const g = await guardar(nombre, [r.tarea], false);
    if (!g.ok) return falla(409, g.error || "No pude guardar la cola.");

    const ahora = (deps.ahora ?? (() => new Date()))();
    const anotada: PropuestaGuardada = { ...propuesta, encargada: { cola: nombre, tarea: r.tarea.id, t: ahora.toISOString() } };
    try {
        const temporal = `${destino}.${process.pid}.tmp`;
        await writeFile(temporal, JSON.stringify(anotada, null, 2), { encoding: "utf8", flag: "w" });
        await rename(temporal, destino);
    } catch {
        return falla(500, `La cola ${nombre} quedó guardada, pero no pude anotarlo en la propuesta.`, { cola: nombre, tarea: r.tarea.id });
    }
    return { status: 200, cuerpo: { ok: true, yaEncargada: false, cola: nombre, tarea: r.tarea.id } };
}
