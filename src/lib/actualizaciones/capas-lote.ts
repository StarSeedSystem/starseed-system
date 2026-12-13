/**
 * Capa de un lote de cambios (2026-12-12) — espejo PURO de la tabla §1 de
 * `architecture/` «Capas de actualización: quién decide y quién aprueba».
 * Dado el conjunto de rutas cambiadas dice qué capas toca, por qué medio llega cada una, si hace falta
 * reinstalar las apps y si los directores pueden aplicarlo solos (`directo`) o lo aprueba Maggasukha.
 * Reutiliza `CapaActualizacion` de `manifiesto.ts` (no lo cambia). Sin red, sin `node:*`, nunca lanza.
 *
 * Orden de gravedad: nativa > interfaz > sw > modelos > servicios > datos.
 * Las pruebas (`test_*.py`, `__tests__/**`, `*.test.ts(x)`) siguen a la capa de lo que prueban y no cuentan
 * solas: un lote solo de pruebas es `datos`. Lo que no encaje en nada: `datos`.
 */

import type { CapaActualizacion } from "./manifiesto";

/** De la más grave a la más ligera. */
export const CAPAS_GRAVEDAD: readonly CapaActualizacion[] = ["nativa", "interfaz", "sw", "modelos", "servicios", "datos"];

/** Por qué medio llega cada capa, en llano. */
export const MEDIO_DE_CAPA: Record<CapaActualizacion, string> = {
    datos: "datos en vivo (Mac, A1, Maggabox y Supabase)",
    servicios: "los servicios de MetaGenesis (Mac, A1 y Maggabox)",
    modelos: "descarga verificada en cada neurona",
    sw: "la web (Vercel)",
    interfaz: "la web (Vercel) y la pantalla de MetaGenesis",
    nativa: "una compilación de las apps (prueba u oficial)",
};

export interface LoteCapas {
    /** Capas tocadas, de la más grave a la más ligera. */
    capas: CapaActualizacion[];
    /** La más grave. */
    principal: CapaActualizacion;
    /** Rutas de cada capa tocada. */
    porCapa: Partial<Record<CapaActualizacion, string[]>>;
    /** ¿Hace falta compilar y reinstalar/actualizar las apps? (solo `nativa`). */
    reinstalar: boolean;
    /** Medios por los que llega el lote, sin repetir. */
    medios: string[];
    /** `true` si los directores pueden aplicarlo solos (sin compilar ni reinstalar). */
    directo: boolean;
}

function normalizar(ruta: string): string {
    return String(ruta ?? "")
        .trim()
        .replace(/\\/g, "/")
        .replace(/^(\.\/)+/, "")
        .replace(/^\/+/, "");
}

/** ¿Es una prueba? (no cuenta sola). */
export function esArchivoDePrueba(ruta: string): boolean {
    const r = normalizar(ruta);
    const nombre = r.split("/").pop() ?? "";
    return /(^|\/)__tests__\//.test(r) || /^test_.*\.py$/.test(nombre) || /_test\.py$/.test(nombre) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(nombre);
}

/** Capa de UNA ruta (las pruebas siguen a lo que prueban). */
export function capaDeRuta(ruta: string): CapaActualizacion {
    const r = normalizar(ruta);
    if (r.startsWith("native/") || r === ".github/workflows/native-build.yml") return "nativa";
    if (r === "config/capas-astraura.json" || /^config\/modelos?\//.test(r) || /(^|\/)manifiestos?-(de-)?modelos?[^/]*$/.test(r) || /(^|\/)modelos?-manifiest[^/]*$/.test(r)) return "modelos";
    if (/^public\/sw-[^/]*\.js$/.test(r) || r.startsWith("src/lib/pwa/")) return "sw";
    if (
        r.startsWith("src/") ||
        r.startsWith("public/") ||
        r === "package.json" ||
        r === "package-lock.json" ||
        r === "tsconfig.json" ||
        /^next\.config\.[^/]+$/.test(r) ||
        /^tailwind\.[^/]+$/.test(r)
    ) {
        return "interfaz";
    }
    if (r.startsWith("scripts/") || r.startsWith("deploy/") || r.startsWith(".github/workflows/")) return "servicios";
    return "datos";
}

/** Clasifica un lote por las rutas cambiadas. Nunca lanza; sin rutas útiles → `datos`. */
export function capasDeArchivos(rutas: readonly string[] | null | undefined): LoteCapas {
    const lista = (Array.isArray(rutas) ? rutas : []).map(normalizar).filter((r) => r.length > 0);
    const reales: Partial<Record<CapaActualizacion, string[]>> = {};
    const pruebas: { capa: CapaActualizacion; ruta: string }[] = [];
    for (const ruta of lista) {
        const capa = capaDeRuta(ruta);
        if (esArchivoDePrueba(ruta)) pruebas.push({ capa, ruta });
        else (reales[capa] ??= []).push(ruta);
    }
    let capas = CAPAS_GRAVEDAD.filter((c) => (reales[c]?.length ?? 0) > 0);
    const porCapa: Partial<Record<CapaActualizacion, string[]>> = {};
    if (capas.length === 0) {
        // Solo pruebas (o nada): el lote es `datos` y no mueve nada más.
        capas = ["datos"];
        porCapa.datos = pruebas.map((p) => p.ruta);
    } else {
        for (const c of capas) porCapa[c] = [...(reales[c] ?? [])];
        for (const p of pruebas) if (porCapa[p.capa]) porCapa[p.capa]!.push(p.ruta);
    }
    const reinstalar = capas.includes("nativa");
    const medios: string[] = [];
    for (const c of capas) if (!medios.includes(MEDIO_DE_CAPA[c])) medios.push(MEDIO_DE_CAPA[c]);
    return { capas, principal: capas[0], porCapa, reinstalar, medios, directo: !reinstalar };
}
