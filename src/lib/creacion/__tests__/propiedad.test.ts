import { describe, it, expect } from "vitest";
import { 
  puedeEditar, 
  esPropietario, 
  ClavePropiedad,
  extraerClavePropiedad 
} from "../propiedad";

// Configurar jsdom para pruebas de DOM
const { JSDOM } = require('jsdom');
const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>');
global.document = dom.window.document;
global.Element = dom.window.Element;
global.HTMLElement = dom.window.HTMLElement;

describe("propiedad - comprobación de edición y versión alternativa", () => {
  const cuentaActual = "user-123";
  const perfilActual = "profile-456";

  describe("extraerClavePropiedad", () => {
    it("devuelve null para elemento null", () => {
      expect(extraerClavePropiedad(null)).toBeNull();
    });

    it("extrae clave desde data-ss-entidad, data-ss-id, data-ss-dueno", () => {
      const el = document.createElement('div');
      el.setAttribute('data-ss-entidad', 'proyecto');
      el.setAttribute('data-ss-id', 'proj-001');
      el.setAttribute('data-ss-dueno', 'user-123');
      
      const clave = extraerClavePropiedad(el);
      expect(clave).toEqual({
        entidad: 'proyecto',
        id: 'proj-001',
        dueno: 'user-123'
      });
    });

    it("usa clave-elemento como fallback si no hay atributos de propiedad", () => {
      const el = document.createElement('div');
      el.setAttribute('data-ss-elemento', 'widget:clima');
      
      const clave = extraerClavePropiedad(el);
      expect(clave).toEqual({
        entidad: 'widget',
        id: 'clima',
        dueno: null
      });
    });

    it("devuelve null si no hay ningún atributo reconocible", () => {
      const el = document.createElement('div');
      el.setAttribute('class', 'algo');
      
      expect(extraerClavePropiedad(el)).toBeNull();
    });
  });

  describe("esPropietario", () => {
    it("devuelve true si el dueño coincide con la cuenta actual", () => {
      const clave: ClavePropiedad = { entidad: 'proyecto', id: 'proj-001', dueno: 'user-123' };
      expect(esPropietario(clave, cuentaActual, perfilActual)).toBe(true);
    });

    it("devuelve true si el dueño coincide con el perfil actual", () => {
      const clave: ClavePropiedad = { entidad: 'proyecto', id: 'proj-001', dueno: 'profile-456' };
      expect(esPropietario(clave, cuentaActual, perfilActual)).toBe(true);
    });

    it("devuelve false si el dueño no coincide ni con cuenta ni con perfil", () => {
      const clave: ClavePropiedad = { entidad: 'proyecto', id: 'proj-001', dueno: 'user-999' };
      expect(esPropietario(clave, cuentaActual, perfilActual)).toBe(false);
    });

    it("devuelve false si no hay dueño (dueno es null)", () => {
      const clave: ClavePropiedad = { entidad: 'widget', id: 'clima', dueno: null };
      expect(esPropietario(clave, cuentaActual, perfilActual)).toBe(false);
    });
  });

  describe("puedeEditar", () => {
    it("devuelve 'editar' si es propietario", () => {
      const clave: ClavePropiedad = { entidad: 'proyecto', id: 'proj-001', dueno: 'user-123' };
      expect(puedeEditar(clave, cuentaActual, perfilActual)).toBe('editar');
    });

    it("devuelve 'version-alternativa-privada' si no es propietario y el elemento es público", () => {
      const clave: ClavePropiedad = { entidad: 'proyecto', id: 'proj-001', dueno: 'user-999' };
      expect(puedeEditar(clave, cuentaActual, perfilActual)).toBe('version-alternativa-privada');
    });
  });
});
