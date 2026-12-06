export interface PruebaCatalogo {
  id: string
  familia: string
  quienPuede: string[]
  requieresManos?: boolean
  requiereManos?: boolean
}

export function agruparPorFamilia(pruebas: PruebaCatalogo[]): Record<string, number> {
  const resultado: Record<string, number> = {}
  for (const p of pruebas) {
    const fam = p.familia || 'general'
    resultado[fam] = (resultado[fam] || 0) + 1
  }
  return resultado
}

export function pruebasDeNeurona(pruebas: PruebaCatalogo[], neurona: string): PruebaCatalogo[] {
  return pruebas.filter(p => Array.isArray(p.quienPuede) && p.quienPuede.includes(neurona))
}

export function pruebasSinManos(pruebas: PruebaCatalogo[]): PruebaCatalogo[] {
  return pruebas.filter(p => p.requiereManos !== true && p.requieresManos !== true)
}

export function resumirCatalogo(pruebas: PruebaCatalogo[]): {
  total: number
  familias: number
  sinManos: number
  huerfanas: string[]
  duplicadas: string[]
} {
  const total = pruebas.length
  const familiasObj = agruparPorFamilia(pruebas)
  const familias = Object.keys(familiasObj).length
  const sinManos = pruebasSinManos(pruebas).length

  const huerfanasSet = new Set<string>()
  const conteoIds: Record<string, number> = {}

  for (const p of pruebas) {
    if (!p.quienPuede || p.quienPuede.length === 0) {
      if (p.id) huerfanasSet.add(p.id)
    }
    if (p.id) {
      conteoIds[p.id] = (conteoIds[p.id] || 0) + 1
    }
  }

  const huerfanas = Array.from(huerfanasSet).sort()
  const duplicadas = Object.entries(conteoIds)
    .filter(([_, count]) => count > 1)
    .map(([id]) => id)
    .sort()

  return {
    total,
    familias,
    sinManos,
    huerfanas,
    duplicadas,
  }
}
