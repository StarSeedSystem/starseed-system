// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Biblioteca · Tanda 1217B · ids de siembra (módulo pequeño y estático)
// ------------------------------------------------------------------------------
// La tanda 1217B trae 1 ficha en `config/repos-libreria-1217b.json`:
// ese JSON NO se importa de forma estática desde ningún módulo del layout raíz
// (se carga perezoso con `import()` dinámico en `repos-1217b.ts`). Este módulo
// es la excepción pequeña: solo la lista de ids que la siembra instala por
// defecto (`preinstalar: "siempre"`, 1 ficha con licencia MIT) y el contrato de la tanda.
// Lo cablea LIB1217B. Contrato: architecture/control-directo-freefall-1217.md.
// ════════════════════════════════════════════════════════════════════════════

/** Contrato final de la tanda (se lee antes de tocar cualquiera de estas fichas). */
export const CONTRATO_1217B = "architecture/control-directo-freefall-1217.md";

/** Ids que la siembra instala por defecto (`preinstalar: "siempre"` en el JSON, 1). */
export const IDS_SIEMBRA_1217B: readonly string[] = [
    "lib-walidboulanouar-freefall",
];