import { describe, it, expect } from "vitest";
import {
    formatoDe,
    traducirDocumento,
    type FormatoDoc,
    type TraducirTexto,
} from "../documentos";

const traductorFalso: TraducirTexto = async (textos, _de, _a) => {
    return textos.map((t) => `[es] ${t}`);
};

describe("formatoDe", () => {
    it("detecta txt", () => {
        expect(formatoDe("archivo.txt")).toBe("txt");
        expect(formatoDe("ruta/archivo.TXT")).toBe("txt");
    });

    it("detecta md", () => {
        expect(formatoDe("archivo.md")).toBe("md");
        expect(formatoDe("ruta/archivo.MD")).toBe("md");
        expect(formatoDe("archivo.markdown")).toBe("md");
    });

    it("detecta srt", () => {
        expect(formatoDe("archivo.srt")).toBe("srt");
        expect(formatoDe("ruta/archivo.SRT")).toBe("srt");
    });

    it("devuelve null para extensiones desconocidas", () => {
        expect(formatoDe("archivo.pdf")).toBeNull();
        expect(formatoDe("archivo")).toBeNull();
        expect(formatoDe("")).toBeNull();
    });
});

describe("traducirDocumento - txt", () => {
    it("traduce párrafos conservando separadores y saltos finales", async () => {
        const contenido = "Párrafo uno.\n\nPárrafo dos.\n\nPárrafo tres.\n";
        const resultado = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(resultado.contenido).toBe("[es] Párrafo uno.\n\n[es] Párrafo dos.\n\n[es] Párrafo tres.\n");
        expect(resultado.segmentos).toBe(3);
    });

    it("conserva \\r\\n", async () => {
        const contenido = "Párrafo uno.\r\n\r\nPárrafo dos.\r\n";
        const resultado = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(resultado.contenido).toBe("[es] Párrafo uno.\r\n\r\n[es] Párrafo dos.\r\n");
    });

    it("maneja párrafo único sin separador final", async () => {
        const contenido = "Solo un párrafo";
        const resultado = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(resultado.contenido).toBe("[es] Solo un párrafo");
        expect(resultado.segmentos).toBe(1);
    });

    it("maneja contenido vacío", async () => {
        const contenido = "";
        const resultado = await traducirDocumento(contenido, "txt", "en", "es", traductorFalso);
        expect(resultado.contenido).toBe("");
        expect(resultado.segmentos).toBe(0);
    });
});

describe("traducirDocumento - md", () => {
    it("no traduce bloques de código", async () => {
        const contenido = "Texto normal.\n\n```js\nconst x = 1;\n```\n\nMás texto.";
        const resultado = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("```js\nconst x = 1;\n```");
        expect(resultado.contenido).toContain("[es] Texto normal.");
        expect(resultado.contenido).toContain("[es] Más texto.");
    });

    it("no traduce código en línea", async () => {
        const contenido = "Usa `console.log()` para imprimir.";
        const resultado = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("`console.log()`");
    });

    it("no traduce URLs", async () => {
        const contenido = "Visita https://ejemplo.com para más info.";
        const resultado = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("https://ejemplo.com");
    });

    it("traduce texto visible de enlaces, no el destino", async () => {
        const contenido = "Ver [documentación](https://x.y) aquí.";
        const resultado = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("[documentación](https://x.y)");
        expect(resultado.contenido).not.toContain("[es] https://x.y");
    });

    it("no traduce líneas solo con imagen ![](...)", async () => {
        const contenido = "Texto antes.\n\n![](imagen.png)\n\nTexto después.";
        const resultado = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("![](imagen.png)");
        expect(resultado.contenido).toContain("[es] Texto antes.");
        expect(resultado.contenido).toContain("[es] Texto después.");
    });

    it("conserva marcadores # - * > 1. al inicio de línea", async () => {
        const contenido = "# Título\n- Item\n* Item\n> Cita\n1. Numerado";
        const resultado = await traducirDocumento(contenido, "md", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("# [es] Título");
        expect(resultado.contenido).toContain("- [es] Item");
        expect(resultado.contenido).toContain("* [es] Item");
        expect(resultado.contenido).toContain("> [es] Cita");
        expect(resultado.contenido).toContain("1. [es] Numerado");
    });
});

describe("traducirDocumento - srt", () => {
    it("conserva números de bloque y líneas de tiempo", async () => {
        const contenido = `1
00:00:01,000 --> 00:00:03,000
Hola mundo

2
00:00:04,000 --> 00:00:06,000
Adiós mundo
`;
        const resultado = await traducirDocumento(contenido, "srt", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("1\n");
        expect(resultado.contenido).toContain("00:00:01,000 --> 00:00:03,000");
        expect(resultado.contenido).toContain("[es] Hola mundo");
        expect(resultado.contenido).toContain("2\n");
        expect(resultado.contenido).toContain("00:00:04,000 --> 00:00:06,000");
        expect(resultado.contenido).toContain("[es] Adiós mundo");
    });

    it("varias líneas del mismo bloque se traducen juntas y reparten por saltos", async () => {
        const contenido = `1
00:00:01,000 --> 00:00:03,000
Línea uno
Línea dos

2
00:00:04,000 --> 00:00:06,000
Solo una
`;
        const resultado = await traducirDocumento(contenido, "srt", "en", "es", traductorFalso);
        expect(resultado.contenido).toContain("[es] Línea uno\n[es] Línea dos");
        expect(resultado.contenido).toContain("[es] Solo una");
    });
});

describe("traducirDocumento - lotes y errores", () => {
    it("usa lote por defecto 20", async () => {
        const parrafos = Array.from({ length: 25 }, (_, i) => `Párrafo ${i + 1}`).join("\n\n");
        const resultado = await traducirDocumento(parrafos, "txt", "en", "es", traductorFalso);
        expect(resultado.segmentos).toBe(25);
    });

    it("respeta lote personalizado", async () => {
        const parrafos = Array.from({ length: 15 }, (_, i) => `Párrafo ${i + 1}`).join("\n\n");
        const resultado = await traducirDocumento(parrafos, "txt", "en", "es", traductorFalso, { lote: 5 });
        expect(resultado.segmentos).toBe(15);
    });

    it("lanza error si la traducción devuelve longitud distinta", async () => {
        const traductorRoto: TraducirTexto = async (textos) => textos.slice(0, -1);
        const contenido = "Uno.\n\nDos.\n\nTres.";
        await expect(traducirDocumento(contenido, "txt", "en", "es", traductorRoto)).rejects.toThrow(
            "La traducción devolvió un número distinto de segmentos"
        );
    });
});