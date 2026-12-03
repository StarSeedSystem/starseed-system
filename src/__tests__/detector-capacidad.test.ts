import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { CapacidadSistema, OpcionesDetector, ResultadoDetector } from "../utils/detector-capacidad-types";

const { mockOs, mockFs } = vi.hoisted(() => ({
  mockOs: {
    platform: vi.fn(),
    totalmem: vi.fn(),
    freemem: vi.fn(),
    cpus: vi.fn(),
  },
  mockFs: {
    statfsSync: vi.fn(),
  },
}));

const modulosMock = { os: mockOs, fs: mockFs };

let detectarCapacidad: (opciones?: OpcionesDetector, modulos?: { os: typeof mockOs; fs: typeof mockFs }) => ResultadoDetector;

beforeEach(async () => {
  vi.resetModules();
  vi.clearAllMocks();
  const modulo = await import("../utils/detector-capacidad");
  detectarCapacidad = modulo.detectarCapacidad;
});

afterEach(() => {
  vi.resetAllMocks();
});

describe("detector-capacidad - DET1002", () => {
  describe("Detección básica de RAM", () => {
    it("debe detectar RAM en macOS (16 GB)", () => {
      mockOs.platform.mockReturnValue("darwin");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({}));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 100000000, bfree: 50000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.ramGb).toBe(16);
        expect(resultado.valor.sistemaOperativo).toBe("macos");
      }
    });

    it("debe detectar RAM en Linux (32 GB)", () => {
      mockOs.platform.mockReturnValue("linux");
      mockOs.totalmem.mockReturnValue(32 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(16).fill({}));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 200000000, bfree: 100000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.ramGb).toBe(32);
        expect(resultado.valor.sistemaOperativo).toBe("linux");
      }
    });

    it("debe detectar RAM en Android (8 GB)", () => {
      mockOs.platform.mockReturnValue("android");
      mockOs.totalmem.mockReturnValue(8 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({}));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 50000000, bfree: 25000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.ramGb).toBe(8);
        expect(resultado.valor.sistemaOperativo).toBe("android");
      }
    });
  });

  describe("Detección de GPU/CPU con soporte ML", () => {
    it("debe detectar GPU Apple Silicon con Metal y soporte ML en macOS", () => {
      mockOs.platform.mockReturnValue("darwin");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(10).fill({ model: "Apple M2" }));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 100000000, bfree: 50000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.gpuDisponible).toBe(true);
        expect(resultado.valor.soporteMl).toBe(true);
        expect(resultado.valor.gpu.familia).toBe("apple");
        expect(resultado.valor.modeloSugerido).toContain("Metal");
      }
    });

    it("debe detectar GPU NVIDIA con CUDA y soporte ML en Linux", () => {
      mockOs.platform.mockReturnValue("linux");
      mockOs.totalmem.mockReturnValue(32 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(16).fill({ model: "NVIDIA RTX" }));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 200000000, bfree: 100000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.gpuDisponible).toBe(true);
        expect(resultado.valor.soporteMl).toBe(true);
        expect(resultado.valor.modeloSugerido).toContain("CUDA");
      }
    });

    it("debe detectar CPU con GPU integrada Intel (OpenVINO) y soporte ML", () => {
      mockOs.platform.mockReturnValue("linux");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({ model: "Intel i7" }));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 100000000, bfree: 50000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.gpuDisponible).toBe(true);
        expect(resultado.valor.soporteMl).toBe(true);
        expect(resultado.valor.gpu.familia).toBe("intel");
        expect(resultado.valor.modeloSugerido).toContain("OpenVINO");
      }
    });
  });

  describe("Detección de espacio en disco", () => {
    it("debe detectar espacio libre en disco (500 GB libres de 1 TB)", () => {
      mockOs.platform.mockReturnValue("linux");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({}));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 244140625, bfree: 122070312 }); // ~1 TB total, ~500 GB libre

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.discoGb).toBeGreaterThanOrEqual(450);
        expect(resultado.valor.discoGb).toBeLessThanOrEqual(550);
      }
    });
  });

  describe("Función pura con estructura de salida completa", () => {
    it("debe devolver todos los campos requeridos en el diccionario", () => {
      mockOs.platform.mockReturnValue("darwin");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({ model: "Apple M2" }));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 100000000, bfree: 50000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        const v = resultado.valor;
        expect(typeof v.ramGb).toBe("number");
        expect(typeof v.discoGb).toBe("number");
        expect(typeof v.gpuDisponible).toBe("boolean");
        expect(typeof v.soporteMl).toBe("boolean");
        expect(typeof v.modeloSugerido).toBe("string");
        expect(typeof v.umbralArranqueGb).toBe("number");
        expect(typeof v.umbralRecomendadoGb).toBe("number");
        expect(typeof v.sistemaOperativo).toBe("string");
        expect(typeof v.gpu).toBe("object");
        expect(typeof v.nucleosCpu).toBe("number");
      }
    });

    it("debe calcular umbrales correctos: arranque = 4 GB, recomendado = 8 GB para macOS con Apple Silicon", () => {
      mockOs.platform.mockReturnValue("darwin");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({ model: "Apple M2" }));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 100000000, bfree: 50000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.umbralArranqueGb).toBe(4);
        expect(resultado.valor.umbralRecomendadoGb).toBe(8);
      }
    });
  });

  describe("Manejo de errores", () => {
    it("debe fallar con RAM_NO_DETECTADA cuando totalmem devuelve 0", () => {
      mockOs.platform.mockReturnValue("linux");
      mockOs.totalmem.mockReturnValue(0);
      mockOs.cpus.mockReturnValue(Array(4).fill({}));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 100000000, bfree: 50000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(false);
      const error = resultado as { ok: false; codigo: string; error: string };
      expect(error.codigo).toBe("RAM_NO_DETECTADA");
      expect(error.error).toContain("RAM");
    });

    it("debe fallar con DISCO_NO_DETECTADO cuando statfsSync falla", () => {
      mockOs.platform.mockReturnValue("linux");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({}));
      mockFs.statfsSync.mockImplementation(() => { throw new Error("ENOENT"); });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(false);
      const error = resultado as { ok: false; codigo: string; error: string };
      expect(error.codigo).toBe("DISCO_NO_DETECTADO");
      expect(error.error).toContain("disco");
    });

    it("debe fallar con SISTEMA_DESCONOCIDO para plataforma no reconocida", () => {
      mockOs.platform.mockReturnValue("freebsd");
      mockOs.totalmem.mockReturnValue(16 * 1024 * 1024 * 1024);
      mockOs.cpus.mockReturnValue(Array(8).fill({}));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 100000000, bfree: 50000000 });

      const resultado = detectarCapacidad({}, modulosMock);

      expect(resultado.ok).toBe(false);
      const error = resultado as { ok: false; codigo: string; error: string };
      expect(error.codigo).toBe("SISTEMA_DESCONOCIDO");
    });

    it("debe permitir forzar valores via opciones para testing", () => {
      mockOs.platform.mockReturnValue("linux");
      mockOs.totalmem.mockReturnValue(1024 * 1024 * 1024); // 1 GB real
      mockOs.cpus.mockReturnValue(Array(2).fill({}));
      mockFs.statfsSync.mockReturnValue({ bsize: 4096, blocks: 10000000, bfree: 5000000 });

      const resultado = detectarCapacidad({
        forzarRamGb: 64,
        forzarDiscoGb: 2000,
        forzarNucleos: 32,
        forzarGpu: { familia: "nvidia", modelo: "RTX 4090", vramMb: 24576, disponible: true },
        forzarSistema: "linux",
      }, modulosMock);

      expect(resultado.ok).toBe(true);
      if (resultado.ok) {
        expect(resultado.valor.ramGb).toBe(64);
        expect(resultado.valor.discoGb).toBe(2000);
        expect(resultado.valor.nucleosCpu).toBe(32);
        expect(resultado.valor.gpu.familia).toBe("nvidia");
        expect(resultado.valor.gpu.modelo).toBe("RTX 4090");
      }
    });
  });
});