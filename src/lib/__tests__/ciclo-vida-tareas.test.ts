import { describe, it, expect } from "vitest";
import { validarCicloVida, type Tarea } from "../ciclo-vida-tareas";

describe("validarCicloVida", () => {
    it("maneja una lista vacía de tareas", () => {
        const resultado = validarCicloVida([]);
        expect(resultado.tareas_totales).toBe(0);
        expect(resultado.duracion_promedio_ms).toBe(0);
        expect(resultado.salud_ciclo_vida).toBe("desconocida");
    });

    it("calcula correctamente los totales y promedios", () => {
        const tareas: Tarea[] = [
            { id: "1", estado: "completada", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 100 },
            { id: "2", estado: "completada", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 200 },
            { id: "3", estado: "fallida", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 300 },
            { id: "4", estado: "en_progreso", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 0 },
        ];

        const resultado = validarCicloVida(tareas);
        expect(resultado.tareas_totales).toBe(4);
        expect(resultado.tareas_completadas).toBe(2);
        expect(resultado.tareas_fallidas).toBe(1);
        expect(resultado.tareas_activas).toBe(1);
        // (100 + 200 + 300) / 3 = 200
        expect(resultado.duracion_promedio_ms).toBe(200);
        expect(resultado.salud_ciclo_vida).toBe("estable"); // 1/4 = 0.25 (estable es > 0.2)
    });

    it("identifica salud crítica cuando fallan más de la mitad", () => {
        const tareas: Tarea[] = [
            { id: "1", estado: "fallida", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 100 },
            { id: "2", estado: "fallida", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 100 },
            { id: "3", estado: "completada", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 100 },
        ];
        const resultado = validarCicloVida(tareas);
        expect(resultado.salud_ciclo_vida).toBe("critica");
    });
    
    it("identifica salud excelente cuando hay pocos fallos", () => {
        const tareas: Tarea[] = [
            { id: "1", estado: "completada", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 100 },
            { id: "2", estado: "completada", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 100 },
            { id: "3", estado: "completada", cola_id: "A", creado_en: "", actualizado_en: "", duracion_ms: 100 },
        ];
        const resultado = validarCicloVida(tareas);
        expect(resultado.salud_ciclo_vida).toBe("excelente");
    });
});
