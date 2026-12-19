import os from "node:os";
import path from "node:path";
import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";

export type TipoPrueba =
    | "unitaria"
    | "integracion"
    | "extremo-a-extremo"
    | "malla-por-capa"
    | "aparato"
    | "rendimiento"
    | "seguridad"
    | "accesibilidad"
    | "visual"
    | "manual"
    | "nativa"
    | "ia";

export type EstadoPrueba = "pendiente" | "en-curso" | "superada" | "fallida" | "bloqueada";

export type ResultadoPrueba = "bien" | "falla" | "pendiente";

export interface AprobacionPrueba {
    t: string;
    por: string;
}

export interface EvidenciaPrueba {
    tipo: "registro" | "captura" | "log" | "otro";
    url: string;
    descripcion: string;
}

export interface Prueba {
    id: string;
    titulo: string;
    tipo: TipoPrueba;
    area: string;
    plataforma: string;
    version: string;
    capa?: string;
    estado: EstadoPrueba;
    resultado: ResultadoPrueba;
    aprobacion: AprobacionPrueba | null;
    notas: string[];
    observacionesFuturas: string[];
    evidencia: EvidenciaPrueba[];
    registradaPor: string;
    fecha: string;
}

export type AccionTabla =
    | { tipo: "registrar"; prueba: Omit<Prueba, "fecha"> }
    | { tipo: "cambiar-estado"; id: string; estado: EstadoPrueba; resultado?: ResultadoPrueba }
    | { tipo: "anotar"; id: string; nota: string }
    | { tipo: "aprobar"; id: string }
    | { tipo: "desaprobar"; id: string };

export interface EventoTabla {
    accion: AccionTabla;
    t: string;
    quien: string;
    guardianMando: boolean;
}

function obj(v: unknown): Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

function txt(v: unknown, max = 400): string {
    return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}

function arr(v: unknown): unknown[] {
    return Array.isArray(v) ? v : [];
}

function bool(v: unknown): boolean | null {
    return typeof v === "boolean" ? v : null;
}

function parseFecha(v: unknown): string | null {
    if (typeof v !== "string") return null;
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? v : null;
}

function validarTipoPrueba(v: unknown): v is TipoPrueba {
    const tipos: TipoPrueba[] = [
        "unitaria", "integracion", "extremo-a-extremo", "malla-por-capa", "aparato",
        "rendimiento", "seguridad", "accesibilidad", "visual", "manual", "nativa", "ia",
    ];
    return typeof v === "string" && tipos.includes(v as TipoPrueba);
}

function validarEstadoPrueba(v: unknown): v is EstadoPrueba {
    const estados: EstadoPrueba[] = ["pendiente", "en-curso", "superada", "fallida", "bloqueada"];
    return typeof v === "string" && estados.includes(v as EstadoPrueba);
}

function validarResultadoPrueba(v: unknown): v is ResultadoPrueba {
    const resultados: ResultadoPrueba[] = ["bien", "falla", "pendiente"];
    return typeof v === "string" && resultados.includes(v as ResultadoPrueba);
}

function parseEvidencia(v: unknown): EvidenciaPrueba | null {
    const o = obj(v);
    const tipo = txt(o.tipo, 20);
    const url = txt(o.url, 500);
    const descripcion = txt(o.descripcion, 300);
    if (!tipo || !url) return null;
    return { tipo: tipo as EvidenciaPrueba["tipo"], url, descripcion };
}

function parseAprobacion(v: unknown): AprobacionPrueba | null {
    const o = obj(v);
    const t = parseFecha(o.t);
    const por = txt(o.por, 60);
    if (!t || !por) return null;
    return { t, por };
}

export function parsePrueba(valor: unknown): Prueba | null {
    const o = obj(valor);
    const id = txt(o.id, 60);
    const titulo = txt(o.titulo, 200);
    const tipo = txt(o.tipo, 30);
    const area = txt(o.area, 100);
    const plataforma = txt(o.plataforma, 50);
    const version = txt(o.version, 50);
    const capa = txt(o.capa, 50) || undefined;
    const estado = txt(o.estado, 20);
    const resultado = txt(o.resultado, 20);
    const aprobacion = parseAprobacion(o.aprobacion);
    const notas = arr(o.notas).map((n) => txt(n, 500)).filter((n) => n).slice(-50);
    const observacionesFuturas = arr(o.observacionesFuturas).map((n) => txt(n, 500)).filter((n) => n).slice(-50);
    const evidencia = arr(o.evidencia).map(parseEvidencia).filter((e): e is EvidenciaPrueba => e !== null);
    const registradaPor = txt(o.registradaPor, 60);
    const fecha = parseFecha(o.fecha);

    if (!id || !titulo || !validarTipoPrueba(tipo) || !area || !plataforma || !version ||
        !validarEstadoPrueba(estado) || !validarResultadoPrueba(resultado) || !registradaPor || !fecha) {
        return null;
    }

    return {
        id,
        titulo,
        tipo,
        area,
        plataforma,
        version,
        capa,
        estado,
        resultado,
        aprobacion,
        notas,
        observacionesFuturas,
        evidencia,
        registradaPor,
        fecha,
    };
}

export function aplicarEvento(pruebas: readonly Prueba[], evento: EventoTabla): Prueba[] {
    const accion = evento.accion;
    const ahora = evento.t;

    switch (accion.tipo) {
        case "registrar": {
            const nueva = parsePrueba({ ...accion.prueba, fecha: ahora });
            if (!nueva) return [...pruebas];
            if (pruebas.some((p) => p.id === nueva.id)) return [...pruebas];
            return [nueva, ...pruebas];
        }
        case "cambiar-estado": {
            return pruebas.map((p) =>
                p.id === accion.id
                    ? { ...p, estado: accion.estado, resultado: accion.resultado ?? p.resultado }
                    : p
            );
        }
        case "anotar": {
            return pruebas.map((p) =>
                p.id === accion.id ? { ...p, notas: [...p.notas, accion.nota].slice(-50) } : p
            );
        }
        case "aprobar": {
            return pruebas.map((p) =>
                p.id === accion.id
                    ? { ...p, aprobacion: { t: ahora, por: evento.quien }, estado: "superada", resultado: "bien" }
                    : p
            );
        }
        case "desaprobar": {
            return pruebas.map((p) =>
                p.id === accion.id ? { ...p, aprobacion: null, estado: "pendiente", resultado: "pendiente" } : p
            );
        }
    }
}

export function plegarEventos(eventos: readonly EventoTabla[]): Prueba[] {
    return eventos.reduce((acc, e) => aplicarEvento(acc, e), [] as Prueba[]);
}

export function carpetaPruebas(): string {
    return process.env.STARSEED_PRODUCCION_DIR || path.join(os.homedir(), ".starseed", "produccion");
}

export function rutaTablaPruebas(): string {
    return path.join(carpetaPruebas(), "pruebas-tabla.jsonl");
}

async function leerLineas(ruta: string, maxBytes = 262_144): Promise<string[]> {
    try {
        const s = await stat(ruta);
        if (!s.isFile()) return [];
        let contenido: string;
        if (s.size <= maxBytes) {
            contenido = await readFile(ruta, "utf-8");
        } else {
            const buffer = Buffer.alloc(maxBytes);
            const fd = await import("node:fs/promises").then((m) => m.open(ruta, "r"));
            try {
                await fd.read(buffer, 0, maxBytes, s.size - maxBytes);
            } finally {
                await fd.close();
            }
            contenido = buffer.toString("utf-8");
            const primerSalto = contenido.indexOf("\n");
            if (primerSalto !== -1) contenido = contenido.slice(primerSalto + 1);
        }
        return contenido.split("\n").filter((l) => l.trim());
    } catch {
        return [];
    }
}

export async function leerEventosTabla(): Promise<EventoTabla[]> {
    const lineas = await leerLineas(rutaTablaPruebas());
    const eventos: EventoTabla[] = [];
    for (const linea of lineas) {
        try {
            const e = JSON.parse(linea) as unknown;
            const o = obj(e);
            const accion = obj(o.accion);
            if (!accion.tipo) continue;
            const t = parseFecha(o.t);
            const quien = txt(o.quien, 60);
            const guardianMando = bool(o.guardianMando) ?? false;
            if (!t || !quien) continue;
            eventos.push({ accion: accion as AccionTabla, t, quien, guardianMando });
        } catch {
        }
    }
    return eventos;
}

export async function leerTablaPruebas(): Promise<Prueba[]> {
    const eventos = await leerEventosTabla();
    return plegarEventos(eventos);
}

export async function escribirEventoTabla(evento: EventoTabla): Promise<void> {
    const ruta = rutaTablaPruebas();
    await mkdir(path.dirname(ruta), { recursive: true });
    const linea = JSON.stringify(evento) + "\n";
    await writeFile(ruta, linea, { flag: "a" });
}

export async function obtenerPruebasPorIds(ids: readonly string[]): Promise<Prueba[]> {
    const todas = await leerTablaPruebas();
    const setIds = new Set(ids);
    return todas.filter((p) => setIds.has(p.id));
}