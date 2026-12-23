/**
 * Catálogo de estilos de widget de fábrica (EST1222B) — PURO.
 *
 * Los ids son un contrato: los guardan las cuentas (`AppearanceConfig.estilos.widgets`,
 * `widget.settings.estiloId`) y los presets de bienvenida. No se renombran. Sin id = el diseño de
 * siempre, que no aparece aquí porque no es un estilo: es no llevar ninguno.
 */
import { ESTILO_BASE, normalizarEstilo, type EstiloWidget, type FamiliaEstilo } from "./modelo";

type Receta = Partial<Omit<EstiloWidget, "id" | "nombre">> & Pick<EstiloWidget, "nombre" | "caracter" | "familia" | "fondo">;

const RECETAS: Record<string, Receta> = {
  // ── Claros y tranquilos ──
  lino: {
    nombre: "Lino", caracter: "Crema cálido y letra de libro, para leer sin prisa.", familia: "claros", etiquetas: ["calma", "cálido", "lectura"],
    tono: "claro", fondo: ["#f7f0e3", "#efe3cf"], opacidad: 0.95, luz: 0.12, brillo: 0.25, acento: "#a8642a", acento2: "#6f7f4f",
    borde: "liso", forma: "suave", sombra: "suave", textura: "tramado", fuerzaTextura: 0.28, letra: "serif", tinte: { saturacion: 0.85, matiz: 0, sepia: 0.18 },
    disenos: { CLOCK_DATE: "palabras", MY_EVENTS: "agenda", TASKS_QUICK: "cuaderno", INTERNET_RADAR: "minimo", MESH_RADAR: "minimo", RECENT_ACTIVITY: "cronica", QUICK_NOTES: "cuaderno", TODOS: "titular" },
  },
  nube: {
    nombre: "Nube", caracter: "Blanco azulado, redondo y ligero, casi sin peso.", familia: "claros", etiquetas: ["calma", "limpio", "aireado"],
    tono: "claro", fondo: ["#ffffff", "#e6effc"], opacidad: 0.86, desenfoque: 26, luz: 0.22, brillo: 0.6, acento: "#2f6fe0", acento2: "#0d9488",
    borde: "filo", forma: "capsula", sombra: "suave", letra: "redondeada",
    disenos: { CLOCK_DATE: "gigante", WEATHER_BASIC: "cifra", QUICK_ACCESS: "fichas", RECENT_ACTIVITY: "burbujas", NOTIFICATIONS: "burbujas", TODOS: "medallon" },
  },
  menta: {
    nombre: "Menta", caracter: "Verde suave y fresco, para empezar el día despacio.", familia: "claros", etiquetas: ["calma", "fresco", "bienestar"],
    tono: "claro", fondo: ["#eefbf4", "#d3f2e3"], opacidad: 0.92, luz: 0.2, brillo: 0.4, acento: "#0f8a5f", acento2: "#2b7fb8",
    borde: "liso", forma: "hoja", sombra: "suave", textura: "ondas", fuerzaTextura: 0.22, letra: "redondeada",
    disenos: { CLOCK_DATE: "orbitas", TASKS_QUICK: "fichas", SYSTEM_STATUS: "barras", QUICK_NOTES: "adhesivas", TODOS: "medallon" },
  },
  sakura: {
    nombre: "Sakura", caracter: "Rosa pálido y delicado, con aire de primavera.", familia: "claros", etiquetas: ["romántico", "suave", "primavera"],
    tono: "claro", fondo: ["#fff3f6", "#fbdbe5"], opacidad: 0.92, luz: 0.25, brillo: 0.4, acento: "#c23a6b", acento2: "#8a5bd0",
    borde: "liso", forma: "hoja", sombra: "suave", textura: "manchas", fuerzaTextura: 0.3, letra: "serif",
    disenos: { CLOCK_DATE: "agujas", MY_EVENTS: "billete", QUICK_NOTES: "adhesivas", NOTIFICATIONS: "burbujas", TODOS: "medallon" },
  },
  acuarela: {
    nombre: "Acuarela", caracter: "Manchas de color sobre papel, para quien pinta su día.", familia: "claros", etiquetas: ["arte", "color", "alegre"],
    tono: "claro", fondo: ["#fdfbf5", "#e8f3f7", "#fbe9e4"], opacidad: 0.94, luz: 0.3, brillo: 0.1, acento: "#d2552e", acento2: "#2a86a8",
    borde: "ninguno", forma: "redonda", sombra: "suave", textura: "manchas", fuerzaTextura: 0.75, letra: "titular", tinte: { saturacion: 1.25, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "orbitas", WEATHER_BASIC: "paisaje", QUICK_ACCESS: "fichas", RECENT_ACTIVITY: "mosaico", QUICK_NOTES: "adhesivas", TODOS: "pestana" },
  },
  relieve: {
    nombre: "Relieve", caracter: "Superficie suave que se hunde y sobresale.", familia: "claros", etiquetas: ["táctil", "suave", "minimalista"],
    tono: "claro", fondo: ["#e6eaf1"], opacidad: 1, desenfoque: 0, luz: 0.05, brillo: 0.1, acento: "#5b62d6", acento2: "#0c8f8f",
    borde: "ninguno", forma: "redonda", sombra: "relieve", letra: "sistema",
    disenos: { CLOCK_DATE: "agujas", QUICK_ACCESS: "teclas", SYSTEM_STATUS: "tablero", TODOS: "discreto" },
  },
  papel: {
    nombre: "Papel y tinta", caracter: "Blanco y negro de imprenta: solo la información.", familia: "claros", etiquetas: ["lectura", "monocromo", "clásico"],
    tono: "claro", fondo: ["#fbfaf6"], opacidad: 1, desenfoque: 0, luz: 0, brillo: 0, acento: "#1f2430", acento2: "#5a5f6b",
    borde: "doble", grosor: 3, forma: "recta", sombra: "ninguna", textura: "lineas", fuerzaTextura: 0.25, letra: "serif", tinte: { saturacion: 0, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "palabras", MY_EVENTS: "agenda", TASKS_QUICK: "cuaderno", WEATHER_BASIC: "cifra", INTERNET_RADAR: "minimo", MESH_RADAR: "minimo", RECENT_ACTIVITY: "cronica", QUICK_NOTES: "cuaderno", NOTIFICATIONS: "buzon", TODOS: "titular" },
  },
  hielo: {
    nombre: "Hielo", caracter: "Vidrio claro y frío que deja pasar el fondo.", familia: "claros", etiquetas: ["cristal", "limpio", "transparente"],
    tono: "claro", fondo: ["#eef8ff", "#d8ecf8"], opacidad: 0.74, desenfoque: 34, luz: 0.3, brillo: 0.9, acento: "#0b7fab", acento2: "#5560d8",
    borde: "filo", grosor: 2, forma: "redonda", sombra: "halo", textura: "barrido", fuerzaTextura: 0.35, letra: "sistema", movimiento: "destello",
    disenos: { CLOCK_DATE: "gigante", WEATHER_BASIC: "cifra", SYSTEM_STATUS: "barras", NOTIFICATIONS: "una", TODOS: "discreto" },
  },
  // ── Naturaleza ──
  bosque: {
    nombre: "Bosque", caracter: "Verde profundo con hojas, para sentirte en comunidad.", familia: "naturaleza", etiquetas: ["comunidad", "tierra", "vida"],
    fondo: ["#0f2a1c", "#08170f"], opacidad: 0.84, luz: 0.5, brillo: 0.15, acento: "#7ed957", acento2: "#e2b860",
    borde: "liso", forma: "hoja", sombra: "suave", textura: "hojas", fuerzaTextura: 0.5, letra: "titular", movimiento: "deriva", tinte: { saturacion: 1.05, matiz: -12, sepia: 0.12 },
    disenos: { CLOCK_DATE: "orbitas", TASKS_QUICK: "fichas", INTERNET_RADAR: "topografico", MESH_RADAR: "topografico", RECENT_ACTIVITY: "burbujas", TODOS: "pestana" },
  },
  terracota: {
    nombre: "Terracota", caracter: "Barro cocido y luz de tarde, hecho a mano.", familia: "naturaleza", etiquetas: ["artesano", "cálido", "tierra"],
    fondo: ["#5a2a1a", "#331509"], opacidad: 0.9, luz: 0.45, brillo: 0.1, acento: "#f0a067", acento2: "#e8d3a2",
    borde: "discontinuo", grosor: 2, forma: "suave", sombra: "suave", textura: "grano", fuerzaTextura: 0.5, letra: "serif", tinte: { saturacion: 0.9, matiz: 0, sepia: 0.45 },
    disenos: { CLOCK_DATE: "agujas", MY_EVENTS: "billete", INTERNET_RADAR: "topografico", MESH_RADAR: "topografico", RECENT_ACTIVITY: "cronica", QUICK_NOTES: "cuaderno", TODOS: "banda" },
  },
  oceano: {
    nombre: "Océano", caracter: "Azul hondo con ondas lentas que calman.", familia: "naturaleza", etiquetas: ["agua", "calma", "profundo"],
    fondo: ["#06304a", "#031524"], opacidad: 0.82, luz: 0.55, brillo: 0.3, acento: "#37c8e8", acento2: "#5eead4",
    borde: "filo", forma: "capsula", sombra: "halo", textura: "ondas", fuerzaTextura: 0.5, letra: "redondeada", movimiento: "deriva",
    disenos: { CLOCK_DATE: "orbitas", WEATHER_BASIC: "paisaje", INTERNET_RADAR: "sonar", MESH_RADAR: "sonar", RECENT_ACTIVITY: "burbujas", NOTIFICATIONS: "burbujas", TODOS: "medallon" },
  },
  atardecer: {
    nombre: "Atardecer", caracter: "Del naranja al violeta, cálido y optimista.", familia: "naturaleza", etiquetas: ["cálido", "optimista", "color"],
    fondo: ["#8a3217", "#6b1d4a", "#2b1550"], opacidad: 0.86, luz: 0.5, brillo: 0.3, acento: "#ffb057", acento2: "#ff7aa8",
    borde: "filo", forma: "redonda", sombra: "halo", textura: "manchas", fuerzaTextura: 0.3, letra: "titular", movimiento: "respirar",
    disenos: { CLOCK_DATE: "gigante", WEATHER_BASIC: "paisaje", RECENT_ACTIVITY: "mosaico", TODOS: "pie" },
  },
  brasa: {
    nombre: "Brasa", caracter: "Carbón y rojo encendido, pura energía.", familia: "naturaleza", etiquetas: ["energía", "intenso", "fuego"],
    fondo: ["#2a0b08", "#0d0404"], opacidad: 0.9, luz: 0.9, brillo: 0.05, acento: "#ff5a2b", acento2: "#ffb020",
    borde: "neon", forma: "suave", sombra: "halo", textura: "vetas", fuerzaTextura: 0.5, letra: "titular", movimiento: "respirar", tinte: { saturacion: 1.15, matiz: 0, sepia: 0.3 },
    disenos: { CLOCK_DATE: "gigante", TASKS_QUICK: "enfoque", INTERNET_RADAR: "sonar", MESH_RADAR: "sonar", NOTIFICATIONS: "una", TODOS: "titular" },
  },
  // ── Creativos ──
  neon: {
    nombre: "Neón", caracter: "Negro con luces magenta y cian, ciudad de noche.", familia: "creativos", etiquetas: ["noche", "intenso", "ciberdelia"],
    fondo: ["#07060f"], opacidad: 0.9, desenfoque: 10, luz: 0.55, brillo: 0, acento: "#ff2bd6", acento2: "#19e3ff",
    borde: "neon", grosor: 2, forma: "suave", sombra: "halo", textura: "barrido", fuerzaTextura: 0.3, letra: "titular", movimiento: "respirar", tinte: { saturacion: 1.5, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "gigante", QUICK_ACCESS: "teclas", INTERNET_RADAR: "sonar", MESH_RADAR: "sonar", SYSTEM_STATUS: "tablero", RECENT_ACTIVITY: "registro", TODOS: "consola" },
  },
  synthwave: {
    nombre: "Synthwave", caracter: "Retrofuturo de los ochenta con su cuadrícula.", familia: "creativos", etiquetas: ["retro", "música", "color"],
    fondo: ["#2a0a4a", "#4a0f4e", "#0b0a2a"], opacidad: 0.88, luz: 0.7, brillo: 0.15, acento: "#ff71ce", acento2: "#ffce3a",
    borde: "liso", grosor: 2, forma: "recta", sombra: "halo", textura: "cuadricula", fuerzaTextura: 0.55, letra: "titular", tinte: { saturacion: 1.35, matiz: 25, sepia: 0 },
    disenos: { CLOCK_DATE: "gigante", WEATHER_BASIC: "paisaje", INTERNET_RADAR: "sonar", MESH_RADAR: "sonar", SYSTEM_STATUS: "tablero", RECENT_ACTIVITY: "mosaico", TODOS: "titular" },
  },
  comic: {
    nombre: "Cómic", caracter: "Colores planos, trazo grueso y sombra marcada.", familia: "creativos", etiquetas: ["divertido", "joven", "color"],
    tono: "claro", fondo: ["#ffe35c"], opacidad: 1, desenfoque: 0, luz: 0, brillo: 0, acento: "#e0245e", acento2: "#0b6bcb",
    borde: "liso", grosor: 3, forma: "suave", sombra: "dura", textura: "puntos", fuerzaTextura: 0.3, letra: "titular", tinte: { saturacion: 1.5, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "gigante", QUICK_ACCESS: "teclas", TASKS_QUICK: "fichas", MY_EVENTS: "billete", RECENT_ACTIVITY: "burbujas", NOTIFICATIONS: "burbujas", QUICK_NOTES: "adhesivas", SYSTEM_STATUS: "tablero", TODOS: "banda" },
  },
  pixel: {
    nombre: "Píxel", caracter: "Consola de los noventa: esquinas rectas y letra fija.", familia: "creativos", etiquetas: ["juego", "retro", "divertido"],
    fondo: ["#1c1b3a"], opacidad: 1, desenfoque: 0, luz: 0, brillo: 0, acento: "#5ce65c", acento2: "#ffd23f",
    borde: "liso", grosor: 4, forma: "recta", sombra: "dura", textura: "barrido", fuerzaTextura: 0.4, letra: "maquina", tinte: { saturacion: 1.4, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "bloques", QUICK_ACCESS: "teclas", TASKS_QUICK: "enfoque", INTERNET_RADAR: "sonar", MESH_RADAR: "sonar", RECENT_ACTIVITY: "registro", SYSTEM_STATUS: "barras", NOTIFICATIONS: "una", TODOS: "consola" },
  },
  vitral: {
    nombre: "Vitral", caracter: "Los cuatro colores Trinity como luz de vidriera.", familia: "creativos", etiquetas: ["trinity", "color", "luz"],
    fondo: ["#04264f", "#0b3a24", "#47101f"], opacidad: 0.78, desenfoque: 24, luz: 0.6, brillo: 0.5, acento: "#ffbf00", acento2: "#39ff14",
    borde: "liso", grosor: 2, forma: "pestana", sombra: "halo", textura: "hexagonos", fuerzaTextura: 0.4, letra: "titular", tinte: { saturacion: 1.3, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "orbitas", INTERNET_RADAR: "flor", MESH_RADAR: "flor", RECENT_ACTIVITY: "mosaico", TODOS: "lomo" },
  },
  // ── Sobrios ──
  grafito: {
    nombre: "Grafito", caracter: "Gris sereno y sin color: solo lo que importa.", familia: "sobrios", etiquetas: ["enfoque", "trabajo", "monocromo"],
    fondo: ["#1b1d22"], opacidad: 0.94, desenfoque: 12, luz: 0.05, brillo: 0.05, acento: "#c3c8d2", acento2: "#8c93a1",
    borde: "liso", forma: "suave", sombra: "ninguna", letra: "sistema", tinte: { saturacion: 0.12, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "gigante", TASKS_QUICK: "enfoque", MY_EVENTS: "agenda", WEATHER_BASIC: "cifra", INTERNET_RADAR: "minimo", MESH_RADAR: "minimo", SYSTEM_STATUS: "barras", NOTIFICATIONS: "buzon", TODOS: "discreto" },
  },
  plano: {
    nombre: "Plano técnico", caracter: "Papel azul de taller, cotas y cuadrícula.", familia: "sobrios", etiquetas: ["ingeniería", "precisión", "taller"],
    fondo: ["#0b3a6b"], opacidad: 0.94, desenfoque: 0, luz: 0, brillo: 0, acento: "#cfe6ff", acento2: "#8cc4ff",
    borde: "esquinas", grosor: 2, forma: "recta", sombra: "ninguna", textura: "cuadricula", fuerzaTextura: 0.4, letra: "maquina", tinte: { saturacion: 0.25, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "agujas", WEATHER_BASIC: "cifra", INTERNET_RADAR: "topografico", MESH_RADAR: "topografico", RECENT_ACTIVITY: "registro", SYSTEM_STATUS: "tablero", TODOS: "lomo" },
  },
  terminal: {
    nombre: "Terminal", caracter: "Fósforo verde sobre negro, para quien programa.", familia: "sobrios", etiquetas: ["código", "retro", "monocromo"],
    fondo: ["#020a04"], opacidad: 0.95, desenfoque: 0, luz: 0.2, brillo: 0, acento: "#37ff7a", acento2: "#1fa850",
    borde: "liso", forma: "recta", sombra: "halo", textura: "barrido", fuerzaTextura: 0.5, letra: "maquina", tinte: { saturacion: 1.8, matiz: 85, sepia: 1 },
    disenos: { CLOCK_DATE: "bloques", TASKS_QUICK: "enfoque", MY_EVENTS: "agenda", INTERNET_RADAR: "sonar", MESH_RADAR: "sonar", RECENT_ACTIVITY: "registro", SYSTEM_STATUS: "barras", NOTIFICATIONS: "buzon", QUICK_NOTES: "cuaderno", TODOS: "consola" },
  },
  contraste: {
    nombre: "Contraste", caracter: "Negro puro y blanco: máxima legibilidad.", familia: "sobrios", etiquetas: ["accesible", "legible", "claro de leer"],
    fondo: ["#000000"], opacidad: 1, desenfoque: 0, luz: 0, brillo: 0, acento: "#ffe500", acento2: "#ffffff",
    borde: "liso", grosor: 3, forma: "suave", sombra: "ninguna", letra: "sistema", tinte: { saturacion: 1.4, matiz: 0, sepia: 0 },
    disenos: { CLOCK_DATE: "gigante", WEATHER_BASIC: "cifra", QUICK_ACCESS: "teclas", INTERNET_RADAR: "minimo", MESH_RADAR: "minimo", NOTIFICATIONS: "una", SYSTEM_STATUS: "tablero", TODOS: "banda" },
  },
  aire: {
    nombre: "Aire", caracter: "Sin caja: el contenido flota sobre tu fondo.", familia: "sobrios", etiquetas: ["sin caja", "minimalista", "ligero"],
    fondo: ["#000000"], opacidad: 0, desenfoque: 0, luz: 0, brillo: 0,
    borde: "ninguno", forma: "suave", sombra: "ninguna", letra: "sistema",
    disenos: { TODOS: "pie" },
  },
  oro: {
    nombre: "Oro y noche", caracter: "Negro y dorado, elegante y ceremonial.", familia: "sobrios", etiquetas: ["elegante", "lujo", "ceremonia"],
    fondo: ["#14110a", "#050403"], opacidad: 0.92, luz: 0.35, brillo: 0.15, acento: "#e3bd62", acento2: "#fff0c2",
    borde: "doble", grosor: 3, forma: "suave", sombra: "halo", letra: "serif", tinte: { saturacion: 0.8, matiz: 0, sepia: 0.75 },
    disenos: { CLOCK_DATE: "agujas", MY_EVENTS: "billete", INTERNET_RADAR: "flor", MESH_RADAR: "flor", RECENT_ACTIVITY: "cronica", NOTIFICATIONS: "una", TODOS: "medallon" },
  },
  // ── Cósmicos ──
  cosmos: {
    nombre: "Cosmos", caracter: "Noche profunda con estrellas, para explorar.", familia: "cosmicos", etiquetas: ["explorar", "espacio", "misterio"],
    fondo: ["#0a1030", "#03040f"], opacidad: 0.84, luz: 0.4, brillo: 0.1, acento: "#8fb4ff", acento2: "#c79bff",
    borde: "filo", forma: "redonda", sombra: "halo", textura: "estrellas", fuerzaTextura: 0.7, letra: "titular", movimiento: "deriva",
    disenos: { CLOCK_DATE: "orbitas", INTERNET_RADAR: "constelacion", MESH_RADAR: "constelacion", RECENT_ACTIVITY: "mosaico", TODOS: "pie" },
  },
  nebulosa: {
    nombre: "Nebulosa", caracter: "Violeta y rosa con polvo de estrellas.", familia: "cosmicos", etiquetas: ["sueño", "místico", "color"],
    fondo: ["#3a1366", "#5b1650", "#0f0a33"], opacidad: 0.8, desenfoque: 26, luz: 0.7, brillo: 0.3, acento: "#ff9be8", acento2: "#8c9bff",
    borde: "filo", forma: "capsula", sombra: "halo", textura: "estrellas", fuerzaTextura: 0.5, letra: "redondeada", movimiento: "respirar",
    disenos: { CLOCK_DATE: "orbitas", WEATHER_BASIC: "paisaje", INTERNET_RADAR: "constelacion", MESH_RADAR: "constelacion", NOTIFICATIONS: "burbujas", TODOS: "pie" },
  },
  boreal: {
    nombre: "Boreal", caracter: "Aurora verde y violeta en movimiento lento.", familia: "cosmicos", etiquetas: ["aurora", "calma", "norte"],
    fondo: ["#063a38", "#132a5a", "#2b1558"], opacidad: 0.78, desenfoque: 28, luz: 0.75, brillo: 0.35, acento: "#5dffb5", acento2: "#b48cff",
    borde: "filo", forma: "redonda", sombra: "halo", textura: "manchas", fuerzaTextura: 0.55, letra: "titular", movimiento: "deriva",
    disenos: { WEATHER_BASIC: "paisaje", INTERNET_RADAR: "constelacion", MESH_RADAR: "constelacion", SYSTEM_STATUS: "barras", TODOS: "discreto" },
  },
  geometria: {
    nombre: "Geometría sagrada", caracter: "Flor de la vida en oro sobre violeta.", familia: "cosmicos", etiquetas: ["sagrado", "símbolo", "meditación"],
    fondo: ["#23124d", "#0e0726"], opacidad: 0.88, luz: 0.45, brillo: 0.15, acento: "#f2cf7a", acento2: "#b79bff",
    borde: "doble", grosor: 3, forma: "redonda", sombra: "halo", textura: "flor", fuerzaTextura: 0.5, letra: "serif", movimiento: "respirar",
    disenos: { CLOCK_DATE: "orbitas", INTERNET_RADAR: "flor", MESH_RADAR: "flor", SYSTEM_STATUS: "tablero", TODOS: "lomo" },
  },
};

export const CATALOGO_ESTILOS: readonly EstiloWidget[] = Object.entries(RECETAS).map(([id, r]) => normalizarEstilo({ ...ESTILO_BASE, ...r, id })!);

const POR_ID = new Map(CATALOGO_ESTILOS.map((e) => [e.id, e]));
export const estiloDeFabrica = (id: string | null | undefined): EstiloWidget | null => (id ? POR_ID.get(id) ?? null : null);

export const NOMBRE_FAMILIA: Record<FamiliaEstilo, string> = {
  claros: "Claros y tranquilos", naturaleza: "Naturaleza", creativos: "Creativos", sobrios: "Sobrios", cosmicos: "Cósmicos", propios: "Tuyos",
};

/** Diseños interiores que cada tipo sabe pintar, además del de siempre. */
export interface DisenoInterior { id: string; nombre: string; descripcion: string }

const RADAR: readonly DisenoInterior[] = [
  { id: "senales", nombre: "Señales", descripcion: "El mismo radar de la página Señales" },
  { id: "sonar", nombre: "Sonar", descripcion: "Pantalla de barrido con anillos luminosos" },
  { id: "constelacion", nombre: "Constelación", descripcion: "Tus aparatos como estrellas unidas" },
  { id: "topografico", nombre: "Topográfico", descripcion: "Curvas de nivel, como un mapa de montaña" },
  { id: "minimo", nombre: "Mínimo", descripcion: "Solo anillos finos y nombres" },
  { id: "flor", nombre: "Flor de la vida", descripcion: "Geometría sagrada como retícula" },
];

/**
 * Composiciones que valen para cualquier widget con la cabecera común: cambian dónde va el título,
 * cómo se presenta y cómo se separan las filas. El contenido y las acciones son los del widget.
 */
export const COMPOSICIONES: readonly DisenoInterior[] = [
  { id: "titular", nombre: "Titular", descripcion: "Título grande de revista con su línea debajo" },
  { id: "lomo", nombre: "Lomo", descripcion: "El título en vertical, como el lomo de un libro" },
  { id: "pestana", nombre: "Pestaña", descripcion: "Carpeta con su pestaña y filas en tarjetas" },
  { id: "medallon", nombre: "Medallón", descripcion: "Icono y título centrados arriba" },
  { id: "banda", nombre: "Banda", descripcion: "Cabecera de color lleno" },
  { id: "pie", nombre: "Al pie", descripcion: "El contenido primero y el título debajo, como una foto" },
  { id: "consola", nombre: "Consola", descripcion: "Título de terminal y filas con línea de puntos" },
  { id: "discreto", nombre: "Discreto", descripcion: "Un punto y un título pequeño: manda el contenido" },
];

/** Clave de `EstiloWidget.disenos` con la composición que el estilo propone para el resto de widgets. */
export const CLAVE_COMPOSICION = "TODOS";

export const DISENOS_POR_TIPO: Readonly<Record<string, readonly DisenoInterior[]>> = {
  CLOCK_DATE: [
    { id: "gigante", nombre: "Gigante", descripcion: "La hora ocupa todo el widget" },
    { id: "agujas", nombre: "Agujas", descripcion: "Esfera clásica de doce horas" },
    { id: "palabras", nombre: "En palabras", descripcion: "«Son las tres y cuarto»" },
    { id: "bloques", nombre: "Bloques", descripcion: "Cifras de marcador en puntos" },
    { id: "orbitas", nombre: "Órbitas", descripcion: "Horas, minutos y segundos en anillos" },
  ],
  WEATHER_BASIC: [
    { id: "cifra", nombre: "Cifra", descripcion: "La temperatura en grande y lo esencial" },
    { id: "paisaje", nombre: "Paisaje", descripcion: "Un horizonte que cambia con el cielo real" },
  ],
  MY_EVENTS: [
    { id: "agenda", nombre: "Agenda", descripcion: "Lista por días, como una libreta" },
    { id: "billete", nombre: "Billete", descripcion: "El próximo evento como una entrada" },
  ],
  TASKS_QUICK: [
    { id: "cuaderno", nombre: "Cuaderno", descripcion: "Renglones y margen, como en papel" },
    { id: "fichas", nombre: "Fichas", descripcion: "Cada tarea es una tarjeta" },
    { id: "enfoque", nombre: "Enfoque", descripcion: "Una sola tarea a la vez" },
  ],
  QUICK_ACCESS: [
    { id: "fichas", nombre: "Fichas", descripcion: "Tarjetas con icono y nombre" },
    { id: "teclas", nombre: "Teclas", descripcion: "Un teclado de botones grandes" },
  ],
  RECENT_ACTIVITY: [
    { id: "cronica", nombre: "Crónica", descripcion: "Lo ocurrido contado como un periódico" },
    { id: "burbujas", nombre: "Burbujas", descripcion: "Cada novedad como un mensaje" },
    { id: "mosaico", nombre: "Mosaico", descripcion: "Tarjetas de color por tipo de novedad" },
    { id: "registro", nombre: "Registro", descripcion: "Hora, quién y qué, en columnas" },
  ],
  NOTIFICATIONS: [
    { id: "una", nombre: "Una a una", descripcion: "El aviso más importante en grande" },
    { id: "burbujas", nombre: "Burbujas", descripcion: "Los avisos como mensajes" },
    { id: "buzon", nombre: "Buzón", descripcion: "Casilleros por fuente con su número" },
  ],
  SYSTEM_STATUS: [
    { id: "tablero", nombre: "Tablero", descripcion: "Un testigo por señal, como en una cabina" },
    { id: "barras", nombre: "Barras", descripcion: "Cada señal con su nivel en barra" },
  ],
  QUICK_NOTES: [
    { id: "adhesivas", nombre: "Adhesivas", descripcion: "Notas de colores pegadas en un tablero" },
    { id: "cuaderno", nombre: "Cuaderno", descripcion: "Renglones y margen, como en papel" },
  ],
  INTERNET_RADAR: RADAR,
  MESH_RADAR: RADAR,
};

/** Widgets sin la cabecera común: ahí las composiciones no pintarían nada y no se ofrecen. */
const SIN_CABECERA: ReadonlySet<string> = new Set(["CLOCK_DATE", "WEATHER_BASIC", "MY_EVENTS", "TASKS_QUICK", "QUICK_ACCESS", "NOTIFICATIONS", "SYSTEM_STATUS", "AURORA_LAST"]);

/** Tipos que nunca llevan título: la composición se ofrece y el marco pone la cabecera, pero ningún
 *  estilo se la impone (le quitaría sitio al teclado o a las apps sin haberlo pedido). */
const CABECERA_PRESTADA: ReadonlySet<string> = new Set(["CALCULATOR", "APP_LAUNCHER", "RESPUESTA_VIVA", "PROTOMOLECULA"]);

export const conCabeceraPrestada = (tipo: string): boolean => CABECERA_PRESTADA.has(tipo);

const admiteComposicion = (tipo: string) => /^[A-Z][A-Z_]+$/.test(tipo) && !SIN_CABECERA.has(tipo);

/** Todo lo que se puede elegir en «Diseño interior» para un tipo: lo suyo y, si cabe, las composiciones. */
export function disenosDe(tipo: string): readonly DisenoInterior[] {
  const suyos = DISENOS_POR_TIPO[tipo] ?? [];
  return admiteComposicion(tipo) ? [...suyos, ...COMPOSICIONES] : suyos;
}

export const esComposicion = (id: string | null | undefined): boolean => COMPOSICIONES.some((c) => c.id === id);

/** Clave dentro de `widget.settings` para el diseño interior elegido en ESE widget. */
export const CLAVE_DISENO_WIDGET = "disenoInterior";

/** El diseño interior que toca: el elegido en el widget › el que propone su estilo › el de siempre (null). */
export function disenoInterior(tipo: string, ajustes: Record<string, unknown> | null | undefined, estilo: EstiloWidget | null): string | null {
  const propio = ajustes?.[CLAVE_DISENO_WIDGET];
  if (propio === "siempre") return null;
  const lista = disenosDe(tipo);
  const conoce = (id: unknown) => lista.some((d) => d.id === id);
  if (conoce(propio)) return propio as string;
  const sugerido = estilo?.disenos[tipo];
  if (conoce(sugerido)) return sugerido!;
  if (conCabeceraPrestada(tipo)) return null;
  const general = estilo?.disenos[CLAVE_COMPOSICION];
  return conoce(general) ? general! : null;
}

/**
 * Selección para un tipo de widget: primero los estilos que traen un diseño pensado para él, luego
 * el resto en el orden del catálogo. Así cada widget abre con SU serie.
 */
export function estilosParaTipo(tipo: string, extra: readonly EstiloWidget[] = []): EstiloWidget[] {
  const todos = [...extra, ...CATALOGO_ESTILOS];
  const suyo = (e: EstiloWidget) => (e.disenos[tipo] ? 0 : 1);
  return todos.map((e, i) => ({ e, i })).sort((a, b) => suyo(a.e) - suyo(b.e) || a.i - b.i).map((x) => x.e);
}
