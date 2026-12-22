import { describe, it, expect } from "vitest";
import { redactar } from "../redactar";

describe("redactar", () => {
  it("redacta JWT", () => {
    const texto = "Token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c";
    expect(redactar(texto)).not.toContain("eyJhbG");
    expect(redactar(texto)).toContain("[oculto]");
  });

  it("redacta Authorization Bearer", () => {
    const texto = "Authorization: Bearer secret-token-123";
    expect(redactar(texto)).toBe("Authorization: Bearer [oculto]");
  });

  it("redacta parámetros de URL", () => {
    const texto = "api_url?key=secret12345678901234567890&user=test";
    expect(redactar(texto)).toBe("api_url?key=[oculto]&user=test");
  });

  it("es idempotente", () => {
    const texto = "key=secret12345678901234567890";
    const redactado1 = redactar(texto);
    const redactado2 = redactar(redactado1);
    expect(redactado1).toBe(redactado2);
  });

  it("no toca texto normal", () => {
    const texto = "abre Documentos y baja";
    expect(redactar(texto)).toBe("abre Documentos y baja");
  });
});
