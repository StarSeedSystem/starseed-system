export interface Capacidad1002 {
  id: string
  nombre: string
  tipo: string
  valor: number
  unidad: string
  activa: boolean
  metadata: {
    version: string
    origen: string
  }
}

export interface ResultadoValidacion {
  válido: boolean
  errores: string[]
}

const VALOR_MINIMO = 0
const VALOR_MAXIMO = 1000000
const CAMPOS_REQUERIDOS: (keyof Capacidad1002)[] = [
  "id",
  "nombre",
  "tipo",
  "valor",
  "unidad",
  "activa",
  "metadata",
]

function esObjeto(valor: unknown): valor is Record<string, unknown> {
  return typeof valor === "object" && valor !== null && !Array.isArray(valor)
}

function validarMetadata(metadata: unknown): string[] {
  const errores: string[] = []
  if (!esObjeto(metadata)) {
    errores.push("metadata debe ser un objeto")
    return errores
  }
  if (typeof metadata.version !== "string") {
    errores.push("metadata.version debe ser una cadena de texto")
  }
  if (typeof metadata.origen !== "string") {
    errores.push("metadata.origen debe ser una cadena de texto")
  }
  return errores
}

export function validar(datos: unknown): ResultadoValidacion {
  const errores: string[] = []

  if (datos === null || datos === undefined) {
    errores.push("Los datos no pueden ser nulos ni indefinidos")
    return { válido: false, errores }
  }

  if (!esObjeto(datos)) {
    errores.push("Los datos deben ser un objeto")
    return { válido: false, errores }
  }

  for (const campo of CAMPOS_REQUERIDOS) {
    if (!(campo in datos)) {
      errores.push(`Falta el campo requerido: ${campo}`)
    }
  }

  if (typeof datos.id !== "string") {
    errores.push("id debe ser una cadena de texto")
  }

  if (typeof datos.nombre !== "string") {
    errores.push("nombre debe ser una cadena de texto")
  }

  if (typeof datos.tipo !== "string") {
    errores.push("tipo debe ser una cadena de texto")
  }

  if (typeof datos.valor !== "number" || Number.isNaN(datos.valor)) {
    errores.push("valor debe ser un número válido")
  } else if (datos.valor < VALOR_MINIMO || datos.valor > VALOR_MAXIMO) {
    errores.push(`valor fuera de rango: debe estar entre ${VALOR_MINIMO} y ${VALOR_MAXIMO}`)
  }

  if (typeof datos.unidad !== "string") {
    errores.push("unidad debe ser una cadena de texto")
  }

  if (typeof datos.activa !== "boolean") {
    errores.push("activa debe ser un valor booleano")
  }

  if (datos.metadata !== undefined) {
    errores.push(...validarMetadata(datos.metadata))
  }

  return {
    válido: errores.length === 0,
    errores,
  }
}