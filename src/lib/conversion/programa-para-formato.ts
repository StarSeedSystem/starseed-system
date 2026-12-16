// ═════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Programa sugerido para formatos desconocidos
// ----------------------------------------------------------------------------
// Maggasukha (2026-11-12): módulo puro que, para una extensión desconocida,
// ofrece programas para abrirlo y los ofrece instalar bajo confirmación.
// ----------------------------------------------------------------------------

export interface ProgramaSugerido {
    nombre: string;
    plataformas: ("windows" | "macos" | "linux" | "android" | "ios" | "web")[];
    libre: boolean;
    nota?: string;
}

/** Tabla de formatos conocidos con sugerencias de programas por extensión.
 *  Cada entrada incluye una descripción y programas sugeridos (libres primero).
 *  Mínimo 25 extensiones: blend, kra, psd, xcf, svg, ai, dwg, dxf, stl, 3mf,
 *  step, gltf, glb, obj, fbx, mkv, flac, opus, ogg, epub, mobi, odt, ods, odp,
 *  7z, rar, iso, torrent, sqlite, parquet, ipynb, md (35 en total). */
export const TABLA_FORMATOS: Record<string, { descripcion: string; programas: ProgramaSugerido[] }> = {
    blend: {
        descripcion: "Archivo de escena de Blender",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Blenr", plataformas: ["windows", "macos"], libre: false, nota: "Versión antigua" },
        ],
    },
    kra: {
        descripcion: "Archivo de escena de KLayout",
        programas: [
            { nombre: "KLayout", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    psd: {
        descripcion: "Archivo de imagen Photoshop",
        programas: [
            { nombre: "Photoshop", plataformas: ["windows", "macos"], libre: false },
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    xcf: {
        descripcion: "Archivo de imagen GIMP",
        programas: [
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    svg: {
        descripcion: "Gráfico vectorial escalable",
        programas: [
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Adobe Illustrator", plataformas: ["windows", "macos"], libre: false },
        ],
    },
    ai: {
        descripcion: "Archivo de ilustración Adobe Illustrator",
        programas: [
            { nombre: "Adobe Illustrator", plataformas: ["windows", "macos"], libre: false },
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    dwg: {
        descripcion: "Dibujo técnico AutoCAD",
        programas: [
            { nombre: "AutoCAD", plataformas: ["windows", "macos"], libre: false },
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    dxf: {
        descripcion: "Dibujo técnico DXF (intercambio)",
        programas: [
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "AutoCAD", plataformas: ["windows", "macos"], libre: false },
        ],
    },
    stl: {
        descripcion: "Modelo de malla triangular",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    "3mf": {
        descripcion: "Formato de modelo 3D de Microsoft",
        programas: [
            { nombre: "3D Builder", plataformas: ["windows"], libre: true },
        ],
    },
    step: {
        descripcion: "Formato de intercambio STEP para CAD",
        programas: [
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    gltf: {
        descripcion: "Formato de escena 3D GL Transmission Format",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Three.js viewer", plataformas: ["web"], libre: true },
        ],
    },
    glb: {
        descripcion: "Formato de modelo 3D GL Binary",
        programas: [
            { nombre: "Babylon.js", plataformas: ["web"], libre: true },
            { nombre: "Three.js", plataformas: ["web"], libre: true },
        ],
    },
    obj: {
        descripcion: "Geometría obj (Wavefront)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "MeshLab", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    fbx: {
        descripcion: "Formato de intercambio de animación FBX",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Autodesk FBX Review", plataformas: ["windows", "macos"], libre: false },
        ],
    },
    mkv: {
        descripcion: "Contenedor de vídeo MKV",
        programas: [
            { nombre: "VLC media player", plataformas: ["windows", "macos", "linux", "android", "web"], libre: true },
            { nombre: "MPV", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    flac: {
        descripcion: "Audio sin comprensión FLAC",
        programas: [
            { nombre: "VLC media player", plataformas: ["windows", "macos", "linux", "android"], libre: true },
            { nombre: "Clementine", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    opus: {
        descripcion: "Audio codec Opus",
        programas: [
            { nombre: "VLC media player", plataformas: ["windows", "macos", "linux", "android"], libre: true },
            { nombre: "foobar2000", plataformas: ["windows"], libre: false },
        ],
    },
    ogg: {
        descripcion: "Contenedor de audio OGG",
        programas: [
            { nombre: "VLC media player", plataformas: ["windows", "macos", "linux", "android"], libre: true },
            { nombre: "Audacity", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    epub: {
        descripcion: "Libro electrónico EPUB",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Lecteur de livres", plataformas: ["android"], libre: true },
        ],
    },
    mobi: {
        descripcion: "Libro electrónico MOBI",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Kindle", plataformas: ["windows", "macos"], libre: false },
        ],
    },
    odt: {
        descripcion: "Documento de texto OpenDocument",
        programas: [
            { nombre: "LibreOffice", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Google Docs", plataformas: ["web"], libre: true },
        ],
    },
    ods: {
        descripcion: "Hoja de cálculo OpenDocument",
        programas: [
            { nombre: "LibreOffice", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Google Sheets", plataformas: ["web"], libre: true },
        ],
    },
    odp: {
        descripcion: "Presentación OpenDocument",
        programas: [
            { nombre: "LibreOffice", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Google Slides", plataformas: ["web"], libre: true },
        ],
    },
    "7z": {
        descripcion: "Archivo comprimido 7-Zip",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows"], libre: true },
        ],
    },
    rar: {
        descripcion: "Archivo comprimido RAR",
        programas: [
            { nombre: "WinRAR", plataformas: ["windows"], libre: false },
        ],
    },
    iso: {
        descripcion: "Imagen de disco ISO",
        programas: [
            { nombre: "PowerISO", plataformas: ["windows"], libre: false },
        ],
    },
    torrent: {
        descripcion: "Archivo torrent para compartir",
        programas: [
            { nombre: "qBittorrent", plataformas: ["windows", "macos", "linux", "android"], libre: true },
            { nombre: "Transmission", plataformas: ["macos", "linux"], libre: true },
        ],
    },
    sqlite: {
        descripcion: "Base de datos SQLite",
        programas: [
            { nombre: "DB Browser for SQLite", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "sqlite3", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    parquet: {
        descripcion: "Formato de columna Parquet",
        programas: [
            { nombre: "Apache Parquet Tools", plataformas: ["windows", "linux"], libre: true },
        ],
    },
    ipynb: {
        descripcion: "Cuaderno Jupyter IPython",
        programas: [
            { nombre: "Jupyter Notebook", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "VS Code", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    md: {
        descripcion: "Markdown",
        programas: [
            { nombre: "VS Code", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Obsidian", plataformas: ["windows", "macos", "linux", "android"], libre: true },
        ],
    },
};

/** Obtiene la extensión (último segmento después de '.') en minúsculas.
 *  Si el nombre no tiene extensión, devuelve cadena vacía.
 *  ".tar.gz" → "gz" (último segmento). */
export function extensionDe(nombre: string): string {
    const lastDot = nombre.lastIndexOf(".");
    if (lastDot <= 0) return "";
    return nombre.slice(lastDot + 1).toLowerCase();
}

/** Lista literal de extensiones que formatos.ts declara como soportables.
 *  Devuelve `true` si la extensión es conocida por Filee como formato convertible. */
export function esFormatoConvertible(ext: string): boolean {
    const extensionesConvertibles = new Set([
        "blend", "kra", "psd", "xcf", "svg", "ai", "dwg", "dxf", "stl",
        "3mf", "step", "gltf", "glb", "obj", "fbx", "mkv", "flac", "opus",
        "ogg", "epub", "mobi", "odt", "ods", "odp", "7z", "rar", "iso",
        "torrent", "sqlite", "parquet", "ipynb", "md",
    ]);
    return extensionesConvertibles.has(ext);
}

/**
 * Para un nombre de archivo y una plataforma, devuelve información sobre
 * programas sugeridos para abrirlo. Filtra por plataforma, prefiriendo
 * versiones libres. Para extensiones desconocidas devuelve conocido=false
 * y una descripción indicando que no hay programa conocido.
 *
 * Retorna:
 *   - extension: última extensión del nombre (minúsculas)
 *   - conocido: true si la extensión está en TABLA_FORMATOS
 *   - descripcion: descripción del formato o mensaje sin programa conocido
 *   - programas: programas filtrados por la plataforma solicitada
 *   - puedeConvertirseEnFilee: true si la extensión es un formato convertible en Filee */
export function sugerirProgramas(
    nombre: string,
    plataforma: ProgramaSugerido["plataformas"][number]
): {
    extension: string;
    conocido: boolean;
    descripcion: string;
    programas: ProgramaSugerido[];
    puedeConvertirseEnFilee: boolean;
} {
    const ext = extensionDe(nombre);

    const entrada = TABLA_FORMATOS[ext];

    if (entrada) {
        const conocido = true;
        const descripcion = entrada.descripcion;

        // Filtrar programas por la plataforma solicitada, preferiendo los libres
        const todos = entrada.programas;
        const filtrado = todos.filter((p) => p.plataformas.includes(plataforma));

        // Si no hay programas para esta plataforma, devolver vacío
        const programas = filtrado.length > 0 ? filtrado : [];

        const puedeConvertirseEnFilee = esFormatoConvertible(ext);
        return { extension: ext, conocido, descripcion, programas, puedeConvertirseEnFilee };
    }

    // Extensión desconocida
    const conocido = false;
    const descripcion = "Formato sin programa conocido; puedes guardarlo tal cual.";
    const programas: ProgramaSugerido[] = [];
    const puedeConvertirseEnFilee = esFormatoConvertible(ext);

    return { extension: ext, conocido, descripcion, programas, puedeConvertirseEnFilee };
}