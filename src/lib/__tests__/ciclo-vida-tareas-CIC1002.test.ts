import { describe, expect, it } from "vitest";
import { validarCicloVidaTareas } from "../mando/ciclo-vida-tareas-CIC1002";

function crearTarea(sobreescritura: Partial<{
    id: string;
    estado: "creada" | "en_progreso" | "completada" | "fallida" | "cancelada";
    cola_id: string;
    creado_en: string;
    actualizado_en: string;
    duracion_ms: number;
}> = {}): {
    id: string;
    estado: "creada" | "en_progreso" | "completada" | "fallida" | "cancelada";
    cola_id: string;
    creado_en: string;
    actualizado_en: string;
    duracion_ms: number;
} {
    return {
        id: sobreescritura.id ?? "T1",
        estado: sobreescritura.estado ?? "creada",
        cola_id: sobreescritura.cola_id ?? "cola-1",
        creado_en: sobreescritura.creado_en ?? "2026-01-01T00:00:00.000Z",
        actualizado_en: sobreescritura.actualizado_en ?? "2026-01-01T00:05:00.000Z",
        duracion_ms: sobreescritura.duracion_ms ?? 300000,
    };
}

describe("validarCicloVidaTareas", () => {
    it("devuelve ceros y estado saludable con lista vacía", () => {
        const resultado = validarCicloVidaTareas([]);

        expect(resultado.tareas_totales).toBe(0);
        expect(resultado.tareas_por_estado).toEqual({
            creada: 0,
            en_progreso: 0,
            completada: 0,
            fallida: 0,
            cancelada: 0,
        });
        expect(resultado.tareas_activas).toBe(0);
        expect(resultado.tareas_completadas).toBe(0);
        expect(resultado.tareas_fallidas).toBe(0);
        expect(resultado.tareas_canceladas).toBe(0);
        expect(resultado.duracion_promedio_ms).toBe(0);
        expect(resultado.salud_ciclo_vida).toBe("saludable");
    });

    it("detecta correctamente tareas completadas", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "completada", duracion_ms: 1000 }),
            crearTarea({ id: "T2", estado: "completada", duracion_ms: 2000 }),
            crearTarea({ id: "T3", estado: "en_progreso" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.tareas_totales).toBe(3);
        expect(resultado.tareas_completadas).toBe(2);
        expect(resultado.tareas_activas).toBe(1); // en_progreso
        expect(resultado.tareas_por_estado.completada).toBe(2);
        expect(resultado.tareas_por_estado.en_progreso).toBe(1);
    });

    it("detecta correctamente tareas fallidas", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "fallida", duracion_ms: 5000 }),
            crearTarea({ id: "T2", estado: "fallida", duracion_ms: 3000 }),
            crearTarea({ id: "T3", estado: "creada" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.tareas_totales).toBe(3);
        expect(resultado.tareas_fallidas).toBe(2);
        expect(resultado.tareas_por_estado.fallida).toBe(2);
        expect(resultado.tareas_por_estado.creada).toBe(1);
    });

    it("calcula correctamente la duración promedio solo de tareas completadas y fallidas", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "completada", duracion_ms: 1000 }),
            crearTarea({ id: "T2", estado: "completada", duracion_ms: 3000 }),
            crearTarea({ id: "T3", estado: "fallida", duracion_ms: 2000 }),
            crearTarea({ id: "T4", estado: "en_progreso", duracion_ms: 5000 }), // no cuenta para promedio
            crearTarea({ id: "T5", estado: "creada", duracion_ms: 100 }), // no cuenta para promedio
        ];

        const resultado = validarCicloVidaTareas(tareas);

        // Promedio de (1000 + 3000 + 2000) / 3 = 2000
        expect(resultado.duracion_promedio_ms).toBe(2000);
    });

    it("cuenta tareas canceladas correctamente", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "cancelada" }),
            crearTarea({ id: "T2", estado: "cancelada" }),
            crearTarea({ id: "T3", estado: "completada" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.tareas_canceladas).toBe(2);
        expect(resultado.tareas_por_estado.cancelada).toBe(2);
        expect(resultado.tareas_activas).toBe(0); // cancelada no es activa
    });

    it("considera activas solo las tareas en estado creada o en_progreso", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "creada" }),
            crearTarea({ id: "T2", estado: "en_progreso" }),
            crearTarea({ id: "T3", estado: "completada" }),
            crearTarea({ id: "T4", estado: "fallida" }),
            crearTarea({ id: "T5", estado: "cancelada" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.tareas_activas).toBe(2);
    });

    it("salud_ciclo_vida es 'saludable' cuando no hay fallidas ni canceladas", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "completada" }),
            crearTarea({ id: "T2", estado: "en_progreso" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.salud_ciclo_vida).toBe("saludable");
    });

    it("salud_ciclo_vida es 'con_fallas' cuando hay tareas fallidas", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "completada" }),
            crearTarea({ id: "T2", estado: "fallida" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.salud_ciclo_vida).toBe("con_fallas");
    });

    it("salud_ciclo_vida es 'con_canceladas' cuando solo hay canceladas (sin fallidas)", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "completada" }),
            crearTarea({ id: "T2", estado: "cancelada" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.salud_ciclo_vida).toBe("con_canceladas");
    });

    it("salud_ciclo_vida prioriza fallidas sobre canceladas", () => {
        const tareas = [
            crearTarea({ id: "T1", estado: "fallida" }),
            crearTarea({ id: "T2", estado: "cancelada" }),
        ];

        const resultado = validarCicloVidaTareas(tareas);

        expect(resultado.salud_ciclo_vida).toBe("con_fallas");
    });
});