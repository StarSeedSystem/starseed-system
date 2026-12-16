// ═══════════════════════════════════════════════════════════════════════════
// StarSeed OS — Conversión de archivo · programa para formato (módulo PURO)
// ----------------------------------------------------------------------------
// Maggasukha (2026-11-12): cuando Filee no reconoce una extensión,
// ofrecer programas sugeridos para abrirla.
// ════════════════════════════════════════════════════════════════════════════

export interface ProgramaSugerido {
    nombre: string;
    plataformas: ("windows" | "macos" | "linux" | "android" | "ios" | "web")[];
    libre: boolean;
    nota?: string;
}

export const TABLA_FORMATOS: Record<string, { descripcion: string; programas: ProgramaSugerido[] }> = {
    blend: {
        descripcion: "Archivo de proyecto Blender",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    kra: {
        descripcion: "Archivo de proyecto Krita",
        programas: [
            { nombre: "Krita", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    psd: {
        descripcion: "Archivo de imagen Photoshop",
        programas: [
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Photoshop", plataformas: ["windows", "macos"], libre: false, nota: "No es software libre" },
        ],
    },
    xcf: {
        descripcion: "Archivo de imagen GIMP",
        programas: [
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    svg: {
        descripcion: "Gráfico vectorial SVG",
        programas: [
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    ai: {
        descripcion: "Archivo de Illustrator",
        programas: [
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    dwg: {
        descripcion: "Archivo CAD AutoCAD",
        programas: [
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    dxf: {
        descripcion: "Archivo CAD DXF",
        programas: [
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    stl: {
        descripcion: "Modelo 3D STL",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    "3mf": {
        descripcion: "Modelo 3D 3MF",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    step: {
        descripcion: "Modelo STEP",
        programas: [
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    gltf: {
        descripcion: "Modelo 3D glTF",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    glb: {
        descripcion: "Archivo 3D GLB",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    obj: {
        descripcion: "Modelo 3D OBJ",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    fbx: {
        descripcion: "Archivo 3D FBX",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    mkv: {
        descripcion: "Contenedor de video MKV",
        programas: [
            { nombre: "MPV", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    flac: {
        descripcion: "Audio FLAC",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    opus: {
        descripcion: "Audio Opus",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    ogg: {
        descripcion: "Audio OGG",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    epub: {
        descripcion: "Libro EPUB",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    mobi: {
        descripcion: "Libro MOBI",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    odt: {
        descripcion: "Documento ODT",
        programas: [
            { nombre: "LibreOffice", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    ods: {
        descripcion: "Hoja de cálculo ODS",
        programas: [
            { nombre: "LibreOffice", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    odp: {
        descripcion: "Presentación ODP",
        programas: [
            { nombre: "LibreOffice", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    "7z": {
        descripcion: "Archivo comprimido 7Z",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows"], libre: true },
            { nombre: "p7zip", plataformas: ["macos", "linux"], libre: true },
        ],
    },
    rar: {
        descripcion: "Archivo RAR",
        programas: [
            { nombre: "UnRAR", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    iso: {
        descripcion: "Imagen de disco ISO",
        programas: [
            { nombre: "BalenaEtcher", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    torrent: {
        descripcion: "Torrent",
        programas: [
            { nombre: "qBittorrent", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    sqlite: {
        descripcion: "Base de datos SQLite",
        programas: [
            { nombre: "DB Browser for SQLite", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
    parquet: {
        descripcion: "Formato Parquet",
        programas: [
            { nombre: "Python", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Requiere pandas/pyarrow" },
        ],
    },
    ipynb: {
        descripcion: "Cuaderno Jupyter",
        programas: [
            { nombre: "Jupyter", plataformas: ["web"], libre: true },
        ],
    },
    md: {
        descripcion: "Documento Markdown",
        programas: [
            { nombre: "Obsidian", plataformas: ["windows", "macos", "linux", "web"], libre: true },
        ],
    },
};

export function extensionDe(nombre: string): string {
    const crudo = String(nombre ?? "").trim();
    if (!crudo) return "";
    const ultimoPunto = crudo.lastIndexOf(".");
    if (ultimoPunto < 0) return "";
    return crudo.slice(ultimoPunto + 1).toLowerCase();
}

function extensionesConvertibles(): Set<string> {
    const habituales: ReadonlySet<string> = new Set([
        "pdf", "docx", "png", "jpg", "jpeg", "webp", "txt", "md", "html", "epub",
        "mp4", "webm", "gif", "mp3", "m4a", "wav", "csv", "xlsx", "json",
        "svg", "glb", "zip", "avif", "heic", "pptx",
    ]);
    const deTabla: ReadonlySet<string> = new Set(Object.keys(TABLA_FORMATOS));
    const todos = new Set([...habituales, ...deTabla]);
    return todos;
}

export function esFormatoConvertible(ext: string): boolean {
    return extensionesConvertibles().has(ext);
}

export function sugerirProgramas(
    nombre: string,
    plataforma: ProgramaSugerido["plataformas"][number]
): { extension: string; conocido: boolean; descripcion: string; programas: ProgramaSugerido[]; puedeConvertirseEnFilee: boolean } {
    const ext = extensionDe(nombre);
    const entry = TABLA_FORMATOS[ext];

    if (!entry) {
        return {
            extension: ext,
            conocido: false,
            descripcion: "Formato sin programa conocido; puedes guardarlo tal cual.",
            programas: [],
            puedeConvertirseEnFilee: esFormatoConvertible(ext),
        };
    }

    let programas = [...entry.programas].filter((p) => p.plataformas.includes(plataforma));

    if (plataforma === "ios") {
        programas = programas.filter((p) => p.plataformas.includes("ios"));
    }

    programas.sort((a, b) => (a.libre ? 0 : 1) - (b.libre ? 0 : 1));

    return {
        extension: ext,
        conocido: true,
        descripcion: entry.descripcion,
        programas,
        puedeConvertirseEnFilee: esFormatoConvertible(ext),
    };
}