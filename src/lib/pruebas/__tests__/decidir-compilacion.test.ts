import { describe, it, expect } from "vitest"
import { decidirCompilacion } from "../decidir-compilacion"

describe("decidirCompilacion", () => {
  it("lista vacía retorna sin compilar y motivo sin commits", () => {
    const result = decidirCompilacion([], null)
    expect(result).toEqual({ compilar: false, sha: null, motivo: "sin commits" })
  })

  it("sin cambios nativos retorna sin compilar", () => {
    const commits: CommitMain[] = [
      { sha: "a1", fecha: "2024-01-01T00:00:00Z", tocaNativo: false, ci: "verde" }
    ]
    const result = decidirCompilacion(commits, null)
    expect(result).toEqual({ compilar: false, sha: null, motivo: "sin arreglos nativos nuevos" })
  })

  it("nativo con último commit en rojo retorna sin compilar", () => {
    const commits: CommitMain[] = [
      { sha: "a1", fecha: "2024-01-01T00:00:00Z", tocaNativo: true, ci: "rojo" }
    ]
    const result = decidirCompilacion(commits, null)
    expect(result).toEqual({ compilar: false, sha: null, motivo: "la última versión no tiene CI verde" })
  })

  it("nativo con último commit en pendiente retorna sin compilar", () => {
    const commits: CommitMain[] = [
      { sha: "a1", fecha: "2024-01-01T00:00:00Z", tocaNativo: true, ci: "pendiente" }
    ]
    const result = decidirCompilacion(commits, null)
    expect(result).toEqual({ compilar: false, sha: null, motivo: "la última versión no tiene CI verde" })
  })

  it("nativo intermedio con último commit en verde debe compilar el ÚLTIMO, no el intermedio", () => {
    const commits: CommitMain[] = [
      { sha: "a1", fecha: "2024-01-02T00:00:00Z", tocaNativo: true, ci: "verde" },
      { sha: "a2", fecha: "2024-01-03T00:00:00Z", tocaNativo: true, ci: "verde" }
    ]
    const result = decidirCompilacion(commits, null)
    expect(result).toEqual({ compilar: true, sha: "a2", motivo: "arreglos nativos nuevos con CI verde" })
  })

  it("ultimoShaCompilado desconocido considera todos los commits", () => {
    const commits: CommitMain[] = [
      { sha: "a1", fecha: "2024-01-01T00:00:00Z", tocaNativo: true, ci: "verde" }
    ]
    const result = decidirCompilacion(commits, "sha-inexistente")
    expect(result).toEqual({ compilar: true, sha: "a1", motivo: "arreglos nativos nuevos con CI verde" })
  })

  it("entrada desordenada se ordena por fecha sin mutar la entrada", () => {
    const original: CommitMain[] = [
      { sha: "a1", fecha: "2024-01-03T00:00:00Z", tocaNativo: true, ci: "verde" },
      { sha: "a2", fecha: "2024-01-01T00:00:00Z", tocaNativo: true, ci: "verde" },
      { sha: "a3", fecha: "2024-01-02T00:00:00Z", tocaNativo: true, ci: "verde" }
    ]
    const copy = [...original]
    const result = decidirCompilacion(original, null)
    expect(result).toEqual({ compilar: true, sha: "a1", motivo: "arreglos nativos nuevos con CI verde" })
    expect(original).toEqual(copy)
  })

  it("ultimoShaCompilado null considera todos los commits", () => {
    const commits: CommitMain[] = [
      { sha: "a1", fecha: "2024-01-01T00:00:00Z", tocaNativo: true, ci: "verde" }
    ]
    const result = decidirCompilacion(commits, null)
    expect(result).toEqual({ compilar: true, sha: "a1", motivo: "arreglos nativos nuevos con CI verde" })
  })
})