/**
 * Sincronía por servidor de las carpetas de cada canal · lado servidor (SOLO servidor: usa disco y `git`).
 * Modelo y reglas: `sincronia-canal.ts`. La puerta de acceso (`guardianMando`) la pone la ruta.
 *
 * Solo lee: `git` con argumentos en lista (tope de 4 s por orden), tres archivos de estado con tope de tamaño
 * (`autopublicar-estado.json`, `oracle.json`, el manifiesto de la capa) y los medios que ya lee
 * `/api/mando/medios` (su propia caché de 60 s). No abre conexiones ni lanza sondeos nuevos.
 * De `oracle.json` solo se toman el commit y la hora de lectura: nunca direcciones, claves ni enlaces.
 */
import { execFile } from "node:child_process";
import { readFile, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { ENLACE_BIBLIOTECA_CAPA, enlaceGitHub, raicesDe, type IdCanalEspacio, type RaizCanal } from "./espacio-canal";
import {
    decidirDrive, decidirGithub, decidirMac, decidirMacCapa, decidirMaggabox, decidirOracle, filasProceso,
    ORDEN_ALMACEN, resumirManifiesto, sanearTexto, sinCopiaAqui, sinDato,
    type FilaAlmacenamiento, type MedidaRepo, type MedioProceso, type RaizSincronia, type RespuestaSincronia,
    type ResumenManifiesto,
} from "./sincronia-canal";

export const TOPE_GIT_MS = 4000;
export const TOPE_MEDIOS_MS = 4000;
const TOPE_JSON = 2_000_000;
const TOPE_MANIFIESTO = 6_000_000;
const SHA = /^[0-9a-f]{7,40}$/i;

export type GitFn = (args: string[], cwd: string) => Promise<{ codigo: number; salida: string }>;

export interface DepsSincronia {
    /** Carpeta raíz del repo. */
    raizRepo: string;
    git?: GitFn;
    /** Carpeta del hogar (por defecto, la del usuario). */
    home?: string;
    /** Carpeta `~/.starseed/produccion`. */
    produccion?: string;
    /** Los medios de cómputo ya leídos (por defecto, el lector de `/api/mando/medios`). */
    medios?: () => Promise<MedioProceso[] | null>;
    ahora?: () => Date;
}

function gitReal(args: string[], cwd: string): Promise<{ codigo: number; salida: string }> {
    return new Promise((resolve) => {
        execFile(
            "git", args,
            { cwd, timeout: TOPE_GIT_MS, maxBuffer: 1024 * 1024, env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" } },
            (err, salida) => {
                if (!err) return resolve({ codigo: 0, salida: String(salida) });
                const codigo = typeof (err as { code?: unknown }).code === "number" ? (err as { code: number }).code : -1;
                resolve({ codigo, salida: "" });
            },
        );
    });
}

async function leerJson(ruta: string, tope: number): Promise<unknown> {
    try {
        const s = await stat(ruta);
        if (!s.isFile() || s.size > tope) return null;
        return JSON.parse(await readFile(ruta, "utf-8")) as unknown;
    } catch {
        return null;
    }
}

/** El sha de lo último PUBLICADO de verdad (historial con resultado «publicado»; si no, la fase «publicado»). */
export function shaPublicado(estado: unknown): string | null {
    if (typeof estado !== "object" || estado === null) return null;
    const e = estado as Record<string, unknown>;
    if (Array.isArray(e.historial)) {
        for (let i = e.historial.length - 1; i >= 0; i--) {
            const h = e.historial[i] as Record<string, unknown> | null;
            if (h && h.resultado === "publicado" && typeof h.sha === "string" && SHA.test(h.sha)) return h.sha;
        }
    }
    if (e.fase === "publicado" && typeof e.sha === "string" && SHA.test(e.sha)) return e.sha;
    return null;
}

/** Del `oracle.json`: SOLO el commit que dejó anotado el A1 y cuándo se leyó. */
export function leerCommitOracle(json: unknown): { sha: string | null; leido: string | null } {
    const nodo = typeof json === "object" && json !== null ? (json as Record<string, unknown>).nodo : null;
    if (typeof nodo !== "object" || nodo === null) return { sha: null, leido: null };
    const n = nodo as Record<string, unknown>;
    const g = typeof n.guardian === "object" && n.guardian !== null ? (n.guardian as Record<string, unknown>) : {};
    const sha = typeof g.sha === "string" && SHA.test(g.sha) ? g.sha : null;
    const leido = typeof n.leido === "string" ? n.leido : typeof g.t === "string" ? g.t : null;
    return { sha, leido: leido && /^\d{4}-\d{2}-\d{2}/.test(leido) ? leido : null };
}

/** Las rutas de git de una raíz (con prefijos: un patrón por prefijo). */
export function pathspecs(raiz: RaizCanal): string[] {
    return raiz.prefijos?.length ? raiz.prefijos.map((p) => `${raiz.ruta}/${p}*`) : [`:(literal)${raiz.ruta}`];
}

async function medirRepo(raiz: RaizCanal, publicado: string | null, oracleSha: string | null, oracleLeido: string | null, git: GitFn, cwd: string): Promise<MedidaRepo | null> {
    const rutas = pathspecs(raiz);
    const [log, estado] = await Promise.all([
        git(["log", "-1", "--format=%H|%cI", "--", ...rutas], cwd),
        git(["status", "--porcelain", "--", ...rutas], cwd),
    ]);
    let ultimoCommit: MedidaRepo["ultimoCommit"] = null;
    const linea = log.codigo === 0 ? log.salida.trim() : "";
    const [sha, fecha] = linea.split("|");
    if (sha && SHA.test(sha)) ultimoCommit = { sha, fecha: fecha ?? "" };
    const cambios = estado.codigo === 0 ? estado.salida.split("\n").filter((l) => l.trim() !== "").length : null;
    const logOk = log.codigo === 0;
    if (!logOk) return null;

    const comparar = async (base: string | null): Promise<{ esAncestro: boolean | null; n: number | null }> => {
        if (!base) return { esAncestro: null, n: null };
        if (!ultimoCommit) return { esAncestro: true, n: 0 };
        const [anc, cuenta] = await Promise.all([
            git(["merge-base", "--is-ancestor", ultimoCommit.sha, base], cwd),
            git(["rev-list", "--count", `${base}..HEAD`, "--", ...rutas], cwd),
        ]);
        const esAncestro = anc.codigo === 0 ? true : anc.codigo === 1 ? false : null;
        const n = cuenta.codigo === 0 && /^\d+$/.test(cuenta.salida.trim()) ? Number(cuenta.salida.trim()) : null;
        return { esAncestro, n };
    };
    const [gh, a1] = await Promise.all([comparar(publicado), comparar(oracleSha)]);
    return {
        ultimoCommit,
        cambiosSinGuardar: cambios,
        publicado: { sha: publicado, esAncestro: gh.esAncestro, sinPublicar: gh.n },
        oracle: { sha: oracleSha, leido: oracleLeido, esAncestro: a1.esAncestro, sinCopiar: a1.n },
    };
}

function filasRepo(raiz: RaizCanal, medida: MedidaRepo | null): FilaAlmacenamiento[] {
    const enlace = enlaceGitHub(raiz.ruta, true);
    const mac = medida ? decidirMac(medida) : sinDato("mac", "tardó demasiado o no se pudo leer el repositorio.");
    const gh = medida ? decidirGithub(medida, enlace) : sinDato("github", "tardó demasiado o no se pudo leer el repositorio.", enlace);
    const a1 = medida ? decidirOracle(medida) : sinDato("oracle", "tardó demasiado o no se pudo leer el repositorio.");
    return [mac, gh, a1, sinCopiaAqui("drive"), sinCopiaAqui("maggabox")];
}

function filasCapa(r: ResumenManifiesto | null): FilaAlmacenamiento[] {
    return [
        decidirMacCapa(r),
        sinCopiaAqui("github"),
        sinDato("oracle", "no hay lectura de esta capa en el A1."),
        decidirDrive(r),
        decidirMaggabox(r, ENLACE_BIBLIOTECA_CAPA),
    ];
}

async function conTope<T>(p: Promise<T>, ms: number): Promise<T | null> {
    let id: ReturnType<typeof setTimeout> | undefined;
    try {
        return await Promise.race([p, new Promise<null>((r) => { id = setTimeout(() => r(null), ms); })]);
    } catch {
        return null;
    } finally {
        if (id) clearTimeout(id);
    }
}

async function mediosPorDefecto(): Promise<MedioProceso[] | null> {
    const { sondearMedios } = await import("@/lib/mando/medios-computo");
    const r = await sondearMedios();
    if (r.error && r.medios.length === 0) return null;
    return r.medios.map((m) => ({ id: m.id, nombre: m.nombre, estado: m.estado, capacidad: m.capacidad, detalle: m.detalle }));
}

function limpiar(fila: FilaAlmacenamiento): FilaAlmacenamiento {
    return { ...fila, detalle: sanearTexto(fila.detalle) };
}

export async function estadoSincronia(canal: IdCanalEspacio, deps: DepsSincronia): Promise<RespuestaSincronia> {
    const git = deps.git ?? gitReal;
    const home = deps.home ?? os.homedir();
    const produccion = deps.produccion ?? process.env.STARSEED_PRODUCCION_DIR ?? path.join(home, ".starseed", "produccion");
    const raices = raicesDe(canal);
    const hayRepo = raices.some((r) => r.fuente === "repo");
    const hayCapa = raices.some((r) => r.fuente === "capa");

    const [autopub, oracleJson, manifiestoJson, medios] = await Promise.all([
        hayRepo ? leerJson(path.join(produccion, "autopublicar-estado.json"), TOPE_JSON) : Promise.resolve(null),
        hayRepo ? leerJson(path.join(home, ".starseed", "oracle.json"), TOPE_JSON) : Promise.resolve(null),
        hayCapa ? leerJson(path.join(produccion, "manifiesto-produccion-starseed.json"), TOPE_MANIFIESTO) : Promise.resolve(null),
        conTope((deps.medios ?? mediosPorDefecto)(), TOPE_MEDIOS_MS),
    ]);
    const publicado = shaPublicado(autopub);
    const a1 = leerCommitOracle(oracleJson);
    const resumen = resumirManifiesto(manifiestoJson);

    const salida: RaizSincronia[] = await Promise.all(raices.map(async (raiz) => {
        let servidores: FilaAlmacenamiento[];
        if (raiz.fuente === "capa") servidores = filasCapa(resumen);
        else {
            const medida = await conTope(medirRepo(raiz, publicado, a1.sha, a1.leido, git, deps.raizRepo), TOPE_GIT_MS + 1000);
            servidores = filasRepo(raiz, medida);
        }
        servidores = ORDEN_ALMACEN.flatMap((id) => servidores.filter((s) => s.servidor === id)).map(limpiar);
        return { raizId: raiz.id, nombre: raiz.nombre, ruta: raiz.ruta, servidores };
    }));

    const proceso = filasProceso(canal, medios).map((f) => ({ ...f, detalle: sanearTexto(f.detalle), capacidad: sanearTexto(f.capacidad) }));
    return { canal, raices: salida, proceso, generadoEn: (deps.ahora?.() ?? new Date()).toISOString() };
}
