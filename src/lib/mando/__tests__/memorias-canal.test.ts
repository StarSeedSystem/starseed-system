import { describe, expect, it } from "vitest";

import {
    clasificarPorNivel,
    ordenarPorPrioridad,
    filtrarPorCanal,
    agruparPorNivelYPrioridad,
    NIVELES_PRIORIDAD,
    esRutaSegura,
    formatearTamano,
} from "../memorias-canal";

describe("memorias-canal", () => {
    const archivosEjemplo = [
        {
            ruta: "starseed_memory_root/directores/A1/instrucciones.md",
            tamano: 1024,
            actualizado: "2026-12-01T10:00:00.000Z",
            titulo: "Instrucciones A1",
            resumen: "Resumen de A1",
            vinculos: [],
            etiquetas: [],
        },
        {
            ruta: "starseed_memory_root/soul/principios.md",
            tamano: 2048,
            actualizado: "2026-11-15T08:00:00.000Z",
            titulo: "Principios",
            resumen: "Resumen de principios",
            vinculos: [],
            etiquetas: [],
        },
        {
            ruta: "starseed_memory_root/ego/foco.md",
            tamano: 512,
            actualizado: "2026-12-10T14:30:00.000Z",
            titulo: "Foco",
            resumen: "Resumen de foco",
            vinculos: [],
            etiquetas: [],
        },
        {
            ruta: "starseed_memory_root/memory/roadmap.md",
            tamano: 4096,
            actualizado: "2026-12-05T09:00:00.000Z",
            titulo: "Roadmap",
            resumen: "Roadmap del proyecto",
            vinculos: [],
            etiquetas: [],
        },
        {
            ruta: "starseed_memory_root/tasks/tarea-1212.md",
            tamano: 256,
            actualizado: "2026-12-12T12:00:00.000Z",
            titulo: "Tarea 1212",
            resumen: "Ejemplo de tarea",
            vinculos: [],
            etiquetas: [],
        },
        {
            ruta: "starseed_memory_root/logs/actividad.log",
            tamano: 768,
            actualizado: "2026-12-11T16:00:00.000Z",
            titulo: "Actividad",
            resumen: "Log de actividad",
            vinculos: [],
            etiquetas: [],
        },
        {
            ruta: "starseed_memory_root/ola/O1212.md",
            tamano: 1536,
            actualizado: "2026-12-10T08:00:00.000Z",
            titulo: "Ola 1212",
            resumen: "Estado de la ola",
            vinculos: [],
            etiquetas: [],
        },
    ];

    describe("clasificarPorNivel", () => {
        it("clasifica archivos en /directores/ como 'ego'", () => {
            expect(clasificarPorNivel(archivosEjemplo[0], "principal")).toBe("ego");
        });

        it("clasifica archivos en /soul/ como 'alma'", () => {
            expect(clasificarPorNivel(archivosEjemplo[1], "principal")).toBe("alma");
        });

        it("clasifica archivos en /ego/ como 'ego'", () => {
            expect(clasificarPorNivel(archivosEjemplo[2], "principal")).toBe("ego");
        });

        it("clasifica archivos en /memory/ como 'memoria'", () => {
            expect(clasificarPorNivel(archivosEjemplo[3], "principal")).toBe("memoria");
        });

        it("clasifica archivos en /tasks/ como 'tareas'", () => {
            expect(clasificarPorNivel(archivosEjemplo[4], "principal")).toBe("tareas");
        });

        it("clasifica archivos en /logs/ como 'registros'", () => {
            expect(clasificarPorNivel(archivosEjemplo[5], "principal")).toBe("registros");
        });

        it("clasifica archivos con 'ola' en el nombre como 'memoria'", () => {
            expect(clasificarPorNivel(archivosEjemplo[6], "principal")).toBe("memoria");
        });
    });

    describe("NIVELES_PRIORIDAD", () => {
        it("define el orden correcto de prioridad", () => {
            expect(NIVELES_PRIORIDAD).toEqual(["alma", "ego", "memoria", "tareas", "registros"]);
        });
    });

    describe("ordenarPorPrioridad", () => {
        it("ordena archivos por nivel de prioridad primero", () => {
            const ordenados = ordenarPorPrioridad(archivosEjemplo, "principal");
            const nivelesEnOrden = ordenados.map((a) => clasificarPorNivel(a, "principal"));
            const indicesAlma = nivelesEnOrden.map((n, i) => (n === "alma" ? i : -1)).filter((i) => i >= 0);
            const indicesEgo = nivelesEnOrden.map((n, i) => (n === "ego" ? i : -1)).filter((i) => i >= 0);
            const indicesMemoria = nivelesEnOrden.map((n, i) => (n === "memoria" ? i : -1)).filter((i) => i >= 0);

            if (indicesAlma.length > 0 && indicesEgo.length > 0) {
                expect(indicesAlma[0]).toBeLessThan(indicesEgo[0]);
            }
            if (indicesEgo.length > 0 && indicesMemoria.length > 0) {
                expect(indicesEgo[0]).toBeLessThan(indicesMemoria[0]);
            }
        });

        it("mantiene el orden cronológico descendente dentro de cada nivel", () => {
            const dosAlma = [
                {
                    ruta: "starseed_memory_root/soul/principios.md",
                    tamano: 1024,
                    actualizado: "2026-12-01T10:00:00.000Z",
                    titulo: "Principios",
                    resumen: "Resumen",
                    vinculos: [],
                    etiquetas: [],
                },
                {
                    ruta: "starseed_memory_root/soul/identidad.md",
                    tamano: 1024,
                    actualizado: "2026-12-02T10:00:00.000Z",
                    titulo: "Identidad",
                    resumen: "Resumen",
                    vinculos: [],
                    etiquetas: [],
                },
            ];
            const ordenados = ordenarPorPrioridad(dosAlma, "principal");
            expect(ordenados[0].actualizado).toBe("2026-12-02T10:00:00.000Z");
            expect(ordenados[1].actualizado).toBe("2026-12-01T10:00:00.000Z");
        });
    });

    describe("filtrarPorCanal", () => {
        it("devuelve todos los archivos para 'principal'", () => {
            const resultado = filtrarPorCanal(archivosEjemplo, "principal");
            expect(resultado.length).toBe(archivosEjemplo.length);
        });
    });

    describe("agruparPorNivelYPrioridad", () => {
        it("agrupa archivos por nivel", () => {
            const entradas = agruparPorNivelYPrioridad(archivosEjemplo);
            const niveles = entradas.map((e) => e.nivel);
            expect(niveles).toEqual(NIVELES_PRIORIDAD);
        });

        it("calcula el total correcto de archivos por nivel", () => {
            const entradas = agruparPorNivelYPrioridad(archivosEjemplo);
            const alma = entradas.find((e) => e.nivel === "alma");
            expect(alma?.total).toBe(1);
        });

        it("calcula el tamanoTotal correcto", () => {
            const entradas = agruparPorNivelYPrioridad(archivosEjemplo);
            const memoria = entradas.find((e) => e.nivel === "memoria");
            const tamanoEsperado = archivosEjemplo.filter((a) => a.ruta.includes("memory/") || a.ruta.includes("/ola/")).reduce((s, a) => s + a.tamano, 0);
            expect(memoria?.tamanoTotal).toBe(tamanoEsperado);
        });

        it("incluye titulo y tamano en cada archivo", () => {
            const entradas = agruparPorNivelYPrioridad(archivosEjemplo);
            const archivos = entradas.flatMap((e) => e.archivos);
            expect(archivos.every((a) => a.ruta && a.titulo && typeof a.tamano === "number")).toBe(true);
        });
    });

    describe("esRutaSegura", () => {
        it("acepta rutas válidas relativas al repo", () => {
            expect(esRutaSegura("starseed_memory_root/logs.md")).toBe(true);
            expect(esRutaSegura("memory/state.md")).toBe(true);
            expect(esRutaSegura("src/lib/mando/memorias-canal.ts")).toBe(true);
        });

        it("rechaza rutas con '..' (traversal)", () => {
            expect(esRutaSegura("../etc/passwd")).toBe(false);
            expect(esRutaSegura("starseed_memory_root/../.env")).toBe(false);
        });

        it("rechaza rutas absolutas del disco", () => {
            expect(esRutaSegura("/etc/passwd")).toBe(false);
            expect(esRutaSegura("C:/Users/test/file.md")).toBe(false);
        });

        it("rechaza rutas con secretos", () => {
            expect(esRutaSegura("starseed_memory_root/.env")).toBe(false);
            expect(esRutaSegura("path/to/token.json")).toBe(false);
            expect(esRutaSegura("path/to/secret.key")).toBe(false);
        });

        it("rechaza cadenas vacías o nulas", () => {
            expect(esRutaSegura("")).toBe(false);
            expect(esRutaSegura(null as unknown as string)).toBe(false);
            expect(esRutaSegura(undefined as unknown as string)).toBe(false);
        });

        it("rechaza rutas muy largas", () => {
            const larga = "a".repeat(600);
            expect(esRutaSegura(larga)).toBe(false);
        });

        it("rechaza rutas con caracteres nulos", () => {
            expect(esRutaSegura("file\0name.md")).toBe(false);
        });
    });

    describe("formatearTamano", () => {
        it("formatea bytes pequeños", () => {
            expect(formatearTamano(512)).toBe("512 B");
        });

        it("formatea kilobytes", () => {
            expect(formatearTamano(1536)).toBe("1.5 KB");
        });

        it("formatea megabytes", () => {
            expect(formatearTamano(2 * 1024 * 1024)).toBe("2.0 MB");
        });
    });
});
