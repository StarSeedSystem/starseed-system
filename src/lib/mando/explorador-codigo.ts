/** Explorador de código del programa (solo lectura): lista, lee y busca con tope y lista blanca; FS inyectado. */
export const CARPETAS_PERMITIDAS = ["src", "scripts", "architecture", "memory", "docs", "deploy", "supabase"] as const;
export const TOPE_TAMANO_LEER = 256_000;
export const TOPE_RESULTADOS_BUSQUEDA = 200;
const TOPE_LINEA_BUSQUEDA = 240;
export type EstadoGitArchivo = "limpio" | "cambiado";
export type EntradaExplorador = { nombre: string; ruta: string; esCarpeta: boolean; tamano?: number };
export type EntradaCruda = { nombre: string; esCarpeta: boolean; tamano?: number };
export type CoincidenciaBusqueda = { ruta: string; linea: number; texto: string };
export type ResultadoListar = { ok: true; ruta: string; entradas: EntradaExplorador[] } | { ok: false; error: string };
export type ResultadoLeer = { ok: true; ruta: string; contenido: string; truncado: boolean; estadoGit?: EstadoGitArchivo } | { ok: false; error: string };
export type ResultadoBuscar = { ok: true; texto: string; ruta: string; resultados: CoincidenciaBusqueda[]; completo: boolean } | { ok: false; error: string };
/** Lector inyectado: la ruta local lo implementa con disco y git; las pruebas, en memoria. */
export type SistemaArchivosInyectado = { listar: (ruta: string) => Promise<EntradaCruda[]>; leerTexto: (ruta: string) => Promise<string>; estadoGit?: (ruta: string) => Promise<EstadoGitArchivo> };
const EXTENSIONES_TEXTO = new Set(["ts", "tsx", "js", "jsx", "mjs", "cjs", "json", "md", "mdx", "css", "scss", "html", "txt", "py", "sh", "bash", "yml", "yaml", "toml", "sql", "xml", "svg", "csv", "log"]);
const ERRORES = { ruta: "Ruta no permitida: usa solo las carpetas del programa.", texto: "Este archivo no es de texto y no se puede abrir aquí.", leer: "No se pudo leer el archivo.", listar: "No se pudo listar la carpeta.", buscar: "Escribe qué quieres buscar." } as const;
function esNombreProhibido(nombre: string): boolean { const bajo = nombre.toLowerCase(); return bajo.startsWith(".env") || bajo === ".git" || bajo === "node_modules" || /credencial|secret|token|clave|\.pem$|\.key$/.test(bajo); }
export function extensionDe(ruta: string): string | null { const base = ruta.split("/").pop() ?? ""; const i = base.lastIndexOf("."); return i <= 0 || i === base.length - 1 ? null : base.slice(i + 1).toLowerCase(); }
export function esArchivoTexto(ruta: string): boolean { const e = extensionDe(ruta); return e !== null && EXTENSIONES_TEXTO.has(e); }
export function normalizarRuta(ruta: unknown): string | null {
    if (typeof ruta !== "string") return null;
    let limpia = ruta.trim().replace(/\\/g, "/");
    while (limpia.startsWith("./")) limpia = limpia.slice(2);
    if (limpia === "" || limpia === ".") return "";
    if (limpia.startsWith("/") || /^[A-Za-z]:/.test(limpia)) return null;
    const partes: string[] = [];
    for (const parte of limpia.split("/")) {
        if (parte === "" || parte === ".") continue;
        if (parte === ".." || esNombreProhibido(parte)) return null;
        partes.push(parte);
    }
    if (partes.length === 0) return "";
    return (CARPETAS_PERMITIDAS as readonly string[]).includes(partes[0] ?? "") ? partes.join("/") : null;
}
export function esRutaPermitida(ruta: unknown): boolean { return normalizarRuta(ruta) !== null; }
async function recogerCoincidencias(rutaArchivo: string, aguja: string, sistema: SistemaArchivosInyectado, salida: CoincidenciaBusqueda[]): Promise<void> {
    let contenido: string;
    try { contenido = await sistema.leerTexto(rutaArchivo); } catch { return; }
    if (contenido.includes("\u0000")) return;
    const lineas = contenido.split("\n");
    for (let i = 0; i < lineas.length && salida.length < TOPE_RESULTADOS_BUSQUEDA; i++) {
        const linea = (lineas[i] ?? "").replace(/\r$/, "");
        if (linea.toLowerCase().includes(aguja)) salida.push({ ruta: rutaArchivo, linea: i + 1, texto: linea.length > TOPE_LINEA_BUSQUEDA ? `${linea.slice(0, TOPE_LINEA_BUSQUEDA)}…` : linea });
    }
}
export async function listarCarpeta(ruta: unknown, sistema: SistemaArchivosInyectado): Promise<ResultadoListar> {
    const limpia = normalizarRuta(ruta);
    if (limpia === null) return { ok: false, error: ERRORES.ruta };
    let crudas: EntradaCruda[];
    try { crudas = await sistema.listar(limpia); } catch { return { ok: false, error: ERRORES.listar }; }
    const entradas: EntradaExplorador[] = [];
    for (const e of crudas) {
        if (!e || typeof e.nombre !== "string" || e.nombre === "" || e.nombre.includes("/") || e.nombre.includes("\\") || esNombreProhibido(e.nombre)) continue;
        const rutaEntrada = limpia ? `${limpia}/${e.nombre}` : e.nombre;
        if (normalizarRuta(rutaEntrada) === null) continue;
        entradas.push({ nombre: e.nombre, ruta: rutaEntrada, esCarpeta: e.esCarpeta === true, ...(e.esCarpeta === true ? {} : { tamano: typeof e.tamano === "number" && Number.isFinite(e.tamano) ? e.tamano : 0 }) });
    }
    entradas.sort((a, b) => Number(b.esCarpeta) - Number(a.esCarpeta) || a.nombre.localeCompare(b.nombre, "es"));
    return { ok: true, ruta: limpia, entradas };
}
export async function leerArchivo(ruta: unknown, sistema: SistemaArchivosInyectado): Promise<ResultadoLeer> {
    const limpia = normalizarRuta(ruta);
    if (limpia === null || limpia === "" || !esArchivoTexto(limpia)) return { ok: false, error: limpia === null ? ERRORES.ruta : ERRORES.texto };
    let texto: string;
    try { texto = await sistema.leerTexto(limpia); } catch { return { ok: false, error: ERRORES.leer }; }
    if (texto.includes("\u0000")) return { ok: false, error: ERRORES.texto };
    const truncado = texto.length > TOPE_TAMANO_LEER;
    const contenido = truncado ? texto.slice(0, TOPE_TAMANO_LEER) : texto;
    let estadoGit: EstadoGitArchivo | undefined;
    if (sistema.estadoGit) { try { const e = await sistema.estadoGit(limpia); if (e === "limpio" || e === "cambiado") estadoGit = e; } catch { estadoGit = undefined; } }
    return { ok: true, ruta: limpia, contenido, truncado, ...(estadoGit ? { estadoGit } : {}) };
}
export async function buscarTexto(texto: unknown, ruta: unknown, sistema: SistemaArchivosInyectado): Promise<ResultadoBuscar> {
    const consulta = typeof texto === "string" ? texto.trim() : "";
    if (consulta === "") return { ok: false, error: ERRORES.buscar };
    const limpia = normalizarRuta(ruta);
    if (limpia === null) return { ok: false, error: ERRORES.ruta };
    const aguja = consulta.toLowerCase();
    const resultados: CoincidenciaBusqueda[] = [];
    let completo = true;
    const cola: string[] = [limpia];
    while (cola.length > 0 && completo) {
        const actual = cola.shift() ?? "";
        const listado = await listarCarpeta(actual, sistema).catch(() => null);
        if (!listado?.ok) continue;
        for (const entrada of listado.entradas) {
            if (entrada.esCarpeta) { cola.push(entrada.ruta); continue; }
            if (!esArchivoTexto(entrada.ruta)) continue;
            if (resultados.length >= TOPE_RESULTADOS_BUSQUEDA) { completo = false; break; }
            await recogerCoincidencias(entrada.ruta, aguja, sistema, resultados);
            if (resultados.length >= TOPE_RESULTADOS_BUSQUEDA) completo = false;
        }
    }
    return { ok: true, texto: consulta, ruta: limpia, resultados, completo };
}
