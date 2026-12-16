export const MAX_HABLANTES = 4
export const MAX_CON_VIDEO = 8

export type Rol = "habla" | "mira"

export interface Participante {
  id: string
  rol: Rol
  conVideo: boolean
  levantoMano?: number
}

export function modoDeSala(n: number): "reunion" | "evento" {
  return n > 8 ? "evento" : "reunion"
}

export function textoModo(n: number): string {
  if (modoDeSala(n) === "reunion") {
    return `Reunión de ${n}.`
  }
  return "Evento: hablan 4, el resto mira."
}

export function asignarRoles(
  ps: readonly Participante[],
  anfitrion: string
): Participante[] {
  const hayEvento = modoDeSala(ps.length) === "evento"

  if (hayEvento) {
    // En evento: anfitrión y los 3 siguientes por orden pasan a "habla", resto a "mira"
    const nuevo: Participante[] = ps.map((p) => {
      if (p.id === anfitrion) {
        return { ...p, rol: "habla", conVideo: true }
      }
      return { ...p, rol: "mira", conVideo: false }
    })

    // Seleccionar anfitrión + 3 siguientes por orden de llegada (excluyendo al anfitrión del conteo)
    const idsOrden = ps.map((p) => p.id)
    const hablantes: string[] = []
    let count = 0

    // Agregar siempre al anfitrión primero
    hablantes.push(anfitrion)
    count++

    // Agregar los siguientes por orden de llegada (sin contar al anfitrión)
    for (const id of idsOrden) {
      if (id === anfitrion) continue
      if (count < 4) {
        hablantes.push(id)
        count++
      }
    }

    const mapaIdARol: Record<string, "habla" | "mira"> = {}
    hablantes.forEach((id) => { mapaIdARol[id] = "habla" })
    ps.forEach((p) => {
      if (mapaIdARol[p.id] === undefined) {
        mapaIdARol[p.id] = "mira"
      }
    })

    return ps.map((p): Participante => ({ ...p, rol: mapaIdARol[p.id] as Rol, conVideo: mapaIdARol[p.id] === "habla" }))
  }

  // Reunión: anfitrión empieza hablando, todos los demás en "mira"
  const nuevo: Participante[] = ps.map((p) => {
    if (p.id === anfitrion) {
      return { ...p, rol: "habla", conVideo: true }
    }
    return { ...p, rol: "mira", conVideo: false }
  })

  return nuevo
}

export function darLaPalabra(
  ps: Participante[],
  id: string,
  anfitrionId: string
): { ps: Participante[]; cedeA?: string } {
  const idxNuevo = ps.findIndex((p) => p.id === id)
  const idxAnfitrion = ps.findIndex((p) => p.id === anfitrionId)

  if (idxNuevo === -1) {
    return { ps: [...ps], cedeA: undefined }
  }

  // Determinar los hablantes actuales ANTURO de hacer cambios
  const hablantesActuales = ps.filter((p) => p.rol === "habla").map((p) => p.id)
  const maxHablantes = 4

  let cedeA: string | undefined = undefined

  // Si ya hay 4 hablantes y el nuevo no es el anfitrión, el más antiguo cede
  if (hablantesActuales.length >= maxHablantes && id !== anfitrionId) {
    // Encontrar el primer hablante que no sea el anfitrión
    const primeroNoAnfitrion = hablantesActuales.find(
      (h) => h !== anfitrionId
    )
    if (primeroNoAnfitrion) {
      cedeA = primeroNoAnfitrion
    }
  }

  // Construir la nueva lista de participantes
  const nuevaPs: Participante[] = ps.map((p, idx) => {
    if (idx === idxNuevo) {
      return { ...p, rol: "habla" as Rol }
    }
    if (idx === idxAnfitrion) {
      return { ...p, rol: "habla" as Rol }
    }
    if (p.rol === "habla") {
      // Si ya hay 4 hablantes y este no es el anfitrión, pasa a mira
      const idsHablaActuales = ps.filter((p2) => p2.rol === "habla").map((p2) => p2.id)
      if (idsHablaActuales.length >= maxHablantes && p.id !== anfitrionId) {
        return { ...p, rol: "mira" as Rol }
      }
      // Si no hay tope, el que ya hablaba sigue hablando
      return p
    }
    return p
  })

  return { ps: nuevaPs, cedeA }
}

export function levantarMano(
  ps: readonly Participante[],
  id: string,
  ahora: number
): Participante[] {
  return ps.map((p) =>
    p.id === id ? { ...p, levantoMano: ahora } : p
  )
}

export function manosLevantadas(ps: readonly Participante[]): string[] {
  const conMano = ps
    .filter((p) => p.levantoMano !== undefined)
    .sort((a, b) => (a.levantoMano ?? 0) - (b.levantoMano ?? 0))
  return conMano.map((p) => p.id)
}