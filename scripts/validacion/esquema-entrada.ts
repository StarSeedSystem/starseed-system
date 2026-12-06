export type TipoPrimitivo = "string" | "number" | "boolean" | "null" | "undefined";

export interface EsquemaValidacion {
  tipo: TipoPrimitivo;
  obligatorio?: boolean;
  min?: number;
  max?: number;
  email?: boolean;
}

export interface ResultadoValidacion {
  valido: boolean;
  errores: string[];
}

function obtenerTipo(valor: unknown): TipoPrimitivo {
  if (valor === null) return "null";
  if (valor === undefined) return "undefined";
  const tipo = typeof valor;
  if (tipo === "string" || tipo === "number" || tipo === "boolean") {
    return tipo;
  }
  return "string";
}

function validarEmail(email: string): boolean {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return regex.test(email);
}

export function validarDatos(entrada: unknown, esquema: EsquemaValidacion): ResultadoValidacion {
  const errores: string[] = [];

  if (entrada === undefined || entrada === null) {
    if (esquema.obligatorio) {
      errores.push("El campo es obligatorio");
    }
    return { valido: errores.length === 0, errores };
  }

  const tipoEntrada = obtenerTipo(entrada);
  if (tipoEntrada !== esquema.tipo) {
    errores.push(`Tipo incorrecto: se esperaba ${esquema.tipo}, se recibió ${tipoEntrada}`);
    return { valido: false, errores };
  }

  if (esquema.tipo === "number") {
    const num = entrada as number;
    if (esquema.min !== undefined && num < esquema.min) {
      errores.push(`Valor menor al mínimo: ${num} < ${esquema.min}`);
    }
    if (esquema.max !== undefined && num > esquema.max) {
      errores.push(`Valor mayor al máximo: ${num} > ${esquema.max}`);
    }
  }

  if (esquema.tipo === "string" && esquema.email) {
    const str = entrada as string;
    if (!validarEmail(str)) {
      errores.push("Formato de email inválido");
    }
  }

  return { valido: errores.length === 0, errores };
}