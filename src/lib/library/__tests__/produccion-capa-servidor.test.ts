import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    esRutaSeguraCapa,
    leerArchivoCapaReal,
    leerRawArchivoCapaReal,
    listarCarpetaCapaReal,
} from "../produccion-capa-servidor";

describe("produccion-capa-servidor", () => {
    it("lista carpetas reales, archivos .gdoc y expone metadatos multicapa y de enlace", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        try {
            mkdirSync(path.join(tmp, "1 · Películas y ensayos", "#03 · «Una solución para la paz :)»"), {
                recursive: true,
            });
            writeFileSync(
                path.join(tmp, "1 · Películas y ensayos", "#03 · «Una solución para la paz :)»", "guion.md"),
                "# Guion\nContenido de prueba",
                "utf-8",
            );
            writeFileSync(
                path.join(tmp, "1 · Películas y ensayos", "#03 · «Una solución para la paz :)»", "indice.gdoc"),
                JSON.stringify({ doc_id: "DOC-PAZ-123" }),
                "utf-8",
            );

            const raiz = await listarCarpetaCapaReal("", { raizLocal: tmp, sinManifiesto: true });
            expect(raiz.items.map((i) => i.nombre)).toEqual(["1 · Películas y ensayos"]);
            expect(raiz.metadatos.visibilidad).toBe("privada");
            expect(raiz.metadatos.mediosEnlace.map((m) => m.id)).toEqual([
                "p2p-multiantena",
                "malla-mesh",
                "internet",
            ]);

            const paso = await listarCarpetaCapaReal("1 · Películas y ensayos/#03 · «Una solución para la paz :)»", {
                raizLocal: tmp,
                sinManifiesto: true,
            });
            expect(paso.items.map((i) => i.nombre)).toEqual(["guion.md", "indice.gdoc"]);
            const gdocItem = paso.items.find((i) => i.nombre === "indice.gdoc");
            expect(gdocItem?.driveLink).toBe("https://docs.google.com/document/d/DOC-PAZ-123/edit");

            const arch = await leerArchivoCapaReal(
                "1 · Películas y ensayos/#03 · «Una solución para la paz :)»/guion.md",
                { raizLocal: tmp },
            );
            expect(arch.tipo).toBe("markdown");
            expect(arch.contenido).toContain("# Guion");

            const raw = await leerRawArchivoCapaReal(
                "1 · Películas y ensayos/#03 · «Una solución para la paz :)»/guion.md",
                { raizLocal: tmp },
            );
            expect(raw?.buffer.toString("utf-8")).toContain("Contenido de prueba");
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("rechaza rutas con salto de directorio o absolutas", async () => {
        expect(esRutaSeguraCapa("../etc/passwd")).toBe(false);
        expect(esRutaSeguraCapa("/Users/alex/.starseed")).toBe(false);
        expect(esRutaSeguraCapa("https://evil.test")).toBe(false);
        await expect(listarCarpetaCapaReal("../secreto")).rejects.toThrow("Ruta no válida");
    });
});
