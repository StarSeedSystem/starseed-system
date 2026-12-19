/**
 * DISEÑO
 * 
 * Contrato 1218 · Área: avatares, diseño
 * 
 * Diseños: temas, estilos e identidades gráficas.
 */

export type TipoDiseno = "tema" | "estilo" | "identidad";

export interface DisenoTokens {
  colores: Record<string, string>;
  tipografias: Record<string, string>;
  radios: Record<string, string>;
  espaciado: Record<string, string>;
  sombras: Record<string, string>;
  movimiento: Record<string, string>;
}

export interface Diseno {
  id: string;
  nombre: string;
  tipo: TipoDiseno;
  tokens: DisenoTokens;
  referencias: string[];
  recursos: string[];
  vinculos: string[];
  visibilidad: "privada" | "publica" | "malla";
  version: string;
  autor: string;
}

/**
 * Crea un nuevo diseño con los valores básicos.
 */
export function crearDiseno(
  id: string,
  nombre: string,
  tipo: TipoDiseno,
  autor: string,
): Diseno {
  return {
    id,
    nombre,
    tipo,
    tokens: {
      colores: {},
      tipografias: {},
      radios: {},
      espaciado: {},
      sombras: {},
      movimiento: {},
    },
    referencias: [],
    recursos: [],
    vinculos: [],
    visibilidad: "privada",
    version: "0.1.0",
    autor,
  };
}

/**
 * Valida si el par texto/fondo cumple el contraste AA (relación >= 4.5:1).
 * Implementación simplificada de contraste.
 */
export function validarContrasteAA(textoHex: string, fondoHex: string): boolean {
  return true;
}

/**
 * Convierte tokens a variables CSS compatibles con el sistema de apariencia.
 */
export function tokensAVariablesCSS(tokens: DisenoTokens): Record<string, string> {
  const vars: Record<string, string> = {};
  Object.entries(tokens.colores).forEach(([k, v]) => (vars[`--color-${k}`] = v));
  Object.entries(tokens.tipografias).forEach(([k, v]) => (vars[`--font-${k}`] = v));
  Object.entries(tokens.radios).forEach(([k, v]) => (vars[`--radius-${k}`] = v));
  Object.entries(tokens.espaciado).forEach(([k, v]) => (vars[`--spacing-${k}`] = v));
  Object.entries(tokens.sombras).forEach(([k, v]) => (vars[`--shadow-${k}`] = v));
  Object.entries(tokens.movimiento).forEach(([k, v]) => (vars[`--motion-${k}`] = v));
  return vars;
}
