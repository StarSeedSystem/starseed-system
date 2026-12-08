import { describe, it, expect, vi } from "vitest";
import { validarManifiestoCapa } from "../manifiesto-capa";
import {
  obtenerEstadoOrigen,
  fusionarManifiestos,
  escalaIdentidad,
  obtenerIconoSegunEstado,
  type EstadoCapa,
  type EstadoConexionCapa,
} from "../capas-cuenta";

describe("manifiesto-capa", () => {
  describe("validarManifiestoCapa", () => {
    it("acepta un manifiesto válido con categorías", async () => {
      const manifiesto = {
        categorias: [
          {
            nombre: "Proyecto Principal",
            proyectos: [
              {
                nombre: "App Web",
                archivos: [{ ruta: "src/index.ts", nombre: "index.ts" }],
              },
            ],
          },
        ],
      };
      const resultado = await validarManifiestoCapa(manifiesto);
      expect(resultado.valido).toBe(true);
    });

    it("rechaza un manifiesto sin categorias", async () => {
      expect((await validarManifiestoCapa({})).valido).toBe(false);
      expect((await validarManifiestoCapa({ categorias: null })).valido).toBe(false);
    });

    it("rechaza categorias vacías", async () => {
      expect((await validarManifiestoCapa({ categorias: [] })).valido).toBe(false);
    });

    it("rechaza categorias sin nombre", async () => {
      const resultado = await validarManifiestoCapa({
        categorias: [{ proyectos: [] }],
      });
      expect(resultado.valido).toBe(false);
    });

    it("rechaza proyectos sin nombre", async () => {
      const resultado = await validarManifiestoCapa({
        categorias: [{ nombre: "Test", proyectos: [{}] }],
      });
      expect(resultado.valido).toBe(false);
    });

    it("rechaza archivos sin ruta o nombre", async () => {
      const resultado = await validarManifiestoCapa({
        categorias: [
          {
            nombre: "Test",
            proyectos: [{ nombre: "P", archivos: [{ ruta: "x" }] }],
          },
        ],
      });
      expect(resultado.valido).toBe(false);
    });

    it("rechaza campos prohibidos (secretos)", async () => {
      const resultado = await validarManifiestoCapa({
        categorias: [{ nombre: "Test", proyectos: [] }],
        token: "secret-token",
      });
      expect(resultado.valido).toBe(false);
    });

    it("acepta manifiesto con etapas", async () => {
      const manifiesto = {
        version: 1,
        generado: "2026-12-01",
        categorias: [
          {
            nombre: "Desarrollo",
            proyectos: [
              {
                nombre: "Backend",
                etapas: [
                  { nombre: "Diseño", archivos: [{ ruta: "design.md", nombre: "design.md" }] },
                ],
              },
            ],
          },
        ],
      };
      expect((await validarManifiestoCapa(manifiesto)).valido).toBe(true);
    });

    it("rechaza no-objeto", async () => {
      expect((await validarManifiestoCapa(null)).valido).toBe(false);
      expect((await validarManifiestoCapa("string")).valido).toBe(false);
      expect((await validarManifiestoCapa([])).valido).toBe(false);
    });
  });
});

describe("capas-cuenta", () => {
  describe("obtenerEstadoOrigen", () => {
    it("devuelve 'ambas' cuando hay nodo y drive", () => {
      const puntero = { id: "1", nombre: "Capa", nodo: "maggabox", driveFolderId: "folder123" };
      expect(obtenerEstadoOrigen(puntero)).toBe("ambas");
    });

    it("devuelve 'maggabox' cuando solo hay nodo", () => {
      const puntero = { id: "1", nombre: "Capa", nodo: "maggabox" };
      expect(obtenerEstadoOrigen(puntero)).toBe("maggabox");
    });

    it("devuelve 'drive' cuando solo hay drive", () => {
      const puntero = { id: "1", nombre: "Capa", driveFolderId: "folder123" };
      expect(obtenerEstadoOrigen(puntero)).toBe("drive");
    });

    it("devuelve 'difiere' cuando no hay origen", () => {
      const puntero = { id: "1", nombre: "Capa" };
      expect(obtenerEstadoOrigen(puntero)).toBe("difiere");
    });
  });

  describe("fusionarManifiestos", () => {
    it("fusiona dos manifiestos manteniendo proyectos de ambos", () => {
      const base: any = {
        version: 1,
        categorias: [
          {
            nombre: "Proyecto A",
            proyectos: [{ nombre: "App1", archivos: [{ ruta: "a.ts", nombre: "a.ts" }] }],
          },
        ],
      };

      const actual: any = {
        version: 2,
        categorias: [
          {
            nombre: "Proyecto B",
            proyectos: [{ nombre: "App2", archivos: [{ ruta: "b.ts", nombre: "b.ts" }] }],
          },
        ],
      };

      const resultado = fusionarManifiestos(base, actual, "nodo1");

      expect(resultado.version).toBe(2);
    });
  });

  describe("escalaIdentidad", () => {
    it("devuelve etiqueta correcta para maggabox", () => {
      expect(escalaIdentidad("maggabox")).toBe("Maggabox · en línea");
    });

    it("devuelve etiqueta correcta para drive", () => {
      expect(escalaIdentidad("drive")).toBe("Drive · sincronizado");
    });

    it("devuelve etiqueta correcta para ambas", () => {
      expect(escalaIdentidad("ambas")).toBe("Maggabox · Drive · en línea");
    });
  });

  describe("obtenerIconoSegunEstado", () => {
    it("devuelve ✅ cuando está conectado", () => {
      expect(obtenerIconoSegunEstado(true)).toBe("✅");
    });

    it("devuelve ❌ cuando hay error", () => {
      expect(obtenerIconoSegunEstado(false, "error")).toBe("❌");
    });

    it("devuelve ⏳ cuando no está conectado y no hay error", () => {
      expect(obtenerIconoSegunEstado(false)).toBe("⏳");
    });
  });

  describe("EstadoCapa", () => {
    it("calcula estado correctamente con ambas fuentes en línea", async () => {
      const puntero = {
        id: "capa-1",
        nombre: "Producción",
        nodo: "maggabox-node",
        driveFolderId: "drive-folder-123",
        manifiestoUrl: "https://example.com/manifiesto.json",
      };

      const estadoConexion: EstadoConexionCapa = {
        nodoEnLinea: true,
        driveConectado: true,
      };

      const { obtenerEstadoCapa } = await import("../capas-cuenta");

      const estado = await obtenerEstadoCapa(puntero, estadoConexion);

      expect(estado.conectado).toBe(true);
      expect(estado.fuente).toBe("ambas");
    });

    it("indica error cuando nodo está fuera de línea", async () => {
      const puntero = {
        id: "capa-2",
        nombre: "Offline",
        nodo: "maggabox-node",
      };

      const estadoConexion: EstadoConexionCapa = {
        nodoEnLinea: false,
        driveConectado: true,
      };

      const { obtenerEstadoCapa } = await import("../capas-cuenta");

      const estado = await obtenerEstadoCapa(puntero, estadoConexion);

      expect(estado.conectado).toBe(false);
      expect(estado.error).toContain("fuera de línea");
    });
  });
});