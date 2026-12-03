export interface Esquema {
  requeridas: string[];
  tipos: Record<string, "string" | "number" | "boolean" | "array" | "object">;
  arraysNoVacios?: boolean;
}

export function validarEstructura(
  objeto: Record<string, unknown>,
  esquema: Esquema
): { valido: boolean; errores: string[] } {
  const errores: string[] = [];

  for (const clave of esquema.requeridas) {
    if (!(clave in objeto)) {
      errores.push(`Falta la clave requerida: ${clave}`);
    }
  }

  for (const [clave, tipoEsperado] of Object.entries(esquema.tipos)) {
    if (!(clave in objeto)) continue;
    const valor = objeto[clave];
    if (!coincideTipo(valor, tipoEsperado)) {
      errores.push(
        `Tipo incorrecto para "${clave}": esperado "${tipoEsperado}", got "${typeof valor}"`
      );
    }
    if (tipoEsperado === "array" && esquema.arraysNoVacios && Array.isArray(valor) && valor.length === 0) {
      errores.push(`Array vacío para "${clave}"`);
    }
  }

  const valido = errores.length === 0;
  return { valido, errores };
}

function coincideTipo(valor: unknown, tipo: string): boolean {
  if (tipo === "string") return typeof valor === "string";
  if (tipo === "number") return typeof valor === "number" && !Array.isArray(valor);
  if (tipo === "boolean") return typeof valor === "boolean";
  if (tipo === "array") return Array.isArray(valor);
  if (tipo === "object") return typeof valor === "object" && valor !== null && !Array.isArray(valor);
  return false;
}