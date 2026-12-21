import { describe, it, expect } from "vitest";
import { redactar } from "../redactar";

describe("redactar", () => {
  it("debe ocultar claves de API conocidas", () => {
    expect(redactar("La clave es sk-1234567890123456")).toBe("La clave es [oculto]");
    expect(redactar("ghp_1234567890123456")).toBe("[oculto]");
  });

  it("debe ocultar JWTs", () => {
    expect(redactar("Token: eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIiwibmFtZSI6IkpvaG4gRG9lIiwiaWF0IjoxNTE2MjM5MDIyfQ.SflKxwRJSMeKKF2QT4fwpMeJf36POk6yJV_adQssw5c")).toBe("Token: [oculto]");
  });

  it("debe ser idempotente", () => {
    const texto = "clave secreta: sk-1234567890123456";
    const primera = redactar(texto);
    const segunda = redactar(primera);
    expect(primera).toBe(segunda);
    expect(primera).toBe("clave secreta: [oculto]");
  });

  it("no debe tocar texto normal", () => {
    expect(redactar("abre Documentos y baja")).toBe("abre Documentos y baja");
  });
});
