// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1213 · pasos de producción por ficha
// ------------------------------------------------------------------------------
// Módulo PURO: mapea cada ficha (grupo + area[]) a las ETAPAS_PRODUCCION
// donde sirve, para que el canal de producción sugiera la herramienta correcta.
// ════════════════════════════════════════════════════════════════════════════

import type { EtapaProduccion } from "./store";
import type { FichaTanda1213 } from "./repos-1213";

/** Ficha mínima que entiende este módulo (solo lo que hace falta para el mapeo). */
export interface FichaPasos {
    id: string;
    grupo: string;
    area?: string[];
}

/**
 * Tabla de mapeo grupo → etapas base.
 *
 * Reglas (documentadas para auditoría):
 * - audiovisual: pasos de imagen/vídeo/audio/montaje → 04, 05, 06, 07, 08
 * - agentes: ficha/guion/investigación → 00, 01, 02, 03, 05
 * - conocimiento: ficha/guion/investigación → 00, 01, 05
 * - investigacion: ficha/guion/investigación → 00, 01, 05
 * - memorias: ficha/guion/investigación → 00, 01, 05
 * - ia-local: según area (véase más abajo)
 * - infra: publicación → 09
 * - grupo desconocido: solo 00-ficha (para no perder la ficha)
 */
const GRUPO_A_ETAPAS: Readonly<Record<string, ReadonlyArray<EtapaProduccion>>> = {
    audiovisual: ["04-bocetos-3d", "05-referencias", "06-assets", "07-higgsfield", "08-montaje"],
    agentes: ["00-ficha", "01-guion", "02-storyboard", "03-plan-escenas", "05-referencias"],
    conocimiento: ["00-ficha", "01-guion", "05-referencias"],
    investigacion: ["00-ficha", "01-guion", "05-referencias"],
    memorias: ["00-ficha", "01-guion", "05-referencias"],
    infra: ["09-publicacion"],
};

/**
 * Palabras de `area` que añaden etapas extra (o sustituyen en ia-local).
 * Cada palabra mapea a UNA etapa concreta; si la ficha ya la tiene por grupo, no se duplica.
 */
const AREA_A_ETAPA: Readonly<Record<string, EtapaProduccion>> = {
    // audiovisual / ia-local
    "imagen": "04-bocetos-3d",
    "video": "06-assets",
    "audio": "06-assets",
    "montaje": "08-montaje",
    "higgsfield": "07-higgsfield",
    "3d": "04-bocetos-3d",
    "animacion": "04-bocetos-3d",
    "render": "06-assets",
    // agentes / conocimiento / investigacion / memorias
    "guion": "01-guion",
    "storyboard": "02-storyboard",
    "plan-escenas": "03-plan-escenas",
    "referencias": "05-referencias",
    "investigacion": "05-referencias",
    "busqueda": "05-referencias",
    // infra / despliegue
    "publicacion": "09-publicacion",
    "despliegue": "09-publicacion",
    "ci-cd": "09-publicacion",
    // ia-local específico
    "modelos": "06-assets",
    "entrenamiento": "06-assets",
    "inferencia": "06-assets",
};

/** Todas las etapas en orden, para garantizar claves completas en la salida. */
export const TODAS_LAS_ETAPAS: readonly EtapaProduccion[] = [
    "00-ficha",
    "01-guion",
    "02-storyboard",
    "03-plan-escenas",
    "04-bocetos-3d",
    "05-referencias",
    "06-assets",
    "07-higgsfield",
    "08-montaje",
    "09-publicacion",
] as const;

/**
 * Devuelve las etapas de producción donde sirve una ficha.
 * - Parte de las etapas base del `grupo` (según la tabla documentada arriba).
 * - Añade etapas por cada palabra de `area[]` (sin duplicados).
 * - Grupo desconocido → solo ["00-ficha"] (para no perder la ficha).
 * - Orden determinista: sigue el orden de TODAS_LAS_ETAPAS.
 */
export function pasosDeFicha(f: FichaPasos): EtapaProduccion[] {
    const base = GRUPO_A_ETAPAS[f.grupo] ?? (["00-ficha"] as const);
    const areas = f.area ?? [];
    const extra = areas
        .map((a) => AREA_A_ETAPA[a.toLowerCase()])
        .filter((e): e is EtapaProduccion => e !== undefined);

    const conjunto = new Set<EtapaProduccion>([...base, ...extra]);
    return TODAS_LAS_ETAPAS.filter((e) => conjunto.has(e));
}

/**
 * Agrupa los ids de las fichas por etapa de producción.
 * - Cada ficha aparece en todas sus etapas (según `pasosDeFicha`).
 * - Dentro de cada etapa, los ids van ordenados alfabéticamente y sin duplicados.
 * - Todas las 10 etapas aparecen como clave (lista vacía si ninguna ficha cae ahí).
 */
export function fichasPorPaso(fichas: ReadonlyArray<FichaPasos>): Record<EtapaProduccion, string[]> {
    const mapa: Record<EtapaProduccion, Set<string>> = {} as Record<EtapaProduccion, Set<string>>;
    for (const etapa of TODAS_LAS_ETAPAS) {
        mapa[etapa] = new Set();
    }

    for (const f of fichas) {
        const etapas = pasosDeFicha(f);
        for (const etapa of etapas) {
            mapa[etapa].add(f.id);
        }
    }

    const resultado: Record<EtapaProduccion, string[]> = {} as Record<EtapaProduccion, string[]>;
    for (const etapa of TODAS_LAS_ETAPAS) {
        resultado[etapa] = Array.from(mapa[etapa]).sort();
    }
    return resultado;
}

/** Versión que acepta directamente las fichas del JSON (FichaTanda1213). */
export function fichasPorPasoDesdeJSON(fichas: ReadonlyArray<FichaTanda1213>): Record<EtapaProduccion, string[]> {
    const minimas: FichaPasos[] = fichas.map((f) => ({ id: f.id, grupo: f.grupo, area: f.area }));
    return fichasPorPaso(minimas);
}
