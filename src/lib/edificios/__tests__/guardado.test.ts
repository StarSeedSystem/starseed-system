import { describe, it, expect } from "vitest";

import { type Edificio } from "../tipos";
import {
  VERSION_ACTUAL,
  type AlmacénEdificios,
  type EdificioGuardado,
  claveEdificio,
  serializarEdificio,
  leerEdificio,
  guardarEdificio,
  leerEdificioDelAlmacen,
  migrarEdificioDesdeVersion,
  validarEdificioGuardado,
} from "../guardado";

describe("guardado de edificios (lógica pura)", () => {
  const edificioEjemplo: Edificio = {
    id: "ed-1",
    nombre: "Mi Edificio",
    dueño: "usuario-1",
    ambito: "metagenesis",
    pisos: [],
    vínculos: [],
    creado: "2024-01-01T00:00:00Z",
    actualizado: "2024-01-01T00:00:00Z",
    meta: { version: 1 },
  };

  describe("claveEdificio", () => {
    it("debe generar clave con versión actual por defecto", () => {
      const clave = claveEdificio("ed-1");
      expect(clave).toBe(`edificio.ed-1.v${VERSION_ACTUAL}`);
    });

    it("debe generar clave con versión específica", () => {
      const clave = claveEdificio("ed-1", 2);
      expect(clave).toBe("edificio.ed-1.v2");
    });
  });

  describe("serializarEdificio", () => {
    it("debe serializar un edificio a JSON válido", () => {
      const json = serializarEdificio(edificioEjemplo);
      const paquete = JSON.parse(json) as EdificioGuardado;

      expect(paquete.v).toBe(VERSION_ACTUAL);
      expect(paquete.d.id).toBe(edificioEjemplo.id);
      expect(paquete.d.nombre).toBe(edificioEjemplo.nombre);
      expect(paquete.guardado).toBeDefined();
    });

    it("debe incluir timestamp de guardado", () => {
      const json = serializarEdificio(edificioEjemplo);
      const paquete = JSON.parse(json) as EdificioGuardado;

      expect(paquete.guardado).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}/);
    });
  });

  describe("leerEdificio", () => {
    it("debe leer un edificio serializado correctamente", () => {
      const json = serializarEdificio(edificioEjemplo);
      const { edificio, version, error } = leerEdificio(json);

      expect(error).toBeUndefined();
      expect(version).toBe(VERSION_ACTUAL);
      expect(edificio).not.toBeNull();
      expect(edificio?.id).toBe("ed-1");
      expect(edificio?.nombre).toBe("Mi Edificio");
    });

    it("debe retornar error para datos nulos", () => {
      const { edificio, error } = leerEdificio(null);

      expect(edificio).toBeNull();
      expect(error).toBe("Datos vacíos o nulos");
    });

    it("debe retornar error para string vacío", () => {
      const { edificio, error } = leerEdificio("");

      expect(edificio).toBeNull();
      expect(error).toBe("Datos vacíos o nulos");
    });

    it("debe retornar error para JSON inválido", () => {
      const { edificio, error } = leerEdificio("{ no es json válido");

      expect(edificio).toBeNull();
      expect(error).toContain("Error de parseo JSON");
    });

    it("debe retornar error para estructura sin campo d", () => {
      const { edificio, error } = leerEdificio('{"v": 1, "otro": "valor"}');

      expect(edificio).toBeNull();
      expect(error).toContain("Estructura inválida");
    });

    it("debe migrar edificio de versión anterior", () => {
      const edificioViejo = {
        v: 0,
        d: {
          ...edificioEjemplo,
          meta: { version: 0 },
        },
        guardado: "2024-01-01T00:00:00Z",
      };
      const { edificio, version } = leerEdificio(JSON.stringify(edificioViejo));

      expect(version).toBe(0);
      expect(edificio).not.toBeNull();
      expect(edificio?.meta?.version).toBeGreaterThanOrEqual(1);
    });

    it("debe normalizar arrays faltantes", () => {
      const json = serializarEdificio({
        ...edificioEjemplo,
        pisos: undefined as any,
        vínculos: undefined as any,
      });
      const { edificio } = leerEdificio(json);

      expect(edificio?.pisos).toEqual([]);
      expect(edificio?.vínculos).toEqual([]);
    });
  });

  describe("guardarEdificio / leerEdificioDelAlmacen", () => {
    it("debe guardar y leer usando almacen en memoria", async () => {
      const almacen: AlmacénEdificios = {
        datos: new Map(),
        async guardar(clave, datos) {
          this.datos.set(clave, datos);
          return true;
        },
        async leer(clave) {
          return this.datos.get(clave) ?? null;
        },
        async borrar(clave) {
          this.datos.delete(clave);
          return true;
        },
      };

      await guardarEdificio(almacen, edificioEjemplo);
      const leido = await leerEdificioDelAlmacen(almacen, "ed-1");

      expect(leido).not.toBeNull();
      expect(leido?.id).toBe("ed-1");
      expect(leido?.nombre).toBe("Mi Edificio");
    });
  });

  describe("migrarEdificioDesdeVersion", () => {
    it("debe migrar desde versión 0", () => {
      const edificioViejo: Edificio = {
        ...edificioEjemplo,
        meta: { version: 0 },
      };

      const migrado = migrarEdificioDesdeVersion(edificioViejo, 0);

      expect(migrado.meta?.version).toBe(VERSION_ACTUAL);
    });

    it("no debe cambiar si ya está en versión actual", () => {
      const migrado = migrarEdificioDesdeVersion(edificioEjemplo, VERSION_ACTUAL);

      expect(migrado).toEqual(edificioEjemplo);
    });

    it("debe asegurar arrays si vienen de versión 0", () => {
      const edificioViejo: Edificio = {
        ...edificioEjemplo,
        pisos: undefined as any,
        vínculos: undefined as any,
        meta: { version: 0 },
      };

      const migrado = migrarEdificioDesdeVersion(edificioViejo, 0);

      expect(migrado.pisos).toEqual([]);
      expect(migrado.vínculos).toEqual([]);
    });
  });

  describe("validarEdificioGuardado", () => {
    it("debe validar un edificio correcto", () => {
      const { validez, errores, advertencias } = validarEdificioGuardado(edificioEjemplo);

      expect(validez).toBe(true);
      expect(errores).toHaveLength(0);
    });

    it("debe advertir si la versión está desactualizada", () => {
      const edificioViejo = { ...edificioEjemplo, meta: { version: 0 } };
      const { advertencias } = validarEdificioGuardado(edificioViejo);

      expect(advertencias.some((a) => a.includes("desactualizada"))).toBe(true);
    });

    it("debe advertir si no hay pisos", () => {
      const { advertencias } = validarEdificioGuardado({
        ...edificioEjemplo,
        pisos: [],
      });

      expect(advertencias.some((a) => a.includes("no tiene pisos"))).toBe(true);
    });
  });
});