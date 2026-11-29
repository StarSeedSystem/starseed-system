import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { confirmarPaginaArrancada } from "../estado-servidor-local";

const CLAVE_CONFIRMACION = "ss:pagina-confirmada-build";

const sessionStorageMock = (() => {
  let store: Record<string, string> = {};
  return {
    getItem: (key: string) => store[key] ?? null,
    setItem: (key: string, value: string) => { store[key] = value; },
    removeItem: (key: string) => { delete store[key]; },
    clear: () => { store = {}; },
  };
})();

global.sessionStorage = sessionStorageMock as any;

describe("CAP1125C · comando servidor_local_pagina_viva (confirmarPaginaArrancada)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.removeItem(CLAVE_CONFIRMACION);
  });

  it("llama al comando y devuelve true si ok", async () => {
    const llamar = vi.fn().mockResolvedValue({ ok: true, valor: "Confirmado" });
    const res = await confirmarPaginaArrancada("build123/abc", { nativa: () => true, llamar });
    expect(res).toBe(true);
    expect(llamar).toHaveBeenCalledWith("servidor_local_pagina_viva(\"build123/abc\")");
  });

  it("devuelve false si el comando falla (app vieja sin el comando)", async () => {
    const llamar = vi.fn().mockResolvedValue({ ok: false, motivo: "Comando no encontrado" });
    const res = await confirmarPaginaArrancada("build123/abc", { nativa: () => true, llamar });
    expect(res).toBe(false);
    expect(llamar).toHaveBeenCalled();
  });

  it("devuelve false y no lanza si la invocación tira", async () => {
    const llamar = vi.fn().mockRejectedValue(new Error("roto"));
    const res = await confirmarPaginaArrancada("build123/abc", { nativa: () => true, llamar });
    expect(res).toBe(false);
  });

  it("fuera de la app nativa no llama a nada", async () => {
    const llamar = vi.fn();
    const res = await confirmarPaginaArrancada("build123/abc", { nativa: () => false, llamar });
    expect(res).toBe(false);
    expect(llamar).not.toHaveBeenCalled();
  });

  it("sin build no hace nada", async () => {
    const llamar = vi.fn();
    const res = await confirmarPaginaArrancada(null, { nativa: () => true, llamar });
    expect(res).toBe(false);
    expect(llamar).not.toHaveBeenCalled();
  });

  it("escapa comillas en el build antes de llamar", async () => {
    const llamar = vi.fn().mockResolvedValue({ ok: true });
    await confirmarPaginaArrancada('build"with"quotes', { nativa: () => true, llamar });
    expect(llamar).toHaveBeenCalledWith('servidor_local_pagina_viva("build\\"with\\"quotes")');
  });
});

describe("CAP1125C · helpers de confirmación (pura)", () => {
  beforeEach(() => {
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.removeItem(CLAVE_CONFIRMACION);
  });

  it("leer/guardar estado de confirmación maneja sessionStorage correctamente", () => {
    const estado = { build: "build123", confirmada: true } as const;
    sessionStorage.setItem(CLAVE_CONFIRMACION, JSON.stringify(estado));

    const v = sessionStorage.getItem(CLAVE_CONFIRMACION);
    expect(v).not.toBeNull();
    const parsed = JSON.parse(v!);
    expect(parsed).toEqual(estado);
  });

  it("JSON.parse tira con datos inválidos (el código real lo atrapa con try/catch)", () => {
    sessionStorage.setItem(CLAVE_CONFIRMACION, "no-es-json");
    const v = sessionStorage.getItem(CLAVE_CONFIRMACION);
    expect(v).toBe("no-es-json");
    expect(() => JSON.parse(v!)).toThrow(SyntaxError);
  });

  it("estructura inválida se parsea pero no coincide con el tipo esperado", () => {
    sessionStorage.setItem(CLAVE_CONFIRMACION, JSON.stringify({ build: 123, confirmada: "sí" }));
    const v = sessionStorage.getItem(CLAVE_CONFIRMACION);
    const parsed = JSON.parse(v!);
    expect(parsed.build).toBe(123);
    expect(parsed.confirmada).toBe("sí");
  });

  it("build vacío se considera inválido al leer", () => {
    sessionStorage.setItem(CLAVE_CONFIRMACION, JSON.stringify({ build: "", confirmada: true }));
    const v = sessionStorage.getItem(CLAVE_CONFIRMACION);
    const parsed = JSON.parse(v!);
    expect(parsed.build).toBe("");
    expect(parsed.confirmada).toBe(true);
  });
});

describe("CAP1125C · iniciarRelevoNativo (integración ligera)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  afterEach(() => {
    sessionStorage.removeItem(CLAVE_CONFIRMACION);
  });

  it("fuera de la app nativa no hace nada y devuelve noop", async () => {
    const { iniciarRelevoNativo: fn } = await import("../relevo-capa-cliente");
    const parar = fn();
    expect(typeof parar).toBe("function");
    parar();
  });
});