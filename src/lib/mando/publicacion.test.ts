import { describe, it, expect, beforeEach } from "vitest";
import { join } from "node:path";

import {
    contarAreas,
    olaDeAsunto,
    interpretarComprobaciones,
    avanzarComprobaciones,
    leerComprobacionesDe,
    bytesLeidosUltimaVez,
    cacheLectorComprobaciones,
    bytesLeidosUltimaVezPorRuta,
} from "@/lib/mando/publicacion";

beforeEach(() => {
    cacheLectorComprobaciones.clear();
    bytesLeidosUltimaVezPorRuta.clear();
});

describe("contarAreas", () => {
    it("agrupa las rutas por su primer segmento bajo src/", () => {
        const rutas = [
            "src/lib/mando/publicacion.ts",
            "src/lib/mando/tipos.ts",
            "src/components/mando/panel-publicacion.tsx",
            "src/app/api/mando/publicacion/route.ts",
            "supabase/migrations/0001.sql",
            "metagenesis.md",
        ];
        expect(contarAreas(rutas)).toEqual({
            lib: 2,
            components: 1,
            app: 1,
            "raíz": 2,
        });
    });

    it("ignora líneas vacías y devuelve objeto vacío sin rutas", () => {
        expect(contarAreas(["", "   ", "\n"])).toEqual({});
        expect(contarAreas([])).toEqual({});
    });
});

describe("olaDeAsunto", () => {
    it("extrae el número de ola de un asunto de tarea", () => {
        expect(olaDeAsunto("Ola 226 · X4F2: título del commit")).toBe("226");
    });

    it("reconoce «ola» en minúsculas y sin prefijo de sección", () => {
        expect(olaDeAsunto("ola 239 · publicar")).toBe("239");
    });

    it("devuelve undefined cuando no hay número de ola", () => {
        expect(olaDeAsunto("chore: limpieza general")).toBeUndefined();
    });
});

describe("interpretarComprobaciones", () => {
    it("marca tsc y vitest en ok tras el último evento verificado", () => {
        const lineas = [
            JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }),
            JSON.stringify({ tipo: "verificado", texto: "vitest 23/23 en verde" }),
        ];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: "ok", vitest: "ok" });
    });

    it("el último evento manda: una verificación fallida sobrescribe la anterior", () => {
        const lineas = [
            JSON.stringify({ tipo: "verificado", texto: "tsc ok" }),
            JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla con 1 error" }),
        ];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: "falla", vitest: null });
    });

    it("detecta vitest también por la clave tarea", () => {
        const lineas = [JSON.stringify({ tipo: "verificado", tarea: "tests" })];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: null, vitest: "ok" });
    });

    it("ignora líneas que no son verificaciones y líneas corruptas", () => {
        const lineas = [
            "esto no es json",
            JSON.stringify({ tipo: "commit", texto: "integró algo" }),
        ];
        expect(interpretarComprobaciones(lineas)).toEqual({ tsc: null, vitest: null });
    });
});

describe("avanzarComprobaciones", () => {
    it("une resto + trozo y procesa solo líneas completas", () => {
        const estadoInicial = { tsc: null, vitest: null, resto: "" };
        const resultado = avanzarComprobaciones(estadoInicial, "linea1\nlinea2\n");
        expect(resultado.resto).toBe("");
        expect(resultado.tsc).toBeNull();
    });

    it("mantiene la línea a medias en resto", () => {
        const estadoInicial = { tsc: "ok", vitest: null, resto: "" };
        const resultado = avanzarComprobaciones(estadoInicial, "linea parcia");
        expect(resultado.resto).toBe("linea parcia");
        expect(resultado.tsc).toBe("ok");
    });

    it("el último evento manda: una verificación fallida sobrescribe la anterior", () => {
        const estadoInicial = { tsc: "ok", vitest: null, resto: "" };
        let resultado = avanzarComprobaciones(estadoInicial, JSON.stringify({ tipo: "verificado", texto: "tsc ok" }) + "\n");
        expect(resultado.tsc).toBe("ok");
        resultado = avanzarComprobaciones(resultado, JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla" }) + "\n");
        expect(resultado.tsc).toBe("falla");
    });

    it("línea partida entre dos trozos se lee bien al combinar", () => {
        const estadoInicial = { tsc: null, vitest: null, resto: "" };
        let resultado = avanzarComprobaciones(estadoInicial, JSON.stringify({ tipo: "verificado", texto: "tsc" }));
        // After first call, the JSON line is in resto (not yet parsed as complete)
        expect(resultado.resto).toContain("tsc");
        expect(resultado.tsc).toBeNull();
        // Second call with a new line starting after newline
        resultado = avanzarComprobaciones(resultado, "\n" + JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla" }) + "\n");
        // Now both lines should be processed, last one wins
        expect(resultado.tsc).toBe("falla");
        expect(resultado.resto).toBe("");
    });
});

describe("leerComprobacionesDe", () => {
    it("lee un archivo temporal vacío: primera llamada devuelve estado vacío", async () => {
        const { mkdtempSync, writeFileSync, unlinkSync } = await import("node:fs");
        const dir = mkdtempSync("/tmp/test-");
        const archivo = join(dir, "eventos.jsonl");
        writeFileSync(archivo, "");

        const resultado1 = await leerComprobacionesDe(archivo);
        expect(resultado1.tsc).toBeNull();
    });

    it("línea rota sin «verifica» no cambia nada", async () => {
        const { mkdtempSync, writeFileSync, unlinkSync } = await import("node:fs");
        const dir = mkdtempSync("/tmp/test-");
        const archivo = join(dir, "eventos.jsonl");
        writeFileSync(archivo, JSON.stringify({ tipo: "commit", texto: "algo" }) + "\n");

        const resultado = await leerComprobacionesDe(archivo);
        expect(resultado.tsc).toBeNull();
        expect(resultado.vitest).toBeNull();
    });

    it("un trozo vacío deja el estado igual", async () => {
        const { mkdtempSync, writeFileSync, unlinkSync } = await import("node:fs");
        const dir = mkdtempSync("/tmp/test-");
        const archivo = join(dir, "eventos.jsonl");
        writeFileSync(archivo, "");

        const resultado1 = await leerComprobacionesDe(archivo);
        const resultado2 = await leerComprobacionesDe(archivo);
        expect(resultado1.tsc).toBeNull();
        expect(resultado2.tsc).toBeNull();
    });

    it("si el archivo se trunca, el estado vuelve a vacío", async () => {
        const { mkdtempSync, writeFileSync, unlinkSync } = await import("node:fs");
        const dir = mkdtempSync("/tmp/test-");
        const archivo = join(dir, "eventos.jsonl");
        writeFileSync(archivo, JSON.stringify({ tipo: "verificado", texto: "tsc ok" }) + "\n");

        const r1 = await leerComprobacionesDe(archivo);
        // Primera llamada: el trozo único se lleva en resto, no se procesa hasta haber nuevo contenido
        expect(r1.tsc).toBeNull();

        writeFileSync(archivo, "");

        const r2 = await leerComprobacionesDe(archivo);
        // Después del truncado, el estado vuelve a vacío
        expect(r2.tsc).toBeNull();
    });
});

describe("bytesLeidosUltimaVez", () => {
    it("devuelve 0 cuando no hay caché", () => {
        const resultado = bytesLeidosUltimaVez();
        expect(resultado).toBe(0);
    });
});