import { describe, it, expect } from "vitest";
import {
  AlmacenTexto,
  CLAVE_MANDOS,
  EstadoMandos,
  PerfilInterfaz,
  Mando,
  agregarMando,
  quitarMando,
  guardarMandos,
  guardarPerfil,
  activarPerfil,
  perfilActivo,
  exportarMando,
  importarMando,
  leerMandos,
} from "../mando-perfiles";

class MemStore {
  private datos: Record<string, string> = {};
  leer(k: string): string | null {
    return this.datos[k] ?? null;
  }
  escribir(k: string, v: string): void {
    this.datos[k] = v;
  }
}

const hacerStore = (valores?: Record<string, string>): AlmacenTexto => {
  const s = new MemStore();
  if (valores) {
    for (const [k, v] of Object.entries(valores)) {
      s.escribir(k, v);
    }
  }
  return s;
};

describe("mando-perfiles", () => {
  describe("CLAVE_MANDOS", () => {
    it("es la clave correcta", () => {
      expect(CLAVE_MANDOS).toBe("starseed.mandos.v1");
    });
  });

  describe("exportarMando", () => {
    it("exporta un mando a JSON", () => {
      const m: Mando = { id: "m1", nombre: "Control", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const s = hacerStore();
      guardarMandos(s, { mandos: [m], perfiles: [], activo: null });
      const texto = exportarMando(m);
      expect(texto).toContain('"id": "m1"');
    });

    it("falla si el texto excede 64 KiB", () => {
      const largo = "x".repeat(70000);
      const r = importarMando(largo);
      expect(r.ok).toBe(false);
      expect((r as { ok: false; errores: string[] }).errores).toContain("texto excede 64 KiB");
    });
  });

  describe("importarMando", () => {
    it("importa un mando valido", () => {
      const m: Mando = { id: "m1", nombre: "Control", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const json = JSON.stringify(m);
      const r = importarMando(json);
      expect(r.ok).toBe(true);
      expect((r as { ok: true; mando: Mando }).mando.id).toBe("m1");
      expect((r as { ok: true; mando: Mando }).mando.nombre).toBe("Control");
    });

    it("falla con JSON invalido", () => {
      const r = importarMando("no es json");
      expect(r.ok).toBe(false);
    });

    it("falla con texto vacio", () => {
      const r = importarMando("");
      expect(r.ok).toBe(false);
    });
  });

  describe("leerMandos", () => {
    it("devuelve estado vacio cuando el almacen está vacío", () => {
      const s = hacerStore();
      const e = leerMandos(s);
      expect(e).toEqual({ mandos: [], perfiles: [], activo: null });
    });

    it("devuelve estado vacio con mando sin botones descarta el mando", () => {
      const s = hacerStore();
      const mSinBoton: Mando = { id: "m1", nombre: "SinBoton", botones: [] };
      guardarMandos(s, { mandos: [mSinBoton], perfiles: [], activo: null });
      const e = leerMandos(s);
      expect(e.mandos).toHaveLength(0);
    });

    it("devuelve estado vacio con JSON invalido", () => {
      const s = hacerStore({ [CLAVE_MANDOS]: "no es json" });
      const e = leerMandos(s);
      expect(e).toEqual({ mandos: [], perfiles: [], activo: null });
    });

    it("guarda y lee mandos y perfiles (roundtrip)", () => {
      const s = hacerStore();
      const m: Mando = { id: "m1", nombre: "Control", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const p: PerfilInterfaz = { id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] };
      guardarMandos(s, { mandos: [m], perfiles: [p], activo: "p1" });
      const e = leerMandos(s);
      expect(e.mandos).toHaveLength(1);
      expect(e.perfiles).toHaveLength(1);
      expect(e.activo).toBe("p1");
    });

    it("quita un mando y limpia sus perfiles y activo con validador", () => {
      const s = hacerStore();
      const m1: Mando = { id: "m1", nombre: "Control 1", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const m2: Mando = { id: "m2", nombre: "Control 2", botones: [{ id: "b2", etiqueta: "Cancel", tipo: "comando" }] };
      const p: PerfilInterfaz = { id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] };
      guardarMandos(s, { mandos: [m1, m2], perfiles: [p], activo: "p1" });
      const antes = leerMandos(s);
      const resultado = quitarMando(antes, "m1");
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.mandos).toHaveLength(1);
      expect(después.mandos[0].id).toBe("m2");
      expect(después.perfiles).toHaveLength(0);
      expect(después.activo).toBeNull();
    });

    it("quita un mando y limpia sus perfiles y activo", () => {
      const s = hacerStore();
      const m1: Mando = { id: "m1", nombre: "Control 1", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const m2: Mando = { id: "m2", nombre: "Control 2", botones: [{ id: "b2", etiqueta: "Cancel", tipo: "comando" }] };
      const p: PerfilInterfaz = { id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] };
      guardarMandos(s, { mandos: [m1, m2], perfiles: [p], activo: "p1" });
      const antes = leerMandos(s);
      const resultado = quitarMando(antes, "m1");
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.mandos).toHaveLength(1);
      expect(después.mandos[0].id).toBe("m2");
      expect(después.perfiles).toHaveLength(0);
      expect(después.activo).toBeNull();
    });

    it("almacén que lanza excepción no rompe nada", () => {
      class RompeStore {
        leer(k: string): string | null { throw new Error("rompe"); }
        escribir(k: string, v: string): void { throw new Error("rompe"); }
      }
      const s = new RompeStore() as unknown as AlmacenTexto;
      const e = leerMandos(s);
      expect(e).toEqual({ mandos: [], perfiles: [], activo: null });
    });
  });

  describe("agregarMando", () => {
    it("agrega un nuevo mando", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [], perfiles: [], activo: null });
      const m1: Mando = { id: "m1", nombre: "Control 1", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const m2: Mando = { id: "m2", nombre: "Control 2", botones: [{ id: "b2", etiqueta: "Cancel", tipo: "comando" }] };
      const e1 = agregarMando(leerMandos(s), m1);
      guardarMandos(s, e1);
      const e2 = agregarMando(e1, m2);
      guardarMandos(s, e2);
      const result = leerMandos(s);
      expect(result.mandos).toHaveLength(2);
    });

    it("reemplaza un mando existente por id", () => {
      const s = hacerStore();
      const m1: Mando = { id: "m1", nombre: "Original", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const m1nuevo: Mando = { id: "m1", nombre: "Nuevo", botones: [{ id: "b1", etiqueta: "Nuevo", tipo: "comando" }] };
      guardarMandos(s, { mandos: [m1], perfiles: [], activo: null });
      const e1 = agregarMando(leerMandos(s), m1nuevo);
      guardarMandos(s, e1);
      const result = leerMandos(s);
      expect(result.mandos[0].nombre).toBe("Nuevo");
    });
  });

  describe("quitarMando", () => {
    it("quita un mando y sus perfiles", () => {
      const s = hacerStore();
      const m1: Mando = { id: "m1", nombre: "Control 1", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      const m2: Mando = { id: "m2", nombre: "Control 2", botones: [{ id: "b2", etiqueta: "Cancel", tipo: "comando" }] };
      const p: PerfilInterfaz = { id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] };
      guardarMandos(s, { mandos: [m1, m2], perfiles: [p], activo: "p1" });
      const antes = leerMandos(s);
      const resultado = quitarMando(antes, "m1");
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.mandos).toHaveLength(1);
      expect(después.mandos[0].id).toBe("m2");
      expect(después.perfiles).toHaveLength(0);
      expect(después.activo).toBeNull();
    });

    it("limpia activo si era el mando quitado", () => {
      const s = hacerStore();
      const m1: Mando = { id: "m1", nombre: "Control 1", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] };
      guardarMandos(s, { mandos: [m1], perfiles: [], activo: "m1" });
      const antes = leerMandos(s);
      const resultado = quitarMando(antes, "m1");
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.activo).toBeNull();
    });
  });

  describe("guardarPerfil", () => {
    it("guarda un nuevo perfil", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [{ id: "m1", nombre: "Control", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] }], perfiles: [], activo: null });
      const p: PerfilInterfaz = { id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] };
      const antes = leerMandos(s);
      const resultado = guardarPerfil(antes, p);
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.perfiles).toHaveLength(1);
      expect(después.perfiles[0].nombre).toBe("Perfil 1");
    });

    it("descarta perfil si el mando no existe", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [], perfiles: [], activo: null });
      const p: PerfilInterfaz = { id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] };
      const antes = leerMandos(s);
      const resultado = guardarPerfil(antes, p);
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.perfiles).toHaveLength(0);
    });
  });

  describe("activarPerfil", () => {
it("activa un perfil existente", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [{ id: "m1", nombre: "Control", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] }], perfiles: [{ id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] }], activo: null });
      const antes = leerMandos(s);
      const resultado = activarPerfil(antes, "p1");
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.activo).toBe("p1");
    });

    it("ignora ids inexistentes", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [], perfiles: [], activo: null });
      const antes = leerMandos(s);
      const resultado = activarPerfil(antes, "p1");
      guardarMandos(s, resultado);
      const después = leerMandos(s);
      expect(después.activo).toBeNull();
    });
  });

  describe("perfilActivo", () => {
    it("devuelve el perfil activo", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [{ id: "m1", nombre: "Control", botones: [{ id: "b1", etiqueta: "OK", tipo: "comando" }] }], perfiles: [{ id: "p1", nombre: "Perfil 1", mandoId: "m1", disposicion: "cuadricula", columnas: 4, tamanoBoton: "medio", vibrar: true, ocultos: [] }], activo: "p1" });
      const e = perfilActivo(leerMandos(s));
      expect(e?.nombre).toBe("Perfil 1");
    });

    it("devuelve null cuando no hay activo", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [], perfiles: [], activo: null });
      const e = perfilActivo(leerMandos(s));
      expect(e).toBeNull();
    });

    it("devuelve null cuando el activo no existe en perfiles", () => {
      const s = hacerStore();
      guardarMandos(s, { mandos: [], perfiles: [], activo: "p1" });
      const e = perfilActivo(leerMandos(s));
      expect(e).toBeNull();
    });
  });
});