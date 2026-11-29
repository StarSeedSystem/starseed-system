import { describe, it, expect, vi, beforeEach } from "vitest";
import { confirmarSiRelevo } from "../relevo-capa-cliente";
import { etiquetaBuild } from "@/lib/pwa/build-corriendo";
import { esAppNativa } from "../puente";
import { consultarEstadoServidor, confirmarPaginaArrancada } from "../estado-servidor-local";

vi.mock("@/lib/pwa/build-corriendo", () => ({
  etiquetaBuild: vi.fn(() => "test-build/abc123"),
}));

vi.mock("../puente", () => ({
  esAppNativa: vi.fn(() => true),
}));

vi.mock("../estado-servidor-local", () => ({
  consultarEstadoServidor: vi.fn(),
  confirmarPaginaArrancada: vi.fn(),
}));

describe("CAP1125C - confirmarSiRelevo", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(esAppNativa).mockReturnValue(true);
    vi.mocked(etiquetaBuild).mockReturnValue("test-build/abc123");
  });

  it("llama a confirmarPaginaArrancada una vez al arrancar si hay relevo pendiente", async () => {
    vi.mocked(consultarEstadoServidor).mockResolvedValue({
      fase: "local",
      relevo_build: "otro-build/def456",
      capa: "otro-build",
    } as any);

    vi.mocked(confirmarPaginaArrancada).mockResolvedValue(true);

    await confirmarSiRelevo();

    expect(confirmarPaginaArrancada).toHaveBeenCalledTimes(1);
    expect(confirmarPaginaArrancada).toHaveBeenCalledWith("test-build/abc123");
  });

  it("no rompe si confirmarPaginaArrancada falla (app vieja sin el comando)", async () => {
    vi.mocked(consultarEstadoServidor).mockResolvedValue({
      fase: "local",
      relevo_build: "otro-build/def456",
      capa: "otro-build",
    } as any);

    vi.mocked(confirmarPaginaArrancada).mockResolvedValue(false);

    await expect(confirmarSiRelevo()).resolves.not.toThrow();
    expect(confirmarPaginaArrancada).toHaveBeenCalledTimes(1);
  });

  it("no hace nada si no es app nativa", async () => {
    vi.mocked(esAppNativa).mockReturnValue(false);

    await confirmarSiRelevo();

    expect(consultarEstadoServidor).not.toHaveBeenCalled();
    expect(confirmarPaginaArrancada).not.toHaveBeenCalled();
  });

  it("no confirma si no hay relevo pendiente", async () => {
    vi.mocked(consultarEstadoServidor).mockResolvedValue({
      fase: "local",
      relevo_build: null,
      capa: "test-build",
    } as any);

    await confirmarSiRelevo();

    expect(confirmarPaginaArrancada).not.toHaveBeenCalled();
  });

  it("no confirma si la build ya coincide con la confirmada", async () => {
    vi.mocked(consultarEstadoServidor).mockResolvedValue({
      fase: "local",
      relevo_build: "test-build/abc123",
      capa: "test-build",
    } as any);

    await confirmarSiRelevo();

    expect(confirmarPaginaArrancada).not.toHaveBeenCalled();
  });
});