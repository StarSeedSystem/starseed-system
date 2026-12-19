import { describe, it, expect } from "vitest";
import {
  abrirHerramientaCreacion,
  tipoEventoCreacion,
  esEventoCreacion,
  extraerDatosEvento,
  crearVentanaCreacion,
  type VentanaCreacion,
  type DatosAbrirHerramienta,
} from "../ventanas";

describe("ventanas de creación", () => {
  describe("abrirHerramientaCreacion", () => {
    it("emite evento starseed:creacion:abrir con ventana=true", () => {
      const evento = abrirHerramientaCreacion("lienzo", { ventana: true, datos: { modo: "libre" } });
      expect(evento.type).toBe("starseed:creacion:abrir");
      expect(evento.detail.id).toBe("lienzo");
      expect(evento.detail.ventana).toBe(true);
      expect(evento.detail.datos).toEqual({ modo: "libre" });
    });

    it("emite evento starseed:creacion:abrir con ventana=false", () => {
      const evento = abrirHerramientaCreacion("editor", { ventana: false });
      expect(evento.type).toBe("starseed:creacion:abrir");
      expect(evento.detail.id).toBe("editor");
      expect(evento.detail.ventana).toBe(false);
      expect(evento.detail.datos).toBeUndefined();
    });

    it("no incluye la clave datos cuando no se proporcionan", () => {
      const evento = abrirHerramientaCreacion("editor");
      expect(Object.keys(evento.detail)).toEqual(["id", "ventana"]);
      expect(evento.detail.ventana).toBe(false);
    });

    it("usa datos undefined si no se proporcionan", () => {
      const evento = abrirHerramientaCreacion("fragua", { ventana: true });
      expect(evento.detail.datos).toBeUndefined();
    });
  });

  describe("tipoEventoCreacion", () => {
    it("devuelve el tipo correcto del evento", () => {
      expect(tipoEventoCreacion()).toBe("starseed:creacion:abrir");
    });
  });

  describe("esEventoCreacion", () => {
    it("reconoce un evento válido de creación", () => {
      const evento = new CustomEvent("starseed:creacion:abrir", {
        detail: { id: "lienzo", ventana: true, datos: {} },
      });
      expect(esEventoCreacion(evento)).toBe(true);
    });

    it("rechaza eventos de otro tipo", () => {
      const evento = new CustomEvent("otro:evento", { detail: {} });
      expect(esEventoCreacion(evento)).toBe(false);
    });

    it("rechaza eventos sin detail correcto", () => {
      const evento = new CustomEvent("starseed:creacion:abrir", { detail: null });
      expect(esEventoCreacion(evento)).toBe(false);
    });
  });

  describe("extraerDatosEvento", () => {
    it("extrae los datos de un evento válido", () => {
      const evento = new CustomEvent("starseed:creacion:abrir", {
        detail: { id: "pizarras", ventana: true, datos: { tab: "colaborativa" } },
      });
      const datos = extraerDatosEvento(evento);
      expect(datos).toEqual({ id: "pizarras", ventana: true, datos: { tab: "colaborativa" } });
    });

    it("devuelve null para eventos inválidos", () => {
      const evento = new CustomEvent("otro:evento", { detail: {} });
      expect(extraerDatosEvento(evento)).toBeNull();
    });
  });

  describe("crearVentanaCreacion", () => {
    it("crea una ventana de creación con contenido tipo creacion", () => {
      const ventana = crearVentanaCreacion("lienzo", { x: 100, y: 100, w: 800, h: 600 });
      expect(ventana.id).toContain("creacion-lienzo-");
      expect(ventana.contentRef.type).toBe("creacion");
      expect(ventana.contentRef.ref).toBe("lienzo");
      expect(ventana.x).toBe(100);
      expect(ventana.y).toBe(100);
      expect(ventana.w).toBe(800);
      expect(ventana.h).toBe(600);
      expect(ventana.minimized).toBe(false);
      expect(ventana.maximized).toBe(false);
    });

    it("usa posición por defecto si no se proporciona", () => {
      const ventana = crearVentanaCreacion("editor");
      expect(ventana.x).toBeGreaterThanOrEqual(0);
      expect(ventana.y).toBeGreaterThanOrEqual(50); // DESKTOP_TOP_INSET
      expect(ventana.w).toBeGreaterThanOrEqual(760);
      expect(ventana.h).toBeGreaterThanOrEqual(520);
    });
  });

  describe("VentanaCreacion type", () => {
    it("tiene la estructura correcta", () => {
      const ventana: VentanaCreacion = {
        id: "test-1",
        contentRef: { type: "creacion", ref: "lienzo", name: "Lienzo Universal" },
        x: 100,
        y: 100,
        w: 800,
        h: 600,
        z: 1,
        minimized: false,
        maximized: false,
      };
      expect(ventana.contentRef.type).toBe("creacion");
    });
  });
});