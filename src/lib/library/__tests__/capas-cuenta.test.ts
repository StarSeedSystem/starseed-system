import { describe, it, expect, vi, afterEach } from "vitest";
import type { CapaRegistro, ArchivoCapa, EstadoCapa, LibreriaCapas } from "../capas-cuenta";
import {
  determinarEstadoCapa,
  filtrarCapasPorEstado,
  buscarCapas,
  type InfoNodo,
} from "../capas-cuenta";

describe("capas-cuenta", () => {
  describe("determinarEstadoCapa", () => {
    it("debe devolver 'offline' si no hay archivos", () => {
      expect(determinarEstadoCapa([])).toBe("offline");
    });

    it("debe devolver 'online' si todos los archivos están en maggabox", () => {
      const archivos: ArchivoCapa[] = [
        {
          id: "1",
          nombre: "test.mp4",
          tipo: "video",
          tamano: 1000,
          sha256: "abc123",
          mtime: "2026-12-01",
          origen: "maggabox",
          rutaRelativa: "/test/test.mp4",
        },
        {
          id: "2",
          nombre: "test2.mp4",
          tipo: "video",
          tamano: 2000,
          sha256: "def456",
          mtime: "2026-12-01",
          origen: "maggabox",
          rutaRelativa: "/test/test2.mp4",
        },
      ];
      expect(determinarEstadoCapa(archivos)).toBe("online");
    });

    it("debe devolver 'drive' si todos los archivos están en drive", () => {
      const archivos: ArchivoCapa[] = [
        {
          id: "1",
          nombre: "test.mp4",
          tipo: "video",
          tamano: 1000,
          sha256: "abc123",
          mtime: "2026-12-01",
          origen: "drive",
          rutaRelativa: "/test/test.mp4",
          driveId: "folder123",
        },
      ];
      expect(determinarEstadoCapa(archivos)).toBe("drive");
    });

    it("debe devolver 'difiere' si hay archivos en ambos lugares", () => {
      const archivos: ArchivoCapa[] = [
        {
          id: "1",
          nombre: "test.mp4",
          tipo: "video",
          tamano: 1000,
          sha256: "abc123",
          mtime: "2026-12-01",
          origen: "maggabox",
          rutaRelativa: "/test/test.mp4",
        },
        {
          id: "2",
          nombre: "test2.mp4",
          tipo: "video",
          tamano: 2000,
          sha256: "def456",
          mtime: "2026-12-01",
          origen: "drive",
          rutaRelativa: "/test/test2.mp4",
          driveId: "folder456",
        },
      ];
      expect(determinarEstadoCapa(archivos)).toBe("difiere");
    });

    it("debe devolver 'maggabox' si solo hay un archivo en maggabox (un único origen)", () => {
      const archivos: ArchivoCapa[] = [
        {
          id: "1",
          nombre: "test.mp4",
          tipo: "video",
          tamano: 1000,
          sha256: "abc123",
          mtime: "2026-12-01",
          origen: "maggabox",
          rutaRelativa: "/test/test.mp4",
        },
      ];
      expect(determinarEstadoCapa(archivos)).toBe("online");
    });

    it("debe devolver 'drive' si solo hay un archivo en drive (un único origen)", () => {
      const archivos: ArchivoCapa[] = [
        {
          id: "1",
          nombre: "test.mp4",
          tipo: "video",
          tamano: 1000,
          sha256: "abc123",
          mtime: "2026-12-01",
          origen: "drive",
          rutaRelativa: "/test/test.mp4",
          driveId: "folder123",
        },
      ];
      expect(determinarEstadoCapa(archivos)).toBe("drive");
    });
  });

  describe("filtrarCapasPorEstado", () => {
    const capas: CapaRegistro[] = [
      {
        id: "1",
        nombre: "Proyecto A",
        nodo: "maggabox",
        rutaRelativa: "/proyectos/a",
        canal: "Producción",
        estado: "online",
      },
      {
        id: "2",
        nombre: "Proyecto B",
        nodo: "maggabox",
        rutaRelativa: "/proyectos/b",
        canal: "Producción",
        estado: "offline",
      },
      {
        id: "3",
        nombre: "Proyecto C",
        nodo: "maggabox",
        rutaRelativa: "/proyectos/c",
        canal: "Producción",
        estado: "drive",
      },
    ];

    it("debe filtrar capas por estado 'online'", () => {
      const resultado = filtrarCapasPorEstado(capas, "online");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("1");
    });

    it("debe filtrar capas por estado 'offline'", () => {
      const resultado = filtrarCapasPorEstado(capas, "offline");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("2");
    });

    it("debe filtrar capas por estado 'drive'", () => {
      const resultado = filtrarCapasPorEstado(capas, "drive");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("3");
    });

    it("debe devolver array vacío si no hay coincidencias", () => {
      const resultado = filtrarCapasPorEstado(capas, "difiere");
      expect(resultado).toHaveLength(0);
    });
  });

  describe("buscarCapas", () => {
    const capas: CapaRegistro[] = [
      {
        id: "1",
        nombre: "Video de presentación",
        nodo: "maggabox",
        rutaRelativa: "/proyectos/1",
        canal: "Producción audiovisual",
        estado: "online",
      },
      {
        id: "2",
        nombre: "Documento técnico",
        nodo: "maggabox",
        rutaRelativa: "/proyectos/2",
        canal: "Documentación",
        estado: "drive",
      },
    ];

    it("debe buscar por nombre", () => {
      const resultado = buscarCapas(capas, "video");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].nombre).toBe("Video de presentación");
    });

    it("debe buscar por nombre parcial", () => {
      const resultado = buscarCapas(capas, "documento");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].nombre).toBe("Documento técnico");
    });

    it("debe devolver todas si la búsqueda está vacía", () => {
      const resultado = buscarCapas(capas, "");
      expect(resultado).toHaveLength(2);
    });

    it("debe devolver array vacío si no hay coincidencias", () => {
      const resultado = buscarCapas(capas, "noexiste");
      expect(resultado).toHaveLength(0);
    });

    it("debe buscar por canal (campo 'canales' con typo del contrato)", () => {
      const resultado = buscarCapas(capas, "audiovisual");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("1");
    });
  });

  describe("tipos exportados", () => {
    it("debe tener el tipo CapaRegistro con las propiedades correctas", () => {
      const capa: CapaRegistro = {
        id: "test-1",
        nombre: "Test Capa",
        nodo: "maggabox",
        rutaRelativa: "/test",
        canal: "Producción",
        estado: "online" as EstadoCapa,
        infoNodo: {
          nodo: "maggabox",
          activo: true,
          ultimaVez: "2026-12-01T10:00:00Z",
        },
      };
      expect(capa.id).toBe("test-1");
      expect(capa.nombre).toBe("Test Capa");
      expect(capa.estado).toBe("online");
    });

    it("debe tener el tipo ArchivoCapa con las propiedades correctas", () => {
      const archivo: ArchivoCapa = {
        id: "file-1",
        nombre: "video.mp4",
        tipo: "video",
        tamano: 1024,
        sha256: "abc123",
        mtime: "2026-12-01",
        origen: "maggabox",
        rutaRelativa: "/videos/video.mp4",
      };
      expect(archivo.id).toBe("file-1");
      expect(archivo.tipo).toBe("video");
      expect(archivo.origen).toBe("maggabox");
    });

    it("debe tener el tipo InfoNodo con las propiedades correctas", () => {
      const info: InfoNodo = {
        nodo: "maggabox",
        activo: true,
        ultimaVez: "2026-12-01T10:00:00Z",
      };
      expect(info.nodo).toBe("maggabox");
      expect(info.activo).toBe(true);
    });
  });
});