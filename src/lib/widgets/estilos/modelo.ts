/**
 * Estilos de widget (EST1222B) — el MODELO. Puro, sin DOM ni React.
 *
 * Un estilo es un DATO con vocabulario cerrado, nunca código: qué fondo, qué borde, qué textura,
 * qué letra, qué tono. Lo mismo describe un estilo de fábrica, uno de la Librería o uno que propone
 * Astraura, y por eso todos pasan por `normalizarEstilo`, que no se fía de nada: lo que no conoce lo
 * descarta, los números los acota y los colores solo entran como `#rrggbb`. No hay sitio donde
 * meter CSS, HTML ni una dirección.
 */

export const TONOS = ["oscuro", "claro"] as const;
export const BORDES = ["ninguno", "filo", "liso", "doble", "discontinuo", "neon", "esquinas"] as const;
export const FORMAS_ESTILO = ["recta", "suave", "redonda", "capsula", "hoja", "pestana"] as const;
export const SOMBRAS = ["ninguna", "suave", "halo", "dura", "relieve"] as const;
export const TEXTURAS = [
  "ninguna", "puntos", "lineas", "cuadricula", "grano", "ondas", "estrellas",
  "hojas", "hexagonos", "flor", "manchas", "barrido", "tramado", "vetas",
] as const;
export const LETRAS = ["sistema", "titular", "maquina", "serif", "redondeada"] as const;
export const MOVIMIENTOS = ["ninguno", "respirar", "deriva", "destello"] as const;
export const FAMILIAS_ESTILO = ["claros", "naturaleza", "creativos", "sobrios", "cosmicos", "propios"] as const;
export const PIELES_RADAR = ["senales", "sonar", "constelacion", "topografico", "minimo", "flor"] as const;

export type Tono = (typeof TONOS)[number];
export type Borde = (typeof BORDES)[number];
export type FormaEstilo = (typeof FORMAS_ESTILO)[number];
export type Sombra = (typeof SOMBRAS)[number];
export type Textura = (typeof TEXTURAS)[number];
export type Letra = (typeof LETRAS)[number];
export type Movimiento = (typeof MOVIMIENTOS)[number];
export type FamiliaEstilo = (typeof FAMILIAS_ESTILO)[number];
export type PielRadar = (typeof PIELES_RADAR)[number];

/** Cómo se tiñe el contenido entero del widget (también sus gráficos). 1 / 0 / 0 = sin tocar. */
export interface TinteContenido {
  /** 0 = blanco y negro, 1 = como es, hasta 1,8. */
  saturacion: number;
  /** Giro de los colores, en grados (−180 a 180). */
  matiz: number;
  /** 0–1: calidez de fotografía antigua. */
  sepia: number;
}

export interface EstiloWidget {
  id: string;
  nombre: string;
  /** Una línea: para quién es y qué se siente. */
  caracter: string;
  familia: FamiliaEstilo;
  etiquetas: string[];
  tono: Tono;
  /** De uno a tres colores, de arriba a la izquierda hacia abajo a la derecha. */
  fondo: string[];
  /** 0 = sin fondo, 1 = opaco. */
  opacidad: number;
  /** Desenfoque de lo que hay detrás, en px (0–40). Solo en aparatos que pueden. */
  desenfoque: number;
  /** Luz del acento en la esquina, 0–1. */
  luz: number;
  /** Brillo de cristal arriba, 0–1. */
  brillo: number;
  /** Color propio del estilo; sin él manda el del widget. */
  acento?: string;
  acento2?: string;
  borde: Borde;
  /** 1–4 px. */
  grosor: number;
  forma: FormaEstilo;
  sombra: Sombra;
  textura: Textura;
  /** 0–1. */
  fuerzaTextura: number;
  letra: Letra;
  movimiento: Movimiento;
  tinte: TinteContenido;
  /** Diseño interior que propone para algunos tipos de widget (`CLOCK_DATE` → `palabras`). */
  disenos: Record<string, string>;
}

/** Punto de partida: el vidrio oscuro de StarSeed. Lo que un estilo no diga sale de aquí. */
export const ESTILO_BASE: Omit<EstiloWidget, "id" | "nombre"> = {
  caracter: "",
  familia: "propios",
  etiquetas: [],
  tono: "oscuro",
  fondo: ["#0c0e22"],
  opacidad: 0.6,
  desenfoque: 20,
  luz: 0.4,
  brillo: 0.3,
  borde: "filo",
  grosor: 1,
  forma: "redonda",
  sombra: "suave",
  textura: "ninguna",
  fuerzaTextura: 0.3,
  letra: "sistema",
  movimiento: "ninguno",
  tinte: { saturacion: 1, matiz: 0, sepia: 0 },
  disenos: {},
};

const HEX = /^#[0-9a-f]{6}$/i;
const ID = /^[a-z0-9][a-z0-9._:-]{0,79}$/i;
export const PREFIJO_PROPIO = "mio:";

export const esColor = (v: unknown): v is string => typeof v === "string" && HEX.test(v);

const texto = (v: unknown, max: number): string =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "";
const numero = (v: unknown, min: number, max: number, def: number): number =>
  typeof v === "number" && Number.isFinite(v) ? Math.min(max, Math.max(min, v)) : def;
const uno = <T extends string>(v: unknown, lista: readonly T[], def: T): T =>
  (lista as readonly unknown[]).includes(v) ? (v as T) : def;

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Contraste WCAG entre dos colores `#rrggbb` (1–21). */
export function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Tinta con la que se lee el contenido en cada tono. */
export const TINTA: Record<Tono, string> = { oscuro: "#f2f5ff", claro: "#0f1220" };
/** Mínimo de contraste entre la tinta y cada color del fondo. */
export const CONTRASTE_MINIMO = 4.5;

/** Mezcla dos `#rrggbb`; `t` = cuánto del segundo. */
export function mezclarHex(a: string, b: string, t: number): string {
  return `#${[1, 3, 5].map((i) => {
    const [x, y] = [parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16)];
    return Math.round(x + (y - x) * t).toString(16).padStart(2, "0");
  }).join("")}`;
}

/** Acerca un color de fondo al negro (o al blanco) hasta que la tinta se lea encima. */
export function fondoLegible(color: string, tono: Tono): string {
  const extremo = tono === "oscuro" ? "#000000" : "#ffffff";
  for (let t = 0; t <= 1; t += 0.05) {
    const c = t ? mezclarHex(color, extremo, t) : color.toLowerCase();
    if (contraste(TINTA[tono], c) >= CONTRASTE_MINIMO) return c;
  }
  return extremo;
}

/**
 * Convierte cualquier cosa (un archivo, la Librería, la respuesta de una IA) en un estilo válido y
 * legible, o `null` si no hay por dónde cogerlo (sin nombre ni color de fondo).
 */
export function normalizarEstilo(v: unknown, idForzado?: string): EstiloWidget | null {
  if (!v || typeof v !== "object" || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const nombre = texto(o.nombre, 40);
  const id = idForzado ?? (typeof o.id === "string" ? o.id : "");
  if (!nombre || !ID.test(id)) return null;
  const crudos = (Array.isArray(o.fondo) ? o.fondo : [o.fondo]).filter(esColor).slice(0, 3);
  if (crudos.length === 0) return null;
  const B = ESTILO_BASE;
  // Sin tono declarado, lo dice el propio fondo.
  const tono = uno(o.tono, TONOS, luminancia(crudos[0]) > 0.4 ? "claro" : "oscuro");
  const t = (o.tinte && typeof o.tinte === "object" ? o.tinte : {}) as Record<string, unknown>;
  const disenos = o.disenos && typeof o.disenos === "object" && !Array.isArray(o.disenos)
    ? Object.fromEntries(Object.entries(o.disenos).filter(([k, d]) => /^[A-Z][A-Z_]{1,40}$/.test(k) && typeof d === "string" && /^[a-z][a-z-]{1,30}$/.test(d)).slice(0, 40)) as Record<string, string>
    : {};
  return {
    id,
    nombre,
    caracter: texto(o.caracter, 140),
    familia: uno(o.familia, FAMILIAS_ESTILO, "propios"),
    etiquetas: (Array.isArray(o.etiquetas) ? o.etiquetas : []).map((e) => texto(e, 24)).filter(Boolean).slice(0, 8),
    tono,
    fondo: crudos.map((c) => fondoLegible(c, tono)),
    // Un tono claro casi transparente sobre un fondo oscuro no se leería: suelo de opacidad.
    opacidad: numero(o.opacidad, tono === "claro" ? 0.72 : 0, 1, tono === "claro" ? 0.9 : B.opacidad),
    desenfoque: Math.round(numero(o.desenfoque, 0, 40, B.desenfoque)),
    luz: numero(o.luz, 0, 1, B.luz),
    brillo: numero(o.brillo, 0, 1, B.brillo),
    ...(esColor(o.acento) ? { acento: o.acento.toLowerCase() } : {}),
    ...(esColor(o.acento2) ? { acento2: o.acento2.toLowerCase() } : {}),
    borde: uno(o.borde, BORDES, B.borde),
    grosor: Math.round(numero(o.grosor, 1, 4, B.grosor)),
    forma: uno(o.forma, FORMAS_ESTILO, B.forma),
    sombra: uno(o.sombra, SOMBRAS, B.sombra),
    textura: uno(o.textura, TEXTURAS, B.textura),
    fuerzaTextura: numero(o.fuerzaTextura, 0, 1, B.fuerzaTextura),
    letra: uno(o.letra, LETRAS, B.letra),
    movimiento: uno(o.movimiento, MOVIMIENTOS, B.movimiento),
    tinte: {
      saturacion: numero(t.saturacion, 0, 1.8, 1),
      matiz: Math.round(numero(t.matiz, -180, 180, 0)),
      sepia: numero(t.sepia, 0, 1, 0),
    },
    disenos,
  };
}
