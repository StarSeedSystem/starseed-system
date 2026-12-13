/**
 * Línea de versiones por capa (2026-12-12) — tipos y funciones PURAS compartidas por la ruta y la pantalla.
 * Sin `node:*`, sin red. Quien lee los archivos es `versiones-capas-servidor.ts`.
 *
 * Fuentes (nada se inventa; lo que falta es `null` y la pantalla dice «sin dato»):
 *   · registro `starseed_memory_root/mando/versiones-capas.jsonl` (lo escriben los directores),
 *   · historial web de `autopublicar-estado.json` (capa `interfaz`, si el registro aún no tiene ese commit),
 *   · `reconstruccion.json` (la pantalla local de MetaGenesis),
 *   · `lista_compilaciones` del estado del director de pruebas.
 */

import { CAPAS_GRAVEDAD, MEDIO_DE_CAPA } from "@/lib/actualizaciones/capas-lote";
import type { CapaActualizacion } from "@/lib/actualizaciones/manifiesto";

export const REPO_URL = "https://github.com/StarSeedSystem/starseed-system";
export const MAX_FILAS_POR_CAPA = 20;

export type CanalVersiones = "principal" | "general" | "audiovisual" | "contactos";
const CANALES: readonly CanalVersiones[] = ["principal", "general", "audiovisual", "contactos"];

export const NOMBRE_CAPA_LLANO: Record<CapaActualizacion, string> = {
    datos: "Datos",
    servicios: "Servicios",
    modelos: "Modelos",
    sw: "Caché sin conexión",
    interfaz: "Interfaz (web)",
    nativa: "Apps instaladas",
};

export const NOMBRE_ESTADO_FILA: Record<string, string> = {
    aplicada: "Aplicada",
    "en-lista": "En la lista",
    "esperando-aprobacion": "Espera tu aprobación",
    aprobada: "Aprobada",
    compilando: "Compilando",
    publicada: "Publicada",
    rechazada: "Rechazada",
    fallida: "Falló",
};

export interface FilaVersionCapa {
    /** ISO completo, solo fecha `AAAA-MM-DD` (historial web) o null si no hay dato. */
    t: string | null;
    capa: CapaActualizacion;
    medio: string;
    sha: string | null;
    desdeSha: string | null;
    nCommits: number | null;
    resumen: string;
    cambios: string[];
    estado: string;
    canal: CanalVersiones;
    tareas: string[];
    quien: string;
    origen: "registro" | "web";
    /** Pestaña Director de MetaGenesis con el canal de producción de este cambio. */
    enlaceCanal: string;
    enlaceCommit: string | null;
}

export interface TarjetaCapaVersiones {
    capa: CapaActualizacion;
    nombre: string;
    medio: string;
    reinstalar: boolean;
    ultima: FilaVersionCapa | null;
    filas: FilaVersionCapa[];
}

export interface PantallaMetaGenesis {
    build: string | null;
    estado: string | null;
    t: string | null;
    freno: string | null;
}

export type EstadoGrupo = "esperando-aprobacion" | "aprobada" | "sin-grupo";

export interface ListaCompilaciones {
    id: string | null;
    estado: EstadoGrupo;
    nPeticiones: number | null;
    cambios: string[];
    commit: string | null;
    abiertoEn: string | null;
    preguntadoEn: string | null;
    importante: boolean;
    hoy: { lanzadas: number | null; tope: number | null } | null;
    enlaceCommit: string | null;
}

export interface RespuestaVersionesCapas {
    capas: TarjetaCapaVersiones[];
    lista: ListaCompilaciones;
    pantalla: PantallaMetaGenesis | null;
    generadoEn: string;
}

export const LISTA_VACIA: ListaCompilaciones = {
    id: null,
    estado: "sin-grupo",
    nPeticiones: null,
    cambios: [],
    commit: null,
    abiertoEn: null,
    preguntadoEn: null,
    importante: false,
    hoy: null,
    enlaceCommit: null,
};

// ── enlaces ──────────────────────────────────────────────────────────────────────────────────────────────────────
export function enlaceCanal(canal: string): string {
    const c = (CANALES as readonly string[]).includes(canal) ? canal : "general";
    return `/genesis?pestana=director&canal=${encodeURIComponent(c)}`;
}

export function enlaceCommit(sha: string | null | undefined): string | null {
    return typeof sha === "string" && /^[0-9a-f]{7,40}$/i.test(sha) ? `${REPO_URL}/commit/${sha.toLowerCase()}` : null;
}

export function shaCorto(sha: string | null | undefined): string {
    return typeof sha === "string" && sha ? sha.slice(0, 7) : "sin dato";
}

// ── lectura defensiva ────────────────────────────────────────────────────────────────────────────────────────────
function obj(v: unknown): Record<string, unknown> {
    return typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}
function txt(v: unknown, max = 400): string {
    return typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "";
}
function num(v: unknown): number | null {
    return typeof v === "number" && Number.isFinite(v) ? v : null;
}
function lista(v: unknown, max: number, largo = 200): string[] {
    if (!Array.isArray(v)) return [];
    const sal: string[] = [];
    for (const x of v) {
        const t = typeof x === "string" ? txt(x, largo) : "";
        if (t) sal.push(t);
        if (sal.length >= max) break;
    }
    return sal;
}
function shaOnull(v: unknown): string | null {
    return typeof v === "string" && /^[0-9a-f]{7,40}$/i.test(v.trim()) ? v.trim().toLowerCase() : null;
}
function esCapa(v: unknown): v is CapaActualizacion {
    return typeof v === "string" && (CAPAS_GRAVEDAD as readonly string[]).includes(v);
}
function tiempoDe(t: string | null): number {
    if (!t) return NaN;
    const ms = Date.parse(t);
    return Number.isFinite(ms) ? ms : NaN;
}

/** Una línea del registro → fila, o null si no sirve. */
export function filaDeRegistro(valor: unknown): FilaVersionCapa | null {
    const o = obj(valor);
    if (!esCapa(o.capa)) return null;
    const t = txt(o.t, 40) || null;
    const canal = (CANALES as readonly string[]).includes(String(o.canal)) ? (o.canal as CanalVersiones) : "general";
    const sha = shaOnull(o.sha);
    const estado = txt(o.estado, 40) || "aplicada";
    return {
        t: t && Number.isFinite(Date.parse(t)) ? t : null,
        capa: o.capa,
        medio: txt(o.medio, 200) || MEDIO_DE_CAPA[o.capa],
        sha,
        desdeSha: shaOnull(o.desde_sha),
        nCommits: num(o.n_commits),
        resumen: txt(o.resumen, 300),
        cambios: lista(o.cambios, 12),
        estado,
        canal,
        tareas: lista(o.tareas, 20, 40),
        quien: txt(o.quien, 60),
        origen: "registro",
        enlaceCanal: enlaceCanal(canal),
        enlaceCommit: enlaceCommit(sha),
    };
}

/** Líneas crudas del registro → filas válidas (las corruptas se saltan). */
export function parsearRegistro(lineas: readonly string[]): FilaVersionCapa[] {
    const sal: FilaVersionCapa[] = [];
    for (const linea of lineas) {
        if (!linea || !linea.trim()) continue;
        try {
            const f = filaDeRegistro(JSON.parse(linea) as unknown);
            if (f) sal.push(f);
        } catch {
            // línea corrupta (p. ej. cortada por el límite de lectura): se salta
        }
    }
    return sal;
}

/** `AAAA-MM-DD HH:MM:SS` (hora local de quien lo escribió) → ISO; si no se entiende, null. */
function isoDeLocal(s: unknown): string | null {
    if (typeof s !== "string") return null;
    const ms = Date.parse(s.replace(" ", "T"));
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

/**
 * Historial web de `autopublicar-estado.json` → filas de la capa `interfaz`, salvo las que el registro ya tiene
 * (mismo commit). Solo lo que el archivo dice: el historial guarda el día, no la hora.
 */
export function filasDeWeb(estado: unknown, shasEnRegistro: ReadonlySet<string>): FilaVersionCapa[] {
    const e = obj(estado);
    const historial = Array.isArray(e.historial) ? e.historial : [];
    const shaActual = shaOnull(e.sha);
    const ya = (sha: string) => [...shasEnRegistro].some((s) => s.startsWith(sha) || sha.startsWith(s));
    const sal: FilaVersionCapa[] = [];
    for (const h of historial.slice(-12)) {
        const o = obj(h);
        const sha = shaOnull(o.sha);
        if (!sha || ya(sha)) continue;
        const resultado = txt(o.resultado, 30);
        const dia = typeof o.dia === "string" && /^\d{4}-\d{2}-\d{2}$/.test(o.dia) ? o.dia : null;
        const nCommits = Array.isArray(o.commits) ? o.commits.length : num(o.commits);
        const fallo = resultado === "bloqueado" || resultado === "humo-fallido";
        const t = shaActual === sha ? isoDeLocal(e.actualizado) ?? dia : dia;
        sal.push({
            t,
            capa: "interfaz",
            medio: "la web (Vercel)",
            sha,
            desdeSha: null,
            nCommits,
            resumen: fallo
                ? txt(o.motivo, 300) || (resultado === "humo-fallido" ? "Publicada, pero la prueba de humo falló." : "La publicación se bloqueó.")
                : "Publicada en la web.",
            cambios: [],
            estado: fallo ? "fallida" : resultado === "publicado" ? "aplicada" : "en-lista",
            canal: "general",
            tareas: [],
            quien: "autopublicación",
            origen: "web",
            enlaceCanal: enlaceCanal("general"),
            enlaceCommit: enlaceCommit(sha),
        });
    }
    return sal;
}

/** La pantalla local (`reconstruccion.json`): `t` viene en segundos. */
export function leerPantalla(valor: unknown): PantallaMetaGenesis | null {
    const o = obj(valor);
    const build = txt(o.build_servido, 80) || null;
    const estado = txt(o.estado, 40) || null;
    const seg = num(o.t);
    const vistoMs = typeof o.visto === "number" ? (o.visto > 1e11 ? o.visto : o.visto * 1000) : Date.parse(String(o.visto ?? ""));
    const t = seg !== null ? new Date(seg * 1000).toISOString() : Number.isFinite(vistoMs) ? new Date(vistoMs).toISOString() : null;
    if (!build && !estado && !t) return null;
    return { build, estado, t, freno: txt(o.freno, 200) || null };
}

/** `lista_compilaciones` del estado del director → grupo. Falta o no se entiende: «sin-grupo». */
export function leerLista(valor: unknown): ListaCompilaciones {
    const crudo = Array.isArray(valor) ? (valor.find((x) => obj(x).estado === "esperando-aprobacion") ?? valor[0]) : valor;
    const o = obj(crudo);
    const estado: EstadoGrupo = o.estado === "esperando-aprobacion" || o.estado === "aprobada" ? o.estado : "sin-grupo";
    if (estado === "sin-grupo") return { ...LISTA_VACIA };
    const hoy = obj(o.hoy);
    const commit = shaOnull(o.commit);
    return {
        id: txt(o.id, 80) || null,
        estado,
        nPeticiones: num(o.n_peticiones),
        cambios: lista(o.cambios, 30),
        commit,
        abiertoEn: txt(o.abierto_en, 40) || null,
        preguntadoEn: txt(o.preguntado_en, 40) || null,
        importante: o.importante === true,
        hoy: Object.keys(hoy).length ? { lanzadas: num(hoy.lanzadas), tope: num(hoy.tope) } : null,
        enlaceCommit: enlaceCommit(commit),
    };
}

/** Une todo: una tarjeta por capa (de la más grave a la más ligera), con sus 20 últimas filas, la más nueva primero. */
export function reunirCapas(entrada: {
    registro: readonly FilaVersionCapa[];
    web?: unknown;
    pantalla?: unknown;
    lista?: unknown;
    ahora?: Date;
}): RespuestaVersionesCapas {
    const shas = new Set<string>();
    for (const f of entrada.registro) if (f.capa === "interfaz" && f.sha) shas.add(f.sha);
    const todas = [...entrada.registro, ...filasDeWeb(entrada.web, shas)];
    const capas: TarjetaCapaVersiones[] = CAPAS_GRAVEDAD.map((capa) => {
        const filas = todas
            .map((f, i) => ({ f, i }))
            .filter(({ f }) => f.capa === capa)
            .sort((a, b) => {
                const ta = tiempoDe(a.f.t);
                const tb = tiempoDe(b.f.t);
                if (Number.isNaN(ta) && Number.isNaN(tb)) return b.i - a.i;
                if (Number.isNaN(ta)) return 1;
                if (Number.isNaN(tb)) return -1;
                return tb - ta || b.i - a.i;
            })
            .map(({ f }) => f)
            .slice(0, MAX_FILAS_POR_CAPA);
        return {
            capa,
            nombre: NOMBRE_CAPA_LLANO[capa],
            medio: MEDIO_DE_CAPA[capa],
            reinstalar: capa === "nativa",
            ultima: filas[0] ?? null,
            filas,
        };
    });
    return {
        capas,
        lista: leerLista(entrada.lista),
        pantalla: leerPantalla(entrada.pantalla),
        generadoEn: (entrada.ahora ?? new Date()).toISOString(),
    };
}

/** «hace 5 min», «hace 3 h», «hace 2 d», o «el 12 dic» si solo se sabe el día. Sin dato: «sin dato». */
export function haceTexto(iso: string | null | undefined, ahoraMs: number): string {
    if (!iso) return "sin dato";
    const soloDia = /^\d{4}-\d{2}-\d{2}$/.test(iso);
    const ms = Date.parse(iso);
    if (!Number.isFinite(ms)) return "sin dato";
    if (soloDia) {
        return `el ${new Date(ms).toLocaleDateString("es-ES", { day: "numeric", month: "short", timeZone: "UTC" })}`;
    }
    const s = Math.max(0, Math.round((ahoraMs - ms) / 1000));
    if (s < 60) return "hace un momento";
    if (s < 3600) return `hace ${Math.round(s / 60)} min`;
    if (s < 86400) return `hace ${Math.round(s / 3600)} h`;
    return `hace ${Math.round(s / 86400)} d`;
}
