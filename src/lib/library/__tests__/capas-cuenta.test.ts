import { describe, it, expect } from "vitest";
import { registrarEntregaTaller, type ProduccionStarSeedCapa } from "../capas-cuenta";

describe("capas-cuenta", () => {
  const capaInicial: ProduccionStarSeedCapa = {
    id: "capa-test",
    nombre: "Producción Test",
    proyectos: [],
  };

  describe("registrarEntregaTaller", () => {
    it("debe agregar un nuevo proyecto si no existe", () => {
      const resultado = registrarEntregaTaller(
        capaInicial,
        "proyecto-1",
        "04-bocetos-3d",
        ["boceto-1.blend", "boceto-1.mp4"],
        "/drive/Produccion/PTP1201E/04-bocetos",
        "index-4"
      );

      expect(resultado.proyectos).toHaveLength(1);
      expect(resultado.proyectos[0].id).toBe("proyecto-1");
      expect(resultado.proyectos[0].etapas).toContain("04-bocetos-3d");
      expect(resultado.proyectos[0].archivos).toContain("boceto-1.blend");
      expect(resultado.proyectos[0].archivos).toContain("boceto-1.mp4");
      expect(resultado.proyectos[0].carpeta).toBe("/drive/Produccion/PTP1201E/04-bocetos");
      expect(resultado.proyectos[0].indice).toBe("index-4");
    });

    it("debe añadir etapas y archivos a proyecto existente", () => {
      const capaConProyecto: ProduccionStarSeedCapa = {
        id: "capa-test",
        nombre: "Producción Test",
        proyectos: [
          {
            id: "proyecto-1",
            nombre: "Proyecto 1",
            etapas: ["04-bocetos-3d"],
            archivos: ["boceto-1.blend"],
            carpeta: "/drive/Produccion/PTP1201E/04-bocetos",
            indice: "index-4",
          },
        ],
      };

      const resultado = registrarEntregaTaller(
        capaConProyecto,
        "proyecto-1",
        "05-referencias",
        ["referencia-1.jpg", "referencia-2.jpg"],
        "/drive/Produccion/PTP1201E/05-referencias",
        "index-5"
      );

      expect(resultado.proyectos[0].etapas).toContain("04-bocetos-3d");
      expect(resultado.proyectos[0].etapas).toContain("05-referencias");
      expect(resultado.proyectos[0].archivos).toHaveLength(3);
      expect(resultado.proyectos[0].archivos).toContain("boceto-1.blend");
      expect(resultado.proyectos[0].archivos).toContain("referencia-1.jpg");
      expect(resultado.proyectos[0].archivos).toContain("referencia-2.jpg");
      expect(resultado.proyectos[0].carpeta).toBe("/drive/Produccion/PTP1201E/05-referencias");
      expect(resultado.proyectos[0].indice).toBe("index-5");
    });

    it("debe evitar duplicados en etapas", () => {
      const capaConEtapaDuplicada: ProduccionStarSeedCapa = {
        id: "capa-test",
        nombre: "Producción Test",
        proyectos: [
          {
            id: "proyecto-1",
            nombre: "Proyecto 1",
            etapas: ["04-bocetos-3d", "05-referencias"],
            archivos: ["archivo-1.png"],
            carpeta: "/drive/Produccion",
            indice: "index-1",
          },
        ],
      };

      const resultado = registrarEntregaTaller(
        capaConEtapaDuplicada,
        "proyecto-1",
        "05-referencias",
        ["archivo-2.png"],
        "/drive/Produccion",
        "index-1"
      );

      const etapas = resultado.proyectos[0].etapas;
      expect(etapas.filter((e) => e === "05-referencias")).toHaveLength(1);
    });

    it("debe evitar duplicados en archivos", () => {
      const capaConArchivoDuplicado: ProduccionStarSeedCapa = {
        id: "capa-test",
        nombre: "Producción Test",
        proyectos: [
          {
            id: "proyecto-1",
            nombre: "Proyecto 1",
            etapas: ["04-bocetos-3d"],
            archivos: ["render-1.png", "render-2.png"],
            carpeta: "/drive/Produccion",
            indice: "index-4",
          },
        ],
      };

      const resultado = registrarEntregaTaller(
        capaConArchivoDuplicado,
        "proyecto-1",
        "06-assets",
        ["render-2.png", "render-3.png"],
        "/drive/Produccion",
        "index-6"
      );

      expect(resultado.proyectos[0].archivos.filter((f) => f === "render-2.png")).toHaveLength(1);
    });

    it("debe actualizar la capa sin modificar el objeto original", () => {
      const capaOriginal = { ...capaInicial };
      registrarEntregaTaller(
        capaInicial,
        "proyecto-1",
        "04-bocetos-3d",
        ["boceto-1.blend"],
        "/drive/Produccion",
        "index-4"
      );

      expect(capaInicial.proyectos).toHaveLength(0);
    });
  });
});