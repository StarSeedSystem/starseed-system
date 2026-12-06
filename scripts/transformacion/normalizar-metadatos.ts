export function normalizarMetadatos(objeto: Record<string, unknown>): Record<string, unknown> {
  const resultado: Record<string, unknown> = {}
  for (const [clave, valor] of Object.entries(objeto)) {
    const claveNormalizada = clave.toLowerCase()
    if (typeof valor === "string") {
      resultado[claveNormalizada] = valor.trim()
    } else if (typeof valor === "boolean") {
      resultado[claveNormalizada] = valor.toString().toLowerCase()
    } else if (Array.isArray(valor)) {
      resultado[claveNormalizada] = valor.flat(Infinity)
    } else {
      resultado[claveNormalizada] = valor
    }
  }
  return resultado
}