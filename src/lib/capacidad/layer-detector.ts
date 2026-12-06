// Detector puro de versiones Bonsai disponibles en una neurona (plan 01-12).
// No lee disco ni red: recibe el estado y devuelve la decisión. Puro, sin `any`.

/** Formatos de quantización que reconoce el plan 01-12. */
export type QuantizacionBonsai = "PTQ1_0" | "Q2_0" | "ONNX";

/** Estado de una capa Bonsai tal como lo aporta quien llama. */
export interface EstadoBonsai {
  /** Versión ya instalada, p. ej. «2.1.9». */
  instalada: string;
  /** Versión disponible en el canal, p. ej. «2.5.27». */
  disponible: string;
  /** Formato de quantización que trae la versión disponible. */
  quantizacion: QuantizacionBonsai;
  /**
   * Formato que ya tiene la neurona cuando difiere del disponible.
   * Si se omite, se asume el mismo formato y la capa se puede cambiar sin aviso extra.
   */
  quantizacionInstalada?: QuantizacionBonsai;
}

/** Qué debe hacer la neurona con la capa Bonsai. */
export interface DeteccionCapa {
  /** Hay una versión disponible más nueva que la instalada. */
  hayNueva: boolean;
  /** El formato de quantización instalado coincide con el disponible. */
  quantizacionCoincide: boolean;
  /** Acción sugerida; si la quantización no coincide, exige consentimiento antes de aplicar. */
  accion: "nada" | "sugerir-actualizacion";
}

const SEGMENTO_NUMERICO = /^\d+$/;

/** Parte una versión numérica («v1.7.0») en sus números; rechaza lo que no es número. */
function partirVersion(version: string): number[] {
  const limpio = String(version ?? "").trim().replace(/^v/i, "");
  if (!limpio) throw new Error("Versión vacía: se esperaba algo como «1.7.0».");
  return limpio.split(".").map((parte) => {
    if (!SEGMENTO_NUMERICO.test(parte)) {
      throw new Error(`Versión no válida «${version}»: la parte «${parte}» no es numérica.`);
    }
    return Number(parte);
  });
}

/**
 * Compara dos versiones semver numéricas: -1 si `instalada` es menor, 0 si son iguales
 * (aunque difieran en longitud: «1.7» = «1.7.0») y 1 si es mayor. Rechaza lo no numérico.
 */
export function compararVersiones(instalada: string, disponible: string): -1 | 0 | 1 {
  const a = partirVersion(instalada);
  const b = partirVersion(disponible);
  const largo = Math.max(a.length, b.length);
  for (let i = 0; i < largo; i++) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    if (x !== y) return x > y ? 1 : -1;
  }
  return 0;
}

/**
 * Decide si hay capa nueva y si su quantización coincide con la instalada.
 * Con versión nueva y la misma quantización, sugiere actualizar sin más. Si la
 * quantización cambió, también sugiere, pero `quantizacionCoincide` queda en false
 * para que quien llama pida consentimiento antes de aplicarla.
 */
export function detectarNuevaCapa(estado: EstadoBonsai): DeteccionCapa {
  const hayNueva = compararVersiones(estado.instalada, estado.disponible) < 0;
  const instalada = estado.quantizacionInstalada ?? estado.quantizacion;
  return {
    hayNueva,
    quantizacionCoincide: instalada === estado.quantizacion,
    accion: hayNueva ? "sugerir-actualizacion" : "nada",
  };
}
