/**
 * Apariencia propia del widget de Astraura (WAS1222A): qué forma de la Protomolécula lleva en
 * calma, con qué colores y qué atajos ofrece. Lógica PURA: valida lo guardado (en los ajustes
 * del widget o en este navegador) y nunca deja pasar un valor que no exista.
 */
import { FICHAS, PALETAS, type IdForma, type Registro } from "@/lib/protomolecula/orbe4d/coreografia";

/** «auto» = la forma sigue la secuencia y el estado de Astraura. */
export type EleccionForma = "auto" | IdForma;

export const FORMAS_ASTRAURA: readonly { id: EleccionForma; nombre: string; sentido: string }[] = [
    { id: "auto", nombre: "Viva", sentido: "Cambia sola de forma, como la orbe de la Protomolécula." },
    ...(["merkaba", "icosaedro", "dodecaedro", "teseracto", "jitterbug", "semilla"] as const).map((id) => ({
        id, nombre: FICHAS[id].nombre, sentido: FICHAS[id].sentido,
    })),
];

export const PALETAS_ASTRAURA: readonly { id: Registro; nombre: string }[] = [
    { id: "astraura", nombre: "Astraura" },
    { id: "protomolecula", nombre: "Protomolécula" },
    { id: "trinity", nombre: "Trinity" },
    { id: "audiomorphic", nombre: "Audiomorphic" },
    { id: "alquimia", nombre: "Alquimia" },
    { id: "genesis", nombre: "Genesis" },
];

export const PALETA_DEFECTO: Registro = "astraura";

export function formaValida(x: unknown): EleccionForma {
    return FORMAS_ASTRAURA.some((f) => f.id === x) ? (x as EleccionForma) : "auto";
}

export function paletaValida(x: unknown): Registro {
    return PALETAS_ASTRAURA.some((p) => p.id === x) ? (x as Registro) : PALETA_DEFECTO;
}

/** Los dos acentos del widget para una paleta: el principal y el segundo tono del degradado. */
export function acentosDe(paleta: Registro): [string, string] {
    const c = PALETAS[paleta].colores;
    return [c[0]!, c[2] ?? c[1]!];
}

export const MAX_ATAJOS = 4;
export const MAX_LETRAS_ATAJO = 80;
export const ATAJOS_DEFECTO: readonly string[] = [
    "Resúmeme mi día",
    "¿Qué hay nuevo en la red?",
    "Ordena mis tareas de hoy",
    "Dame una idea para crear",
];

/** Lista guardada (o su JSON) → hasta cuatro textos limpios y sin repetir; sin ninguno, los de fábrica. */
export function atajosValidos(x: unknown): string[] {
    let lista: unknown = x;
    if (typeof x === "string") {
        try { lista = JSON.parse(x); } catch { lista = null; }
    }
    if (!Array.isArray(lista)) return [...ATAJOS_DEFECTO];
    const limpios = lista
        .filter((t): t is string => typeof t === "string")
        .map((t) => t.replace(/\s+/g, " ").trim().slice(0, MAX_LETRAS_ATAJO))
        .filter(Boolean);
    const unicos = [...new Set(limpios)].slice(0, MAX_ATAJOS);
    return unicos.length ? unicos : [...ATAJOS_DEFECTO];
}
