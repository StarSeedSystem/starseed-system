// Versión liberada («abliterated») de cada modelo descargado (REP1222F). Busca en Hugging Face la que sale del MISMO
// modelo oficial, comprueba de dónde viene y devuelve una SUGERENCIA: nunca descarga nada. La red se inyecta.
// Contrato: architecture/reparto-modelos-malla-1222.md §7. PURO.

/** Quien quita los rechazos y quien solo empaqueta en GGUF. Lista cerrada: el nombre lo puede copiar cualquiera. */
export const LIBERADORES: readonly string[] = ["huihui-ai", "mlabonne"];
export const EMPAQUETADORES: readonly string[] = ["mradermacher", "bartowski"];
/** Cuentas oficiales de los editores: la base tiene que ser suya. */
export const EDITORES_OFICIALES: readonly string[] = [
    "Qwen", "google", "meta-llama", "mistralai", "microsoft", "openai", "ibm-granite", "deepseek-ai", "zai-org", "thinkingmachines",
    "LiquidAI", "HuggingFaceTB", "nvidia", "allenai", "moonshotai", "MiniMaxAI", "openbmb", "Aleph-Alpha",
];

export const esLiberado = (id: string): boolean => /abliterat|uncensor|heretic|derestrict|unfiltered/i.test(id);

/**
 * El mismo modelo con cualquier nombre: «qwen3.5:4b», «Qwen3.5-4B-Q4_K_M.gguf» y «Huihui-Qwen3.5-4B-abliterated-GGUF»
 * dan «qwen3.5-4b». Lo que sobre (un destilado, una mezcla) se queda en la clave y no coincide. PURA.
 */
export function claveOficial(id: string): string {
    const n = id.replace(/^hf\.co\/([^:]+):.*$/i, "$1").split("/").pop() ?? "";
    return n
        .toLowerCase()
        .replace(/[:_]/g, "-")
        .replace(/\.gguf$/, "")
        .replace(/-latest$/, "")
        .replace(/[-.](i?q\d.*|bf16|f16|f32)$/, "")
        .replace(/-gguf$/, "")
        .replace(/-i1$/, "")
        .replace(/-abliterated(-v\d+)?$/, "")
        .replace(/-(it|instruct|chat)$/, "")
        .replace(/^(huihui|meta)-/, "")
        .replace(/^([a-z]+)-(\d+(?:\.\d+)?)(?=-|$)/, "$1$2");
}

/** Miles de millones de parámetros que dice la clave; 0 si no lo dice. */
export function tamanoB(clave: string): number {
    return Number(/(?:^|-)e?(\d+(?:\.\d+)?)b(?=-|$)/.exec(clave)?.[1] ?? 0);
}

const API = "https://huggingface.co/api/models";
const COLA = "&filter=gguf";
const TEXTO_BUSCA = /^[a-z0-9][a-z0-9. -]{1,60}$/;

export const urlBuscarLiberada = (texto: string): string => `${API}?search=${encodeURIComponent(`${texto} abliterated`)}${COLA}&sort=downloads&limit=40`;
export const urlLiberadasNuevas = (autor: string): string => `${API}?author=${encodeURIComponent(autor)}&search=huihui%20abliterated${COLA}&sort=createdAt&limit=100`;
export const urlDetalle = (repo: string): string => `${API}/${repo}?blobs=true`;

/** Lo único que esta búsqueda pide a Hugging Face; lo usa la lista cerrada de `actualizar-catalogo.ts`. PURA. */
export function urlLiberadaPermitida(url: string): boolean {
    if (AUTORES_NUEVAS.some((a) => url === urlLiberadasNuevas(a))) return true;
    const repo = /^https:\/\/huggingface\.co\/api\/models\/([\w-]+)\/([A-Za-z0-9][\w.-]{0,95})\?blobs=true$/.exec(url);
    if (repo) return [...LIBERADORES, ...EMPAQUETADORES].includes(repo[1]);
    try {
        const texto = (new URL(url).searchParams.get("search") ?? "").replace(/ abliterated$/, "");
        return TEXTO_BUSCA.test(texto) && url === urlBuscarLiberada(texto);
    } catch {
        return false;
    }
}

const AUTORES_NUEVAS = ["huihui-ai", "mradermacher"];

export interface CandidatoLiberado {
    repo: string;
    clave: string;
    /** De qué dice salir: `Qwen/Qwen3.5-4B` o el modelo del liberador. */
    base: string;
    licencia: string;
    descargas: number;
    creado: string;
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" ? (v as Obj) : {});
const leer = (texto: string): unknown => {
    try {
        return JSON.parse(texto);
    } catch {
        return null;
    }
};

/** Origen declarado y aceptable: su base es del editor, o de un liberador conocido, y es el mismo modelo. */
function origen(m: Obj): Omit<CandidatoLiberado, "descargas" | "creado"> | null {
    const repo = typeof m.id === "string" ? m.id : "";
    const autor = repo.split("/")[0];
    if (![...LIBERADORES, ...EMPAQUETADORES].includes(autor) || !/abliterated/i.test(repo)) return null;
    const tags = (Array.isArray(m.tags) ? m.tags : []).filter((t): t is string => typeof t === "string");
    const bases = [...new Set(tags.flatMap((t) => /^base_model:(?:[a-z]+:)?([\w.-]+\/[\w.-]+)$/.exec(t)?.[1] ?? []))];
    const licencia = tags.find((t) => t.startsWith("license:"))?.slice(8) ?? "";
    // Una mezcla declara varias bases. «other» es una licencia propia que habría que leer.
    if (bases.length !== 1 || !licencia || licencia === "other") return null;
    const clave = claveOficial(repo);
    if (claveOficial(bases[0]) !== clave || ![...EDITORES_OFICIALES, ...LIBERADORES].includes(bases[0].split("/")[0])) return null;
    return { repo, clave, base: bases[0], licencia };
}

/** Lista de Hugging Face → solo lo que tiene el origen en orden. PURA. */
export function leerCandidatos(texto: string): CandidatoLiberado[] {
    const lista = leer(texto);
    if (!Array.isArray(lista)) return [];
    return lista.flatMap((x) => {
        const m = obj(x);
        const o = m.private === true ? null : origen(m);
        return o ? [{ ...o, descargas: Number(m.downloads) || 0, creado: String(m.createdAt ?? "").slice(0, 10) }] : [];
    });
}

export interface VersionLiberada extends CandidatoLiberado {
    /** Modelo oficial del que sale, con el origen ya seguido hasta el editor. */
    oficial: string;
    archivo: string;
    gb: number;
    sha256: string;
    /** Versión exacta del repositorio que se comprobó. */
    commit: string;
    /** Su plantilla admite herramientas. */
    herramientas: boolean;
    /** Lo que entiende Ollama. */
    id: string;
    pagina: string;
}

/** Ficha del repositorio → archivo Q4_K_M de una pieza, con su huella. PURA. */
export function leerFicha(texto: string, c: CandidatoLiberado, oficial: string): VersionLiberada | null {
    const m = obj(leer(texto));
    if (m.id !== c.repo || m.disabled === true || (m.gated !== undefined && m.gated !== false)) return null;
    const archivo = (Array.isArray(m.siblings) ? m.siblings : []).map(obj).find((s) => typeof s.rfilename === "string" && /^[^/]*q4_k_m\.gguf$/i.test(s.rfilename) && !/mmproj/i.test(s.rfilename));
    const lfs = obj(archivo?.lfs);
    const bytes = Number(lfs.size ?? archivo?.size);
    if (!archivo || typeof lfs.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(lfs.sha256) || !(bytes > 0)) return null;
    return {
        ...c,
        oficial,
        archivo: archivo.rfilename as string,
        gb: bytes / 1e9,
        sha256: lfs.sha256,
        commit: String(m.sha ?? ""),
        herramientas: /\btools\b/.test(String(obj(m.gguf).chat_template ?? "")),
        id: `hf.co/${c.repo}:Q4_K_M`,
        pagina: `https://huggingface.co/${c.repo}`,
    };
}

export type Traer = (url: string) => Promise<string>;

/** Sigue el origen hasta el editor y lee la ficha. Si algo no cuadra, no se sugiere. */
export async function comprobarLiberada(c: CandidatoLiberado, traer: Traer): Promise<VersionLiberada | null> {
    let oficial = c.base;
    if (LIBERADORES.includes(c.base.split("/")[0])) {
        const padre = origen(obj(leer(await traer(urlDetalle(c.base)))));
        if (!padre || padre.repo !== c.base || !EDITORES_OFICIALES.includes(padre.base.split("/")[0])) return null;
        oficial = padre.base;
    }
    return leerFicha(await traer(urlDetalle(c.repo)), c, oficial);
}

async function primeraComprobada(candidatos: readonly CandidatoLiberado[], traer: Traer): Promise<VersionLiberada | null> {
    for (const c of candidatos.slice(0, 6)) {
        const v = await comprobarLiberada(c, traer).catch(() => null);
        if (v) return v;
    }
    return null;
}

/** ¿Tiene sentido buscarla? No para vectores, voz, los ternarios ni lo que ya es liberado. PURA. */
export function buscable(id: string): boolean {
    return !esLiberado(id) && tamanoB(claveOficial(id)) > 0 && !/embed|bge|rerank|whisper|asr|tts|kokoro|bitnet|bonsai|needle|laya|astraura/i.test(id);
}

/** La versión liberada de un modelo ya descargado, o `null` si ninguna tiene el origen en orden. */
export async function buscarLiberada(id: string, traer: Traer): Promise<VersionLiberada | null> {
    if (!buscable(id)) return null;
    const clave = claveOficial(id);
    // Hugging Face escribe «gemma-4» y «Llama-3.2» separados; Ollama, juntos.
    const texto = clave.replace(/^(gemma|llama|phi|glm|granite|ministral|mistral|gpt-oss)(?=\d)/, "$1-").replace(/-(?=e?\d+(?:\.\d+)?b\b)/, " ");
    if (!TEXTO_BUSCA.test(texto)) return null;
    const mismos = leerCandidatos(await traer(urlBuscarLiberada(texto))).filter((c) => c.clave === clave);
    return primeraComprobada(mismos.sort((a, b) => b.descargas - a.descargas), traer);
}

/** Memoria que pide un Q4_K_M con su contexto. */
export const memoriaDeLiberada = (gb: number): number => gb * 1.15 + 0.6;
const gbEstimado = (b: number) => b * 0.65;

/**
 * De lo publicado, lo más nuevo que cabe: en cada familia la generación más alta y, dentro de ella, el mayor que
 * entra; entre familias, la más reciente que no sea mucho más pequeña que las demás. Cada modelo trae todos sus
 * empaquetados, por si el primero no tiene un archivo entero. PURA.
 */
export function ordenarNuevas(candidatos: readonly CandidatoLiberado[], memoriaGb: number, maximoB = Infinity): CandidatoLiberado[] {
    const porFamilia = new Map<string, { c: CandidatoLiberado; version: number; b: number }>();
    for (const c of candidatos) {
        const m = /^([a-z-]+?)(\d+(?:\.\d+)?)-/.exec(c.clave);
        const b = tamanoB(c.clave);
        if (!m || !b || b > maximoB || /coder|math|vl-|guard/.test(c.clave) || memoriaDeLiberada(gbEstimado(b)) > memoriaGb) continue;
        const version = Number(m[2]);
        const ya = porFamilia.get(m[1]);
        if (!ya || version > ya.version || (version === ya.version && (b > ya.b || (b === ya.b && c.descargas > ya.c.descargas)))) porFamilia.set(m[1], { c, version, b });
    }
    const todas = [...porFamilia.values()];
    const mayor = Math.max(0, ...todas.map((x) => x.b));
    return todas
        .filter((x) => x.b >= mayor / 2)
        .sort((a, b) => b.c.creado.localeCompare(a.c.creado))
        .flatMap((x) => candidatos.filter((c) => c.clave === x.c.clave).sort((a, b) => b.descargas - a.descargas));
}

export async function traerNuevas(traer: Traer): Promise<CandidatoLiberado[]> {
    const listas = await Promise.all(AUTORES_NUEVAS.map((a) => traer(urlLiberadasNuevas(a)).then(leerCandidatos, () => [])));
    return listas.flat();
}

/** La más nueva compatible con esa memoria, comprobada. */
export async function masNuevaQueCabe(candidatos: readonly CandidatoLiberado[], memoriaGb: number, traer: Traer, maximoB?: number): Promise<VersionLiberada | null> {
    const v = await primeraComprobada(ordenarNuevas(candidatos, memoriaGb, maximoB), traer);
    return v && memoriaDeLiberada(v.gb) <= memoriaGb ? v : null;
}
