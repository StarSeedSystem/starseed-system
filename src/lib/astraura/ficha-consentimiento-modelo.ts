/**
 * StarSeed OS — FICHA DE CONSENTIMIENTO PARA INSTALAR UN MODELO LOCAL (CNS1202).
 * ============================================================================
 * Módulo PURO (capacidad-1002): según el plan Bonsai 01-12, Astraura solo
 * instala un modelo local con el consentimiento de la persona. Antes de
 * pedirlo enseña el tamaño y la huella del modelo y comprueba que cabe en el
 * aparato (disco y RAM). Sin red, sin fs, sin credenciales, sin git: cada
 * función es entrada → salida, sin efectos secundarios.
 * ============================================================================
 */

/** Modelo local que se ofrece para instalar. */
export interface ModeloOfrecido {
  /** Identificador técnico del modelo. */
  id: string;
  /** Nombre visible para la persona. */
  nombre: string;
  /** Tamaño del archivo del modelo, en bytes. */
  bytes: number;
  /** Huella SHA-256: 64 caracteres hexadecimales en minúscula. */
  huellaSha256: string;
  /** Memoria RAM mínima para ejecutarlo, en bytes. */
  ramMinimaBytes: number;
  /** Nombre de la licencia, tal cual se enseña a la persona. */
  licencia: string;
}

/** Espacio disponible en el aparato donde se quiere instalar. */
export interface AparatoLocal {
  /** Espacio libre en disco, en bytes. */
  discoLibreBytes: number;
  /** Memoria RAM libre, en bytes. */
  ramLibreBytes: number;
}

/** Margen de seguridad sobre el disco: 1 GiB por defecto. */
export const MARGEN_DISCO_DEFECTO_BYTES = 1_073_741_824;

/** Ficha que se enseña a la persona antes de pedir su consentimiento. */
export interface FichaConsentimiento {
  /** Solo true si no hay ningún motivo en contra. */
  puedeInstalar: boolean;
  /** Razones en contra, en español y siempre en el mismo orden. */
  motivos: string[];
  /** Tamaño legible, con coma decimal (p. ej. «5,58 GB»). */
  tamanoVisible: string;
  /** Los 12 primeros caracteres de la huella, seguidos de «…». */
  huellaCorta: string;
  /** Frase clara para la persona, sin jerga. */
  texto: string;
}

const UNIDADES = ["B", "KB", "MB", "GB"] as const;

/**
 * Formatea un tamaño en bytes con coma decimal y unidades de base 1024.
 * En B sin decimales; en KB, MB y GB con dos. Ejemplos: 0 → «0 B»,
 * 5_990_000_000 → «5,58 GB». Si el valor es negativo o no finito, Error.
 */
export function formatearTamano(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    throw new Error(`Tamaño de bytes no válido: ${String(bytes)}`);
  }
  let valor = bytes;
  let unidad = 0;
  while (valor >= 1024 && unidad < UNIDADES.length - 1) {
    valor /= 1024;
    unidad += 1;
  }
  if (unidad === 0) return `${String(Math.round(valor))} B`;
  return `${valor.toFixed(2).replace(".", ",")} ${UNIDADES[unidad]}`;
}

/** Patrón de una huella SHA-256: 64 caracteres hexadecimales en minúscula. */
const PATRON_HUELLA = /^[0-9a-f]{64}$/;

/**
 * Solo es válida una huella de exactamente 64 caracteres hexadecimales en
 * minúscula: nada de mayúsculas, de longitudes distintas ni de caracteres
 * que no sean hexadecimales.
 */
export function huellaValida(h: string): boolean {
  return PATRON_HUELLA.test(h);
}

/** Une los motivos en una frase en español: «a y b», «a, b y c». */
function fraseMotivos(motivos: string[]): string {
  if (motivos.length <= 1) return motivos[0] ?? "";
  const iniciales = motivos.slice(0, -1).join(", ");
  return `${iniciales} y ${motivos[motivos.length - 1]}`;
}

/**
 * Compone la ficha de consentimiento: comprueba la huella, el disco libre
 * (con margen de seguridad, 1 GiB por defecto) y la RAM mínima, y escribe
 * una frase clara para la persona. Los motivos salen siempre en este orden:
 * huella, disco y memoria. Sin efectos secundarios.
 */
export function fichaConsentimiento(
  m: ModeloOfrecido,
  a: AparatoLocal,
  margenDiscoBytes: number = MARGEN_DISCO_DEFECTO_BYTES,
): FichaConsentimiento {
  const motivos: string[] = [];
  if (!huellaValida(m.huellaSha256)) motivos.push("huella no válida");
  if (m.bytes + margenDiscoBytes > a.discoLibreBytes) {
    motivos.push("no cabe en el disco");
  }
  if (m.ramMinimaBytes > a.ramLibreBytes) {
    motivos.push("memoria insuficiente para ejecutarlo");
  }
  const puedeInstalar = motivos.length === 0;
  const tamanoVisible = formatearTamano(m.bytes);
  const huellaCorta = `${m.huellaSha256.slice(0, 12)}…`;
  const detalle = `ocupa ${tamanoVisible} y su licencia es «${m.licencia}»`;
  const texto = puedeInstalar
    ? `${m.nombre} se puede instalar en este aparato: ${detalle}. Hay espacio y memoria de sobra.`
    : `${m.nombre} no se puede instalar todavía: ${detalle}, pero ${fraseMotivos(motivos)}.`;
  return { puedeInstalar, motivos, tamanoVisible, huellaCorta, texto };
}
