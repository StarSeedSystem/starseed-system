import { describe, it, expect } from "vitest";
import { tmpdir } from "os";
import { mkdtempSync, writeFileSync, unlinkSync } from "fs";
import { join } from "path";

import { contarAreas, olaDeAsunto, interpretarComprobaciones, avanzarComprobaciones, leerComprobacionesDe } from "@/lib/mando/publicacion";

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
    it("procesa un trozo completo con newline y devuelve estado actualizado", () => {
        const estadoInicial = { tsc: null, vitest: null, resto: "" };
        const trozo = JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }) + "\n";
        const resultado = avanzarComprobaciones(estadoInicial, trozo);
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBeNull();
        expect(resultado.resto).toBe("");
    });

    it("una verificación fallida sobrescribe la anterior en el mismo trozo", () => {
        const estadoInicial = { tsc: "ok", vitest: null, resto: "" };
        const trozo = JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla con 1 error" }) + "\n";
        const resultado = avanzarComprobaciones(estadoInicial, trozo);
        expect(resultado.tsc).toBe("falla");
        expect(resultado.vitest).toBeNull();
    });

    it("mantiene el último evento cuando hay múltiples líneas en un trozo", () => {
        const estadoInicial = { tsc: "ok", vitest: "ok", resto: "" };
        const trozos = [
            JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }) + "\n" + JSON.stringify({ tipo: "verificado", texto: "vitest 23/23 en verde" }),
        ];
        let resultado = estadoInicial;
        for (const trozo of trozos) {
            resultado = avanzarComprobaciones(resultado, trozo);
        }
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBe("ok");
    });

    it("una línea partida entre dos trozos se lea bien", () => {
        const estadoInicial = { tsc: null, vitest: null, resto: "" };
        const trozo1 = JSON.stringify({ tipo: "verificado", texto: "tsc en" }) + "\n";
        const trozo2 = " verde" + JSON.stringify({ tipo: "verificado", texto: "vitest ok" }) + "\n";
        let resultado = avancarComprobaciones(estadoInicial, trozo1);
        expect(resultado.resto).toContain("tsc en");
        expect(resultado.tsc).toBeNull();
        resultado = avancarComprobaciones(resultado, trozo2);
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBeNull();
    });

    it("una línea rota sin «verifica» no cambia nada", () => {
        const estadoInicial = { tsc: "ok", vitest: "ok", resto: "" };
        const trozo = "esto no es json";
        const resultado = avanzarComprobaciones(estadoInicial, trozo);
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBe("ok");
        expect(resultado.resto).toBe("");
    });

    it("un trozo vacío deja el estado igual", () => {
        const estadoInicial = { tsc: "falla", vitest: "falla", resto: "hola" };
        const resultado = avanzarComprobaciones(estadoInicial, "");
        expect(resultado.tsc).toBe("falla");
        expect(resultado.vitest).toBe("falla");
        expect(resultado.resto).toBe("hola");
    });
});

describe("leerComprobacionesDe", () => {
    it("primera llamada lee el archivo desde el principio", async () => {
        const tmpDir = mkdtempSync(join(tmpdir, "test-"));
        const rutaTemp = join(tmpDir, "eventos.jsonl");
        writeFileSync(rutaTemp, JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }) + "\n");
        const resultado = await leerComprobacionesDe(rutaTemp);
        expect(resultado.tsc).toBe("ok");
        expect(resultado.vitest).toBeNull();
    });

    it("segunda llamada lee solo los bytes añadidos", async () => {
        const tmpDir = mkdtempSync(join(tmpdir, "test-"));
        const rutaTemp = join(tmpDir, "eventos.jsonl");
        writeFileSync(rutaTemp, JSON.stringify({ tipo: "verificado", texto: "tsc en verde" }) + "\n");
        await leerComprobacionesDe(rutaTemp);
        writeFileSync(rutaTemp, JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla" }) + "\n", { flag: "a" });
        const resultado = await leerComprobacionesDe(rutaTemp);
        expect(resultado.tsc).toBe("falla");
        expect(resultado.vitest).toBeNull();
    });

    it("línea partida entre dos llamadas se lee bien", async () => {
        const tmpDir = mkdtempSync(join(tmpdir, "test-"));
        const rutaTemp = join(tmpDir, "eventos.jsonl");
        writeFileSync(rutaTemp, JSON.stringify({ tipo: "verificado", texto: "tsc en" }) + "\n");
        await leerComprobacionesDe(rutaTemp);
        writeFileSync(rutaTemp, "\n" + JSON.stringify({ tipo: "verificado", texto: " verde" }) + "\n", { flag: "a" });
        const resultado = await leerComprobacionesDe(rutaTemp);
        expect(resultado.tsc).toBe("ok");
    });

    it("línea rota sin «verifica» no cambia nada", async () => {
        const tmpDir = mkdtempSync(join(tmpdir, "test-"));
        const rutaTemp = join(tmpDir, "eventos.jsonl");
        writeFileSync(rutaTemp, "esto no es json\n");
        const resultado = await leerComprobacionesDe(rutaTemp);
        expect(resultado.tsc).toBeNull();
        expect(resultado.vitest).toBeNull();
    });

    it("trozo vacío deja el estado igual", async () => {
        const tmpDir = mkdtempSync(join(tmpdir, "test-"));
        const rutaTemp = join(tmpDir, "eventos.jsonl");
        writeFileSync(rutaTemp, JSON.stringify({ tipo: "verificado", texto: "tsc ok" }) + "\n");
        const resultado1 = await leerComprobacionesDe(rutaTemp);
        const resultado2 = await leerComprobacionesDe(rutaTemp);
        expect(resultado1.tsc).toBe("ok");
        expect(resultado2.tsc).toBe("ok");
    });

    it("si el archivo se trunca, vuelve a empezar", async () => {
        const tmpDir = mkdtempSync(join(tmpdir, "test-"));
        const rutaTemp = join(tmpDir, "eventos.jsonl");
        writeFileSync(rutaTemp, JSON.stringify({ tipo: "verificado", texto: "tsc ok" }) + "\n");
        const r1 = await leerComprobacionesDe(rutaTemp);
        unlinkSync(rutaTemp);
        writeFileSync(rutaTemp, JSON.stringify({ tipo: "verificacion_fallida", texto: "tsc falla" }) + "\n");
        const r2 = await leerComprobacionesDe(rutaTemp);
        expect(r2.tsc).toBe("falla");
        expect(r2.vitest).toBeNull();
    });
});
