import { describe, it, expect } from "vitest";
import { formatoDe, traducirDocumento, TraducirTexto } from "../documentos";

describe("traductor de documentos", () => {
  const traductorFalso: TraducirTexto = async (textos) => {
    return textos.map((t) => `[es] ${t}`);
  };

  it("identifica el formato correctamente", () => {
    expect(formatoDe("archivo.txt")).toBe("txt");
    expect(formatoDe("nota.md")).toBe("md");
    expect(formatoDe("subtitulos.srt")).toBe("srt");
    expect(formatoDe("imagen.png")).toBeNull();
  });

  it("traduce archivos txt por párrafos", async () => {
    const original = "Hola mundo\n\nComo estas?";
    const resultado = await traducirDocumento(original, "txt", "en", "es", traductorFalso);
    expect(resultado.contenido).toBe("[es] Hola mundo\n\n[es] Como estas?");
    expect(resultado.segmentos).toBe(2);
  });

  it("traduce archivos md ignorando bloques de código y enlaces", async () => {
    const original = "# Titulo\n```\ncode\n```\n[link](url)\nNormal text";
    const resultado = await traducirDocumento(original, "md", "en", "es", traductorFalso);
    expect(resultado.contenido).toBe("[es] # Titulo\n```\ncode\n```\n[es] [link](url)\n[es] Normal text");
  });

  it("traduce archivos srt conservando tiempos", async () => {
    const original = "1\n00:00:01,000 --> 00:00:03,000\nHello\n\n2\n00:00:04,000 --> 00:00:06,000\nWorld";
    const resultado = await traducirDocumento(original, "srt", "en", "es", traductorFalso);
    expect(resultado.contenido).toContain("00:00:01,000 --> 00:00:03,000");
    expect(resultado.contenido).toContain("[es] Hello");
    expect(resultado.contenido).toContain("[es] World");
  });

  it("lanza error si la longitud de la traducción no coincide", async () => {
    const traductorMalo: TraducirTexto = async () => ["solo uno"];
    await expect(
      traducirDocumento("Linea 1\n\nLinea 2", "txt", "en", "es", traductorMalo)
    ).rejects.toThrow("La traducción devolvió un número distinto de segmentos");
  });
});
