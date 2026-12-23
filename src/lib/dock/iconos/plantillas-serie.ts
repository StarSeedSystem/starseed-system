/**
 * Plantillas de iconos «de serie» del dock (Ola 1025U · V1b) — puras y siempre disponibles, sin red.
 *
 *   · Trinity          — cuadrado suave con degradado Trinity por familia de iconos.
 *   · Cristal líquido  — círculos de cristal tintado con brillo especular (la identidad de StarSeed).
 *   · Flor de la vida  — la silueta de seis pétalos, en dorados y violetas.
 *   · Monocromo        — líneas limpias, sin color: calma y legibilidad.
 *   · Once más por carácter (EST1222B): Papel y arena, Porcelana, Jardín vivo, Terracota, Neón nocturno,
 *     Arcade, Acuarela, Obsidiana y oro, Solo trazo, Cosmos y Aurora boreal.
 *
 * Cada plantilla trae un diseño por familia de iconos (comunicación, conocimiento, sistema, mundo) y uno
 * «por defecto» para cualquier icono que no esté en una familia (también los que el usuario añada después).
 * Los glifos son siempre `auto`: cada icono conserva su Lucide propio, solo cambia el vestido.
 */

import {
    LICENCIA_DEFECTO,
    VERSION_DISENO,
    normalizarPlantilla,
    type DisenoIcono,
    type FondoIcono,
    type FormaIcono,
    type PlantillaIconos,
} from "./modelo";

export type FamiliaIcono = "comunicacion" | "conocimiento" | "sistema" | "mundo";

/** Familia de cada `iconKey` del dock (los que no están aquí usan el diseño por defecto). */
export const FAMILIA_DE_ICONO: Readonly<Record<string, FamiliaIcono>> = {
    // comunicación y personas
    MessagesSquare: "comunicacion", Bell: "comunicacion", Users: "comunicacion", CircleUser: "comunicacion",
    Smile: "comunicacion", BookUser: "comunicacion", Radio: "comunicacion", Rss: "comunicacion",
    Cast: "comunicacion", AudioLines: "comunicacion", Antenna: "comunicacion", RadioTower: "comunicacion",
    // conocimiento y creación
    BookOpen: "conocimiento", Library: "conocimiento", Brain: "conocimiento", BrainCircuit: "conocimiento",
    Lightbulb: "conocimiento", FlaskConical: "conocimiento", Atom: "conocimiento", Sparkles: "conocimiento",
    FileText: "conocimiento", Table2: "conocimiento", PenLine: "conocimiento",
    // sistema y herramientas
    Settings: "sistema", Server: "sistema", Cpu: "sistema", HardDrive: "sistema", Wrench: "sistema",
    Plug: "sistema", GitBranch: "sistema", Network: "sistema", Gauge: "sistema", ShieldCheck: "sistema",
    Zap: "sistema", Boxes: "sistema",
    // mundo, comunidad y exploración
    LayoutDashboard: "mundo", LayoutGrid: "mundo", Compass: "mundo", AppWindow: "mundo", Box: "mundo",
    Vote: "mundo", Award: "mundo", ShoppingBag: "mundo", CalendarClock: "mundo", Camera: "mundo",
    Images: "mundo", Gamepad2: "mundo", Glasses: "mundo", Eye: "mundo",
};

const FAMILIAS: readonly FamiliaIcono[] = ["comunicacion", "conocimiento", "sistema", "mundo"];

/** Paleta Trinity ampliada (los mismos tonos que `--trinity-*` de globals.css). */
const TRINITY = {
    azure: "#007fff", lime: "#38ff14", emerald: "#10b77f", amber: "#ffbf00", crimson: "#db143c",
    cyan: "#23ddf6", magenta: "#f042f0", violet: "#a02bee", rose: "#f54781", indigo: "#5151ec",
} as const;

const GLIFO_AUTO = { tipo: "lucide", clave: "auto" } as const;

interface Parametros {
    forma: FormaIcono;
    fondo: FondoIcono;
    colorGlifo: string;
    escala: number;
    brillo: number;
    borde?: { color: string; ancho: number };
    nombre: string;
}

function diseno(p: Parametros): DisenoIcono {
    const d: DisenoIcono = {
        v: VERSION_DISENO,
        forma: p.forma,
        fondo: p.fondo,
        glifo: { ...GLIFO_AUTO },
        colorGlifo: p.colorGlifo,
        escala: p.escala,
        brillo: p.brillo,
        nombre: p.nombre,
        origen: "serie",
    };
    if (p.borde) d.borde = p.borde;
    return d;
}

interface Receta {
    id: string;
    nombre: string;
    descripcion: string;
    etiquetas: string[];
    porDefecto: Parametros;
    porFamilia?: Record<FamiliaIcono, Parametros>;
}

function construir(r: Receta): PlantillaIconos {
    const disenos: Record<string, DisenoIcono> = {};
    if (r.porFamilia) {
        for (const [iconKey, fam] of Object.entries(FAMILIA_DE_ICONO)) {
            disenos[iconKey] = diseno(r.porFamilia[fam]);
        }
    }
    const plantilla = normalizarPlantilla({
        v: VERSION_DISENO,
        id: r.id,
        nombre: r.nombre,
        descripcion: r.descripcion,
        autor: "StarSeed",
        licencia: LICENCIA_DEFECTO,
        porDefecto: diseno(r.porDefecto),
        disenos,
        etiquetas: r.etiquetas,
    });
    // Las plantillas de serie son datos estáticos: si el normalizador las rechazara sería un fallo de programación.
    if (!plantilla) throw new Error(`Plantilla de serie no válida: ${r.id}`);
    return Object.freeze(plantilla) as PlantillaIconos;
}

/* ─────────────────────────── Trinity ─────────────────────────── */

const degradado = (desde: string, hasta: string, angulo = 135): FondoIcono => ({ tipo: "degradado", desde, hasta, angulo });
const cristal = (tinte: string, intensidad = 0.55): FondoIcono => ({ tipo: "cristal", tinte, intensidad });

const trinity = (desde: string, hasta: string, nombre: string): Parametros => ({
    forma: "cuadrado-suave",
    fondo: degradado(desde, hasta),
    colorGlifo: "#ffffff",
    escala: 0.56,
    brillo: 0.35,
    borde: { color: "#ffffff55", ancho: 1.2 },
    nombre,
});

const TRINITY_PLANTILLA = construir({
    id: "serie-trinity",
    nombre: "Trinity",
    descripcion: "Cuadrados suaves con degradados de la paleta Trinity, un color por familia de iconos.",
    etiquetas: ["serie", "trinity", "color"],
    porDefecto: trinity(TRINITY.azure, TRINITY.indigo, "Trinity · azul"),
    porFamilia: {
        comunicacion: trinity(TRINITY.magenta, TRINITY.violet, "Trinity · comunicación"),
        conocimiento: trinity(TRINITY.cyan, TRINITY.azure, "Trinity · conocimiento"),
        sistema: trinity(TRINITY.amber, TRINITY.crimson, "Trinity · sistema"),
        mundo: trinity(TRINITY.emerald, TRINITY.lime, "Trinity · mundo"),
    },
});

/* ─────────────────────────── Cristal líquido ─────────────────────────── */

const cristalLiquido = (tinte: string, nombre: string): Parametros => ({
    forma: "circulo",
    fondo: cristal(tinte, 0.6),
    colorGlifo: "#ffffff",
    escala: 0.54,
    brillo: 0.5,
    nombre,
});

const CRISTAL_PLANTILLA = construir({
    id: "serie-cristal-liquido",
    nombre: "Cristal líquido",
    descripcion: "Círculos de cristal tintado con brillo especular: la identidad visual de StarSeed.",
    etiquetas: ["serie", "cristal", "identidad"],
    porDefecto: cristalLiquido(TRINITY.cyan, "Cristal · cian"),
    porFamilia: {
        comunicacion: cristalLiquido(TRINITY.magenta, "Cristal · comunicación"),
        conocimiento: cristalLiquido(TRINITY.cyan, "Cristal · conocimiento"),
        sistema: cristalLiquido(TRINITY.amber, "Cristal · sistema"),
        mundo: cristalLiquido(TRINITY.emerald, "Cristal · mundo"),
    },
});

/* ─────────────────────────── Flor de la vida ─────────────────────────── */

const flor = (desde: string, hasta: string, nombre: string): Parametros => ({
    forma: "flor",
    fondo: degradado(desde, hasta, 150),
    colorGlifo: "#fff7d6",
    escala: 0.5,
    brillo: 0.55,
    borde: { color: "#ffe9a8aa", ancho: 1.4 },
    nombre,
});

const FLOR_PLANTILLA = construir({
    id: "serie-flor-de-la-vida",
    nombre: "Flor de la vida",
    descripcion: "La silueta de seis pétalos de la geometría sagrada, en dorados, violetas y esmeraldas.",
    etiquetas: ["serie", "geometria", "dorado"],
    porDefecto: flor("#7c3aed", "#312e81", "Flor · violeta"),
    porFamilia: {
        comunicacion: flor("#c026d3", "#6d28d9", "Flor · comunicación"),
        conocimiento: flor("#7c3aed", "#1e3a8a", "Flor · conocimiento"),
        sistema: flor("#d97706", "#9a3412", "Flor · sistema"),
        mundo: flor("#059669", "#115e59", "Flor · mundo"),
    },
});

/* ─────────────────────────── Monocromo ─────────────────────────── */

const MONOCROMO_PLANTILLA = construir({
    id: "serie-monocromo",
    nombre: "Monocromo",
    descripcion: "Sin color: un cuadrado suave translúcido y glifos claros. Calma, contraste y lectura.",
    etiquetas: ["serie", "minimal", "alto-contraste"],
    porDefecto: {
        forma: "cuadrado-suave",
        fondo: { tipo: "color", color: "#ffffff14" },
        colorGlifo: "#e5e7eb",
        escala: 0.54,
        brillo: 0,
        borde: { color: "#ffffff40", ancho: 1.2 },
        nombre: "Monocromo",
    },
});

/* ─────────────────────────── Series por carácter (EST1222B) ─────────────────────────── */

const color = (c: string): FondoIcono => ({ tipo: "color", color: c });

/** Una serie = lo común a todos sus iconos + lo que cambia en cada familia. */
function serie(r: {
    id: string; nombre: string; descripcion: string; etiquetas: string[];
    comun: Omit<Parametros, "nombre" | "fondo" | "colorGlifo"> & { colorGlifo?: string };
    porDefecto: Partial<Parametros> & { fondo: FondoIcono };
    familias: Record<FamiliaIcono, Partial<Parametros> & { fondo: FondoIcono }>;
}): PlantillaIconos {
    const mezclar = (cambio: Partial<Parametros>, sufijo: string): Parametros =>
        ({ colorGlifo: "#ffffff", ...r.comun, ...cambio, nombre: `${r.nombre} · ${sufijo}` }) as Parametros;
    return construir({
        id: r.id,
        nombre: r.nombre,
        descripcion: r.descripcion,
        etiquetas: ["serie", ...r.etiquetas],
        porDefecto: mezclar(r.porDefecto, "general"),
        porFamilia: {
            comunicacion: mezclar(r.familias.comunicacion, "comunicación"),
            conocimiento: mezclar(r.familias.conocimiento, "conocimiento"),
            sistema: mezclar(r.familias.sistema, "sistema"),
            mundo: mezclar(r.familias.mundo, "mundo"),
        },
    });
}

const PAPEL_ARENA = serie({
    id: "serie-papel-arena",
    nombre: "Papel y arena",
    descripcion: "Papel crema con tinta oscura. Sereno y cálido, para leer y pensar sin ruido.",
    etiquetas: ["claro", "sereno", "calido"],
    comun: { forma: "cuadrado-suave", escala: 0.52, brillo: 0, borde: { color: "#8a6f4d66", ancho: 1.2 } },
    porDefecto: { fondo: degradado("#fbf4e6", "#eadcc2", 160), colorGlifo: "#4a3a28" },
    familias: {
        comunicacion: { fondo: degradado("#fbeee6", "#efd3c0", 160), colorGlifo: "#7a3b22" },
        conocimiento: { fondo: degradado("#f6f3e4", "#ddd9b9", 160), colorGlifo: "#4d5122" },
        sistema: { fondo: degradado("#f4efe8", "#d9cdbd", 160), colorGlifo: "#3f352b" },
        mundo: { fondo: degradado("#eef3ea", "#cbd9c4", 160), colorGlifo: "#2f4f3a" },
    },
});

const PORCELANA = serie({
    id: "serie-porcelana",
    nombre: "Porcelana",
    descripcion: "Loza blanca con filo azul cobalto. Limpia, luminosa y muy legible.",
    etiquetas: ["claro", "limpio", "alto-contraste"],
    comun: { forma: "circulo", escala: 0.5, brillo: 0, borde: { color: "#1d4ed8", ancho: 2.4 } },
    porDefecto: { fondo: degradado("#ffffff", "#dbe7fb", 170), colorGlifo: "#1e3a8a" },
    familias: {
        comunicacion: { fondo: degradado("#ffffff", "#e0ecff", 170), colorGlifo: "#1d4ed8" },
        conocimiento: { fondo: degradado("#ffffff", "#dcf3f6", 170), colorGlifo: "#0e5a6b", borde: { color: "#0e7490", ancho: 2.4 } },
        sistema: { fondo: degradado("#ffffff", "#e3e6f3", 170), colorGlifo: "#312e81", borde: { color: "#3730a3", ancho: 2.4 } },
        mundo: { fondo: degradado("#ffffff", "#dcebfa", 170), colorGlifo: "#075985", borde: { color: "#0369a1", ancho: 2.4 } },
    },
});

const JARDIN_VIVO = serie({
    id: "serie-jardin-vivo",
    nombre: "Jardín vivo",
    descripcion: "Hojas con savia propia: brotes, flor, corteza y musgo. Para quien vive cerca de la tierra.",
    etiquetas: ["naturaleza", "organico", "verde"],
    comun: { forma: "hoja", escala: 0.5, brillo: 0.15, borde: { color: "#ecfccb55", ancho: 1.2 }, colorGlifo: "#fefce8" },
    porDefecto: { fondo: degradado("#4d9a3f", "#14532d", 150) },
    familias: {
        comunicacion: { fondo: degradado("#d9628b", "#7c2348", 150) },
        conocimiento: { fondo: degradado("#e3a72f", "#8a4a10", 150) },
        sistema: { fondo: degradado("#8c7356", "#433223", 150) },
        mundo: { fondo: degradado("#74b13c", "#1f5a2c", 150) },
    },
});

const TERRACOTA = serie({
    id: "serie-terracota",
    nombre: "Terracota",
    descripcion: "Barro cocido bajo un arco: ocres, teja y añil. Cálida, artesana y de comunidad.",
    etiquetas: ["calido", "artesano", "comunidad"],
    comun: { forma: "arco", escala: 0.48, brillo: 0, borde: { color: "#3b170b88", ancho: 1.6 }, colorGlifo: "#fff3e0" },
    porDefecto: { fondo: degradado("#cf6b41", "#93391b", 175) },
    familias: {
        comunicacion: { fondo: degradado("#e08a4c", "#a94a1c", 175) },
        conocimiento: { fondo: degradado("#3f6f8f", "#1f3f5a", 175) },
        sistema: { fondo: degradado("#8f5a45", "#4f2a1e", 175) },
        mundo: { fondo: degradado("#d9a441", "#935f14", 175) },
    },
});

const neon = (c: string) => ({ fondo: color("#07060f"), colorGlifo: c, borde: { color: c, ancho: 2.2 } });
const NEON_NOCTURNO = serie({
    id: "serie-neon-nocturno",
    nombre: "Neón nocturno",
    descripcion: "Negro profundo y tubos de luz encendidos. Eléctrica, para crear de noche.",
    etiquetas: ["oscuro", "neon", "creativo"],
    comun: { forma: "cuadrado-suave", escala: 0.52, brillo: 0.85 },
    porDefecto: neon("#c084fc"),
    familias: { comunicacion: neon("#ff4fd8"), conocimiento: neon("#29f3ff"), sistema: neon("#ffe14a"), mundo: neon("#5dff7a") },
});

const ARCADE = serie({
    id: "serie-arcade",
    nombre: "Arcade",
    descripcion: "Botones de máquina recreativa con esquinas de píxel y colores planos. Puro juego.",
    etiquetas: ["juego", "retro", "color"],
    comun: { forma: "pixel", escala: 0.5, brillo: 0, borde: { color: "#0b1020", ancho: 3 } },
    porDefecto: { fondo: color("#4361ee") },
    familias: {
        comunicacion: { fondo: color("#ef476f") },
        conocimiento: { fondo: color("#118ab2") },
        sistema: { fondo: color("#ffd166"), colorGlifo: "#1b1b2f" },
        mundo: { fondo: color("#06b67d"), colorGlifo: "#06231a" },
    },
});

const ACUARELA = serie({
    id: "serie-acuarela",
    nombre: "Acuarela",
    descripcion: "Manchas pastel con forma de nube y tinta suave. Tierna, ligera y soñadora.",
    etiquetas: ["claro", "pastel", "sonador"],
    comun: { forma: "nube", escala: 0.44, brillo: 0 },
    porDefecto: { fondo: degradado("#e7dcff", "#bfd4ff", 140), colorGlifo: "#3f3a78" },
    familias: {
        comunicacion: { fondo: degradado("#ffdbe8", "#f6b8d4", 140), colorGlifo: "#7d2550" },
        conocimiento: { fondo: degradado("#d6f0ff", "#a9d3f5", 140), colorGlifo: "#1f4a73" },
        sistema: { fondo: degradado("#fff0c9", "#ffd2a1", 140), colorGlifo: "#74420f" },
        mundo: { fondo: degradado("#d9f7df", "#a8e2c4", 140), colorGlifo: "#1d5a43" },
    },
});

const OBSIDIANA_ORO = serie({
    id: "serie-obsidiana-oro",
    nombre: "Obsidiana y oro",
    descripcion: "Piedra negra facetada con hilo de oro. Elegante y ceremonial.",
    etiquetas: ["oscuro", "elegante", "dorado"],
    comun: { forma: "octagono", escala: 0.48, brillo: 0.2, borde: { color: "#d4af37", ancho: 1.8 }, colorGlifo: "#f3d98b" },
    porDefecto: { fondo: degradado("#2a2a31", "#08080b", 145) },
    familias: {
        comunicacion: { fondo: degradado("#33242b", "#0b0709", 145), colorGlifo: "#f2cfa6" },
        conocimiento: { fondo: degradado("#20293a", "#07090f", 145), colorGlifo: "#f3e3b0" },
        sistema: { fondo: degradado("#302b20", "#0a0906", 145) },
        mundo: { fondo: degradado("#1f3029", "#060b09", 145), colorGlifo: "#e9dc9a" },
    },
});

const sinFondo: FondoIcono = { tipo: "ninguno" };
const SOLO_TRAZO = serie({
    id: "serie-solo-trazo",
    nombre: "Solo trazo",
    descripcion: "Nada detrás: solo el dibujo, grande y claro. Lo mínimo para enfocarse.",
    etiquetas: ["minimal", "enfoque"],
    comun: { forma: "circulo", escala: 0.62, brillo: 0 },
    porDefecto: { fondo: sinFondo, colorGlifo: "#e2e8f0" },
    familias: {
        comunicacion: { fondo: sinFondo, colorGlifo: "#f5d0e6" },
        conocimiento: { fondo: sinFondo, colorGlifo: "#cdeaf7" },
        sistema: { fondo: sinFondo, colorGlifo: "#f4e4bd" },
        mundo: { fondo: sinFondo, colorGlifo: "#cdf0da" },
    },
});

const COSMOS = serie({
    id: "serie-cosmos",
    nombre: "Cosmos",
    descripcion: "Nebulosas dentro de una estrella de ocho puntas. Para exploradores del cielo.",
    etiquetas: ["oscuro", "espacio", "explorador"],
    comun: { forma: "estrella", escala: 0.46, brillo: 0.6, borde: { color: "#e0e7ff88", ancho: 1.2 }, colorGlifo: "#f5f3ff" },
    porDefecto: { fondo: degradado("#5b3fd6", "#120b3a", 130) },
    familias: {
        comunicacion: { fondo: degradado("#d946a6", "#2a0b4a", 130) },
        conocimiento: { fondo: degradado("#2f7fe0", "#0a1446", 130) },
        sistema: { fondo: degradado("#e0743a", "#3a0d3f", 130) },
        mundo: { fondo: degradado("#17a899", "#0b1b4a", 130) },
    },
});

const AURORA_BOREAL = serie({
    id: "serie-aurora-boreal",
    nombre: "Aurora boreal",
    descripcion: "Cortinas de luz del verde al violeta en gotas de cristal. Fluida y luminosa.",
    etiquetas: ["color", "fluido", "luz"],
    comun: { forma: "gota", escala: 0.44, brillo: 0.45, borde: { color: "#d1fae588", ancho: 1.2 }, colorGlifo: "#f0fdfa" },
    porDefecto: { fondo: degradado("#22c58b", "#5b2bb5", 160) },
    familias: {
        comunicacion: { fondo: degradado("#e063c8", "#4527a0", 160) },
        conocimiento: { fondo: degradado("#22b8cf", "#4338ca", 160) },
        sistema: { fondo: degradado("#94c93d", "#0f6b78", 160) },
        mundo: { fondo: degradado("#2ed08a", "#1e4fa8", 160) },
    },
});

/* ─────────────────────────── Catálogo ─────────────────────────── */

export const PLANTILLAS_SERIE: readonly PlantillaIconos[] = Object.freeze([
    TRINITY_PLANTILLA,
    CRISTAL_PLANTILLA,
    FLOR_PLANTILLA,
    MONOCROMO_PLANTILLA,
    PAPEL_ARENA,
    PORCELANA,
    JARDIN_VIVO,
    TERRACOTA,
    NEON_NOCTURNO,
    ARCADE,
    ACUARELA,
    OBSIDIANA_ORO,
    SOLO_TRAZO,
    COSMOS,
    AURORA_BOREAL,
]);

export function plantillaDeSerie(id: string): PlantillaIconos | null {
    return PLANTILLAS_SERIE.find((p) => p.id === id) ?? null;
}

export function esPlantillaDeSerie(id: string | null | undefined): boolean {
    return !!id && PLANTILLAS_SERIE.some((p) => p.id === id);
}

export { FAMILIAS };
