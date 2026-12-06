// Ficha de consentimiento para instalar un modelo local (plan Bonsai 01-12).
// Astraura solo instala un modelo en el aparato con el consentimiento de la
// persona: antes de pedirlo enseña el tamaño, la huella y la licencia, y
// comprueba que el modelo cabe en el disco y en la memoria. Módulo puro:
// sin red, sin disco, sin credenciales, sin git, sin efectos secundarios.

export type ModeloOfrecido = {
  id: string;
  nombre: string;
  bytes: number;
  huellaSha256: string;
  ramMinimaBytes: number;
  licencia: string;
};

export type AparatoLocal = {
  discoLibreBytes: number;
  ramLibreBytes: number;
};

export interface FichaConsentimiento {
  puedeInstalar: boolean;
  motivos: string[];
  tamanoVisible: string;
  huellaCorta: string;
  texto: string;
}

const UNIDADES = ["B", "KB", "MB", "GB"] as const;
export const MARGEN_DISCO_DEFECTO = 1_073_741_824;

/** Tamaño legible en español: coma decimal, base 1024 (B, KB, MB, GB). */
export function formatearTamano(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) {
    throw new Error("El tamaño debe ser un número finito y no negativo.");
  }
  if (bytes < 1024) return `${bytes} B`;
  let valor = bytes;
  let indice = 0;
  while (valor >= 1024 && indice < UNIDADES.length - 1) {
    valor /= 1024;
    indice += 1;
  }
  return `${valor.toFixed(2).replace(".", ",")} ${UNIDADES[indice]}`;
}

/** Huella SHA-256 válida: exactamente 64 caracteres hexadecimales en minúscula. */
export function huellaValida(h: string): boolean {
  return /^[0-9a-f]{64}$/.test(h);
}

// Motivos fijos, siempre en este orden (los prueba el test).
const MOTIVO_HUELLA = "huella no válida";
const MOTIVO_DISCO = "no cabe en el disco";
const MOTIVO_RAM = "memoria insuficiente para ejecutarlo";

/** Une los motivos en una frase natural: «a y b» · «a, b y c». */
function unirMotivos(motivos: string[]): string {
  if (motivos.length <= 1) return motivos.join("");
  return `${motivos.slice(0, -1).join(", ")} y ${motivos[motivos.length - 1]}`;
}

/** Ficha para pedir el consentimiento: enseña, comprueba y explica en claro. */
export function fichaConsentimiento(
  m: ModeloOfrecido,
  a: AparatoLocal,
  margenDiscoBytes: number = MARGEN_DISCO_DEFECTO,
): FichaConsentimiento {
  const motivos: string[] = [];
  if (!huellaValida(m.huellaSha256)) motivos.push(MOTIVO_HUELLA);
  if (m.bytes + margenDiscoBytes > a.discoLibreBytes) motivos.push(MOTIVO_DISCO);
  if (m.ramMinimaBytes > a.ramLibreBytes) motivos.push(MOTIVO_RAM);
  const puedeInstalar = motivos.length === 0;
  const tamanoVisible = formatearTamano(m.bytes);
  const base = `${m.nombre} ocupa ${tamanoVisible} y su licencia es ${m.licencia}.`;
  const texto = puedeInstalar
    ? `${base} Cabe en este aparato y hay memoria suficiente para ejecutarlo. ¿Nos das tu consentimiento para instalarlo?`
    : `${base} Todavía no se puede instalar en este aparato: ${unirMotivos(motivos)}.`;
  return {
    puedeInstalar,
    motivos,
    tamanoVisible,
    huellaCorta: `${m.huellaSha256.slice(0, 12)}…`,
    texto,
  };
}
