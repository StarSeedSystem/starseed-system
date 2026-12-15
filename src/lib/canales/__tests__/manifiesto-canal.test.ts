import { describe, expect, it } from "vitest";
import { sha256Texto } from "@/lib/canales/propuesta-cambio";
import type { MemoryRoot } from "@/lib/memorias/memory-root";
import { manifiestoDeCanal } from "../manifiesto-canal";

describe("manifiestoDeCanal", () => {
    it("convierte un archivo de canal y omite los nombres prohibidos", () => {
        const contenido = "Memoria compartida del canal.";
        const resultado = manifiestoDeCanal("general", [
            { ruta: ".env", contenido: "NO_ES_TEXTO" },
            { ruta: "memoria\\nota.md", contenido },
        ]);
        const raiz: MemoryRoot = {
            id: "canal-general",
            name: "Canal general",
            uri: "canales/general",
            kind: "local",
            branches: resultado.ramas,
        };

        expect(resultado.canal).toBe("general");
        expect(raiz.branches).toEqual([
            {
                rama: "memoria/nota.md",
                tipo: "memory",
                archivo: "memoria/nota.md",
                scope: "canal",
                hash: sha256Texto(contenido),
            },
        ]);
        expect(resultado.omitidos).toEqual([
            { ruta: ".env", motivo: expect.stringContaining("prohibido") },
        ]);
    });

    it("ordena por ruta, deduplica y conserva la última versión", () => {
        const resultado = manifiestoDeCanal("general", [
            { ruta: "zeta.md", contenido: "primera versión" },
            { ruta: "alfa.md", contenido: "contenido compartido" },
            { ruta: "beta.md", contenido: "contenido compartido" },
            { ruta: "zeta.md", contenido: "última versión" },
        ]);

        expect(resultado.ramas.map((rama) => rama.rama)).toEqual([
            "alfa.md",
            "beta.md",
            "zeta.md",
        ]);
        expect(resultado.ramas[0].hash).toBe(resultado.ramas[1].hash);
        expect(resultado.ramas[2].hash).toBe(sha256Texto("última versión"));
    });

    it("omite rutas inseguras, binarios y contenidos de más de 200 KB", () => {
        const resultado = manifiestoDeCanal("general", [
            { ruta: "../fuera.md", contenido: "fuera" },
            { ruta: "binario.dat", contenido: "antes\0después" },
            { ruta: "grande.md", contenido: "a".repeat(200 * 1024 + 1) },
            { ruta: "valido.md", contenido: "válido" },
        ]);

        expect(resultado.ramas.map((rama) => rama.rama)).toEqual(["valido.md"]);
        expect(resultado.omitidos.map((omitido) => omitido.ruta)).toEqual([
            "../fuera.md",
            "binario.dat",
            "grande.md",
        ]);
        expect(resultado.omitidos[0].motivo).toContain("..");
        expect(resultado.omitidos[1].motivo).toContain("binario");
        expect(resultado.omitidos[2].motivo).toContain("200 KB");
    });
});
