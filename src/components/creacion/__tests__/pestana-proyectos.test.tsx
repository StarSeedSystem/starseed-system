import { describe, it, expect } from "vitest";
import { filtrarProyectos, type ProyectoConEstado } from "../pestana-proyectos";

// src/components/creacion/__tests__/pestana-proyectos.test.tsx
// Pruebas para la lógica de la pestaña de proyectos.

describe("PestanaProyectos lógica", () => {
    it("debe filtrar proyectos correctamente", () => {
        const proyectos = [
            { id: "1", nombre: "P1", compartido: false, visibilidad: "privada", tipo: "personal",
                slug: "p1", version: 1, creadoEn: "2024-01-01", actualizadoEn: "2024-01-01", archivado: false,
                ownerRef: { kind: "user", id: "a" }, permisos: { lectura: [], escritura: [], admin: ["a"] },
                participantes: [], areasTrabajo: [], hitos: [], ajustes: { notificaciones: true, calendario: true },
                disenoVinculado: null, descripcion: "" },
            { id: "2", nombre: "P2", compartido: true, visibilidad: "compartida", tipo: "personal",
                slug: "p2", version: 1, creadoEn: "2024-01-01", actualizadoEn: "2024-01-01", archivado: false,
                ownerRef: { kind: "user", id: "b" }, permisos: { lectura: ["a"], escritura: [], admin: ["b"] },
                participantes: [], areasTrabajo: [], hitos: [], ajustes: { notificaciones: true, calendario: true },
                disenoVinculado: null, descripcion: "" },
        ] as ProyectoConEstado[];
        const filtrados = filtrarProyectos(proyectos, "compartidos");
        expect(filtrados.length).toBe(1);
        expect(filtrados[0].id).toBe("2");
    });
});
