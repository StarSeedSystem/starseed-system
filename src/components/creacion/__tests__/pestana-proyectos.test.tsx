import { describe, it, expect } from "vitest";
import {
    filtrarProyectos,
    type ProyectoConEstado,
    type FiltroProyecto,
} from "../pestana-proyectos";

describe("PestanaProyectos lógica", () => {
    const crearProyecto = (overrides: Partial<ProyectoConEstado> = {}): ProyectoConEstado => ({
        id: "1",
        nombre: "Proyecto 1",
        compartido: false,
        visibilidad: "privada",
        tipo: "personal",
        slug: "p1",
        version: 1,
        creadoEn: "2024-01-01",
        actualizadoEn: "2024-01-01",
        archivado: false,
        ownerRef: { kind: "user", id: "a" },
        permisos: { lectura: [], escritura: [], admin: ["a"] },
        participantes: [],
        areasTrabajo: [],
        hitos: [],
        ajustes: { notificaciones: true, calendario: true },
        disenoVinculado: null,
        descripcion: "",
        ...overrides,
    });

    describe("filtrarProyectos", () => {
        it("debe devolver todos los proyectos con filtro 'todos'", () => {
            const proyectos = [
                crearProyecto({ id: "1", compartido: false }),
                crearProyecto({ id: "2", compartido: true }),
                crearProyecto({ id: "3", visibilidad: "publica" }),
            ];
            const filtrados = filtrarProyectos(proyectos, "todos");
            expect(filtrados.length).toBe(3);
        });

        it("debe filtrar solo proyectos propios con filtro 'mios'", () => {
            const proyectos = [
                crearProyecto({ id: "1", compartido: false }),
                crearProyecto({ id: "2", compartido: true }),
                crearProyecto({ id: "3", compartido: false }),
            ];
            const filtrados = filtrarProyectos(proyectos, "mios");
            expect(filtrados.length).toBe(2);
            expect(filtrados.every((p) => !p.compartido)).toBe(true);
        });

        it("debe filtrar solo proyectos compartidos con filtro 'compartidos'", () => {
            const proyectos = [
                crearProyecto({ id: "1", compartido: false }),
                crearProyecto({ id: "2", compartido: true }),
                crearProyecto({ id: "3", compartido: true }),
            ];
            const filtrados = filtrarProyectos(proyectos, "compartidos");
            expect(filtrados.length).toBe(2);
            expect(filtrados.every((p) => p.compartido)).toBe(true);
        });

        it("debe filtrar solo proyectos públicos con filtro 'publicos'", () => {
            const proyectos = [
                crearProyecto({ id: "1", visibilidad: "privada" }),
                crearProyecto({ id: "2", visibilidad: "publica" }),
                crearProyecto({ id: "3", visibilidad: "compartida" }),
            ];
            const filtrados = filtrarProyectos(proyectos, "publicos");
            expect(filtrados.length).toBe(1);
            expect(filtrados[0].visibilidad).toBe("publica");
        });

        it("debe filtrar por área con filtro 'por-area'", () => {
            const proyectos = [
                crearProyecto({ id: "1", tipo: "personal" }),
                crearProyecto({ id: "2", tipo: "politica" }),
                crearProyecto({ id: "3", tipo: "personal" }),
            ];
            const filtrados = filtrarProyectos(proyectos, "por-area", "personal");
            expect(filtrados.length).toBe(2);
            expect(filtrados.every((p) => p.tipo === "personal")).toBe(true);
        });

        it("debe devolver array vacío si el área no coincide", () => {
            const proyectos = [
                crearProyecto({ id: "1", tipo: "personal" }),
                crearProyecto({ id: "2", tipo: "politica" }),
            ];
            const filtrados = filtrarProyectos(proyectos, "por-area", "educacion");
            expect(filtrados.length).toBe(0);
        });

        it("debe filtrar por dueño con filtro 'por-dueno'", () => {
            const proyectos = [
                crearProyecto({ id: "1", ownerRef: { kind: "user", id: "a" } }),
                crearProyecto({ id: "2", ownerRef: { kind: "user", id: "b" } }),
                crearProyecto({ id: "3", ownerRef: { kind: "user", id: "a" } }),
            ];
            const filtrados = filtrarProyectos(proyectos, "por-dueno", undefined, "a");
            expect(filtrados.length).toBe(2);
            expect(filtrados.every((p) => p.ownerRef.id === "a")).toBe(true);
        });

        it("debe devolver array vacío si el dueño no coincide", () => {
            const proyectos = [
                crearProyecto({ id: "1", ownerRef: { kind: "user", id: "a" } }),
            ];
            const filtrados = filtrarProyectos(proyectos, "por-dueno", undefined, "b");
            expect(filtrados.length).toBe(0);
        });

        it("debe ignorar filtro de área si no se proporciona", () => {
            const proyectos = [
                crearProyecto({ id: "1", tipo: "personal" }),
                crearProyecto({ id: "2", tipo: "politica" }),
            ];
            const filtrados = filtrarProyectos(proyectos, "por-area");
            expect(filtrados.length).toBe(2);
        });

        it("debe ignorar filtro de dueño si no se proporciona", () => {
            const proyectos = [
                crearProyecto({ id: "1", ownerRef: { kind: "user", id: "a" } }),
            ];
            const filtrados = filtrarProyectos(proyectos, "por-dueno");
            expect(filtrados.length).toBe(1);
        });
    });
});