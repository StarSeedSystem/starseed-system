import { describe, expect, it } from "vitest";
import {
  type Edificio,
  type Piso,
  type Vinculo,
  type PiezaEjecutable,
  type CarpetaDinamica,
  type PermisoPiso,
  type FuncionPiso,
  type TipoVinculo,
  type VistaPiso,
  type AmbitoEdificio,
  PERMISO_POR_DEFECTO,
  FUNCIONES_PISO,
  TIPOS_VINCULO,
  VISTAS_PISO,
  funcionMeta,
  tipoVinculoMeta,
  vistaMeta,
} from "../tipos";

describe("tipos — tipos base y metadatos", () => {
  it("define ámbitos válidos", () => {
    const ambitos: AmbitoEdificio[] = ["genesis", "poligenesis", "metagenesis", "libre"];
    expect(ambitos).toHaveLength(4);
  });

  it("define funciones de piso con metadatos completos", () => {
    expect(FUNCIONES_PISO).toHaveLength(7);
    for (const f of FUNCIONES_PISO) {
      expect(f.id).toBeTruthy();
      expect(f.etiqueta).toBeTruthy();
      expect(f.descripcion).toBeTruthy();
      expect(f.colorPorDefecto).toMatch(/^#[0-9a-f]{6}$/i);
    }
    const ids = FUNCIONES_PISO.map((f) => f.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("define tipos de vínculo con metadatos", () => {
    expect(TIPOS_VINCULO).toHaveLength(5);
    for (const t of TIPOS_VINCULO) {
      expect(t.id).toBeTruthy();
      expect(t.etiqueta).toBeTruthy();
      expect(t.descripcion).toBeTruthy();
    }
  });

  it("define vistas de piso", () => {
    expect(VISTAS_PISO).toHaveLength(3);
    expect(VISTAS_PISO.map((v) => v.id)).toEqual(["2d", "3d", "4d"]);
  });

  it("funcionMeta devuelve metadato correcto o fallback", () => {
    const meta = funcionMeta("contenidos");
    expect(meta.id).toBe("contenidos");
    expect(meta.etiqueta).toBe("Contenidos");
    const fallback = funcionMeta("inexistente" as FuncionPiso);
    expect(fallback.id).toBe("contenidos");
  });

  it("tipoVinculoMeta devuelve metadato correcto o fallback", () => {
    const meta = tipoVinculoMeta("contiene");
    expect(meta.id).toBe("contiene");
    const fallback = tipoVinculoMeta("inexistente" as TipoVinculo);
    expect(fallback.id).toBe("contiene");
  });

  it("vistaMeta devuelve metadato correcto o fallback", () => {
    const meta = vistaMeta("3d");
    expect(meta.id).toBe("3d");
    const fallback = vistaMeta("inexistente" as VistaPiso);
    expect(fallback.id).toBe("2d");
  });

  it("PERMISO_POR_DEFECTO es privado en todo", () => {
    expect(PERMISO_POR_DEFECTO.ver).toBe("privado");
    expect(PERMISO_POR_DEFECTO.editar).toBe("privado");
    expect(PERMISO_POR_DEFECTO.ejecutar).toBe("privado");
  });

  it("tipos estructurales son compatibles", () => {
    const permiso: PermisoPiso = { ver: "publico", editar: "grupos", ejecutar: "privado", gruposVer: ["g1"] };
    expect(permiso.gruposVer).toEqual(["g1"]);

    const carpeta: CarpetaDinamica = {
      id: "c1",
      nombre: "Test",
      fuente: "/api/test",
      formato: "json",
      descripcion: "Desc",
      creadoEn: 1,
      actualizadoEn: 1,
    };
    expect(carpeta.fuente).toBe("/api/test");

    const pieza: PiezaEjecutable = {
      id: "p1",
      nombre: "Test",
      tipo: "comando",
      descripcion: "Desc",
      permiso,
      configuracion: {},
      creadoEn: 1,
      actualizadoEn: 1,
    };
    expect(pieza.tipo).toBe("comando");

    const piso: Piso = {
      id: "piso1",
      edificioId: "edf1",
      nombre: "Piso",
      descripcion: "Desc",
      funcion: "contenidos",
      carpetas: [carpeta],
      piezas: [pieza],
      permiso,
      asignacionNodos: ["n1"],
      asignacionNeuronas: ["neu1"],
      capaTransmision: "defecto",
      vista: "3d",
      creadoEn: 1,
      actualizadoEn: 1,
    };
    expect(piso.funcion).toBe("contenidos");

    const vinculo: Vinculo = {
      id: "v1",
      tipo: "contiene",
      origenTipo: "piso",
      origenId: "piso1",
      destinoTipo: "piso",
      destinoId: "piso2",
      descripcion: "Link",
      creadoEn: 1,
    };
    expect(vinculo.tipo).toBe("contiene");

    const edificio: Edificio = {
      id: "edf1",
      duenio: "u1",
      nombre: "Edificio",
      descripcion: "Desc",
      ambito: "libre",
      pisos: [piso],
      vinculos: [vinculo],
      creadoEn: 1,
      actualizadoEn: 1,
    };
    expect(edificio.ambito).toBe("libre");
  });
});