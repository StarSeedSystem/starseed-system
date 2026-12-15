import { describe, expect, it } from "vitest";

import { PARA_CARPETA, explicarUsoDrive } from "@/lib/mando/drive-uso";

describe("PARA_CARPETA", () => {
    it("contiene descripciones para carpetas del memory root", () => {
        expect(PARA_CARPETA.memoria).toContain("Memoria viva");
        expect(PARA_CARPETA.medios).toContain("Medios grandes");
        expect(PARA_CARPETA.creaciones).toContain("Creaciones");
        expect(PARA_CARPETA.modelos).toContain("Modelos locales");
        expect(PARA_CARPETA.aprendizaje).toContain("Aprendizaje");
        expect(PARA_CARPETA.respaldos).toContain("Copias de seguridad");
        expect(PARA_CARPETA.verificaciones).toContain("Informes y evidencias");
    });

    it("contiene descripciones para carpetas del mando", () => {
        expect(PARA_CARPETA.informes).toContain("Informes de producción");
        expect(PARA_CARPETA.chats).toContain("Historiales de chat");
        expect(PARA_CARPETA.pasos).toContain("Registros de pasos");
    });

    it("contiene descripciones para carpetas frías", () => {
        expect(PARA_CARPETA.transfer).toContain("Paquetes git");
        expect(PARA_CARPETA.exports).toContain("Exportaciones");
        expect(PARA_CARPETA["aprendizaje-export"]).toContain("Exportaciones del aprendizaje");
        expect(PARA_CARPETA["aprendizaje-corpus"]).toContain("Corpus de aprendizaje");
        expect(PARA_CARPETA["opencode-logs"]).toContain("Registros de las sesiones");
    });

    it("contiene descripciones para carpetas del Maggabit", () => {
        expect(PARA_CARPETA.versiones).toContain("Versiones diarias");
        expect(PARA_CARPETA.instaladores).toContain("Instaladores");
        expect(PARA_CARPETA["canal-pruebas"]).toContain("Canal de pruebas");
        expect(PARA_CARPETA["servidor-local"]).toContain("Instalador del servidor local");
        expect(PARA_CARPETA.trabajo).toContain("Imagen de trabajo");
        expect(PARA_CARPETA.boveda).toContain("Bóveda cifrada");
        expect(PARA_CARPETA.manifiesto).toContain("Manifiesto de estado");
    });

    it("no está vacío y todas las claves tienen descripción", () => {
        expect(Object.keys(PARA_CARPETA).length).toBeGreaterThan(0);
        for (const [, descripcion] of Object.entries(PARA_CARPETA)) {
            expect(descripcion).toBeTruthy();
            expect(descripcion.length).toBeGreaterThan(0);
        }
    });
});

describe("explicarUsoDrive", () => {
    const GB = 1024 ** 3;
    const TB = 1024 ** 4;

    it("devuelve resumen sin cuota cuando cuota es null", () => {
        const resultado = explicarUsoDrive({ cuota: null, carpetas: [{ nombre: "memoria", bytes: 100 * GB }] });
        expect(resultado.resumen).toBe(
            "No se pudo medir la cuota del Drive; se muestra solo lo que ocupan las carpetas conocidas."
        );
    });

    it("devuelve resumen sin cuota cuando cuota.total es 0", () => {
        const resultado = explicarUsoDrive({ cuota: { usado: 0, total: 0 }, carpetas: [] });
        expect(resultado.resumen).toBe(
            "No se pudo medir la cuota del Drive; se muestra solo lo que ocupan las carpetas conocidas."
        );
    });

    it("formatea resumen con cuota en TB y porcentaje con coma decimal", () => {
        const resultado = explicarUsoDrive({
            cuota: { usado: 800 * GB, total: 2 * TB },
            carpetas: [],
        });
        expect(resultado.resumen).toBe("Usas 0,8 TB de 2,0 TB (40,0 %).");
    });

    it("formatea resumen con cuota en GB cuando es menor a 1 TB", () => {
        const resultado = explicarUsoDrive({
            cuota: { usado: 500 * GB, total: 1000 * GB },
            carpetas: [],
        });
        expect(resultado.resumen).toBe("Usas 500,0 GB de 1000,0 GB (50,0 %).");
    });

    it("ordena filas por bytes descendente", () => {
        const resultado = explicarUsoDrive({
            cuota: null,
            carpetas: [
                { nombre: "pequena", bytes: 100 * GB },
                { nombre: "grande", bytes: 500 * GB },
                { nombre: "mediana", bytes: 300 * GB },
            ],
        });
        expect(resultado.filas.map((f) => f.nombre)).toEqual(["grande", "mediana", "pequena"]);
    });

    it("calcula porcentaje sobre total medido (suma de carpetas)", () => {
        const resultado = explicarUsoDrive({
            cuota: null,
            carpetas: [
                { nombre: "a", bytes: 300 * GB },
                { nombre: "b", bytes: 200 * GB },
                { nombre: "c", bytes: 500 * GB },
            ],
        });
        // Total = 1000 GB
        expect(resultado.filas[0].porcentaje).toBe(50.0); // c = 500/1000
        expect(resultado.filas[1].porcentaje).toBe(30.0); // a = 300/1000
        expect(resultado.filas[2].porcentaje).toBe(20.0); // b = 200/1000
    });

    it("usa 'Sin descripción todavía' para carpetas desconocidas", () => {
        const resultado = explicarUsoDrive({
            cuota: null,
            carpetas: [{ nombre: "desconocida", bytes: 100 * GB }],
        });
        expect(resultado.filas[0].para).toBe("Sin descripción todavía");
    });

    it("usa descripción de PARA_CARPETA para carpetas conocidas", () => {
        const resultado = explicarUsoDrive({
            cuota: null,
            carpetas: [{ nombre: "memoria", bytes: 100 * GB }],
        });
        expect(resultado.filas[0].para).toBe(PARA_CARPETA.memoria);
    });

    it("descarta bytes negativos y suma a sinMedir", () => {
        const resultado = explicarUsoDrive({
            cuota: null,
            carpetas: [
                { nombre: "valida", bytes: 100 * GB },
                { nombre: "negativa", bytes: -50 * GB },
            ],
        });
        expect(resultado.filas.length).toBe(1);
        expect(resultado.filas[0].nombre).toBe("valida");
        expect(resultado.sinMedir).toBe(50 * GB);
    });

    it("descarta bytes no numéricos (NaN, Infinity) y suma a sinMedir", () => {
        const resultado = explicarUsoDrive({
            cuota: null,
            carpetas: [
                { nombre: "valida", bytes: 100 * GB },
                { nombre: "nan", bytes: NaN },
                { nombre: "inf", bytes: Infinity },
                { nombre: "menosinf", bytes: -Infinity },
            ],
        });
        expect(resultado.filas.length).toBe(1);
        expect(resultado.sinMedir).toBe(0); // NaN e Infinity no se suman como negativos
    });

    it("limita a 12 filas y agrega fila 'Otras'", () => {
        const carpetas = Array.from({ length: 15 }, (_, i) => ({
            nombre: `carpeta${i}`,
            bytes: (15 - i) * GB,
        }));
        const resultado = explicarUsoDrive({ cuota: null, carpetas });
        expect(resultado.filas.length).toBe(13); // 12 + "Otras"
        expect(resultado.filas[12].nombre).toBe("Otras");
        expect(resultado.filas[12].bytes).toBeGreaterThan(0);
    });

    it("no agrega fila 'Otras' si hay 12 o menos carpetas", () => {
        const carpetas = Array.from({ length: 12 }, (_, i) => ({
            nombre: `carpeta${i}`,
            bytes: (12 - i) * GB,
        }));
        const resultado = explicarUsoDrive({ cuota: null, carpetas });
        expect(resultado.filas.length).toBe(12);
        expect(resultado.filas.every((f) => f.nombre !== "Otras")).toBe(true);
    });

    it("agrega aviso 'El Drive está casi lleno' cuando usado/total >= 0.9", () => {
        const resultado = explicarUsoDrive({
            cuota: { usado: 1900 * GB, total: 2 * TB }, // 95%
            carpetas: [],
        });
        expect(resultado.avisos).toContain("El Drive está casi lleno.");
    });

    it("no agrega aviso 'casi lleno' cuando usado/total < 0.9", () => {
        const resultado = explicarUsoDrive({
            cuota: { usado: 1700 * GB, total: 2 * TB }, // 85%
            carpetas: [],
        });
        expect(resultado.avisos).not.toContain("El Drive está casi lleno.");
    });

    it("agrega aviso 'Las carpetas suman más de lo que dice la cuota' cuando suma supera usado", () => {
        const resultado = explicarUsoDrive({
            cuota: { usado: 500 * GB, total: 2 * TB },
            carpetas: [
                { nombre: "a", bytes: 400 * GB },
                { nombre: "b", bytes: 200 * GB }, // suma = 600 > 500
            ],
        });
        expect(resultado.avisos).toContain("Las carpetas suman más de lo que dice la cuota; revisa la medición.");
    });

    it("no agrega aviso de suma cuando total medido <= usado de cuota", () => {
        const resultado = explicarUsoDrive({
            cuota: { usado: 1000 * GB, total: 2 * TB },
            carpetas: [
                { nombre: "a", bytes: 400 * GB },
                { nombre: "b", bytes: 200 * GB }, // suma = 600 <= 1000
            ],
        });
        expect(resultado.avisos).not.toContain("Las carpetas suman más de lo que dice la cuota; revisa la medición.");
    });

    it("no falla con entrada vacía", () => {
        const resultado = explicarUsoDrive({});
        expect(resultado.resumen).toBe(
            "No se pudo medir la cuota del Drive; se muestra solo lo que ocupan las carpetas conocidas."
        );
        expect(resultado.filas).toEqual([]);
        expect(resultado.sinMedir).toBe(0);
        expect(resultado.avisos).toEqual([]);
    });

    it("no falla con carpetas undefined", () => {
        const resultado = explicarUsoDrive({ cuota: { usado: 100 * GB, total: 2 * TB } });
        expect(resultado.filas).toEqual([]);
    });

    it("fila 'Otras' tiene descripción genérica", () => {
        const carpetas = Array.from({ length: 13 }, (_, i) => ({
            nombre: `carpeta${i}`,
            bytes: (13 - i) * GB,
        }));
        const resultado = explicarUsoDrive({ cuota: null, carpetas });
        const otras = resultado.filas.find((f) => f.nombre === "Otras");
        expect(otras?.para).toBe("Carpetas adicionales no listadas individualmente");
    });
});