/**
 * Espacio de trabajo de cada canal de dirección (modelo puro, sin node).
 * Contrato: `architecture/canales-espacios-de-trabajo-1212.md`.
 *
 * Cada canal tiene sus «raíces»: carpetas reales del repo (o la capa «Producción StarSeed» de la Biblioteca)
 * que se pueden listar y abrir desde el propio canal. Aquí viven el modelo y las reglas (qué ruta se puede
 * tocar, en qué medios vive cada cosa y cómo abrir cada tipo de archivo). Lo que toca disco está en
 * `espacio-canal-servidor.ts`.
 */
import type { IdCanalEspecializado } from "@/lib/mando/canales-especializados";

export type IdCanalEspacio = IdCanalEspecializado;
export type TipoRaiz = "biblioteca" | "codigo" | "memorias" | "entregas";
export type TipoArchivo = "texto" | "codigo" | "imagen" | "video" | "audio" | "3d" | "otro";

export interface RaizCanal {
    id: string;
    tipo: TipoRaiz;
    nombre: string;
    descripcion: string;
    /** Ruta desde la raíz del repo; en una raíz `capa`, el nombre de la capa. Sin barra final. */
    ruta: string;
    /** `repo`: carpeta versionada. `capa`: capa de la Biblioteca (vive en la Maggabox, con espejo en Drive). */
    fuente: "repo" | "capa";
    /** Si se da, solo se ven (y abren) los elementos del primer nivel cuyo nombre empiece así. */
    prefijos?: string[];
}

export interface MedioArchivo {
    id: "mac" | "github" | "biblioteca" | "maggabox" | "drive";
    nombre: string;
    enlace?: string;
    nota?: string;
}

export const CANALES_ESPACIO: IdCanalEspacio[] = ["principal", "general", "audiovisual", "contactos"];

export const REPO_GITHUB = "https://github.com/StarSeedSystem/starseed-system";
export const RAMA_GITHUB = "main";
export const CAPA_PRODUCCION = "produccion-starseed";
<<<<<<< HEAD
export const ENLACE_BIBLIOTECA_CAPA = `/library?area=biblioteca&capa=produccion-starseed`;
=======
export const ENLACE_BIBLIOTECA_CAPA = `/library?area=biblioteca&capa=${CAPA_PRODUCCION}`;
>>>>>>> e15b44bc1a (salvavidas · BIB1213-F: trabajo del agente antes de las puertas (tsc / vitest))

export const RAICES_POR_CANAL: Record<IdCanalEspacio, RaizCanal[]> = {
    principal: [
        { id: "memorias", tipo: "memorias", nombre: "Memorias", ruta: "memory", fuente: "repo",
            descripcion: "Memoria del proyecto: estado, hoja de ruta, principios y notas de las olas." },
        { id: "contratos", tipo: "biblioteca", nombre: "Contratos", ruta: "architecture", fuente: "repo",
            descripcion: "Contratos de cada área: lo que pidió Maggasukha y cómo se construye." },
        { id: "agentes", tipo: "memorias", nombre: "Directores y agentes", ruta: ".claude/agents", fuente: "repo",
            descripcion: "Definición y reglas de los directores y agentes de dirección." },
    ],
    general: [
        { id: "puente", tipo: "codigo", nombre: "Servicios del puente", ruta: "scripts/puente", fuente: "repo",
            descripcion: "Código de los directores y servicios de MetaGenesis (Python)." },
        { id: "pantalla", tipo: "codigo", nombre: "Pantalla de MetaGenesis", ruta: "src/components/mando", fuente: "repo",
            descripcion: "Componentes de la pantalla de MetaGenesis (TypeScript y React)." },
        { id: "contratos", tipo: "biblioteca", nombre: "Contratos", ruta: "architecture", fuente: "repo",
            descripcion: "Contratos de cada área del sistema." },
    ],
    audiovisual: [
        { id: "entregas", tipo: "entregas", nombre: "Producción StarSeed", ruta: CAPA_PRODUCCION, fuente: "capa",
            descripcion: "Lo producido y aprobado: la capa de la Biblioteca, con copia en Google Drive." },
        { id: "diseno", tipo: "memorias", nombre: "Memoria de diseño", ruta: "memory/diseno", fuente: "repo",
            descripcion: "Identidad, armonía, reglas y referencias de diseño." },
        { id: "notas", tipo: "memorias", nombre: "Notas del canal", ruta: "memory/produccion", fuente: "repo",
            descripcion: "Notas del canal de diseño y relevos de los agentes de producción." },
        { id: "sistema", tipo: "biblioteca", nombre: "Sistema de diseño", ruta: "design-system/starseed-system", fuente: "repo",
            descripcion: "Reglas y páginas maestras del sistema de diseño de StarSeed." },
        { id: "referencias", tipo: "biblioteca", nombre: "Referencias de diseño", ruta: "architecture/diseno-referencias", fuente: "repo",
            descripcion: "Referencias estudiadas para el diseño." },
    ],
    contactos: [
        { id: "alcance", tipo: "codigo", nombre: "Código del alcance", ruta: "scripts/puente", fuente: "repo",
            prefijos: ["alcance_", "agente_alcance", "peticiones_alcance"],
            descripcion: "Los guiones que buscan referencias, redactan y siguen cada contacto." },
        { id: "contratos", tipo: "biblioteca", nombre: "Contratos del canal", ruta: "architecture", fuente: "repo",
            prefijos: ["alcance-", "canal-contactos", "mensajeria-contactos"],
            descripcion: "Contrato del canal, del alcance y de la libreta de contactos." },
        { id: "agente", tipo: "memorias", nombre: "Agente de difusión", ruta: ".claude/agents", fuente: "repo",
            prefijos: ["direccion-difusion"],
            descripcion: "Reglas del agente que dirige la difusión." },
        { id: "libreta", tipo: "codigo", nombre: "Libreta de contactos", ruta: "src/app/(app)/contactos", fuente: "repo",
            descripcion: "Pantalla de la libreta privada de personas." },
    ],
};

export function esCanalEspacio(v: unknown): v is IdCanalEspacio {
    return typeof v === "string" && (CANALES_ESPACIO as string[]).includes(v);
}

export function raicesDe(canal: IdCanalEspacio): RaizCanal[] {
    return RAICES_POR_CANAL[canal] ?? [];
}

/* ───────────────────────────── Rutas permitidas ───────────────────────────── */

const SEGMENTOS_PROHIBIDOS = new Set([
    ".git", "node_modules", ".ssh", ".gnupg", "claves", "keys", "secrets", "secretos", "credentials", "credenciales",
]);
const PATRONES_PROHIBIDOS: RegExp[] = [
    /^\.env/, /\.pem$/, /\.key$/, /\.p12$/, /\.pfx$/, /credential/, /backup_code/, /^id_(rsa|ed25519|ecdsa|dsa)/,
];

/** Un nombre de archivo o carpeta que nunca se lista ni se abre (sin mirar mayúsculas). PURA. */
export function nombreProhibido(nombre: string): boolean {
    const n = nombre.toLowerCase();
    return SEGMENTOS_PROHIBIDOS.has(n) || PATRONES_PROHIBIDOS.some((p) => p.test(n));
}

function decodificar(ruta: string): string | null {
    let actual = ruta;
    for (let i = 0; i < 4; i++) {
        if (!actual.includes("%")) return actual;
        try {
            const sig = decodeURIComponent(actual);
            if (sig === actual) return actual;
            actual = sig;
        } catch {
            return null;
        }
    }
    return actual.includes("%") ? null : actual;
}

export type AnalisisRuta =
    | { ok: true; raiz: RaizCanal; ruta: string; relativa: string }
    | { ok: false; motivo: string };

/**
 * Analiza una ruta pedida para un canal. PURA. Acepta `ruta` limpia (relativa al repo, o a la capa en la raíz
 * `capa`). `relativa` es lo que queda dentro de la raíz («» = la raíz misma).
 * Los enlaces simbólicos solo se pueden comprobar con el disco: los revisa el servidor.
 */
export function analizarRuta(canal: string, ruta: string): AnalisisRuta {
    if (!esCanalEspacio(canal)) return { ok: false, motivo: "canal desconocido" };
    if (typeof ruta !== "string" || ruta.length === 0 || ruta.length > 600) return { ok: false, motivo: "ruta vacía o muy larga" };
    const decodificada = decodificar(ruta);
    if (decodificada === null) return { ok: false, motivo: "ruta mal codificada" };
    for (const candidata of new Set([ruta, decodificada])) {
        const plana = candidata.replace(/\\/g, "/");
        if (plana.includes("\0")) return { ok: false, motivo: "ruta con caracteres no válidos" };
        if (plana.startsWith("/") || /^[a-zA-Z]:/.test(plana) || plana.includes("://") || plana.startsWith("~")) {
            return { ok: false, motivo: "ruta absoluta" };
        }
        if (plana.split("/").some((s) => s === "..")) return { ok: false, motivo: "ruta con «..»" };
    }
    const segmentos = decodificada.replace(/\\/g, "/").split("/").filter((s) => s !== "" && s !== ".");
    if (segmentos.length === 0) return { ok: false, motivo: "ruta vacía" };
    if (segmentos.some(nombreProhibido)) return { ok: false, motivo: "nombre prohibido" };
    const limpia = segmentos.join("/");
    // La raíz más específica primero (p. ej. «architecture/diseno-referencias» antes que «architecture»).
    const candidatas = [...raicesDe(canal)].sort((a, b) => b.ruta.length - a.ruta.length);
    for (const raiz of candidatas) {
        if (limpia !== raiz.ruta && !limpia.startsWith(raiz.ruta + "/")) continue;
        const relativa = limpia === raiz.ruta ? "" : limpia.slice(raiz.ruta.length + 1);
        if (raiz.prefijos && relativa) {
            const primero = relativa.split("/")[0];
            if (!raiz.prefijos.some((p) => primero.startsWith(p))) continue;
        }
        return { ok: true, raiz, ruta: limpia, relativa };
    }
    return { ok: false, motivo: "fuera de las carpetas de este canal" };
}

export function rutaPermitida(canal: string, ruta: string): boolean {
    return analizarRuta(canal, ruta).ok;
}

/** ¿Este elemento del primer nivel de la raíz se ve? (filtro de prefijos). PURA. */
export function visibleEnRaiz(raiz: RaizCanal, relativa: string, nombre: string): boolean {
    if (nombreProhibido(nombre)) return false;
    if (!raiz.prefijos || relativa !== "") return true;
    return raiz.prefijos.some((p) => nombre.startsWith(p));
}

/* ───────────────────────────── Tipos de archivo ───────────────────────────── */

const EXT_TEXTO = new Set(["md", "markdown", "txt", "log", "csv", "tsv", "rst"]);
const EXT_CODIGO = new Set([
    "ts", "tsx", "js", "jsx", "mjs", "cjs", "py", "sh", "css", "scss", "html", "sql", "rs", "go", "json", "jsonl",
    "yml", "yaml", "toml", "ini", "cfg", "conf", "xml", "plist", "command", "swift", "kt",
]);
const EXT_IMAGEN = new Set(["png", "jpg", "jpeg", "gif", "webp", "svg", "avif", "ico", "bmp"]);
const EXT_VIDEO = new Set(["mp4", "webm", "mov", "mkv", "avi", "m4v"]);
const EXT_AUDIO = new Set(["mp3", "wav", "ogg", "flac", "m4a", "aac", "opus"]);
const EXT_3D = new Set(["glb", "gltf", "obj", "stl", "fbx", "blend", "usdz", "ply"]);

/** Tipo de un archivo por su extensión, para elegir cómo abrirlo. PURA. */
export function tipoDeArchivo(nombre: string): TipoArchivo {
    const base = (nombre.split("/").pop() ?? "").toLowerCase();
    const punto = base.lastIndexOf(".");
    if (punto < 0) return /^(dockerfile|makefile|license|readme)$/.test(base) ? "texto" : "otro";
    const ext = base.slice(punto + 1);
    if (EXT_TEXTO.has(ext)) return "texto";
    if (EXT_CODIGO.has(ext)) return "codigo";
    if (EXT_IMAGEN.has(ext)) return "imagen";
    if (EXT_VIDEO.has(ext)) return "video";
    if (EXT_AUDIO.has(ext)) return "audio";
    if (EXT_3D.has(ext)) return "3d";
    return "otro";
}

/** ¿Se puede intentar abrir como texto? (`otro` se prueba y el servidor lo descarta si es binario.) */
export function seAbreComoTexto(tipo: TipoArchivo): boolean {
    return tipo === "texto" || tipo === "codigo" || tipo === "otro";
}

/* ─────────────────────────────── Medios y enlaces ─────────────────────────────── */

function codificarRuta(ruta: string): string {
    return ruta.split("/").map(encodeURIComponent).join("/");
}

export function enlaceGitHub(ruta: string, esCarpeta: boolean): string {
    return `${REPO_GITHUB}/${esCarpeta ? "tree" : "blob"}/${RAMA_GITHUB}/${codificarRuta(ruta)}`;
}

export function enlaceCommit(sha: string): string {
    return `${REPO_GITHUB}/commit/${encodeURIComponent(sha)}`;
}

/**
 * Medios donde vive un elemento de la raíz, solo los que se pueden afirmar con lo que hay en el repo:
 * - carpeta versionada: esta Mac (el clon) y GitHub;
 * - capa «Producción StarSeed»: la Biblioteca de StarSeed, la Maggabox (su fuente) y Google Drive (espejo de
 *   `scripts/puente/espejo_capa.py`).
 * `ruta` es la ruta completa del elemento (por defecto, la de la raíz).
 */
export function mediosDe(raiz: RaizCanal, ruta: string = raiz.ruta, esCarpeta = true): MedioArchivo[] {
    if (raiz.fuente === "capa") {
        const dentro = ruta === raiz.ruta ? "" : ruta.slice(raiz.ruta.length + 1);
        const enlaceBib = dentro
            ? `${ENLACE_BIBLIOTECA_CAPA}&ruta=${encodeURIComponent(dentro)}`
            : ENLACE_BIBLIOTECA_CAPA;
        return [
            { id: "biblioteca", nombre: "Biblioteca de StarSeed", enlace: enlaceBib },
            { id: "maggabox", nombre: "Maggabox", nota: "Es la fuente de esta capa." },
            { id: "drive", nombre: "Google Drive (espejo)", nota: "Copia de «Producción StarSeed»; su enlace sale por archivo." },
        ];
    }
    return [
        { id: "mac", nombre: "Esta Mac", nota: "Copia de trabajo del proyecto." },
        { id: "github", nombre: "GitHub", enlace: enlaceGitHub(ruta, esCarpeta) },
    ];
}
