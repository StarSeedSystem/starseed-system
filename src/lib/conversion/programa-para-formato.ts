// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Programas sugeridos para formatos desconocidos (módulo PURO)
// ----------------------------------------------------------------------------
// Sin red, sin disco, sin node:*: lo usan el servidor, el cliente y las pruebas.
// ════════════════════════════════════════════════════════════════════════════

export type Plataforma = "windows" | "macos" | "linux" | "android" | "ios" | "web";

export interface ProgramaSugerido {
    nombre: string;
    plataformas: Plataforma[];
    libre: boolean;
    nota?: string;
}

export interface ResultadoSugerencia {
    extension: string;
    conocido: boolean;
    descripcion: string;
    programas: ProgramaSugerido[];
    puedeConvertirseEnFilee: boolean;
}

const ID_FORMATO = /^[a-z0-9][a-z0-9+_-]{0,15}$/;

export function extensionDe(nombre: string): string {
    const crudo = String(nombre ?? "").trim().toLowerCase();
    if (!crudo) return "";
    let f = crudo;

    f = f.replace(/[?#].*$/, "");

    if (f.includes("/")) {
        f = f.split("/").pop() ?? "";
    }

    if (!f.includes(".")) return "";

    f = f.slice(f.lastIndexOf(".") + 1);
    f = f.replace(/^x-/, "").replace(/\+.*$/, "");
    return ID_FORMATO.test(f) ? f : "";
}

export const TABLA_FORMATOS: Record<string, { descripcion: string; programas: ProgramaSugerido[] }> = {
    blend: {
        descripcion: "Archivo de Blender (modelado 3D, animación)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Referencia nativa" },
            { nombre: "Godot", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Importa escenas" },
        ],
    },
    kra: {
        descripcion: "Archivo de Krita (pintura digital con capas)",
        programas: [
            { nombre: "Krita", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Editor nativo" },
            { nombre: "Photopea", plataformas: ["web"], libre: true, nota: "Abre en navegador" },
        ],
    },
    psd: {
        descripcion: "Adobe Photoshop (imagen con capas)",
        programas: [
            { nombre: "Photopea", plataformas: ["web"], libre: true, nota: "Abre PSD en navegador" },
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Importa capas" },
            { nombre: "Krita", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Adobe Photoshop", plataformas: ["windows", "macos", "ios", "android"], libre: false, nota: "Suscripción" },
        ],
    },
    xcf: {
        descripcion: "Archivo nativo de GIMP (capas, canales, rutas)",
        programas: [
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Editor nativo" },
            { nombre: "Photopea", plataformas: ["web"], libre: true },
            { nombre: "Krita", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Importa básico" },
        ],
    },
    svg: {
        descripcion: "Gráficos vectoriales escalables (XML)",
        programas: [
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Editor SVG completo" },
            { nombre: "Photopea", plataformas: ["web"], libre: true },
            { nombre: "Boxy SVG", plataformas: ["web", "windows", "macos", "linux", "android", "ios"], libre: false, nota: "Versión web gratis" },
            { nombre: "Adobe Illustrator", plataformas: ["windows", "macos", "ios"], libre: false },
        ],
    },
    ai: {
        descripcion: "Adobe Illustrator (vectorial propietario)",
        programas: [
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Importa AI" },
            { nombre: "Photopea", plataformas: ["web"], libre: true },
            { nombre: "Adobe Illustrator", plataformas: ["windows", "macos", "ios"], libre: false, nota: "Editor nativo" },
        ],
    },
    dwg: {
        descripcion: "Dibujo AutoCAD (CAD 2D/3D propietario)",
        programas: [
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Solo 2D" },
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Importa DWG vía ODA" },
            { nombre: "AutoCAD", plataformas: ["windows", "macos", "ios", "android", "web"], libre: false, nota: "Suscripción" },
            { nombre: "AutoCAD Web", plataformas: ["web"], libre: false, nota: "Visor básico gratis" },
        ],
    },
    dxf: {
        descripcion: "Intercambio de dibujo CAD (ASCII/binario)",
        programas: [
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "AutoCAD", plataformas: ["windows", "macos", "ios", "android", "web"], libre: false },
            { nombre: "QCAD", plataformas: ["windows", "macos", "linux"], libre: false, nota: "Community Edition gratis" },
        ],
    },
    stl: {
        descripcion: "Estereolitografía (malla 3D para impresión)",
        programas: [
            { nombre: "PrusaSlicer", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Slicer + visor" },
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Bambu Studio", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "STL Viewer", plataformas: ["web", "android", "ios"], libre: true, nota: "Visor en navegador" },
        ],
    },
    "3mf": {
        descripcion: "Formato de fabricación aditiva 3D (con materiales, color)",
        programas: [
            { nombre: "PrusaSlicer", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Bambu Studio", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "OrcaSlicer", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Microsoft 3D Viewer", plataformas: ["windows"], libre: true, nota: "Incluido en Windows 10/11" },
        ],
    },
    step: {
        descripcion: "STEP/STP (intercambio CAD 3D estándar ISO 10303)",
        programas: [
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Importa/exporta STEP" },
            { nombre: "OpenSCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Autodesk Fusion", plataformas: ["windows", "macos", "web"], libre: false, nota: "Gratis para uso personal" },
            { nombre: "CAD Assistant", plataformas: ["windows", "linux"], libre: true, nota: "Visor STEP oficial OCCT" },
        ],
    },
    gltf: {
        descripcion: "GL Transmission Format (JSON + binario, 3D web)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "gltf-viewer", plataformas: ["web"], libre: true, nota: "Arrastra y suelta en navegador" },
            { nombre: "Model Viewer", plataformas: ["web", "android"], libre: true },
            { nombre: "Godot", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    glb: {
        descripcion: "GLTF binario (archivo único .glb)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "gltf-viewer", plataformas: ["web"], libre: true },
            { nombre: "Model Viewer", plataformas: ["web", "android"], libre: true },
            { nombre: "Godot", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    obj: {
        descripcion: "Wavefront OBJ (geometría 3D simple)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "MeshLab", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Photopea", plataformas: ["web"], libre: true, nota: "Importa OBJ básico" },
            { nombre: "Godot", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    fbx: {
        descripcion: "Autodesk FBX (3D con animación, propietario)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Importa FBX" },
            { nombre: "Godot", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Autodesk FBX Review", plataformas: ["windows", "macos", "ios", "android"], libre: true, nota: "Visor gratis" },
            { nombre: "Unity", plataformas: ["windows", "macos", "linux"], libre: false, nota: "Personal gratis" },
        ],
    },
    mkv: {
        descripcion: "Matroska (contenedor de vídeo, audio, subtítulos)",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "MPV", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Kodi", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "HandBrake", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Convierte a MP4" },
        ],
    },
    flac: {
        descripcion: "Audio sin pérdida (Free Lossless Audio Codec)",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "Audacity", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Edita y exporta" },
            { nombre: "foobar2000", plataformas: ["windows", "macos", "android", "ios"], libre: true },
            { nombre: "MusicBee", plataformas: ["windows"], libre: true },
        ],
    },
    opus: {
        descripcion: "Codec de audio Opus (bajo latencia, alta calidad)",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "Audacity", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "MPV", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Firefox/Chrome", plataformas: ["web", "windows", "macos", "linux", "android", "ios"], libre: true, nota: "Reproducción nativa" },
        ],
    },
    ogg: {
        descripcion: "Contenedor Ogg ( Vorbis, Opus, Theora)",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "Audacity", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "MPV", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Firefox/Chrome", plataformas: ["web", "windows", "macos", "linux", "android", "ios"], libre: true },
        ],
    },
    epub: {
        descripcion: "Libro electrónico estándar (reflowable)",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Gestiona y lee" },
            { nombre: "Foliate", plataformas: ["linux"], libre: true, nota: "Lector GTK moderno" },
            { nombre: "Apple Books", plataformas: ["macos", "ios"], libre: true, nota: "Incluido en el sistema" },
            { nombre: "Thorium Reader", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Google Play Libros", plataformas: ["android", "ios", "web"], libre: true },
        ],
    },
    mobi: {
        descripcion: "Libro Kindle antiguo (MOBI/AZW3)",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Convierte a EPUB" },
            { nombre: "Kindle", plataformas: ["windows", "macos", "android", "ios", "web"], libre: true, nota: "App oficial" },
            { nombre: "KOReader", plataformas: ["android", "linux"], libre: true },
        ],
    },
    odt: {
        descripcion: "Documento de texto OpenDocument (LibreOffice)",
        programas: [
            { nombre: "LibreOffice Writer", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Editor nativo" },
            { nombre: "OnlyOffice", plataformas: ["windows", "macos", "linux", "android", "ios", "web"], libre: true },
            { nombre: "Collabora Online", plataformas: ["web"], libre: true },
            { nombre: "Microsoft Word", plataformas: ["windows", "macos", "ios", "android", "web"], libre: false, nota: "Abre ODT" },
        ],
    },
    ods: {
        descripcion: "Hoja de cálculo OpenDocument",
        programas: [
            { nombre: "LibreOffice Calc", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "OnlyOffice", plataformas: ["windows", "macos", "linux", "android", "ios", "web"], libre: true },
            { nombre: "Collabora Online", plataformas: ["web"], libre: true },
            { nombre: "Microsoft Excel", plataformas: ["windows", "macos", "ios", "android", "web"], libre: false },
        ],
    },
    odp: {
        descripcion: "Presentación OpenDocument",
        programas: [
            { nombre: "LibreOffice Impress", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "OnlyOffice", plataformas: ["windows", "macos", "linux", "android", "ios", "web"], libre: true },
            { nombre: "Collabora Online", plataformas: ["web"], libre: true },
            { nombre: "Microsoft PowerPoint", plataformas: ["windows", "macos", "ios", "android", "web"], libre: false },
        ],
    },
    "7z": {
        descripcion: "Archivo 7-Zip (alta compresión, LZMA)",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows"], libre: true, nota: "Original" },
            { nombre: "p7zip", plataformas: ["linux", "macos"], libre: true, nota: "Puerto CLI" },
            { nombre: "Keka", plataformas: ["macos"], libre: true },
            { nombre: "PeaZip", plataformas: ["windows", "linux"], libre: true },
            { nombre: "ZArchiver", plataformas: ["android"], libre: true },
        ],
    },
    rar: {
        descripcion: "Archivo RAR (propietario, buena compresión)",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows"], libre: true, nota: "Extrae RAR" },
            { nombre: "p7zip", plataformas: ["linux", "macos"], libre: true },
            { nombre: "UnRAR", plataformas: ["windows", "macos", "linux"], libre: false, nota: "Solo extracción gratis" },
            { nombre: "WinRAR", plataformas: ["windows"], libre: false, nota: "Shareware" },
            { nombre: "The Unarchiver", plataformas: ["macos", "ios"], libre: true },
        ],
    },
    iso: {
        descripcion: "Imagen de disco óptico (ISO 9660/UDF)",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows"], libre: true, nota: "Extrae contenido" },
            { nombre: "p7zip", plataformas: ["linux", "macos"], libre: true },
            { nombre: "Ventoy", plataformas: ["windows", "linux"], libre: true, nota: "USB arrancable" },
            { nombre: "Rufus", plataformas: ["windows"], libre: true, nota: "Graba ISO a USB" },
            { nombre: "GNOME Disks", plataformas: ["linux"], libre: true, nota: "Monta ISO" },
        ],
    },
    torrent: {
        descripcion: "Metainformación BitTorrent (magnet/torrent)",
        programas: [
            { nombre: "qBittorrent", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Transmission", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Flud", plataformas: ["android"], libre: true },
            { nombre: "WebTorrent Desktop", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    sqlite: {
        descripcion: "Base de datos SQLite (archivo único, SQL)",
        programas: [
            { nombre: "DB Browser for SQLite", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "sqlite3", plataformas: ["windows", "macos", "linux", "android"], libre: true, nota: "CLI incluido en Android" },
            { nombre: "DBeaver", plataformas: ["windows", "macos", "linux"], libre: true, nota: "Universal DB tool" },
            { nombre: "SQLite Viewer", plataformas: ["web"], libre: true, nota: "Arrastra archivo .sqlite" },
        ],
    },
    parquet: {
        descripcion: "Formato columnar Apache Parquet (analytics)",
        programas: [
            { nombre: "DuckDB", plataformas: ["windows", "macos", "linux"], libre: true, nota: "CLI: SELECT * FROM 'x.parquet'" },
            { nombre: "Parquet Viewer", plataformas: ["web"], libre: true, nota: "Arrastra y ve esquema/datos" },
            { nombre: "pandas (Python)", plataformas: ["windows", "macos", "linux"], libre: true, nota: "pd.read_parquet()" },
            { nombre: "Apache Arrow", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    ipynb: {
        descripcion: "Jupyter Notebook (JSON con celdas código/markdown)",
        programas: [
            { nombre: "JupyterLab", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Jupyter Notebook", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "VS Code", plataformas: ["windows", "macos", "linux", "web"], libre: false, nota: "Extensión Jupyter gratis" },
            { nombre: "Google Colab", plataformas: ["web"], libre: true, nota: "Sube .ipynb y ejecuta" },
            { nombre: "nbviewer", plataformas: ["web"], libre: true, nota: "Solo lectura via URL" },
        ],
    },
    md: {
        descripcion: "Markdown (texto plano con formato ligero)",
        programas: [
            { nombre: "Obsidian", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: false, nota: "Gratis uso personal" },
            { nombre: "VS Code", plataformas: ["windows", "macos", "linux", "web"], libre: false, nota: "Preview nativo" },
            { nombre: "Typora", plataformas: ["windows", "macos", "linux"], libre: false },
            { nombre: "MarkText", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Notion", plataformas: ["windows", "macos", "android", "ios", "web"], libre: false },
        ],
    },
};

const FORMATOS_CONVERTIBLES_FILEE = new Set([
    "png", "jpg", "jpeg", "webp", "avif", "heic", "gif", "bmp", "tiff", "tga", "qoi", "ico",
    "pdf", "docx", "odt", "rtf", "txt", "md", "html", "epub", "xlsx", "ods", "csv", "pptx", "odp",
    "mp4", "webm", "mov", "avi", "mkv", "gif", "mp3", "wav", "flac", "ogg", "opus", "m4a", "aac",
    "zip", "tar", "gz", "7z", "rar", "json", "xml", "yaml", "toml", "svg", "glb", "gltf", "obj", "stl", "fbx",
    "heif", "heics", "jxl", "jxr", "wdp", "hdr", "exr", "dds", "ktx", "basis",
]);

export function esFormatoConvertible(ext: string): boolean {
    const e = String(ext ?? "").trim().toLowerCase();
    if (!e) return false;
    return FORMATOS_CONVERTIBLES_FILEE.has(e);
}

export function sugerirProgramas(nombre: string, plataforma: Plataforma): ResultadoSugerencia {
    const ext = extensionDe(nombre);
    if (!ext) {
        return {
            extension: "",
            conocido: false,
            descripcion: "Formato sin programa conocido; puedes guardarlo tal cual.",
            programas: [],
            puedeConvertirseEnFilee: false,
        };
    }

    const info = TABLA_FORMATOS[ext];
    if (!info) {
        return {
            extension: ext,
            conocido: false,
            descripcion: "Formato sin programa conocido; puedes guardarlo tal cual.",
            programas: [],
            puedeConvertirseEnFilee: esFormatoConvertible(ext),
        };
    }

    const filtrados = info.programas
        .filter((p) => p.plataformas.includes(plataforma))
        .sort((a, b) => (a.libre === b.libre ? 0 : a.libre ? -1 : 1));

    return {
        extension: ext,
        conocido: true,
        descripcion: info.descripcion,
        programas: filtrados,
        puedeConvertirseEnFilee: esFormatoConvertible(ext),
    };
}
