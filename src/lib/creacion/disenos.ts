/**
 * disenos — Temas, estilos e identidades gráficas.
 * Módulo PURE: entrada → salida, sin node:*, sin localStorage, sin window.
 * Contrato §4.4: tokens (colores, tipografías, radios, espaciado, movimiento),
 * referencias y recursos. Se aplican como tema del OS o de una página/proyecto.
 */

import type { DisenoCreacion, TokensDiseno } from "./disenos-almacen";

/** Token CSS con valor HSL y variable personalizada */
export type CssToken = {
  /** Nombre de la variable CSS (ej. "--primary") */
  nombre: string;
  /** Valor HSL format: "h s% l%" */
  valor: string;
  /** Valor alternativo para modo oscuro o reduce-motion */
  alternativo?: string;
};

/** Convertir tokens de diseño a variables CSS */
export function tokensACss(
  tokens: TokensDiseno
): Record<string, string> {
  const resultado: Record<string, string> = {};
  if (tokens.vars) {
    for (const [nombre, valor] of Object.entries(tokens.vars)) {
      resultado[nombre] = valor;
    }
  }
  if (tokens.materialClass) {
    resultado["--material-class"] = tokens.materialClass;
  }
  return resultado;
}

/** Validar que un diseño tenga tokens CSS válidos */
export function tokensValidos(tokens: unknown): tokens is TokensDiseno {
  return (
    tokens !== null &&
    typeof tokens === "object" &&
    "vars" in tokens &&
    typeof (tokens as TokensDiseno).vars === "object" &&
    (tokens as TokensDiseno).vars !== null &&
    Object.keys((tokens as TokensDiseno).vars).length > 0
  );
}

/** Aplicar un diseño a un ámbito (OS, página, proyecto) */
export function aplicarDiseno(
  diseno: DisenoCreacion,
  ámbito: "OS" | "página" | "proyecto"
): {
  css: Record<string, string>;
  /** Tokens aplicados para este ámbito */
  tokens: TokensDiseno;
  ámbito: typeof ámbito;
} {
  const css = tokensACss(diseno.tokens);
  return {
    css,
    tokens: diseno.tokens,
    ámbito,
  };
}

/** Referencia a un recurso externo (URL, archivo, canal) */
export interface DisenoReferencia {
  /** Identificador único de la referencia */
  id: string;
  /** Tipo de recurso: "url", "archivo", "canal" */
  tipo: "url" | "archivo" | "canal";
  /** Contenido o ruta del recurso */
  valor: string;
  /** Descripción opcional */
  descripcion?: string;
}

/** Validar una referencia de diseño */
export function referenciaValida(
  r: unknown
): r is DisenoReferencia {
  return (
    r !== null &&
    typeof r === "object" &&
    "id" in r &&
    typeof (r as DisenoReferencia).id === "string" &&
    (r as DisenoReferencia).id.trim().length > 0 &&
    "tipo" in r &&
    ((r as DisenoReferencia).tipo === "url" ||
      (r as DisenoReferencia).tipo === "archivo" ||
      (r as DisenoReferencia).tipo === "canal") &&
    "valor" in r &&
    typeof (r as DisenoReferencia).valor === "string" &&
    (r as DisenoReferencia).valor.trim().length > 0
  );
}

/** Mezclar dos conjuntos de tokens (para variaciones o herencia) */
function decisorPeso(peso: number, clave: string): boolean {
  // Respetar el peso cuando no es el valor por defecto
  if (peso > 0.5) return true;
  if (peso < 0.5) return false;
  // Peso 0.5: decisión determinista por nombre de clave
  let h = 0;
  for (let i = 0; i < clave.length; i++) {
    h = (h << 5) - h + clave.charCodeAt(i);
  }
  return (h % 2) === 0;
}

export function mezclarTokens(
  tokens1: TokensDiseno,
  tokens2: TokensDiseno,
  peso2: number = 0.5
): TokensDiseno {
  const vars1 = tokens1.vars ?? {};
  const vars2 = tokens2.vars ?? {};

  const mergedVars: Record<string, string> = {};
  const allKeys = new Set([...Object.keys(vars1), ...Object.keys(vars2)]);

  for (const key of allKeys) {
    const v1 = vars1[key];
    const v2 = vars2[key];
    if (v1 && v2) {
      // Usar el decisor de peso: true → v2, false → v1
      mergedVars[key] = decisorPeso(peso2, key) ? v2 : v1;
    } else if (v1) {
      mergedVars[key] = v1;
    } else if (v2) {
      mergedVars[key] = v2;
    }
  }

  return {
    vars: mergedVars,
    materialClass:
      tokens1.materialClass || tokens2.materialClass,
    setFondo:
      tokens1.setFondo || tokens2.setFondo,
  };
}

export type { DisenoCreacion, TokensDiseno };
