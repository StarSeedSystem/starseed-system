import { describe, it, expect } from "vitest";
import { mapearAreaAId, areaIdDePestana } from "@/lib/creacion/centro-creacion-puro";

describe("Centro de Creación - lógica pura", () => {
  describe("mapearAreaAId", () => {
    it("mapea 'lienzo' a AreaId.lienzo", () => {
      expect(mapearAreaAId("lienzo")).toBe("lienzo");
    });

    it("mapea 'editor' a AreaId.editor", () => {
      expect(mapearAreaAId("editor")).toBe("editor");
    });

    it("mapea 'fragua' a AreaId.fragua", () => {
      expect(mapearAreaAId("fragua")).toBe("fragua");
    });

    it("mapea 'pizarras' a AreaId.pizarras", () => {
      expect(mapearAreaAId("pizarras")).toBe("pizarras");
    });

    it("mapea 'publicar' a AreaId.publicar", () => {
      expect(mapearAreaAId("publicar")).toBe("publicar");
    });

    it("mapea 'entidades' a AreaId.entidades", () => {
      expect(mapearAreaAId("entidades")).toBe("entidades");
    });

    it("devuelve AreaId.lienzo por defecto para valor desconocido", () => {
      expect(mapearAreaAId("desconocido")).toBe("lienzo");
      expect(mapearAreaAId("")).toBe("lienzo");
    });
  });

  describe("areaIdDePestana", () => {
    it("convierte una pestana con area 'lienzo' a AreaId.lienzo", () => {
      const pestana: { area: string; nombre: string; id: string } = {
        area: "lienzo",
        nombre: "Lienzo",
        id: "test",
      };
      expect(areaIdDePestana(pestana)).toBe("lienzo");
    });

    it("convierte una pestana con area 'editor' a AreaId.editor", () => {
      const pestana = { area: "editor", nombre: "Editor", id: "test" };
      expect(areaIdDePestana(pestana)).toBe("editor");
    });

    it("convierte una pestana con area 'publicar' a AreaId.publicar", () => {
      const pestana = { area: "publicar", nombre: "Publicar", id: "test" };
      expect(areaIdDePestana(pestana)).toBe("publicar");
    });

    it("devuelve el area tal cual para area desconocida (cast directo)", () => {
      const pestana = { area: "unknown", nombre: "Desconocido", id: "test" };
      expect(areaIdDePestana(pestana)).toBe("unknown");
    });
  });
});
