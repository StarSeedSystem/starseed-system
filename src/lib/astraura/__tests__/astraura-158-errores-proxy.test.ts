import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchAstraura158Status, motivoFallo158 } from "@/lib/astraura/astraura-158-client";

afterEach(() => { vi.unstubAllGlobals(); });

describe("motivoFallo158", () => {
  it("traduce los códigos crudos del proxy sin dejar el código a la vista", () => {
    for (const [status, error] of [[421, "local-no-disponible"], [503, "astraura-nube-no-disponible"]] as const) {
      const texto = motivoFallo158(status, { error });
      expect(texto).not.toContain(error);
      expect(texto).not.toContain("HTTP");
      expect(texto).toContain("Astraura");
    }
  });

  it("dice que está ocupada cuando el backend lo declara", () => {
    expect(motivoFallo158(503, { ocupado: true })).toContain("ocupada");
  });

  it("conserva estado y detalle en lo que no es un código conocido", () => {
    expect(motivoFallo158(403, { error: "Ruta no permitida." })).toBe("HTTP 403: Ruta no permitida.");
    expect(motivoFallo158(404, { detail: "Not Found" })).toBe("HTTP 404: Not Found");
    expect(motivoFallo158(500, null)).toBe("HTTP 500");
    expect(motivoFallo158(500, { error: "constructor" })).toBe("HTTP 500: constructor");
  });
});

describe("cliente 1.58", () => {
  it("entrega a la interfaz el texto traducido", async () => {
    vi.stubGlobal("window", {});
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ error: "astraura-nube-no-disponible" }, { status: 503 })));
    const r = await fetchAstraura158Status("nube");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/^la nube de Astraura 1\.58-bit no está disponible/);
  });
});
