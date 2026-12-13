import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
    esRutaSeguraCapa,
    leerArchivoCapaReal,
    leerRawArchivoCapaReal,
    listarCarpetaCapaReal,
    raizNotasMetaGenesis,
    resolverRaicesLocales,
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

    it("sin raíces locales lista solo desde el manifiesto con conteoHijos y enlaza Drive", async () => {
        const driveLink = "https://drive.google.com/file/d/APDF/view";
        const fuenteManifiesto = async () => ({
            actualizado: "2026-09-01T00:00:00.000Z",
            items: [
                { nombre: "2 · Explicativos", tipo: "folder" as const, ruta: "2 · Explicativos" },
                { nombre: "#12 · Taller", tipo: "folder" as const, ruta: "2 · Explicativos/#12 · Taller" },
                {
                    nombre: "a.pdf",
                    tipo: "file" as const,
                    ruta: "2 · Explicativos/#12 · Taller/a.pdf",
                    extension: "pdf",
                    driveLink,
                    bytes: 2048,
                },
            ],
        });

        const raiz = await listarCarpetaCapaReal("", { raices: [], fuenteManifiesto });
        expect(raiz.items.map((i) => i.nombre)).toEqual(["2 · Explicativos"]);
        expect(raiz.items[0]?.conteoHijos).toBe(1);
        expect(raiz.actualizado).toBe("2026-09-01T00:00:00.000Z");

        const taller = await listarCarpetaCapaReal("2 · Explicativos/#12 · Taller", {
            raices: [],
            fuenteManifiesto,
        });
        expect(taller.items.map((i) => i.nombre)).toEqual(["a.pdf"]);
        expect(taller.items[0]?.driveLink).toBe(driveLink);

        const archivo = await leerArchivoCapaReal("2 · Explicativos/#12 · Taller/a.pdf", {
            raices: [],
            fuenteManifiesto,
        });
        expect(archivo.driveLink).toBe(driveLink);
    });

    it("rechaza rutas con salto de directorio o absolutas", async () => {
        expect(esRutaSeguraCapa("../etc/passwd")).toBe(false);
        expect(esRutaSeguraCapa("/Users/alex/.starseed")).toBe(false);
        expect(esRutaSeguraCapa("https://evil.test")).toBe(false);
        await expect(listarCarpetaCapaReal("../secreto")).rejects.toThrow("Ruta no válida");
    });
});

describe("produccion-capa-servidor · notas de MetaGenesis", () => {
    const CARPETA_NOTAS = "Notas de MetaGenesis";

    it("resolverRaicesLocales no incluye starseed_memory_root/produccion/produccion-starseed", () => {
        const raices = resolverRaicesLocales();
        const tieneNotas = raices.some((r) => r.includes("starseed_memory_root") && r.includes("produccion-starseed"));
        expect(tieneNotas).toBe(false);
    });

    it("raizNotasMetaGenesis devuelve la ruta si existe", () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(tmp, "starseed_memory_root", "produccion", "produccion-starseed"), { recursive: true });
            const originalRoot = process.env.STARSEED_ROOT;
            process.env.STARSEED_ROOT = tmp;
            try {
                const raiz = raizNotasMetaGenesis();
                expect(raiz).toBe(path.join(tmp, "starseed_memory_root", "produccion", "produccion-starseed"));
            } finally {
                if (originalRoot === undefined) delete process.env.STARSEED_ROOT;
                else process.env.STARSEED_ROOT = originalRoot;
            }
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("raizNotasMetaGenesis devuelve null si no existe", () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            const originalRoot = process.env.STARSEED_ROOT;
            process.env.STARSEED_ROOT = tmp;
            try {
                const raiz = raizNotasMetaGenesis();
                expect(raiz).toBeNull();
            } finally {
                if (originalRoot === undefined) delete process.env.STARSEED_ROOT;
                else process.env.STARSEED_ROOT = originalRoot;
            }
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("raíz lista [carpeta capa, Notas de MetaGenesis] sin carpetas NN sueltas", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            // Capa: 2 · Explicativos/#12 · Explicador/07 Higgsfield/x.txt
            mkdirSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield"), { recursive: true });
            writeFileSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield", "x.txt"), "contenido x", "utf-8");

            // Notas: 12/a.md, 03/b.md, 00/p.md
            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            mkdirSync(path.join(notasTmp, "03"), { recursive: true });
            mkdirSync(path.join(notasTmp, "00"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A", "utf-8");
            writeFileSync(path.join(notasTmp, "03", "b.md"), "# Nota B", "utf-8");
            writeFileSync(path.join(notasTmp, "00", "p.md"), "# Nota P", "utf-8");

            const raiz = await listarCarpetaCapaReal("", {
                raices: [capaTmp],
                raizNotas: notasTmp,
                sinManifiesto: true,
            });

            const nombres = raiz.items.map((i) => i.nombre).sort();
            expect(nombres).toEqual(["2 · Explicativos", CARPETA_NOTAS]);
            // Verificar que Notas de MetaGenesis tiene conteoHijos = 3 (00, 03, 12)
            const notasItem = raiz.items.find((i) => i.nombre === CARPETA_NOTAS);
            expect(notasItem?.conteoHijos).toBe(3);
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });

    it("listar '2 · Explicativos/#12 · Explicador' incluye '07 Higgsfield' y 'Notas de MetaGenesis'", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield"), { recursive: true });
            writeFileSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield", "x.txt"), "contenido x", "utf-8");

            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A", "utf-8");

            const paso = await listarCarpetaCapaReal("2 · Explicativos/#12 · Explicador", {
                raices: [capaTmp],
                raizNotas: notasTmp,
                sinManifiesto: true,
            });

            const nombres = paso.items.map((i) => i.nombre).sort();
            expect(nombres).toEqual(["07 Higgsfield", CARPETA_NOTAS]);
            const notasItem = paso.items.find((i) => i.nombre === CARPETA_NOTAS);
            expect(notasItem?.conteoHijos).toBe(1); // solo a.md dentro de 12/
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });

    it("listar '2 · Explicativos/#12 · Explicador/Notas de MetaGenesis' devuelve [a.md]", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield"), { recursive: true });
            writeFileSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield", "x.txt"), "contenido x", "utf-8");

            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A", "utf-8");

            const notas = await listarCarpetaCapaReal("2 · Explicativos/#12 · Explicador/Notas de MetaGenesis", {
                raices: [capaTmp],
                raizNotas: notasTmp,
                sinManifiesto: true,
            });

            expect(notas.items.map((i) => i.nombre)).toEqual(["a.md"]);
            expect(notas.items[0].tipo).toBe("file");
            expect(notas.items[0].extension).toBe("md");
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });

    it("leerArchivoCapaReal de la nota virtual devuelve su texto", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield"), { recursive: true });
            writeFileSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "07 Higgsfield", "x.txt"), "contenido x", "utf-8");

            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A\nContenido de la nota", "utf-8");

            const arch = await leerArchivoCapaReal(
                "2 · Explicativos/#12 · Explicador/Notas de MetaGenesis/a.md",
                { raices: [capaTmp], raizNotas: notasTmp },
            );

            expect(arch.tipo).toBe("markdown");
            expect(arch.contenido).toContain("# Nota A");
            expect(arch.contenido).toContain("Contenido de la nota");
            // Sin driveLink
            expect(arch.driveLink).toBeUndefined();
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });

    it("'Notas de MetaGenesis' lista ['00', '03', '12']", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(capaTmp, "2 · Explicativos"), { recursive: true });

            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            mkdirSync(path.join(notasTmp, "03"), { recursive: true });
            mkdirSync(path.join(notasTmp, "00"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A", "utf-8");
            writeFileSync(path.join(notasTmp, "03", "b.md"), "# Nota B", "utf-8");
            writeFileSync(path.join(notasTmp, "00", "p.md"), "# Nota P", "utf-8");

            const notas = await listarCarpetaCapaReal(CARPETA_NOTAS, {
                raices: [capaTmp],
                raizNotas: notasTmp,
                sinManifiesto: true,
            });

            expect(notas.items.map((i) => i.nombre).sort()).toEqual(["00", "03", "12"]);
            expect(notas.items.every((i) => i.tipo === "folder")).toBe(true);
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });

    it("ruta con .. hacia fuera no devuelve nada (seguridad)", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A", "utf-8");

            // Intentar escapar con ..
            await expect(
                leerArchivoCapaReal(
                    "2 · Explicativos/#12 · Explicador/Notas de MetaGenesis/../../../etc/passwd",
                    { raices: [capaTmp], raizNotas: notasTmp },
                ),
            ).rejects.toThrow("Archivo no encontrado");

            await expect(
                listarCarpetaCapaReal("Notas de MetaGenesis/12/../../etc", {
                    raices: [capaTmp],
                    raizNotas: notasTmp,
                    sinManifiesto: true,
                }),
            ).rejects.toThrow("Ruta no válida");
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });

    it("leerRawArchivoCapaReal resuelve ruta virtual de notas", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A\nRaw content", "utf-8");

            const raw = await leerRawArchivoCapaReal(
                "2 · Explicativos/#12 · Explicador/Notas de MetaGenesis/a.md",
                { raices: [capaTmp], raizNotas: notasTmp },
            );

            expect(raw).not.toBeNull();
            expect(raw?.buffer.toString("utf-8")).toContain("Raw content");
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });

    it("sin raizNotas, las carpetas NN no aparecen y no hay Notas de MetaGenesis", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            mkdirSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador"), { recursive: true });
            writeFileSync(path.join(capaTmp, "2 · Explicativos", "#12 · Explicador", "x.txt"), "x", "utf-8");

            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A", "utf-8");

            // Sin pasar raizNotas
            const raiz = await listarCarpetaCapaReal("", {
                raices: [capaTmp],
                sinManifiesto: true,
            });

            const nombres = raiz.items.map((i) => i.nombre).sort();
            expect(nombres).toEqual(["2 · Explicativos"]); // No CARPETA_NOTAS
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });
});
