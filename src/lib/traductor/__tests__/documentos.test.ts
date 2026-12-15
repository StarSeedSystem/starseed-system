import { describe, expect, it } from "vitest";
import {
    formatoDe,
    traducirDocumento,
    type FormatoDoc,
    type TraducirTexto,
} from "../documentos";

const traductorFalso: TraducirTexto = async (textos, _de, _a) =>
    textos.map((t) => `[es] ${t}`);

describe("formatoDe", () => {
    it("detecta txt", () => {
        expect(formatoDe("archivo.txt")).toBe("txt");
        expect(formatoDe("ruta/archivo.TXT")).toBe("txt");
        expect(formatoDe("documento.md.txt")).toBe("txt");
    });

    it("detecta md", () => {
        expect(formatoDe("archivo.md")).toBe("md");
        expect(formatoDe("ruta/archivo.MD")).toBe("md");
        expect(formatoDe("README.markdown")).toBeNull();
    });

    it("detecta srt", () => {
        expect(formatoDe("subtitulos.srt")).toBe("srt");
        expect(formatoDe("ruta/archivo.SRT")).toBe("srt");
    });

    it("devuelve null para extensiones desconocidas", () => {
        expect(formatoDe("archivo.pdf")).toBeNull();
        expect(formatoDe("archivo")).toBeNull();
        expect(formatoDe("")).toBeNull();
    });
});

describe("traducirDocumento - txt", () => {
    it("traduce párrafos separados por línea en blanco", async () => {
        const contenido = "Párrafo uno.\n\nPárrafo dos.\n\nPárrafo tres.";
        const r = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(r.contenido).toBe("[es] Párrafo uno.\n\n[es] Párrafo dos.\n\n[es] Párrafo tres.");
        expect(r.segmentos).toBe(3);
    });

    it("conserva saltos finales", async () => {
        const contenido = "Párrafo uno.\n\nPárrafo dos.\n";
        const r = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(r.contenido).toBe("[es] Párrafo uno.\n\n[es] Párrafo dos.\n");
    });

    it("conserva CRLF", async () => {
        const contenido = "Párrafo uno.\r\n\r\nPárrafo dos.\r\n";
        const r = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(r.contenido).toBe("[es] Párrafo uno.\r\n\r\n[es] Párrafo dos.\r\n");
    });

    it("párrafo vacío se conserva", async () => {
        const contenido = "Uno.\n\n\nDos.";
        const r = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(r.contenido).toBe("[es] Uno.\n\n\n[es] Dos.");
    });
});

describe("traducirDocumento - md", () => {
    it("no traduce bloques de código", async () => {
        const contenido = "Texto antes.\n```js\nconst x = 1;\n```\nTexto después.";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("```js\nconst x = 1;\n```");
        expect(r.contenido).toContain("[es] Texto antes.");
        expect(r.contenido).toContain("[es] Texto después.");
    });

    it("no traduce código en línea", async () => {
        const contenido = "Usa `console.log()` para imprimir.";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("`console.log()`");
        expect(r.contenido).toContain("[es] Usa ");
        expect(r.contenido).toContain(" para imprimir.");
    });

    it("no traduce URLs", async () => {
        const contenido = "Visita https://example.com para más info.";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("https://example.com");
    });

    it("traduce texto visible de enlaces, no la URL", async () => {
        const contenido = "Ver [enlace aquí](https://example.com) ahora.";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("https://example.com");
        expect(r.contenido).toContain("[es] enlace aquí");
    });

    it("no traduce líneas con solo imagen", async () => {
        const contenido = "![alt](img.png)\nTexto normal.";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("![alt](img.png)");
        expect(r.contenido).toContain("[es] Texto normal.");
    });

    it("conserva marcadores de lista y encabezados", async () => {
        const contenido = "# Título\n- Item 1\n- Item 2\n> Cita\n1. Numerado";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("# [es] Título");
        expect(r.contenido).toContain("- [es] Item 1");
        expect(r.contenido).toContain("- [es] Item 2");
        expect(r.contenido).toContain("> [es] Cita");
        expect(r.contenido).toContain("1. [es] Numerado");
    });

    it("bloque de código con lenguaje y sin lenguaje", async () => {
        const contenido = "```python\nprint('hola')\n```\n```\nsin lenguaje\n```";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("```python\nprint('hola')\n```");
        expect(r.contenido).toContain("```\nsin lenguaje\n```");
    });
});

describe("traducirDocumento - srt", () => {
    it("conserva números de bloque y líneas de tiempo", async () => {
        const contenido = "1\n00:00:01,000 --> 00:00:03,000\nHola mundo\n\n2\n00:00:04,000 --> 00:00:06,000\nAdiós mundo";
        const r = await traducirDocumento(contenido, "srt", "en", "es", traductorFalso);
        expect(r.contenido).toContain("1\n00:00:01,000 --> 00:00:03,000");
        expect(r.contenido).toContain("2\n00:00:04,000 --> 00:00:06,000");
        expect(r.contenido).toContain("[es] Hola mundo");
        expect(r.contenido).toContain("[es] Adiós mundo");
    });

    it("varias líneas de un mismo bloque se traducen juntas y se reparten", async () => {
        const contenido = "1\n00:00:01,000 --> 00:00:03,000\nLínea uno\nLínea dos\n\n2\n00:00:04,000 --> 00:00:06,000\nOtra línea";
        const r = await traducirDocumento(contenido, "srt", "en", "es", traductorFalso);
        expect(r.contenido).toContain("[es] Línea uno\n[es] Línea dos");
        expect(r.contenido).toContain("[es] Otra línea");
    });

    it("conserva CRLF en srt", async () => {
        const contenido = "1\r\n00:00:01,000 --> 00:00:03,000\r\nHola\r\n";
        const r = await traducirDocumento(contenido, "srt", "en", "es", traductorFalso);
        expect(r.contenido).toBe("1\r\n00:00:01,000 --> 00:00:03,000\r\n[es] Hola\r\n");
    });
});

describe("traducirDocumento - lotes y errores", () => {
    it("usa lote por defecto (20)", async () => {
        const textos = Array.from({ length: 25 }, (_, i) => `Texto ${i}`);
        const contenido = textos.join("\n\n");
        const r = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(r.segmentos).toBe(25);
    });

    it("respeta lote personalizado", async () => {
        const textos = Array.from({ length: 15 }, (_, i) => `Texto ${i}`);
        const contenido = textos.join("\n\n");
        const r = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso, { lote: 5 });
        expect(r.segmentos).toBe(15);
    });

    it("lanza error si la traducción devuelve longitud distinta", async () => {
        const traductorMalo: TraducirTexto = async (textos) => textos.slice(0, -1);
        const contenido = "Uno.\n\nDos.\n\nTres.";
        await expect(
            traducirDocumento(contenido, "txt", "en", "es", traductorMalo)
        ).rejects.toThrow("La traducción devolvió un número distinto de segmentos");
    });
});

describe("traducirDocumento - edge cases", () => {
    it("documento vacío", async () => {
        const r = await traducirDocumento("", "txt", "en", "es", traductorFalso);
        expect(r.contenido).toBe("");
        expect(r.segmentos).toBe(0);
    });

    it("solo separadores en txt", async () => {
        const contenido = "\n\n\n";
        const r = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(r.contenido).toBe("\n\n\n");
        expect(r.segmentos).toBe(0);
    });

    it("md con bloque de código sin cerrar", async () => {
        const contenido = "```js\nsin cerrar";
        const r = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(r.contenido).toContain("```js\nsin cerrar");
    });

    it("srt con líneas de tiempo variadas", async () => {
        const contenido = "1\n00:00:01,500 --> 00:00:03,500\nHola\n\n2\n01:23:45,678 --> 01:23:47,890\nAdiós";
        const r = await traducirDocumento(contenido, "srt", "en", "es", traductorFalso);
        expect(r.contenido).toContain("00:00:01,500 --> 00:00:03,500");
        expect(r.contenido).toContain("01:23:45,678 --> 01:23:47,890");
    });
});