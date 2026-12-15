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

    it("devuelve tipo 'pdf' para archivos .pdf (minúsculas y mayúsculas)", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-pdf-"));
        try {
            mkdirSync(path.join(tmp, "docs"), { recursive: true });
            writeFileSync(path.join(tmp, "docs", "documento.pdf"), "%PDF-1.4\n% test", "utf-8");
            writeFileSync(path.join(tmp, "docs", "DOCUMENTO.PDF"), "%PDF-1.4\n% test upper", "utf-8");

            const archLower = await leerArchivoCapaReal("docs/documento.pdf", { raizLocal: tmp });
            expect(archLower.tipo).toBe("pdf");
            expect(archLower.mime).toBe("application/pdf");

            const archUpper = await leerArchivoCapaReal("docs/DOCUMENTO.PDF", { raizLocal: tmp });
            expect(archUpper.tipo).toBe("pdf");
            expect(archUpper.mime).toBe("application/pdf");
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("devuelve Content-Disposition: inline para raw de .pdf", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-pdf-raw-"));
        try {
            mkdirSync(path.join(tmp, "docs"), { recursive: true });
            writeFileSync(path.join(tmp, "docs", "test.pdf"), "%PDF-1.4\n% raw test", "utf-8");

            const raw = await leerRawArchivoCapaReal("docs/test.pdf", { raizLocal: tmp });
            expect(raw).not.toBeNull();
            expect(raw?.mime).toBe("application/pdf");
            expect(raw?.nombre).toBe("test.pdf");
            expect(raw?.buffer.toString("utf-8")).toContain("%PDF-1.4");
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("otros tipos no cambian: image, video, audio, markdown, json, text, gdoc", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-tipos-"));
        try {
            mkdirSync(path.join(tmp, "tipos"), { recursive: true });
            writeFileSync(path.join(tmp, "tipos", "imagen.png"), "png", "utf-8");
            writeFileSync(path.join(tmp, "tipos", "video.mp4"), "mp4", "utf-8");
            writeFileSync(path.join(tmp, "tipos", "audio.mp3"), "mp3", "utf-8");
            writeFileSync(path.join(tmp, "tipos", "doc.md"), "# md", "utf-8");
            writeFileSync(path.join(tmp, "tipos", "data.json"), "{}", "utf-8");
            writeFileSync(path.join(tmp, "tipos", "script.ts"), "const x = 1", "utf-8");
            writeFileSync(path.join(tmp, "tipos", "doc.gdoc"), JSON.stringify({ doc_id: "123" }), "utf-8");

            expect((await leerArchivoCapaReal("tipos/imagen.png", { raizLocal: tmp })).tipo).toBe("image");
            expect((await leerArchivoCapaReal("tipos/video.mp4", { raizLocal: tmp })).tipo).toBe("video");
            expect((await leerArchivoCapaReal("tipos/audio.mp3", { raizLocal: tmp })).tipo).toBe("audio");
            expect((await leerArchivoCapaReal("tipos/doc.md", { raizLocal: tmp })).tipo).toBe("markdown");
            expect((await leerArchivoCapaReal("tipos/data.json", { raizLocal: tmp })).tipo).toBe("json");
            expect((await leerArchivoCapaReal("tipos/script.ts", { raizLocal: tmp })).tipo).toBe("text");
            expect((await leerArchivoCapaReal("tipos/doc.gdoc", { raizLocal: tmp })).tipo).toBe("gdoc");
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

describe("produccion-capa-servidor · NFC/NFD y filtrado", () => {
    it("evita duplicados por NFD en disco vs NFC en manifiesto (carpeta con acentos)", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-nfd-"));
        try {
            // Carpeta en disco con nombre NFD (descompuesto)
            const nombreNFD = "0 · Índice y tablero".normalize("NFD");
            mkdirSync(path.join(tmp, nombreNFD), { recursive: true });
            writeFileSync(path.join(tmp, nombreNFD, "archivo.txt"), "contenido", "utf-8");

            // Manifiesto con el mismo nombre en NFC (compuesto)
            const nombreNFC = "0 · Índice y tablero".normalize("NFC");
            const driveLink = "https://drive.google.com/drive/folders/ABC123";
            const fuenteManifiesto = async () => ({
                actualizado: "2026-12-01T00:00:00.000Z",
                items: [
                    {
                        nombre: nombreNFC,
                        tipo: "folder" as const,
                        ruta: nombreNFC,
                        driveLink,
                        en_drive: true,
                        en_maggabox: false,
                        en_mac: true,
                    },
                ],
            });

            const raiz = await listarCarpetaCapaReal("", {
                raizLocal: tmp,
                fuenteManifiesto,
            });

            // Debe haber UNA sola entrada, no dos
            const itemsIndice = raiz.items.filter((i) => i.nombre.startsWith("0 · Índice"));
            expect(itemsIndice.length).toBe(1);
            // La entrada debe tener el driveLink del manifiesto
            expect(itemsIndice[0]?.driveLink).toBe(driveLink);
            // La ruta devuelta debe estar en NFC
            expect(itemsIndice[0]?.ruta).toBe(nombreNFC);
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("evita duplicados por NFD en disco vs NFC en manifiesto (archivo dentro de carpeta con acentos)", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-nfd-"));
        try {
            // Carpeta en disco con nombre NFD
            const carpetaNFD = "2 · Explicativos".normalize("NFD");
            const archivoNFD = "#02 · «Así es StarSeed OS hoy»".normalize("NFD");
            mkdirSync(path.join(tmp, carpetaNFD, archivoNFD), { recursive: true });
            writeFileSync(path.join(tmp, carpetaNFD, archivoNFD, "video.mp4"), "contenido", "utf-8");

            // Manifiesto con nombres en NFC
            const carpetaNFC = "2 · Explicativos".normalize("NFC");
            const archivoNFC = "#02 · «Así es StarSeed OS hoy»".normalize("NFC");
            const driveLink = "https://drive.google.com/file/d/VIDEO123/view";
            const fuenteManifiesto = async () => ({
                actualizado: "2026-12-01T00:00:00.000Z",
                items: [
                    {
                        nombre: carpetaNFC,
                        tipo: "folder" as const,
                        ruta: carpetaNFC,
                        en_drive: true,
                        en_maggabox: false,
                        en_mac: true,
                    },
                    {
                        nombre: archivoNFC,
                        tipo: "file" as const,
                        ruta: `${carpetaNFC}/${archivoNFC}`,
                        extension: "mp4",
                        driveLink,
                        bytes: 1024,
                        en_drive: true,
                        en_maggabox: false,
                        en_mac: true,
                    },
                ],
            });

            const raiz = await listarCarpetaCapaReal("", {
                raizLocal: tmp,
                fuenteManifiesto,
            });

            // Una sola carpeta "2 · Explicativos"
            const itemsExplicativos = raiz.items.filter((i) => i.nombre.startsWith("2 · Explicativos"));
            expect(itemsExplicativos.length).toBe(1);

            const explicativos = await listarCarpetaCapaReal(itemsExplicativos[0].ruta, {
                raizLocal: tmp,
                fuenteManifiesto,
            });

            // Un solo archivo "#02 · «Así es StarSeed OS hoy»"
            const itemsVideo = explicativos.items.filter((i) => i.nombre.startsWith("#02"));
            expect(itemsVideo.length).toBe(1);
            expect(itemsVideo[0]?.driveLink).toBe(driveLink);
            expect(itemsVideo[0]?.ruta).toBe(`${carpetaNFC}/${archivoNFC}`);
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("filtrar capa.json y dotfiles del manifiesto en la raíz", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-filter-"));
        try {
            mkdirSync(path.join(tmp, "1 · Películas"), { recursive: true });
            writeFileSync(path.join(tmp, "1 · Películas", "video.mp4"), "contenido", "utf-8");

            // Crear capa.json y .hidden en disco (ya se filtran por el bucle de disco)
            writeFileSync(path.join(tmp, "capa.json"), '{"version":1}', "utf-8");
            writeFileSync(path.join(tmp, ".hidden"), "secret", "utf-8");

            // Manifiesto con capa.json y .dotfile (deben filtrarse también en el bucle del manifiesto)
            const fuenteManifiesto = async () => ({
                actualizado: "2026-12-01T00:00:00.000Z",
                items: [
                    { nombre: "1 · Películas", tipo: "folder" as const, ruta: "1 · Películas" },
                    { nombre: "capa.json", tipo: "file" as const, ruta: "capa.json", extension: "json", bytes: 10 },
                    { nombre: ".gitignore", tipo: "file" as const, ruta: ".gitignore", extension: "gitignore", bytes: 20 },
                ],
            });

            const raiz = await listarCarpetaCapaReal("", {
                raizLocal: tmp,
                fuenteManifiesto,
            });

            // Solo debe aparecer "1 · Películas", no capa.json ni .gitignore
            expect(raiz.items.map((i) => i.nombre)).toEqual(["1 · Películas"]);
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("listar ruta NFC resuelve carpeta NFD en disco", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-nfd-resolve-"));
        try {
            // Carpeta en disco con nombre NFD
            const nombreNFD = "1 · Películas y ensayos".normalize("NFD");
            mkdirSync(path.join(tmp, nombreNFD), { recursive: true });
            writeFileSync(path.join(tmp, nombreNFD, "pelicula.mp4"), "contenido", "utf-8");

            // Pedir la ruta en NFC (como vendría de la UI)
            const nombreNFC = "1 · Películas y ensayos".normalize("NFC");
            const contenido = await listarCarpetaCapaReal(nombreNFC, {
                raizLocal: tmp,
                sinManifiesto: true,
            });

            expect(contenido.items.map((i) => i.nombre)).toEqual(["pelicula.mp4"]);
            expect(contenido.ruta).toBe(nombreNFC);
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("leerArchivoCapaReal con ruta NFC abre archivo en carpeta NFD", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-nfd-read-"));
        try {
            const nombreNFD = "1 · Películas y ensayos".normalize("NFD");
            mkdirSync(path.join(tmp, nombreNFD), { recursive: true });
            writeFileSync(path.join(tmp, nombreNFD, "guion.md"), "# Guion\nContenido", "utf-8");

            const nombreNFC = "1 · Películas y ensayos".normalize("NFC");
            const archivo = await leerArchivoCapaReal(`${nombreNFC}/guion.md`, {
                raizLocal: tmp,
            });

            expect(archivo.tipo).toBe("markdown");
            expect(archivo.contenido).toContain("# Guion");
            expect(archivo.ruta).toBe(`${nombreNFC}/guion.md`);
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("conteoHijos cuenta hijos únicos por NFC (carpeta con duplicados NFD/NFC en disco y manifiesto)", async () => {
        const tmp = mkdtempSync(path.join(os.tmpdir(), "starseed-conteo-nfd-"));
        try {
            // Carpeta en disco con nombre NFD (descompuesto) y 2 archivos
            const carpetaNFD = "0 · Índice y tablero".normalize("NFD");
            mkdirSync(path.join(tmp, carpetaNFD), { recursive: true });
            writeFileSync(path.join(tmp, carpetaNFD, "archivo1.txt"), "contenido1", "utf-8");
            writeFileSync(path.join(tmp, carpetaNFD, "archivo2.txt"), "contenido2", "utf-8");

            // Manifiesto con la misma carpeta en NFC (compuesto) y los mismos 2 archivos (duplicados)
            const carpetaNFC = "0 · Índice y tablero".normalize("NFC");
            const driveLink = "https://drive.google.com/drive/folders/ABC123";
            const fuenteManifiesto = async () => ({
                actualizado: "2026-12-01T00:00:00.000Z",
                items: [
                    {
                        nombre: carpetaNFC,
                        tipo: "folder" as const,
                        ruta: carpetaNFC,
                        driveLink,
                        en_drive: true,
                        en_maggabox: false,
                        en_mac: true,
                    },
                    {
                        nombre: "archivo1.txt",
                        tipo: "file" as const,
                        ruta: `${carpetaNFC}/archivo1.txt`,
                        extension: "txt",
                        bytes: 100,
                        driveLink: "https://drive.google.com/file/d/FILE1/view",
                        en_drive: true,
                        en_maggabox: false,
                        en_mac: true,
                    },
                    {
                        nombre: "archivo2.txt",
                        tipo: "file" as const,
                        ruta: `${carpetaNFC}/archivo2.txt`,
                        extension: "txt",
                        bytes: 200,
                        driveLink: "https://drive.google.com/file/d/FILE2/view",
                        en_drive: true,
                        en_maggabox: false,
                        en_mac: true,
                    },
                    // capa.json en manifiesto (debe filtrarse)
                    {
                        nombre: "capa.json",
                        tipo: "file" as const,
                        ruta: "capa.json",
                        extension: "json",
                        bytes: 10,
                        en_drive: true,
                        en_maggabox: false,
                        en_mac: true,
                    },
                ],
            });

            const raiz = await listarCarpetaCapaReal("", {
                raizLocal: tmp,
                fuenteManifiesto,
            });

            // Debe haber UNA sola entrada para la carpeta
            const itemsIndice = raiz.items.filter((i) => i.nombre.startsWith("0 · Índice"));
            expect(itemsIndice.length).toBe(1);

            // conteoHijos de la carpeta debe ser 2 (archivo1.txt, archivo2.txt), NO 4 (duplicados)
            const carpeta = await listarCarpetaCapaReal(itemsIndice[0].ruta, {
                raizLocal: tmp,
                fuenteManifiesto,
            });
            expect(carpeta.items.map((i) => i.nombre).sort()).toEqual(["archivo1.txt", "archivo2.txt"]);
            // conteoHijos de la carpeta en la raíz
            expect(itemsIndice[0].conteoHijos).toBe(2);
        } finally {
            rmSync(tmp, { recursive: true, force: true });
        }
    });

    it("conteoHijos en Notas de MetaGenesis virtual cuenta carpetas NN únicas por NFC", async () => {
        const capaTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-capa-"));
        const notasTmp = mkdtempSync(path.join(os.tmpdir(), "starseed-notas-"));
        try {
            // Notas: 12/a.md, 12 NFD/b.md (duplicado NFC/NFD), 03/c.md
            mkdirSync(path.join(notasTmp, "12"), { recursive: true });
            mkdirSync(path.join(notasTmp, "12".normalize("NFD")), { recursive: true });
            mkdirSync(path.join(notasTmp, "03"), { recursive: true });
            writeFileSync(path.join(notasTmp, "12", "a.md"), "# Nota A", "utf-8");
            writeFileSync(path.join(notasTmp, "12".normalize("NFD"), "b.md"), "# Nota B", "utf-8");
            writeFileSync(path.join(notasTmp, "03", "c.md"), "# Nota C", "utf-8");

            const raiz = await listarCarpetaCapaReal("", {
                raices: [capaTmp],
                raizNotas: notasTmp,
                sinManifiesto: true,
            });

            const notasItem = raiz.items.find((i) => i.nombre === "Notas de MetaGenesis");
            expect(notasItem).toBeDefined();
            // Debe contar 2 carpetas únicas por NFC (12 y 03), no 3
            expect(notasItem?.conteoHijos).toBe(2);
        } finally {
            rmSync(capaTmp, { recursive: true, force: true });
            rmSync(notasTmp, { recursive: true, force: true });
        }
    });
});
