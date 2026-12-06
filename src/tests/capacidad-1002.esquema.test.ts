import { describe, expect, it } from "vitest";
import {
  leerConfiguracion,
  inspeccionarConfiguracion,
  validarCamposRequeridos,
  validarTipos,
  aplicarConfiguracionLocal,
  type ConfiguracionCapacidad,
  type ConfiguracionCapacidadSerializable,
} from "../lib/capacidad-1002/setup";

describe("capacidad-1002 · configuración", () => {
  describe("leerConfiguracion", () => {
    it("lee la configuración desde el archivo JSON", () => {
      const config = leerConfiguracion();
      expect(config).toBeDefined();
      expect(config.nombre).toBe("capacidad-1002");
      expect(config.version).toBe("1.0.0");
      expect(config.descripcion).toBe("Configuración pura del módulo capacidad-1002");
    });

    it("contiene los parámetros por defecto", () => {
      const config = leerConfiguracion();
      expect(config.parametros.maximoOperacionesPorMinuto).toBe(100);
      expect(config.parametros.tiempoEsperaMs).toBe(5000);
      expect(config.parametros.reintentos).toBe(3);
      expect(config.parametros.tamanoBuffer).toBe(1024);
      expect(config.parametros.modoTurbo).toBe(false);
    });

    it("contiene las reglas de validación", () => {
      const config = leerConfiguracion();
      expect(config.validacion.camposRequeridos).toEqual(["nombre", "version"]);
      expect(config.validacion.tiposPermitidos).toContain("string");
      expect(config.validacion.rangoNumeros.minimo).toBe(0);
      expect(config.validacion.rangoNumeros.maximo).toBe(10000);
    });

    it("contiene las reglas de comportamiento", () => {
      const config = leerConfiguracion();
      expect(config.reglas.aplicarValidacion).toBe(true);
      expect(config.reglas.permitirCamposDesconocidos).toBe(false);
      expect(config.reglas.normalizarNombres).toBe(true);
    });
  });

  describe("inspeccionarConfiguracion", () => {
    it("devuelve una representación legible de la configuración", () => {
      const config = leerConfiguracion();
      const salida = inspeccionarConfiguracion(config);
      expect(salida).toContain("Módulo: capacidad-1002");
      expect(salida).toContain("Versión: 1.0.0");
      expect(salida).toContain("Descripción: Configuración pura");
      expect(salida).toContain("Parámetros:");
      expect(salida).toContain("modoTurbo: false");
    });
  });

  describe("validarCamposRequeridos", () => {
    it("retorna vacío cuando todos los campos requeridos están presentes", () => {
      const config: ConfiguracionCapacidadSerializable = {
        nombre: "capacidad-1002",
        version: "1.0.0",
        parametros: { maximoOperacionesPorMinuto: 100 },
        validacion: { camposRequeridos: [] },
        reglas: { aplicarValidacion: true },
      };
      const errores = validarCamposRequeridos(config);
      expect(errores).toEqual([]);
    });

    it("retorna error cuando falta el nombre", () => {
      const config: ConfiguracionCapacidadSerializable = {
        nombre: "",
        version: "1.0.0",
        parametros: {},
        validacion: {},
        reglas: {},
      };
      const errores = validarCamposRequeridos(config);
      expect(errores).toHaveLength(1);
      expect(errores[0]).toContain('Campo "nombre" es requerido');
    });

    it("retorna error cuando falta la versión", () => {
      const config: ConfiguracionCapacidadSerializable = {
        nombre: "capacidad-1002",
        version: "",
        parametros: {},
        validacion: {},
        reglas: {},
      };
      const errores = validarCamposRequeridos(config);
      expect(errores).toHaveLength(1);
      expect(errores[0]).toContain('Campo "version" es requerido');
    });
  });

  describe("validarTipos", () => {
    it("retorna vacío cuando todos los tipos son válidos", () => {
      const config = leerConfiguracion();
      const errores = validarTipos(config);
      expect(errores).toEqual([]);
    });

    it("detecta tipo incorrecto en nombre", () => {
      const config = {
        ...leerConfiguracion(),
        nombre: 123 as never,
      } as ConfiguracionCapacidad;
      const errores = validarTipos(config);
      expect(errores).toContain("El nombre debe ser una cadena");
    });

    it("detecta tipo incorrecto en versión", () => {
      const config = {
        ...leerConfiguracion(),
        version: null as never,
      } as ConfiguracionCapacidad;
      const errores = validarTipos(config);
      expect(errores).toContain("La versión debe ser una cadena");
    });
  });

  describe("aplicarConfiguracionLocal", () => {
    it("aplica una copia independiente de la configuración", () => {
      const config = leerConfiguracion();
      const aplicada = aplicarConfiguracionLocal(config);
      expect(aplicada).toEqual(config);
      expect(aplicada).not.toBe(config);
    });

    it("funciona sin necesidad de red ni disco", () => {
      const config = leerConfiguracion();
      const aplicada = aplicarConfiguracionLocal(config);
      expect(aplicada.parametros).toBeDefined();
      expect(aplicada.validacion).toBeDefined();
      expect(aplicada.reglas).toBeDefined();
    });
  });
});