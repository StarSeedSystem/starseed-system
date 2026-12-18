// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1217 · ids de siembra (módulo pequeño y estático)
// ------------------------------------------------------------------------------
// La tanda 1217 trae 3 fichas en `config/repos-libreria-1217.json`:
// ese JSON NO se importa de forma estática desde ningún módulo del layout raíz
// (se carga perezoso con `import()` dinámico en `repos-1217.ts`). Este módulo
// es la excepción pequeña: solo la lista de ids que la siembra instala por
// defecto (`preinstalar: "siempre"`, 3 fichas) y el contrato de la tanda.
// Lo cablea LIB1217C. Contrato: architecture/repos-libreria-1217.md.
// ════════════════════════════════════════════════════════════════════════════

/** Una ficha tal y como la de `config/repos-libreria-1217.json`. */
export interface FichaTanda1217 {
    id: string;
    repo: string;
    nombre: string;
    titulo: string;
    kind: "tool" | "link";
    icono: string;
    grupo: string;
    canal: string;
    licencia: string;
    version_actual: string;
    fecha_version: string;
    estado: string;
    actividad: string;
    area: string[];
    efecto: string;
    preinstalar: "siempre" | "manual" | "nunca";
    claude: "no" | "skill" | "mcp";
    gratis: boolean;
    gratis_motivo: string;
    corre_aqui: boolean;
    que_es: string;
    nota: string;
    aviso: string;
    requisitos: string;
    patron_tag?: string;
}

/** Contrato final de la tanda (se lee antes de tocar cualquiera de estas fichas). */
export const CONTRATO_1217 = "architecture/repos-libreria-1217.md";

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"` en el JSON, 3). */
export const IDS_SIEMBRA_1217: readonly string[] = [
    "lib-walidboulanouar-freefall",
    "lib-rokartur-rscode",
    "lib-tt-a1i-archify",
];