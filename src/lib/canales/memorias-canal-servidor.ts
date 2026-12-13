/**
 * Memorias y recuerdos por niveles de un canal · lado servidor (SOLO servidor: usa disco).
 * Contrato: `architecture/canales-espacios-de-trabajo-1212.md`. Modelo puro en `memorias-canal.ts`.
 *
 * Lecturas ligeras y con tope: cabecera (8 KB) de cada archivo, la cola (≤ 1 MB) del hilo del canal, las líneas
 * de `metagenesis.md` (≤ 400 KB) y el catálogo ya existente de `/api/mando/memorias`. Solo se escribe el estado
 * de las correcciones del dueño (`starseed_memory_root/mando/canales/prioridades.json`, fuera de git), con
 * escritura atómica. Todo archivo pasa por `rutaPermitida`/`nombreProhibido` y se ignoran los enlaces simbólicos.
 */
import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { lstat, mkdir, open, readdir, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { nombreProhibido, raicesDe, rutaPermitida, visibleEnRaiz, type IdCanalEspacio } from "./espacio-canal";
import {
    LARGO_RESUMEN,
    TOPE_RECUERDOS,
    construirNiveles,
    esNivel,
    integrantesDe,
    leerCabecera,
    primerResumen,
    primerTitulo,
    recortar,
    recuerdosDelHilo,
    reglasPermanentes,
    type CandidatoMemoria,
    type CorreccionesCanal,
    type EntradaAgente,
    type EntradaRegistro,
    type IntegranteCanal,
    type MensajeHilo,
    type NivelConElementos,
    type NivelPrioridad,
} from "./memorias-canal";
import { redactarTexto, rutaSegura, type ArchivoMemoria } from "@/lib/mando/memorias";

export const TOPE_CABECERA_BYTES = 8 * 1024;
export const TOPE_COLA_BYTES = 1_048_576;
export const TOPE_METAGENESIS_BYTES = 400 * 1024;
export const TOPE_ARCHIVOS_POR_RAIZ = 300;
export const TOPE_CORRECCIONES = 500;

export interface DepsMemorias {
    raizRepo: string;
    /** Carpeta `starseed_memory_root` (por defecto, `<raizRepo>/starseed_memory_root`). */
    raizMemoria?: string;
    ahora?: () => number;
    /** Lee el catálogo de `/api/mando/memorias`; por defecto `leerMemorias()`. */
    catalogo?: () => Promise<ArchivoMemoria[]>;
}

export interface RespuestaMemoriasCanal {
    integrantes: IntegranteCanal[];
    niveles: NivelConElementos[];
    generadoEn: string;
}

/* ───────────────────────────── Lecturas con tope ───────────────────────────── */

/** Últimas líneas de un archivo, leyendo como mucho `maxBytes` del final (sin cargar el archivo entero). */
export function leerColaDeLineas(ruta: string, maxBytes = TOPE_COLA_BYTES): string[] {
    let fd: number | null = null;
    try {
        fd = openSync(ruta, "r");
        const { size } = fstatSync(fd);
        const inicio = Math.max(0, size - maxBytes);
        const bufer = Buffer.alloc(size - inicio);
        let leidos = 0;
        while (leidos < bufer.length) {
            const n = readSync(fd, bufer, leidos, bufer.length - leidos, inicio + leidos);
            if (n <= 0) break;
            leidos += n;
        }
        let texto = bufer.subarray(0, leidos).toString("utf8");
        if (inicio > 0) {
            const corte = texto.indexOf("\n");
            texto = corte === -1 ? "" : texto.slice(corte + 1);
        }
        return texto.split("\n").filter((l) => l.trim().length > 0);
    } catch {
        return [];
    } finally {
        if (fd !== null) {
            try { closeSync(fd); } catch { /* nada */ }
        }
    }
}

/** Los mensajes de la cola de un `.jsonl`, en orden de archivo, ignorando líneas rotas y las «entrega». */
export function leerMensajesDeCola(ruta: string, maxBytes = TOPE_COLA_BYTES): MensajeHilo[] {
    const salida: MensajeHilo[] = [];
    for (const linea of leerColaDeLineas(ruta, maxBytes)) {
        try {
            const r = JSON.parse(linea) as Record<string, unknown>;
            if (r && typeof r === "object" && r.tipo !== "entrega") salida.push(r as MensajeHilo);
        } catch { /* línea cortada o rota */ }
    }
    return salida;
}

async function leerCabeceraArchivo(ruta: string, bytes = TOPE_CABECERA_BYTES): Promise<string> {
    const h = await open(ruta, "r");
    try {
        const b = Buffer.alloc(bytes);
        const { bytesRead } = await h.read(b, 0, bytes, 0);
        return b.subarray(0, bytesRead).toString("utf8");
    } finally {
        await h.close();
    }
}

async function leerJson<T>(ruta: string, tope: number, respaldo: T): Promise<T> {
    try {
        const h = await open(ruta, "r");
        try {
            const { size } = await h.stat();
            if (size > tope) return respaldo;
            return JSON.parse(await h.readFile({ encoding: "utf8" })) as T;
        } finally {
            await h.close();
        }
    } catch {
        return respaldo;
    }
}

/* ───────────────────────────── Integrantes reales ───────────────────────────── */

export async function leerRegistro(raizRepo: string): Promise<EntradaRegistro[]> {
    const v = await leerJson<unknown>(path.join(raizRepo, "scripts", "puente", "directores.json"), 512 * 1024, []);
    return Array.isArray(v) ? (v as EntradaRegistro[]) : [];
}

export async function leerAgentes(raizRepo: string): Promise<EntradaAgente[]> {
    const dir = path.join(raizRepo, ".claude", "agents");
    let nombres: string[] = [];
    try { nombres = await readdir(dir); } catch { return []; }
    const salida: EntradaAgente[] = [];
    for (const n of nombres.sort()) {
        if (!n.endsWith(".md") || nombreProhibido(n)) continue;
        try {
            const cab = leerCabecera(await leerCabeceraArchivo(path.join(dir, n), 2048));
            salida.push({ id: n.slice(0, -3), nombre: cab.nombre, descripcion: cab.descripcion, ...(cab.canal ? { canal: cab.canal } : {}) });
        } catch { /* se omite */ }
    }
    return salida;
}

/* ───────────────────────────── Recorrido de raíces ───────────────────────────── */

interface Hallazgo { ruta: string; mtimeMs: number }

async function listarMd(raizRepo: string, base: string, relativa: string, prof: number, acc: Hallazgo[]): Promise<void> {
    if (acc.length >= TOPE_ARCHIVOS_POR_RAIZ) return;
    let entradas: string[] = [];
    try { entradas = await readdir(path.join(raizRepo, base, relativa)); } catch { return; }
    for (const nombre of entradas.sort()) {
        if (acc.length >= TOPE_ARCHIVOS_POR_RAIZ) return;
        if (nombreProhibido(nombre)) continue;
        const rel = relativa ? `${relativa}/${nombre}` : nombre;
        let st;
        try { st = await lstat(path.join(raizRepo, base, rel)); } catch { continue; }
        if (st.isSymbolicLink()) continue;
        if (st.isDirectory()) {
            if (prof > 0) await listarMd(raizRepo, base, rel, prof - 1, acc);
        } else if (st.isFile() && /\.(md|markdown)$/i.test(nombre)) {
            acc.push({ ruta: `${base}/${rel}`, mtimeMs: st.mtimeMs });
        }
    }
}

async function candidatosDeArchivo(
    canal: IdCanalEspacio,
    raizRepo: string,
    h: Hallazgo,
    origen: "contrato" | "trabajo",
    de: IntegranteCanal | undefined,
): Promise<CandidatoMemoria | null> {
    // Las definiciones de los agentes del canal se leen aunque su carpeta no sea una raíz del canal.
    if (!de && !rutaPermitida(canal, h.ruta)) return null;
    if (de && h.ruta.split("/").some(nombreProhibido)) return null;
    let texto = "";
    try { texto = await leerCabeceraArchivo(path.join(raizRepo, h.ruta)); } catch { return null; }
    const cab = leerCabecera(texto);
    const nombreArchivo = h.ruta.split("/").pop() ?? h.ruta;
    const titulo = redactarTexto(primerTitulo(texto) ?? cab.nombre ?? nombreArchivo);
    const resumen = redactarTexto(cab.descripcion ?? primerResumen(texto));
    return {
        id: `${origen === "contrato" ? "contrato" : "trabajo"}:${h.ruta}`,
        titulo: recortar(titulo, 120),
        origen,
        ruta: h.ruta,
        enRepo: true,
        ...(de ? { de: { id: de.id, nombre: de.nombre } } : {}),
        modificado: new Date(h.mtimeMs).toISOString(),
        resumen,
        senales: { marca: cab.prioridad, importante: cab.importante },
    };
}

/** Líneas de `metagenesis.md` hasta `TOPE_METAGENESIS_BYTES`. */
async function lineasMetagenesis(raizRepo: string): Promise<{ lineas: string[]; mtimeMs?: number }> {
    const ruta = path.join(raizRepo, "metagenesis.md");
    try {
        const st = await lstat(ruta);
        if (!st.isFile()) return { lineas: [] };
        const h = await open(ruta, "r");
        try {
            const b = Buffer.alloc(Math.min(st.size, TOPE_METAGENESIS_BYTES));
            const { bytesRead } = await h.read(b, 0, b.length, 0);
            return { lineas: b.subarray(0, bytesRead).toString("utf8").split(/\r?\n/), mtimeMs: st.mtimeMs };
        } finally {
            await h.close();
        }
    } catch {
        return { lineas: [] };
    }
}

/* ───────────────────────────── Correcciones del dueño ───────────────────────────── */

export function rutaPrioridades(raizMemoria: string): string {
    return path.join(raizMemoria, "mando", "canales", "prioridades.json");
}

type ArchivoPrioridades = Partial<Record<IdCanalEspacio, CorreccionesCanal>>;

export async function leerCorrecciones(raizMemoria: string): Promise<ArchivoPrioridades> {
    const v = await leerJson<unknown>(rutaPrioridades(raizMemoria), 1024 * 1024, {});
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const salida: ArchivoPrioridades = {};
    for (const [canal, mapa] of Object.entries(v as Record<string, unknown>)) {
        if (!mapa || typeof mapa !== "object") continue;
        const limpio: CorreccionesCanal = {};
        for (const [id, n] of Object.entries(mapa as Record<string, unknown>)) if (esNivel(n)) limpio[id] = n;
        salida[canal as IdCanalEspacio] = limpio;
    }
    return salida;
}

let cola: Promise<unknown> = Promise.resolve();

/** Guarda (o quita, con `nivel: null`) la corrección de un elemento. Escritura atómica y en serie. */
export function guardarCorreccion(
    raizMemoria: string,
    canal: IdCanalEspacio,
    id: string,
    nivel: NivelPrioridad | null,
): Promise<{ ok: true; correcciones: number } | { ok: false; error: string }> {
    const tarea = cola.then(async () => {
        const todo = await leerCorrecciones(raizMemoria);
        const mapa = { ...(todo[canal] ?? {}) };
        if (nivel === null) delete mapa[id];
        else {
            if (!(id in mapa) && Object.keys(mapa).length >= TOPE_CORRECCIONES) {
                return { ok: false as const, error: "Ya hay demasiadas memorias fijadas en este canal; quita alguna primero." };
            }
            mapa[id] = nivel;
        }
        todo[canal] = mapa;
        const destino = rutaPrioridades(raizMemoria);
        await mkdir(path.dirname(destino), { recursive: true });
        const tmp = `${destino}.${process.pid}.${Date.now()}.tmp`;
        await writeFile(tmp, JSON.stringify(todo, null, 2), "utf8");
        await rename(tmp, destino);
        return { ok: true as const, correcciones: Object.keys(mapa).length };
    });
    cola = tarea.catch(() => undefined);
    return tarea;
}

/* ───────────────────────────── Catálogo de /api/mando/memorias ───────────────────────────── */

const PALABRAS_CANAL: Record<IdCanalEspacio, RegExp> = {
    principal: /./,
    general: /puente|enjambre|orquestaci|director|medidor/i,
    audiovisual: /diseno|diseño|audiovisual|produccion|producción|storyboard|higgsfield/i,
    contactos: /alcance|contacto|difusion|difusión/i,
};

async function catalogoPorDefecto(): Promise<ArchivoMemoria[]> {
    const { leerMemorias } = await import("@/lib/mando/memorias-servidor");
    const r = await leerMemorias();
    return r.capas.flatMap((c) => c.archivos);
}

function deCatalogo(canal: IdCanalEspacio, a: ArchivoMemoria): CandidatoMemoria | null {
    if (a.sintetico || !rutaSegura(a.ruta) || a.ruta.startsWith("~")) return null;
    if (a.ruta.split("/").some(nombreProhibido)) return null;
    if (a.capa === "preferencias" || a.capa === "agentes-externos" || a.capa === "programas") return null;
    if (canal !== "principal" && !PALABRAS_CANAL[canal].test(`${a.ruta} ${a.titulo}`)) return null;
    const enRepo = !a.ruta.startsWith("starseed_memory_root");
    return {
        id: `catalogo:${a.ruta}`,
        titulo: recortar(redactarTexto(a.titulo), 120),
        origen: "catalogo",
        ruta: a.ruta,
        enRepo,
        modificado: a.actualizado,
        resumen: redactarTexto(a.resumen ?? ""),
        senales: { capa: a.capa },
    };
}

/* ───────────────────────────── Todo junto ───────────────────────────── */

export function archivoDelHilo(canal: IdCanalEspacio): string {
    return canal === "principal" ? "chat.jsonl" : `${canal}.jsonl`;
}

export async function leerMemoriasCanal(canal: IdCanalEspacio, deps: DepsMemorias): Promise<RespuestaMemoriasCanal> {
    const ahora = (deps.ahora ?? Date.now)();
    const raizMemoria = deps.raizMemoria ?? path.join(deps.raizRepo, "starseed_memory_root");
    const [registro, agentes] = await Promise.all([leerRegistro(deps.raizRepo), leerAgentes(deps.raizRepo)]);
    const integrantes = integrantesDe(canal, registro, agentes);
    const agentePorId = new Map(integrantes.filter((i) => i.tipo === "agente").map((i) => [i.id.slice("agente:".length), i]));
    const candidatos: CandidatoMemoria[] = [];

    // (a) Reglas permanentes: solo los títulos de sección de metagenesis.md.
    const mg = await lineasMetagenesis(deps.raizRepo);
    for (const r of reglasPermanentes(mg.lineas)) {
        candidatos.push({
            id: `regla:metagenesis.md:${r.linea}`,
            titulo: recortar(redactarTexto(r.titulo), 140),
            origen: "regla",
            ruta: "metagenesis.md",
            linea: r.linea,
            enRepo: true,
            ...(mg.mtimeMs ? { modificado: new Date(mg.mtimeMs).toISOString() } : {}),
            resumen: "Regla permanente de la memoria principal del proyecto.",
            senales: {},
        });
    }

    // (b) contratos y (c) memorias de trabajo, desde las raíces del canal.
    for (const raiz of raicesDe(canal)) {
        if (raiz.fuente !== "repo") continue;
        if (raiz.ruta === ".claude/agents") continue; // sus archivos se leen abajo, por integrante
        if (raiz.tipo !== "biblioteca" && raiz.tipo !== "memorias") continue;
        const origen = raiz.tipo === "biblioteca" ? "contrato" : "trabajo";
        const halladas: Hallazgo[] = [];
        await listarMd(deps.raizRepo, raiz.ruta, "", 2, halladas);
        for (const h of halladas) {
            const nombre = h.ruta.slice(raiz.ruta.length + 1);
            if (!visibleEnRaiz(raiz, "", nombre.split("/")[0])) continue;
            const c = await candidatosDeArchivo(canal, deps.raizRepo, h, origen, undefined);
            if (c) candidatos.push(c);
        }
    }

    // (c bis) definiciones de los agentes que son integrantes del canal.
    for (const [id, integrante] of agentePorId) {
        const ruta = `.claude/agents/${id}.md`;
        try {
            const st = await lstat(path.join(deps.raizRepo, ruta));
            if (!st.isFile()) continue;
            const c = await candidatosDeArchivo(canal, deps.raizRepo, { ruta, mtimeMs: st.mtimeMs }, "trabajo", integrante);
            if (c) candidatos.push(c);
        } catch { /* no existe */ }
    }

    // (d) recuerdos recientes del hilo del canal (solo la cola del archivo).
    const hilo = path.join(raizMemoria, "mando", "director", archivoDelHilo(canal));
    const conocidos = new Map(integrantes.map((i) => [i.nombre.toLowerCase(), i]));
    for (const r of recuerdosDelHilo(leerMensajesDeCola(hilo), TOPE_RECUERDOS)) {
        const de = conocidos.get(r.autor.toLowerCase());
        candidatos.push({
            id: `recuerdo:${r.id}`,
            titulo: redactarTexto(r.titulo),
            origen: "recuerdo",
            autor: redactarTexto(r.autor),
            ...(de ? { de: { id: de.id, nombre: de.nombre } } : {}),
            ...(r.fecha ? { modificado: r.fecha } : {}),
            resumen: redactarTexto(r.texto),
            senales: {},
        });
    }

    // (e) lo que /api/mando/memorias ya sirve para este ámbito (sin repetir lo ya visto por ruta).
    try {
        const vistas = new Set(candidatos.map((c) => c.ruta).filter(Boolean));
        const catalogo = await (deps.catalogo ?? catalogoPorDefecto)();
        for (const a of catalogo.slice(0, 2000)) {
            if (vistas.has(a.ruta)) continue;
            const c = deCatalogo(canal, a);
            if (c) { vistas.add(a.ruta); candidatos.push(c); }
        }
    } catch { /* el catálogo es un extra: sin él, el resto sigue */ }

    const correcciones = (await leerCorrecciones(raizMemoria))[canal] ?? {};
    const niveles = construirNiveles(candidatos, correcciones, ahora);
    for (const n of niveles) for (const e of n.elementos) e.resumen = recortar(e.resumen, LARGO_RESUMEN);
    return { integrantes, niveles, generadoEn: new Date(ahora).toISOString() };
}
