import { describe, it, expect } from "vitest";
import { formatoDe, traducirDocumento } from "../documentos";

describe("traductor de documentos", () => {
  it("debe identificar formatos", () => {
    expect(formatoDe("archivo.txt")).toBe("txt");
    expect(formatoDe("archivo.md")).toBe("md");
    expect(formatoDe("archivo.srt")).toBe("srt");
    expect(formatoDe("archivo.pdf")).toBeNull();
  });

  it("debe traducir un archivo txt básico", async () => {
    const mockTraducir = async (textos: string[]) => textos.map(t => `[es] ${t}`);
    const { contenido } = await traducirDocumento(
      "hola\n\nmundo",
      "txt",
      "en",
      "es",
      mockTraducir
    );
    expect(contenido).toBe("[es] hola\n\n[es] mundo");
  });

  it("debe conservar bloques de código en markdown", async () => {
    const mockTraducir = async (textos: string[]) => textos.map(t => `[es] ${t}`);
    const markdown = "# Título\n\n```js\nconst x = 1;\n```\n\nTexto normal";
    const { contenido } = await traducirDocumento(
      markdown,
      "md",
      "en",
      "es",
      mockTraducir
    );
    expect(contenido).toContain("```js\nconst x = 1;\n```");
    expect(contenido).toContain("[es] # Título");
  });

  it("debe conservar tiempos y numeración en srt", async () => {
    const mockTraducir = async (textos: string[]) => textos.map(t => `[es] ${t}`);
    const srt = "1\n00:00:01,000 --> 00:00:03,000\nHello world";
    const { contenido } = await traducirDocumento(
      srt,
      "srt",
      "en",
      "es",
      mockTraducir
    );
    expect(contenido).toContain("00:00:01,000 --> 00:00:03,000");
    expect(contenido).toContain("[es] Hello world");
  });

  it("lanza error si la longitud difiere", async () => {
    const mockTraducir = async () => ["diferente"];
    await expect(
      traducirDocumento("a\n\nb", "txt", "en", "es", mockTraducir)
    ).rejects.toThrow("La traducción devolvió un número distinto de segmentos");
  });
});
