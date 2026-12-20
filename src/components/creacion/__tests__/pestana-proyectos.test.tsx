import { describe, it, expect } from "vitest";
import { filtrarProyectos } from "../pestana-proyectos";

// src/components/creacion/__tests__/pestana-proyectos.test.tsx
// Pruebas para la lógica de la pestaña de proyectos.

describe("PestanaProyectos lógica", () => {
    it("debe filtrar proyectos correctamente", () => {
        const proyectos = [
            { id: "1", nombre: "P1", dueño: "a", compartido: false },
            { id: "2", nombre: "P2", dueño: "b", compartido: true },
        ];
        const filtrados = filtrarProyectos(proyectos, "compartidos");
        expect(filtrados.length).toBe(1);
        expect(filtrados[0].id).toBe("2");
    });
});
