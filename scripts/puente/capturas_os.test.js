import { describe, it, expect } from "vitest";
import { seguro, rutasPantallas, resolverDestino } from "./capturas_os.js";

describe("capturas_os - funciones puras", () => {
  describe("seguro", () => {
    it("reemplaza caracteres especiales por guión bajo", () => {
      expect(seguro("archivo<con>caracteres:especiales")).toBe("archivo_con_caracteres_especiales");
    });

    it("reemplaza barras por guión bajo", () => {
      expect(seguro("nombre/con/barra")).toBe("nombre_con_barra");
    });

    it("recorta espacios al inicio y final", () => {
      expect(seguro("  espacios  ")).toBe("espacios");
    });

    it("limita a 80 caracteres", () => {
      const largo = "a".repeat(100);
      expect(seguro(largo).length).toBe(80);
    });

    it("devuelve 'captura' para cadena vacía", () => {
      expect(seguro("")).toBe("captura");
      expect(seguro(null)).toBe("captura");
      expect(seguro(undefined)).toBe("captura");
    });

    it("normaliza caracteres Unicode (NFKD elimina acentos)", () => {
      expect(seguro("café")).toBe("cafe");
      expect(seguro("niño")).toBe("nin_o");
    });
  });

  describe("rutasPantallas", () => {
    it("devuelve un objeto con rutas conocidas", () => {
      const mapa = rutasPantallas();
      expect(mapa["Dashboard principal"]).toBe("/dashboard");
      expect(mapa["Network feed"]).toBe("/network");
      expect(mapa["Hub de comunidades"]).toBe("/hub");
      expect(mapa["Biblioteca"]).toBe("/library");
      expect(mapa["Perfil de usuario"]).toBe("/profile/test-user");
      expect(mapa["Agentes IA"]).toBe("/agent");
      expect(mapa["Red Mesh 3D"]).toBe("/red-mesh");
      expect(mapa["Trinity Dock"]).toBe("/dashboard");
      expect(mapa["Conexiones"]).toBe("/conexiones");
      expect(mapa["Configuracion"]).toBe("/agent?tab=settings");
    });
  });

  describe("resolverDestino", () => {
    const mapa = rutasPantallas();

    it("devuelve '/' para pantalla vacía", () => {
      expect(resolverDestino({ pantalla: "" }, mapa)).toBe("/");
      expect(resolverDestino({ pantalla: "   " }, mapa)).toBe("/");
      expect(resolverDestino({}, mapa)).toBe("/");
    });

    it("devuelve URLs absolutas tal cual", () => {
      expect(resolverDestino({ pantalla: "https://example.com/page" }, mapa)).toBe("https://example.com/page");
      expect(resolverDestino({ pantalla: "http://localhost:3000/dashboard" }, mapa)).toBe("http://localhost:3000/dashboard");
    });

    it("devuelve rutas absolutas (que empiezan con /) tal cual", () => {
      expect(resolverDestino({ pantalla: "/dashboard" }, mapa)).toBe("/dashboard");
      expect(resolverDestino({ pantalla: "/custom/path" }, mapa)).toBe("/custom/path");
    });

    it("resuelve nombres conocidos del mapa", () => {
      expect(resolverDestino({ pantalla: "Dashboard principal" }, mapa)).toBe("/dashboard");
      expect(resolverDestino({ pantalla: "Network feed" }, mapa)).toBe("/network");
      expect(resolverDestino({ pantalla: "Biblioteca" }, mapa)).toBe("/library");
    });

    it("convierte nombres desconocidos a rutas kebab-case", () => {
      expect(resolverDestino({ pantalla: "Pantalla Desconocida" }, mapa)).toBe("/pantalla-desconocida");
      expect(resolverDestino({ pantalla: "Mi_Pantalla_Especial" }, mapa)).toBe("/mi-pantalla-especial");
    });
  });
});