import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  CLAVE_DISENOS_CREACION,
  tipoVisibilidadValido,
  esDisenoCreacionValido,
  listarDisenos,
  guardarDiseno,
  borrarDiseno,
  disenoPorId,
  empaquetarDisenoParaBiblioteca,
  instalarDisenoDesdeBiblioteca,
  type DisenoCreacion,
  type OrigenDisenoCreacion,
  type VisibilidadDisenoCreacion,
  type AlmacenDisenosCreacion,
} from "../disenos-almacen";

function crearAlmacenMemoria(): AlmacenDisenosCreacion {
  const mapa = new Map<string, string>();
  return {
    getItem: (clave: string) => mapa.get(clave) ?? null,
    setItem: (clave: string, valor: string) => { mapa.set(clave, valor); },
    removeItem: (clave: string) => { mapa.delete(clave); },
  };
}

const disenoBase: DisenoCreacion = {
  id: "mi-diseno-1",
  nombre: "Mi Diseño Personal",
  descripcion: "Un diseño de prueba",
  autor: "usuario-test",
  version: "1.0.0",
  origen: "cuenta",
  visibilidad: "privada",
  tokens: {
    vars: {
      "--primary": "270 80% 60%",
      "--background": "240 10% 8%",
      "--foreground": "0 0% 95%",
    },
    materialClass: "ss-crystal",
  },
  fechaCreacion: Date.now(),
  fechaActualizacion: Date.now(),
};

describe("disenos-almacen — almacenamiento de diseños de creación", () => {
  let almacen: AlmacenDisenosCreacion;

  beforeEach(() => {
    almacen = crearAlmacenMemoria();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-19T12:00:00Z"));
  });

  describe("CLAVE_DISENOS_CREACION", () => {
    it("usa la clave sincronizada correcta", () => {
      expect(CLAVE_DISENOS_CREACION).toBe("starseed.creacion.disenos.v1");
    });
  });

  describe("tipoVisibilidadValido", () => {
    it("acepta visibilidades válidas", () => {
      expect(tipoVisibilidadValido("privada")).toBe(true);
      expect(tipoVisibilidadValido("publica")).toBe(true);
      expect(tipoVisibilidadValido("malla")).toBe(true);
    });

    it("rechaza visibilidades inválidas", () => {
      expect(tipoVisibilidadValido("otra")).toBe(false);
      expect(tipoVisibilidadValido("")).toBe(false);
      expect(tipoVisibilidadValido("public")).toBe(false);
    });
  });

  describe("esDisenoCreacionValido", () => {
    it("valida un diseño completo correcto", () => {
      const res = esDisenoCreacionValido(disenoBase);
      expect(res.ok).toBe(true);
    });

    it("rechaza diseño sin id", () => {
      const invalido = { ...disenoBase, id: "" };
      const res = esDisenoCreacionValido(invalido);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("id");
    });

    it("rechaza diseño sin nombre", () => {
      const invalido = { ...disenoBase, nombre: "" };
      const res = esDisenoCreacionValido(invalido);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("nombre");
    });

    it("rechaza diseño sin autor", () => {
      const invalido = { ...disenoBase, autor: "" };
      const res = esDisenoCreacionValido(invalido);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("autor");
    });

    it("rechaza visibilidad inválida", () => {
      const invalido = { ...disenoBase, visibilidad: "invalida" as VisibilidadDisenoCreacion };
      const res = esDisenoCreacionValido(invalido);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("Visibilidad");
    });

    it("rechaza origen inválido", () => {
      const invalido = { ...disenoBase, origen: "invalido" as OrigenDisenoCreacion };
      const res = esDisenoCreacionValido(invalido);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("Origen");
    });

    it("rechaza tokens sin vars", () => {
      const invalido = { ...disenoBase, tokens: { vars: {} } };
      const res = esDisenoCreacionValido(invalido);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("tokens");
    });

    it("rechaza fechaCreacion inválida", () => {
      const invalido = { ...disenoBase, fechaCreacion: -1 };
      const res = esDisenoCreacionValido(invalido);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("fechaCreación");
    });
  });

  describe("listarDisenos", () => {
    it("devuelve array vacío cuando no hay diseños guardados", () => {
      const lista = listarDisenos(almacen);
      expect(lista).toEqual([]);
    });

    it("devuelve los diseños guardados", () => {
      almacen.setItem(CLAVE_DISENOS_CREACION, JSON.stringify([disenoBase]));
      const lista = listarDisenos(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].id).toBe(disenoBase.id);
      expect(lista[0].nombre).toBe(disenoBase.nombre);
    });

    it("ignora entradas corruptas en el almacenamiento", () => {
      almacen.setItem(CLAVE_DISENOS_CREACION, JSON.stringify([disenoBase, "no-es-objeto", null]));
      const lista = listarDisenos(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].id).toBe(disenoBase.id);
    });

    it("devuelve array vacío si el almacenamiento no está disponible", () => {
      const lista = listarDisenos(null as unknown as AlmacenDisenosCreacion);
      expect(lista).toEqual([]);
    });
  });

  describe("guardarDiseno", () => {
    it("guarda un diseño nuevo correctamente", () => {
      const res = guardarDiseno(disenoBase, almacen);
      expect(res.ok).toBe(true);

      const lista = listarDisenos(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].id).toBe(disenoBase.id);
    });

    it("actualiza fechaActualizacion al guardar", () => {
      const antes = Date.now();
      const res = guardarDiseno(disenoBase, almacen);
      expect(res.ok).toBe(true);

      const lista = listarDisenos(almacen);
      expect(lista[0].fechaActualizacion).toBeGreaterThanOrEqual(antes);
    });

    it("rechaza diseño con id de fábrica (reservado)", () => {
      const disenoFabrica = { ...disenoBase, id: "fabrica-algo" };
      const res = guardarDiseno(disenoFabrica, almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("fábrica");
    });

    it("rechaza si no hay almacenamiento disponible", () => {
      const res = guardarDiseno(disenoBase, null as unknown as AlmacenDisenosCreacion);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("almacenamiento");
    });

    it("reemplaza diseño existente con mismo id", () => {
      guardarDiseno(disenoBase, almacen);
      const actualizado = { ...disenoBase, nombre: "Nombre Actualizado", version: "1.1.0" };
      const res = guardarDiseno(actualizado, almacen);
      expect(res.ok).toBe(true);

      const lista = listarDisenos(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].nombre).toBe("Nombre Actualizado");
      expect(lista[0].version).toBe("1.1.0");
    });

    it("emite evento de cambio en el navegador real", () => {
      if (typeof window === "undefined") return;
      const dispatchSpy = vi.spyOn(window, "dispatchEvent");
      guardarDiseno(disenoBase, almacen);
      expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "starseed:creacion:disenos" }));
      dispatchSpy.mockRestore();
    });
  });

  describe("borrarDiseno", () => {
    it("borra un diseño existente", () => {
      guardarDiseno(disenoBase, almacen);
      const res = borrarDiseno(disenoBase.id, almacen);
      expect(res.ok).toBe(true);

      const lista = listarDisenos(almacen);
      expect(lista).toHaveLength(0);
    });

    it("rechaza borrar diseño inexistente", () => {
      const res = borrarDiseno("no-existe", almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("diseño propio");
    });

    it("rechaza si no hay almacenamiento disponible", () => {
      const res = borrarDiseno(disenoBase.id, null as unknown as AlmacenDisenosCreacion);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("almacenamiento");
    });

    it("emite evento de cambio en el navegador real", () => {
      if (typeof window === "undefined") return;
      guardarDiseno(disenoBase, almacen);
      const dispatchSpy = vi.spyOn(window, "dispatchEvent");
      borrarDiseno(disenoBase.id, almacen);
      expect(dispatchSpy).toHaveBeenCalledWith(expect.objectContaining({ type: "starseed:creacion:disenos" }));
      dispatchSpy.mockRestore();
    });
  });

  describe("disenoPorId", () => {
    it("devuelve el diseño por su id", () => {
      guardarDiseno(disenoBase, almacen);
      const encontrado = disenoPorId(disenoBase.id, almacen);
      expect(encontrado?.id).toBe(disenoBase.id);
      expect(encontrado?.nombre).toBe(disenoBase.nombre);
    });

    it("devuelve undefined si no existe", () => {
      const encontrado = disenoPorId("no-existe", almacen);
      expect(encontrado).toBeUndefined();
    });
  });

  describe("empaquetarDisenoParaBiblioteca", () => {
    it("crea un paquete de tipo 'design' válido para la Biblioteca", () => {
      const paquete = empaquetarDisenoParaBiblioteca(disenoBase);
      expect(paquete.kind).toBe("design");
      expect(paquete.id).toBe(disenoBase.id);
      expect(paquete.name).toBe(disenoBase.nombre);
      expect(paquete.description).toBe(disenoBase.descripcion);
      expect(paquete.version).toBe(disenoBase.version);
      expect(paquete.author).toBe(disenoBase.autor);
      expect(paquete.sourceRepoId).toBe("starseed-creacion");
      expect(paquete.free).toBe(true);
      expect(paquete.payload).toHaveProperty("materialClass", "ss-crystal");
      expect(paquete.payload).toHaveProperty("tokens");
      expect(paquete.tags).toContain("diseno-creacion");
    });

    it("incluye setFondo en el payload si el diseño lo tiene", () => {
      const disenoConFondo = {
        ...disenoBase,
        tokens: { ...disenoBase.tokens, setFondo: { components: [], structureVersion: 1 } },
      };
      const paquete = empaquetarDisenoParaBiblioteca(disenoConFondo);
      expect(paquete.payload).toHaveProperty("setFondo");
    });

    it("respeta la visibilidad en el payload", () => {
      const disenoPublico = { ...disenoBase, visibilidad: "publica" as VisibilidadDisenoCreacion };
      const paquete = empaquetarDisenoParaBiblioteca(disenoPublico);
      expect(paquete.payload).toHaveProperty("visibilidad", "publica");
    });

    it("usa icono por defecto si no se provee", () => {
      const paquete = empaquetarDisenoParaBiblioteca(disenoBase);
      expect(paquete.icon).toBe("Palette");
    });
  });

  describe("instalarDisenoDesdeBiblioteca", () => {
    it("instala un paquete de diseño como diseño propio", () => {
      const paquete = empaquetarDisenoParaBiblioteca(disenoBase);
      const res = instalarDisenoDesdeBiblioteca(paquete, "usuario-test", almacen);
      expect(res.ok).toBe(true);

      const lista = listarDisenos(almacen);
      expect(lista).toHaveLength(1);
      expect(lista[0].id).toBe(paquete.id);
      expect(lista[0].origen).toBe("biblioteca");
      expect(lista[0].visibilidad).toBe("privada"); // por defecto al instalar
    });

    it("rechaza paquetes que no son de tipo 'design'", () => {
      const paqueteInvalido = { ...empaquetarDisenoParaBiblioteca(disenoBase), kind: "app" as const };
      const res = instalarDisenoDesdeBiblioteca(paqueteInvalido, "usuario-test", almacen);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("tipo");
    });

    it("rechaza si no hay almacenamiento disponible", () => {
      const paquete = empaquetarDisenoParaBiblioteca(disenoBase);
      const res = instalarDisenoDesdeBiblioteca(paquete, "usuario-test", null as unknown as AlmacenDisenosCreacion);
      expect(res.ok).toBe(false);
      if (!res.ok) expect((res as { ok: false; motivo: string }).motivo).toContain("almacenamiento");
    });

    it("genera un id único si ya existe uno igual", () => {
      const paquete = empaquetarDisenoParaBiblioteca(disenoBase);
      instalarDisenoDesdeBiblioteca(paquete, "usuario-test", almacen);
      const res = instalarDisenoDesdeBiblioteca(paquete, "usuario-test", almacen);
      expect(res.ok).toBe(true);

      const lista = listarDisenos(almacen);
      expect(lista).toHaveLength(2);
      expect(lista[1].id).not.toBe(lista[0].id);
    });
  });
});