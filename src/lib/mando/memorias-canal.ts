/**
 * Memorias y recuerdos por canal y nivel de prioridad (modelo puro).
 * Entrada: árbol inyectado. Salida: por canal, alma › ego › memoria › tareas › registros.
 * Sin node:*, sin disco y sin red; la ruta solo local hace la lectura real.
 */
import { redactarTexto } from "@/lib/mando/memorias";
export type NivelPrioridadCanal = "alma" | "ego" | "memoria" | "tareas" | "registros";
export type IdCanalMemoria = "principal" | "general" | "audiovisual" | "contactos";
export interface EntradaArbol { ruta: string; titulo?: string; modificado?: string; tamano?: number; canal?: unknown; }
export interface MemoriaCanal { ruta: string; titulo: string; nivel: NivelPrioridadCanal; ordenNivel: number; modificado?: string; tamano: number; }
export interface GrupoCanal { canal: IdCanalMemoria; nombre: string; memorias: MemoriaCanal[]; }
export interface ResultadoMemoriasCanal { canales: GrupoCanal[]; total: number; }
export const NIVELES_POR_ORDEN: readonly NivelPrioridadCanal[] = ["alma", "ego", "memoria", "tareas", "registros"];
export const NOMBRES_CANAL: Record<IdCanalMemoria, string> = {
    principal: "Principal", general: "General", audiovisual: "Audiovisual y diseño", contactos: "Contactos y difusión",
};
const CANALES: readonly IdCanalMemoria[] = ["principal", "general", "audiovisual", "contactos"];
const CARPETAS: Record<NivelPrioridadCanal, readonly string[]> = {
    alma: ["starseed_memory_root/soul"], ego: ["starseed_memory_root/ego"], memoria: ["starseed_memory_root/memory"],
    tareas: ["starseed_memory_root/tasks"], registros: ["starseed_memory_root/logs", "starseed_memory_root/mando/director"],
};
const EXT = new Set(["md", "markdown", "txt", "json", "jsonl", "log", "csv"]);
const MALOS = new Set([".git", "node_modules", ".ssh", ".gnupg", "claves", "keys", "secrets", "secretos", "credentials", "credenciales"]);
function sinAcentos(t: string): string { return t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim(); }
function decodificar(r: string): string | null {
    let a = r;
    for (let i = 0; i < 4; i += 1) {
        if (!a.includes("%")) return a;
        try { const n = decodeURIComponent(a); if (n === a) return a; a = n; } catch { return null; }
    }
    return a.includes("%") ? null : a;
}
/** Nombre de archivo o carpeta que nunca se lista ni se abre. */
export function nombreProhibidoCanal(nombre: string): boolean {
    const b = (nombre.split("/").pop() ?? nombre).toLowerCase();
    return MALOS.has(b) || b.includes("env") || b.includes("token") || b.includes("secret") ||
        /^\.env/.test(b) || /\.pem$|\.key$|\.p12$|\.pfx$/.test(b) || b.includes("credential") || b.includes("backup_code") || /^id_(rsa|ed25519)/.test(b);
}
function rutaLimpia(ruta: string | null | undefined): string | null {
    if (typeof ruta !== "string" || !ruta || ruta.length > 600) return null;
    const d = decodificar(ruta);
    if (!d) return null;
    for (const c of new Set([ruta, d])) {
        const p = c.replace(/\\/g, "/");
        if (p.includes("\u0000") || p.startsWith("/") || /^[a-zA-Z]:/.test(p) || p.includes("://") || p.startsWith("~")) return null;
        if (p.split("/").some((s) => s === "..")) return null;
    }
    const seg = d.replace(/\\/g, "/").split("/").filter((s) => s !== "" && s !== ".");
    if (!seg.length || seg.some((s) => s === ".." || nombreProhibidoCanal(s))) return null;
    const limpia = seg.join("/");
    const prefijos = Object.values(CARPETAS).flat();
    if (!prefijos.some((p) => limpia === p || limpia.startsWith(`${p}/`))) return null;
    if (!EXT.has(limpia.split(".").pop()?.toLowerCase() ?? "")) return null;
    return limpia;
}

/** Nivel de prioridad que le toca a una ruta de memoria, o null si no es de memoria. */
export function nivelDeRuta(ruta: string): NivelPrioridadCanal | null {
    const limpia = rutaLimpia(ruta);
    if (!limpia) return null;
    for (const nivel of NIVELES_POR_ORDEN) {
        if (CARPETAS[nivel].some((c) => limpia === c || limpia.startsWith(`${c}/`))) return nivel;
    }
    return null;
}
export function ordenDeNivel(n: NivelPrioridadCanal): number { return NIVELES_POR_ORDEN.indexOf(n); }
/** Valida un canal; acepta el nombre visible sin acentos y devuelve su id corto. */
export function canalValido(v: unknown): IdCanalMemoria | null {
    if (typeof v !== "string") return null;
    const t = sinAcentos(v);
    const a: Record<string, IdCanalMemoria> = { principal: "principal", general: "general", audiovisual: "audiovisual", "audiovisual y diseno": "audiovisual", diseno: "audiovisual", contactos: "contactos", "contactos y difusion": "contactos" };
    return a[t] ?? null;
}
export function rutaMemoriaValida(ruta: string): boolean { return rutaLimpia(ruta) !== null; }
function canalDeEntrada(e: EntradaArbol): IdCanalMemoria | null {
    const declarado = canalValido(e.canal);
    if (declarado) return declarado;
    if (e.ruta.includes("mando/director")) return "principal";
    const t = sinAcentos(`${e.ruta} ${e.titulo ?? ""}`);
    if (/contactos|alcance|difusion/.test(t)) return "contactos";
    if (/audiovisual|diseno|produccion|sonido|video|imagen/.test(t)) return "audiovisual";
    if (/general|puente|enjambre|orquestador/.test(t)) return "general";
    return "principal";
}
function fechaValida(v: string | undefined): string | undefined {
    if (!v) return undefined;
    const ms = Date.parse(v);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : undefined;
}
/** Convierte el árbol inyectado en el listado por canal y por nivel. */
export function listarMemoriasCanal(entradas: readonly EntradaArbol[], canalPedido?: string | null): ResultadoMemoriasCanal {
    const unico = canalPedido === null || canalPedido === undefined ? null : canalValido(canalPedido);
    if ((canalPedido !== null && canalPedido !== undefined && !unico)) return { canales: [], total: 0 };
    const pedidos = unico ? [unico] : CANALES;
    const grupos = new Map<IdCanalMemoria, MemoriaCanal[]>(CANALES.map((c) => [c, []]));
    const vistos = new Set<string>();
    for (const e of Array.isArray(entradas) ? entradas : []) {
        if (!e || typeof e.ruta !== "string") continue;
        const ruta = rutaLimpia(e.ruta);
        const nivel = ruta ? nivelDeRuta(ruta) : null;
        if (!ruta || !nivel) continue;
        const canal = canalDeEntrada(e);
        if (!canal) continue;
        const clave = `${canal}:${ruta}`;
        if (vistos.has(clave)) continue;
        vistos.add(clave);
        const titulo = redactarTexto((e.titulo ?? "").replace(/\s+/g, " ").trim().slice(0, 120)) || (ruta.split("/").pop() ?? ruta);
        const mem: MemoriaCanal = { ruta, titulo, nivel, ordenNivel: ordenDeNivel(nivel), tamano: Number.isFinite(e.tamano) && (e.tamano ?? -1) >= 0 ? Math.trunc(e.tamano ?? 0) : 0 };
        const f = fechaValida(e.modificado);
        if (f) mem.modificado = f;
        grupos.get(canal)?.push(mem);
    }
    const canales: GrupoCanal[] = pedidos.map((canal) => ({
        canal, nombre: NOMBRES_CANAL[canal],
        memorias: [...(grupos.get(canal) ?? [])].sort((x, y) => x.ordenNivel - y.ordenNivel || ((y.modificado ? Date.parse(y.modificado) : 0) - (x.modificado ? Date.parse(x.modificado) : 0)) || x.titulo.localeCompare(y.titulo, "es")),
    }));
    return { canales, total: canales.reduce((s, g) => s + g.memorias.length, 0) };
}
