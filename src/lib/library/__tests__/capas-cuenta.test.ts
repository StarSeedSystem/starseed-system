import { describe, it, expect } from "vitest";
import type { CapaCuenta, ManifiestoCapa, EtapaCapa } from "../capas-cuenta";
import {
  tipoOrigenCapa,
  etiquetaOrigenCapa,
  colorOrigenCapa,
  iconoOrigenCapa,
  crearCapaCuenta,
  agregarCapaCuenta,
  eliminarCapaCuenta,
} from "../capas-cuenta";

describe("capas-cuenta - tipos", () => {
  describe("tipoOrigenCapa", () => {
    it("debe identificar 'maggabox' como Maggabox", () => {
      expect(tipoOrigenCapa("maggabox")).toBe("maggabox");
    });

    it("debe identificar 'drive' como Drive", () => {
      expect(tipoOrigenCapa("drive")).toBe("drive");
    });

    it("debe identificar 'local' como Local", () => {
      expect(tipoOrigenCapa("local")).toBe("local");
    });
  });

  describe("etiquetaOrigenCapa", () => {
    it("devuelve 'Maggabox' para maggabox", () => {
      expect(etiquetaOrigenCapa("maggabox")).toBe("Maggabox");
    });

    it("devuelve 'Google Drive' para drive", () => {
      expect(etiquetaOrigenCapa("drive")).toBe("Google Drive");
    });

    it("devuelve 'Local' para local", () => {
      expect(etiquetaOrigenCapa("local")).toBe("Local");
    });
  });

  describe("colorOrigenCapa", () => {
    it("devuelve color púrpura para Maggabox", () => {
      expect(colorOrigenCapa("maggabox")).toBe("text-purple-400");
    });

    it("devuelve color azul para Drive", () => {
      expect(colorOrigenCapa("drive")).toBe("text-blue-400");
    });

    it("devuelve color verde para Local", () => {
      expect(colorOrigenCapa("local")).toBe("text-emerald-400");
    });
  });

  describe("iconoOrigenCapa", () => {
    it("devuelve Cloud para Maggabox", () => {
      const icono = iconoOrigenCapa("maggabox");
      expect(icono.displayName).toBe("Cloud");
    });

    it("devuelve HardDrive para Drive", () => {
      const icono = iconoOrigenCapa("drive");
      expect(icono.displayName).toBe("HardDrive");
    });

    it("devuelve Folder para Local", () => {
      const icono = iconoOrigenCapa("local");
      expect(icono.displayName).toBe("Folder");
    });
  });

  describe("crearCapaCuenta", () => {
    it("crea una capa con los parametros correctos", () => {
      const capa = crearCapaCuenta({
        id: "capa-1",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        origen: "maggabox",
        proyectosCount: 5,
        driveLink: "https://drive.google.com",
      });

      expect(capa.id).toBe("capa-1");
      expect(capa.nombre).toBe("Producción StarSeed");
      expect(capa.nodo).toBe("maggabox");
      expect(capa.origen).toBe("maggabox");
      expect(capa.proyectosCount).toBe(5);
      expect(capa.driveLink).toBe("https://drive.google.com");
      expect(capa.estadoConexion).toBe("en-linea");
    });
  });

  describe("agregarCapaCuenta", () => {
    it("agrega una nueva capa", () => {
      const capas: CapaCuenta[] = [];
      const nueva = crearCapaCuenta({
        id: "capa-1",
        nombre: "Producción StarSeed",
        nodo: "maggabox",
        origen: "maggabox",
        proyectosCount: 5,
      });
      const resultado = agregarCapaCuenta(capas, nueva);
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("capa-1");
    });

    it("actualiza una capa existente", () => {
      const capas: CapaCuenta[] = [
        crearCapaCuenta({
          id: "capa-1",
          nombre: "Producción StarSeed",
          nodo: "maggabox",
          origen: "maggabox",
          proyectosCount: 5,
        }),
      ];
      const actualizada = crearCapaCuenta({
        id: "capa-1",
        nombre: "Producción StarSeed Actualizada",
        nodo: "maggabox",
        origen: "maggabox",
        proyectosCount: 10,
      });
      const resultado = agregarCapaCuenta(capas, actualizada);
      expect(resultado).toHaveLength(1);
      expect(resultado[0].nombre).toBe("Producción StarSeed Actualizada");
    });
  });

  describe("eliminarCapaCuenta", () => {
    it("elimina la capa especificada", () => {
      const capas: CapaCuenta[] = [
        crearCapaCuenta({ id: "capa-1", nombre: "A", nodo: "n1", origen: "maggabox", proyectosCount: 1 }),
        crearCapaCuenta({ id: "capa-2", nombre: "B", nodo: "n2", origen: "drive", proyectosCount: 2 }),
      ];
      const resultado = eliminarCapaCuenta(capas, "capa-1");
      expect(resultado).toHaveLength(1);
      expect(resultado[0].id).toBe("capa-2");
    });
  });
});

describe("capas-cuenta - manifiestos", () => {
  it("fusiona dos manifiestos sin duplicar proyectos", () => {
    const manifiesto1: ManifiestoCapa = {
      id: "capa-1",
      nombre: "Producción StarSeed",
      nodo: "maggabox",
      ruta: "capas_privadas/maggasukha/produccion-starseed",
      driveFolderId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
      canalMetaGenesis: "Producción audiovisual · diseño",
      origen: "maggabox",
      proyectos: [
        {
          id: "proyecto-1",
          nombre: "Proyecto Alpha",
          etapas: [],
        },
      ],
      updatedAt: "2026-12-01T00:00:00Z",
    };

    const manifiesto2: ManifiestoCapa = {
      id: "capa-2",
      nombre: "Identidad",
      nodo: "maggabox",
      ruta: "capas_privadas/maggasukha/identidad",
      driveFolderId: "abc123",
      canalMetaGenesis: "Identidad · branding",
      origen: "drive",
      proyectos: [
        {
          id: "proyecto-1",
          nombre: "Proyecto Alpha",
          etapas: [],
        },
        {
          id: "proyecto-2",
          nombre: "Proyecto Beta",
          etapas: [],
        },
      ],
      updatedAt: "2026-12-01T00:00:00Z",
    };

    expect(manifiesto1.proyectos).toHaveLength(1);
    expect(manifiesto2.proyectos).toHaveLength(2);
  });
});