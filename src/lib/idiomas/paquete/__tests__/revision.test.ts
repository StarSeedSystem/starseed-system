import { beforeEach, describe, it, expect } from "vitest";
import {
    pendientes,
    marcarRevisada,
    marcarVariasRevisadas,
    editarYRevisar,
    marcadoresDe,
    avance,
    puedeCompartirComoRevisado,
} from "../revision";
import {
    PaqueteIdioma,
    construirPaquete,
    inyectarCrypto,
} from "../formato";

const cryptoMock = {
    subtle: {
        async digest(_algorithm: "SHA-256", data: ArrayBuffer): Promise<ArrayBuffer> {
            const view = new Uint8Array(data);
            let hash = 0;
            for (let i = 0; i < view.length; i++) {
                hash = (hash * 31 + view[i]) >>> 0;
            }
            const buffer = new ArrayBuffer(32);
            const out = new Uint8Array(buffer);
            for (let i = 0; i < 32; i++) {
                out[i] = (hash >> (i % 8)) & 0xff;
            }
            return buffer;
        },
    },
};

beforeEach(() => {
    inyectarCrypto(cryptoMock);
});

function paqueteEjemplo(): PaqueteIdioma {
    return {
        formato: "starseed-idioma",
        version: 1,
        codigo: "es-ES",
        nombre: "Español",
        dir: "ltr",
        autor: { nombre: "Test" },
        creado: "2026-01-01T00:00:00.000Z",
        revisado: { estado: "automatico" as const },
        licencia: "MIT",
        base: "es",
        entradas: {
            hola: "Hola {nombre}",
            adios: "Adiós %s",
            gracias: "Gracias {{x}}",
            bienvenida: "Bienvenido/a",
        },
        hash: "abc123",
    };
}

describe("pendientes", () => {
    it("devuelve claves con estado automatico ordenadas alfabeticamente", () => {
        const p = paqueteEjemplo();
        const result = pendientes(p);
        expect(result).toEqual(["adios", "bienvenida", "gracias", "hola"]);
    });

    it("devuelve claves vacio cuando todo esta revisado", () => {
        const p = {
            ...paqueteEjemplo(),
            entradasRevisadas: {
                hola: { estado: "revisado" as const, por: "Tester", fecha: "2026-01-01" },
                adios: { estado: "revisado" as const, por: "Tester", fecha: "2026-01-01" },
                gracias: { estado: "revisado" as const, por: "Tester", fecha: "2026-01-01" },
                bienvenida: { estado: "revisado" as const, por: "Tester", fecha: "2026-01-01" },
            },
            entradas: { hola: "Hola", adios: "Adiós", gracias: "Gracias", bienvenida: "Bienvenido" },
        };
        const result = pendientes(p);
        expect(result).toEqual([]);
    });

    it("devuelve claves sin campo revisado en entrada", () => {
        const p = {
            ...paqueteEjemplo(),
            entradas: { solo_una: "Valor" },
        };
        const result = pendientes(p);
        expect(result).toEqual(["solo_una"]);
    });
});

describe("marcarRevisada", () => {
    it("marca una clave como revisada devolviendo nuevo paquete", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        const result = marcarRevisada(p, "hola", "Tester", ahora);
        expect(result.entradas["hola"]).toBe("Hola {nombre}");
        const entries = (result as any).entradasRevisadas;
        expect(entries["hola"].estado).toBe("revisado");
        expect(entries["hola"].por).toBe("Tester");
    });

    it("no modifica el paquete original", () => {
        const p = paqueteEjemplo();
        const pOriginal = { ...p, entradas: { ...p.entradas } };
        const ahora = Date.now();
        marcarRevisada(p, "hola", "Tester", ahora);
        expect(p).toEqual(pOriginal);
    });

    it("no cambia nada si la clave no existe", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        const result = marcarRevisada(p, "inexistente", "Tester", ahora);
        expect(result).toEqual(p);
    });

    it("actualiza fecha de revision correctamente", () => {
        const p = paqueteEjemplo();
        const ahora = 1704067200000;
        const result = marcarRevisada(p, "hola", "Tester", ahora);
        const entries = (result as any).entradasRevisadas;
        expect(entries["hola"].fecha).toBe(ahora.toString());
    });
});

describe("marcarVariasRevisadas", () => {
    it("marca multiples claves como revisadas", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        const result = marcarVariasRevisadas(p, ["hola", "adios"] as const, "Tester", ahora);
        const entries = (result as any).entradasRevisadas;
        expect(entries["hola"].estado).toBe("revisado");
        expect(entries["adios"].estado).toBe("revisado");
        expect(entries["hola"].por).toBe("Tester");
    });

    it("maneja claves inexistentes sin error", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        const result = marcarVariasRevisadas(p, ["hola", "no_existe"] as const, "Tester", ahora);
        const entries = (result as any).entradasRevisadas;
        expect(entries["hola"].estado).toBe("revisado");
    });
});

describe("marcadoresDe", () => {
    it("extrae marcadores de variable ordenados sin repetir", () => {
        const texto = "Hola {nombre}, {nombre} y %s";
        const result = marcadoresDe(texto);
        expect(result).toEqual(["%s", "{nombre}"]);
    });

    it("devuelve array vacio si no hay marcadores", () => {
        const texto = "Hola mundo";
        const result = marcadoresDe(texto);
        expect(result).toEqual([]);
    });

    it("detecta marcadores dobles {{x}}", () => {
        const texto = "Gracias {{x}} y {{y}} {{x}}";
        const result = marcadoresDe(texto);
        expect(result).toEqual(["{{x}}", "{{y}}"]);
    });

    it("detecta combinacion de tipos de marcadores", () => {
        const texto = "{a} %s {{b}} {a}";
        const result = marcadoresDe(texto);
        expect(result).toEqual(["%s", "{a}", "{{b}}"]);
    });
});

describe("editarYRevisar", () => {
    it("cambia el texto y marca como revisado", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        const result = editarYRevisar(p, "hola", "Hola {nombre} actualizado", "Tester", ahora);
        expect(result.entradas["hola"]).toBe("Hola {nombre} actualizado");
        const entries = (result as any).entradasRevisadas;
        expect(entries["hola"].estado).toBe("revisado");
        expect(entries["hola"].por).toBe("Tester");
    });

    it("lanza error si marcadores no coinciden", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        expect(() => editarYRevisar(p, "hola", "Hola mundo", "Tester", ahora)).toThrow(/Los marcadores no coinciden/);
    });

    it("lanza error si faltan marcadores", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        expect(() => editarYRevisar(p, "hola", "Hola {nombre} {extra}", "Tester", ahora)).toThrow(/Los marcadores no coinciden/);
    });

    it("no lanza error si los marcadores coinciden exactamente", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        const result = editarYRevisar(p, "hola", "Hola {nombre}", "Tester", ahora);
        expect(result.entradas["hola"]).toBe("Hola {nombre}");
    });

    it("lanza error si clave no existe", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        expect(() => editarYRevisar(p, "inexistente", "Valor", "Tester", ahora)).toThrow("Clave inexistente");
    });

    it("no cambia el texto si es igual al original", () => {
        const p = paqueteEjemplo();
        const ahora = Date.now();
        const result = editarYRevisar(p, "hola", "Hola {nombre}", "Tester", ahora);
        expect(result.entradas["hola"]).toBe("Hola {nombre}");
    });
});

describe("avance", () => {
    it("calcula porcentaje de avance correctamente", () => {
        const p = paqueteEjemplo();
        const result = avance(p);
        expect(result.total).toBe(4);
        expect(result.revisadas).toBe(0);
        expect(result.porcentaje).toBe(0);
    });

    it("calcula avance parcial", () => {
        const p = {
            ...paqueteEjemplo(),
            entradasRevisadas: { hola: { estado: "revisado" as const, por: "Tester", fecha: "2026-01-01" } },
            entradas: {
                hola: "Valor 1",
                adios: "Valor 2",
                gracias: "Valor 3",
                bienvenida: "Valor 4",
            },
        };
        const result = avance(p);
        expect(result.total).toBe(4);
        expect(result.revisadas).toBe(1);
        expect(result.porcentaje).toBe(25);
    });

    it("devuelve 0 si total es 0", () => {
        const p = {
            ...paqueteEjemplo(),
            entradas: {},
        };
        const result = avance(p);
        expect(result.total).toBe(0);
        expect(result.revisadas).toBe(0);
        expect(result.porcentaje).toBe(0);
    });

    it("redondea porcentaje correctamente", () => {
        const p = {
            ...paqueteEjemplo(),
            entradasRevisadas: {
                hola: { estado: "revisado" as const },
                adios: { estado: "revisado" as const },
                gracias: { estado: "revisado" as const },
            },
        };
        const result = avance(p);
        expect(result.total).toBe(4);
        expect(result.revisadas).toBe(3);
        expect(result.porcentaje).toBe(75);
    });
});

describe("puedeCompartirComoRevisado", () => {
    it("retorna true cuando el avance es >= umbral", () => {
        const p = {
            ...paqueteEjemplo(),
            entradasRevisadas: {
                hola: { estado: "revisado" as const },
                adios: { estado: "revisado" as const },
                gracias: { estado: "revisado" as const },
                bienvenida: { estado: "revisado" as const },
            },
        };
        expect(puedeCompartirComoRevisado(p, 100)).toBe(true);
    });

    it("usa umbral por defecto de 100", () => {
        const p = {
            ...paqueteEjemplo(),
            entradasRevisadas: {
                hola: { estado: "revisado" as const },
                adios: { estado: "revisado" as const },
                gracias: { estado: "revisado" as const },
                bienvenida: { estado: "revisado" as const },
            },
        };
        const result = puedeCompartirComoRevisado(p);
        expect(result).toBe(true);
    });

    it("retorna false cuando el avance es < umbral", () => {
        const p = {
            ...paqueteEjemplo(),
            entradasRevisadas: {
                hola: { estado: "revisado" as const },
            },
        };
        expect(puedeCompartirComoRevisado(p, 100)).toBe(false);
    });
});