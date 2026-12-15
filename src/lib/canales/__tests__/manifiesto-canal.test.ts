import { describe, expect, it } from "vitest";
import type { MemoryRoot } from "../../memorias/memory-root";
import { manifiestoDeCanal } from "../manifiesto-canal";

describe("manifiestoDeCanal", () => {
    it("convierte un archivo del canal en una rama de memoria", () => {
        const resultado = manifiestoDeCanal("principal", [
            { ruta: "memory\\notas.md", contenido: "contenido" },
        ]);
        const root: MemoryRoot = {
            id: "canal-principal",
            name: "Principal",
            uri: "",
            kind: "local",
            branches: resultado.ramas,
        };

        expect(root.branches).toEqual([
            {
                rama: "memory/notas.md",
                tipo: "memory",
                archivo: "memory/notas.md",
                scope: "canal",
                hash: "6f9566ef46386b8cf372671cb9eddff5488256eff5ea5fb99e1041c3e27082bf",
            },
        ]);
        expect(resultado.omitidos).toEqual([]);
    });

    it("omite secretos, rutas con «..», archivos enormes y binarios", () => {
        const resultado = manifiestoDeCanal("general", [
            { ruta: "memory/.env", contenido: "SECRETO=valor" },
            { ruta: "memory/../secreto.md", contenido: "secreto" },
            { ruta: "memory/grande.md", contenido: "a".repeat(200 * 1024 + 1) },
            { ruta: "memory/binario.md", contenido: "texto\0binario" },
        ]);
        const motivos = new Map(resultado.omitidos.map((omitido) => [omitido.ruta, omitido.motivo]));

        expect(resultado.ramas).toEqual([]);
        expect(motivos.get("memory/.env")).toContain("prohibido");
        expect(motivos.get("memory/../secreto.md")).toContain("..");
        expect(motivos.get("memory/grande.md")).toContain("200 KB");
        expect(motivos.get("memory/binario.md")).toContain("binario");
    });

    it("ordena por ruta sin depender del orden de entrada", () => {
        const archivos = [
            { ruta: "memory/b.md", contenido: "b" },
            { ruta: "memory/a.md", contenido: "a" },
        ];
        const uno = manifiestoDeCanal("general", archivos);
        const otro = manifiestoDeCanal("general", [...archivos].reverse());

        expect(uno.ramas.map((rama) => rama.archivo)).toEqual(["memory/a.md", "memory/b.md"]);
        expect(otro.ramas).toEqual(uno.ramas);
    });

    it("elimina rutas repetidas, gana la última, y el hash depende solo del contenido", () => {
        const resultado = manifiestoDeCanal("general", [
            { ruta: "memory/z.md", contenido: "antiguo" },
            { ruta: "memory/a.md", contenido: "mismo" },
            { ruta: "memory/m.md", contenido: "mismo" },
            { ruta: "memory\\z.md", contenido: "último" },
        ]);
        const porArchivo = new Map(resultado.ramas.map((rama) => [rama.archivo, rama.hash]));

        expect(resultado.ramas.map((rama) => rama.archivo)).toEqual(["memory/a.md", "memory/m.md", "memory/z.md"]);
        expect(porArchivo.get("memory/a.md")).toBe("7850454930a3573c85a74626422f2959e57a91e7dd86d9799d1880f3d398504c");
        expect(porArchivo.get("memory/m.md")).toBe(porArchivo.get("memory/a.md"));
        expect(porArchivo.get("memory/z.md")).toBe("72f9816af1b38cd9d5d8424d081349d1e2f55b66b16c9029e09254ed5e3a88fe");
    });
});
