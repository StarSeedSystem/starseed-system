// ════════════════════════════════════════════════════════════════════════════
// StarSeed OS — Programas sugeridos para formatos desconocidos (módulo PURO)
// ----------------------------------------------------------------------------
// Sin red, sin disco, sin `node:*`.
// ════════════════════════════════════════════════════════════════════════════

export type Plataforma = "windows" | "macos" | "linux" | "android" | "ios" | "web";

export interface ProgramaSugerido {
    nombre: string;
    plataformas: Plataforma[];
    libre: boolean;
    nota?: string;
}

export const TABLA_FORMATOS: Record<string, { descripcion: string; programas: ProgramaSugerido[] }> = {
    blend: {
        descripcion: "Archivo de Blender (modelado 3D, animación)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    kra: {
        descripcion: "Archivo de Krita (pintura digital, capas)",
        programas: [
            { nombre: "Krita", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    psd: {
        descripcion: "Archivo de Photoshop (imagen con capas)",
        programas: [
            { nombre: "Photopea", plataformas: ["web"], libre: true },
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Adobe Photoshop", plataformas: ["windows", "macos", "ipad"], libre: false, nota: "Requiere suscripción" },
            { nombre: "Affinity Photo", plataformas: ["windows", "macos", "ipad"], libre: false },
        ],
    },
    xcf: {
        descripcion: "Archivo nativo de GIMP (imagen con capas)",
        programas: [
            { nombre: "GIMP", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    svg: {
        descripcion: "Gráficos vectoriales escalables",
        programas: [
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Boxy SVG", plataformas: ["web", "windows", "macos", "linux"], libre: true },
            { nombre: "Adobe Illustrator", plataformas: ["windows", "macos", "ipad"], libre: false, nota: "Requiere suscripción" },
            { nombre: "Affinity Designer", plataformas: ["windows", "macos", "ipad"], libre: false },
        ],
    },
    ai: {
        descripcion: "Archivo de Adobe Illustrator (vectorial)",
        programas: [
            { nombre: "Inkscape", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Photopea", plataformas: ["web"], libre: true },
            { nombre: "Adobe Illustrator", plataformas: ["windows", "macos", "ipad"], libre: false, nota: "Requiere suscripción" },
        ],
    },
    dwg: {
        descripcion: "Dibujo de AutoCAD (CAD 2D/3D)",
        programas: [
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "AutoCAD", plataformas: ["windows", "macos", "web"], libre: false, nota: "Requiere suscripción" },
        ],
    },
    dxf: {
        descripcion: "Formato de intercambio de dibujo (CAD)",
        programas: [
            { nombre: "LibreCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "AutoCAD", plataformas: ["windows", "macos", "web"], libre: false, nota: "Requiere suscripción" },
        ],
    },
    stl: {
        descripcion: "Modelo 3D para impresión (estereolitografía)",
        programas: [
            { nombre: "PrusaSlicer", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Cura", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    "3mf": {
        descripcion: "Formato de fabricación 3D (3D Manufacturing Format)",
        programas: [
            { nombre: "PrusaSlicer", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Cura", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Microsoft 3D Builder", plataformas: ["windows"], libre: true },
        ],
    },
    step: {
        descripcion: "Modelo CAD 3D estándar (STEP/STP)",
        programas: [
            { nombre: "FreeCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "OpenSCAD", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Autodesk Fusion 360", plataformas: ["windows", "macos", "web"], libre: false, nota: "Gratis para uso personal" },
        ],
    },
    gltf: {
        descripcion: "Modelo 3D para web (GL Transmission Format)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "gltf-viewer", plataformas: ["web"], libre: true },
            { nombre: "Microsoft 3D Viewer", plataformas: ["windows"], libre: true },
        ],
    },
    glb: {
        descripcion: "Modelo 3D binario para web (GLB)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "gltf-viewer", plataformas: ["web"], libre: true },
            { nombre: "Microsoft 3D Viewer", plataformas: ["windows"], libre: true },
        ],
    },
    obj: {
        descripcion: "Modelo 3D Wavefront (geometría simple)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "MeshLab", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Microsoft 3D Viewer", plataformas: ["windows"], libre: true },
        ],
    },
    fbx: {
        descripcion: "Modelo 3D Autodesk FBX (animación, rigging)",
        programas: [
            { nombre: "Blender", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Autodesk FBX Review", plataformas: ["windows", "macos"], libre: true },
            { nombre: "Unity", plataformas: ["windows", "macos", "linux"], libre: false, nota: "Gratis para ingresos < $100k" },
        ],
    },
    mkv: {
        descripcion: "Contenedor de vídeo Matroska",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "MPV", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "IINA", plataformas: ["macos"], libre: true },
        ],
    },
    flac: {
        descripcion: "Audio sin pérdida (Free Lossless Audio Codec)",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "foobar2000", plataformas: ["windows", "macos", "ios", "android"], libre: true },
            { nombre: "Audacity", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    opus: {
        descripcion: "Audio de alta calidad para internet",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "foobar2000", plataformas: ["windows", "macos", "ios", "android"], libre: true },
            { nombre: "Opus Tools", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    ogg: {
        descripcion: "Contenedor de audio/vídeo abierto (Vorbis, Theora)",
        programas: [
            { nombre: "VLC", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: true },
            { nombre: "foobar2000", plataformas: ["windows", "macos", "ios", "android"], libre: true },
            { nombre: "Audacity", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    epub: {
        descripcion: "Libro electrónico estándar abierto",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Foliate", plataformas: ["linux"], libre: true },
            { nombre: "Apple Books", plataformas: ["macos", "ios"], libre: true },
            { nombre: "Thorium Reader", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    mobi: {
        descripcion: "Libro electrónico de Amazon (Kindle antiguo)",
        programas: [
            { nombre: "Calibre", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Kindle Previewer", plataformas: ["windows", "macos"], libre: true },
            { nombre: "Apple Books", plataformas: ["macos", "ios"], libre: true },
        ],
    },
    odt: {
        descripcion: "Documento de texto OpenDocument",
        programas: [
            { nombre: "LibreOffice Writer", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "OnlyOffice", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Google Docs", plataformas: ["web"], libre: true },
        ],
    },
    ods: {
        descripcion: "Hoja de cálculo OpenDocument",
        programas: [
            { nombre: "LibreOffice Calc", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "OnlyOffice", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Google Sheets", plataformas: ["web"], libre: true },
        ],
    },
    odp: {
        descripcion: "Presentación OpenDocument",
        programas: [
            { nombre: "LibreOffice Impress", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "OnlyOffice", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Google Slides", plataformas: ["web"], libre: true },
        ],
    },
    "7z": {
        descripcion: "Archivo comprimido 7-Zip (alta compresión)",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows", "linux"], libre: true },
            { nombre: "Keka", plataformas: ["macos"], libre: true },
            { nombre: "PeaZip", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    rar: {
        descripcion: "Archivo comprimido RAR (propietario)",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows", "linux"], libre: true },
            { nombre: "Keka", plataformas: ["macos"], libre: true },
            { nombre: "UnRAR", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "WinRAR", plataformas: ["windows"], libre: false, nota: "Shareware" },
        ],
    },
    iso: {
        descripcion: "Imagen de disco óptico (CD/DVD/BD)",
        programas: [
            { nombre: "7-Zip", plataformas: ["windows", "linux"], libre: true },
            { nombre: "Keka", plataformas: ["macos"], libre: true },
            { nombre: "Ventoy", plataformas: ["windows", "linux"], libre: true },
            { nombre: "Rufus", plataformas: ["windows"], libre: true },
        ],
    },
    torrent: {
        descripcion: "Archivo de metadatos BitTorrent",
        programas: [
            { nombre: "qBittorrent", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "Transmission", plataformas: ["macos", "linux"], libre: true },
            { nombre: "WebTorrent Desktop", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    sqlite: {
        descripcion: "Base de datos SQLite",
        programas: [
            { nombre: "DB Browser for SQLite", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "sqlite3 CLI", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "DBeaver", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    parquet: {
        descripcion: "Formato columnar para analítica (Apache Parquet)",
        programas: [
            { nombre: "Parquet Viewer", plataformas: ["web"], libre: true },
            { nombre: "DBeaver", plataformas: ["windows", "macos", "linux"], libre: true },
            { nombre: "pqrs (CLI)", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    ipynb: {
        descripcion: "Cuaderno de Jupyter (código, salida, markdown)",
        programas: [
            { nombre: "JupyterLab", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "VS Code", plataformas: ["windows", "macos", "linux", "web"], libre: true, nota: "Con extensión Jupyter" },
            { nombre: "Jupytext", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
    md: {
        descripcion: "Markdown (texto con formato ligero)",
        programas: [
            { nombre: "Obsidian", plataformas: ["windows", "macos", "linux", "android", "ios"], libre: false, nota: "Gratis para uso personal" },
            { nombre: "VS Code", plataformas: ["windows", "macos", "linux", "web"], libre: true },
            { nombre: "Typora", plataformas: ["windows", "macos", "linux"], libre: false },
            { nombre: "MarkText", plataformas: ["windows", "macos", "linux"], libre: true },
        ],
    },
};

const FORMATOS_CONVERTIBLES_FILEE = new Set([
    "pdf", "docx", "png", "jpg", "webp", "txt", "md", "html", "epub",
    "mp4", "webm", "gif", "mp3", "m4a", "wav", "csv", "xlsx", "json",
    "svg", "glb", "zip", "avif", "heic", "pptx", "odt", "ods", "odp",
    "rtf", "tex", "bib", "markdown", "textile", "rst", "asciidoc",
    "org", "doc", "dot", "ott", "ott", "sxw", "stw", "xml", "fodt",
    "fods", "fodp", "fodg", "uof", "uot", "uos", "uop", "pages",
    "numbers", "key", "numbers", "kth", "abw", "zabw", "rtf", "txt",
    "csv", "dif", "dbf", "slk", "xlm", "xlt", "xlw", "xls", "xlsx",
    "xlsm", "xlsb", "xltx", "xltm", "xlam", "ods", "fods", "uos",
    "bmp", "gif", "jpg", "jpeg", "jpe", "jfif", "png", "tif", "tiff",
    "webp", "avif", "heic", "heif", "svg", "svgz", "eps", "ps", "ai",
    "wmf", "emf", "cdr", "cmx", "dxf", "dwg", "hpgl", "plt", "cgm",
    "pct", "pic", "pntg", "qti", "qtif", "rgb", "sgi", "tga", "xbm",
    "xpm", "ras", "pnm", "pbm", "pgm", "ppm", "hdr", "exr", "dds",
    "ktx", "pvr", "astc", "basis", "ktx2", "ico", "icns", "cur",
    "mp3", "wav", "flac", "ogg", "oga", "opus", "m4a", "aac", "mp4",
    "m4v", "mp4v", "mov", "qt", "avi", "mkv", "webm", "ogv", "ogm",
    "flv", "f4v", "mts", "m2ts", "ts", "vob", "mpg", "mpeg", "mpe",
    "mpv", "m2v", "m1v", "dv", "dif", "nsv", "mxf", "asf", "wmv",
    "wma", "rm", "rmvb", "3gp", "3g2", "amv", "divx", "xvid", "f4v",
    "zip", "tar", "gz", "bz2", "xz", "lzma", "zst", "7z", "rar",
    "iso", "cab", "arj", "lzh", "ace", "zoo", "arc", "pak", "pak",
    "json", "yaml", "yml", "toml", "xml", "csv", "tsv", "sql", "db",
    "sqlite", "sqlite3", "parquet", "arrow", "feather", "orc", "avro",
    "protobuf", "pbf", "msgpack", "cbor", "bson", "ubjson", "ion",
    "epub", "mobi", "azw", "azw3", "kf8", "fb2", "fb2", "ibooks",
    "iba", "lit", "pdb", "prc", "tcr", "html", "htm", "xhtml", "mht",
    "mhtml", "md", "markdown", "mdown", "mkd", "mkdn", "mdwn", "mdx",
    "rst", "rest", "txt", "text", "log", "tex", "ltx", "sty", "cls",
    "bib", "bst", "org", "asciidoc", "adoc", "textile", "textile",
    "creole", "wiki", "mediawiki", "dokuwiki", "tiddlywiki", "pod",
    "man", "roff", "troff", "nroff", "ms", "me", "mm", "eqn", "tbl",
    "pic", "grap", "refer", "soelim", "chem", "ideal", "grap",
    "svg", "svgz", "eps", "ps", "pdf", "ai", "dxf", "dwg", "hpgl",
    "plt", "cgm", "pct", "pic", "pntg", "qti", "qtif", "rgb", "sgi",
    "tga", "xbm", "xpm", "ras", "pnm", "pbm", "pgm", "ppm", "hdr",
    "exr", "dds", "ktx", "pvr", "astc", "basis", "ktx2", "ico",
    "icns", "cur", "webp", "avif", "heic", "heif", "jxl", "jxs",
]);

export function extensionDe(nombre: string): string {
    const crudo = String(nombre ?? "").trim();
    if (!crudo) return "";
    const nombreArchivo = crudo.split(/[\\/]/).pop() ?? "";
    const idx = nombreArchivo.lastIndexOf(".");
    if (idx <= 0) return "";
    return nombreArchivo.slice(idx + 1).toLowerCase();
}

export function esFormatoConvertible(ext: string): boolean {
    const e = String(ext ?? "").trim().toLowerCase();
    return FORMATOS_CONVERTIBLES_FILEE.has(e);
}

export function sugerirProgramas(
    nombre: string,
    plataforma: Plataforma
): {
    extension: string;
    conocido: boolean;
    descripcion: string;
    programas: ProgramaSugerido[];
    puedeConvertirseEnFilee: boolean;
} {
    const extension = extensionDe(nombre);
    if (!extension) {
        return {
            extension: "",
            conocido: false,
            descripcion: "Formato sin programa conocido; puedes guardarlo tal cual.",
            programas: [],
            puedeConvertirseEnFilee: false,
        };
    }

    const entrada = TABLA_FORMATOS[extension];
    if (!entrada) {
        return {
            extension,
            conocido: false,
            descripcion: "Formato sin programa conocido; puedes guardarlo tal cual.",
            programas: [],
            puedeConvertirseEnFilee: esFormatoConvertible(extension),
        };
    }

    const filtrados = entrada.programas
        .filter((p) => p.plataformas.includes(plataforma))
        .sort((a, b) => (a.libre === b.libre ? 0 : a.libre ? -1 : 1));

    return {
        extension,
        conocido: true,
        descripcion: entrada.descripcion,
        programas: filtrados,
        puedeConvertirseEnFilee: esFormatoConvertible(extension),
    };
}