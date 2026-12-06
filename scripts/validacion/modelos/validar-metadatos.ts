export interface MetadatoModelo {
  nombre: string;
  version: string;
  tipo: string;
  tamano?: number;
}

export function validarMetadatos(meta: any): boolean {
  if (typeof meta !== "object" || meta === null) {
    return false;
  }

  let hayErrores = false;

    const valorNombre = meta.nombre;
    const valorVersion = meta.version;
    const valorTipo = meta.tipo;
    const valorTamano = meta.tamano;

    if (typeof valorNombre !== "string" || typeof valorTipo !== "string") {
      hayErrores = true;
    }

    if (typeof valorVersion !== "string" || !/^\d+\.\d+\.\d+$/.test(valorVersion)) {
      hayErrores = true;
    }

    if (valorTamano !== undefined && (typeof valorTamano !== "number" || valorTamano < 0 || !isFinite(valorTamano))) {
      hayErrores = true;
    }

  return !hayErrores;
}