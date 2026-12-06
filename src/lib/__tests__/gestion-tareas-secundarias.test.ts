import { gestionaTareasSecundarias, type TareaEntrada, type ResultadoGestion, type ColaActiva } from "../gestion-tareas-secundarias"

describe("gestionaTareasSecundarias", () => {
    it("debe devolver un objeto con todos los campos esperados", () => {
        const tareas: TareaEntrada[] = []
        const colasActivas: ColaActiva[] = []
        const resultado = gestionaTareasSecundarias({ tareas, colasActivas })

        expect(resultado).toHaveProperty("tareas_elipsis")
        expect(resultado).toHaveProperty("tareas_secundarias")
        expect(resultado).toHaveProperty("elipsis_totales")
        expect(resultado).toHaveProperty("secundarias_totales")
        expect(resultado).toHaveProperty("tiempo_elipsis_ms")
        expect(resultado).toHaveProperty("tareas_agrupables_por_archivo")
    })

    it("los contadores deben ser números no negativos", () => {
        const resultado = gestionaTareasSecundarias({ tareas: [], colasActivas: [] })

        expect(typeof resultado.elipsis_totales).toBe("number")
        expect(typeof resultado.secundarias_totales).toBe("number")
        expect(typeof resultado.tiempo_elipsis_ms).toBe("number")
        expect(resultado.elipsis_totales).toBeGreaterThanOrEqual(0)
        expect(resultado.secundarias_totales).toBeGreaterThanOrEqual(0)
        expect(resultado.tiempo_elipsis_ms).toBeGreaterThanOrEqual(0)
    })

    it("tareas_elipsis y tareas_secundarias deben ser arrays", () => {
        const resultado = gestionaTareasSecundarias({ tareas: [], colasActivas: [] })

        expect(Array.isArray(resultado.tareas_elipsis)).toBe(true)
        expect(Array.isArray(resultado.tareas_secundarias)).toBe(true)
    })

    it("tareas_agrupables_por_archivo debe ser un objeto", () => {
        const resultado = gestionaTareasSecundarias({ tareas: [], colasActivas: [] })

        expect(typeof resultado.tareas_agrupables_por_archivo).toBe("object")
    })
})