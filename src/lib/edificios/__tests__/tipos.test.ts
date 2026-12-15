import { describe, expect, it } from "vitest";
import type {
  AmbitoEdificio,
  Edificio,
  Piso,
  Vinculo,
  PiezaEjecutable,
  PermisoPiso,
  TipoVinculo,
  FuncionPiso,
  VistaPiso,
  CapaTransmision,
  CarpetaDinamica,
  ArchivoDinamico,
} from "../tipos";
import { AMBITOS_ENTIDAD } from "../tipos";

describe("tipos de edificios", () => {
  it("define ámbitos válidos para un edificio", () => {
    const ambitos: AmbitoEdificio[] = [
      "genesis",
      "poligenesis",
      "metagenesis",
      "libre",
      "pagina",
      "grupo",
      "comunidad",
      "entidad",
      "organizacion",
      "proyecto",
      "evento",
      "publicacion",
    ];
    expect(ambitos).toHaveLength(12);
  });

  it("define AMBITOS_ENTIDAD como los 8 ámbitos de entidad", () => {
    expect(AMBITOS_ENTIDAD).toHaveLength(8);
    expect(AMBITOS_ENTIDAD).toContain("pagina");
    expect(AMBITOS_ENTIDAD).toContain("grupo");
    expect(AMBITOS_ENTIDAD).toContain("comunidad");
    expect(AMBITOS_ENTIDAD).toContain("entidad");
    expect(AMBITOS_ENTIDAD).toContain("organizacion");
    expect(AMBITOS_ENTIDAD).toContain("proyecto");
    expect(AMBITOS_ENTIDAD).toContain("evento");
    expect(AMBITOS_ENTIDAD).toContain("publicacion");
    expect(AMBITOS_ENTIDAD).not.toContain("genesis");
    expect(AMBITOS_ENTIDAD).not.toContain("poligenesis");
    expect(AMBITOS_ENTIDAD).not.toContain("metagenesis");
    expect(AMBITOS_ENTIDAD).not.toContain("libre");
  });

  it("define tipos de vínculo válidos", () => {
    const tipos: TipoVinculo[] = ["contiene", "sincroniza", "alimenta", "ejecuta", "refleja"];
    expect(tipos).toHaveLength(5);
  });

  it("define funciones de piso válidas", () => {
    const funciones: FuncionPiso[] = [
      "contenidos",
      "nodos",
      "servidores",
      "recursos",
      "operaciones",
      "desarrollo",
      "comunidad",
      "libre",
    ];
    expect(funciones).toHaveLength(8);
  });

  it("define vistas de piso válidas", () => {
    const vistas: VistaPiso[] = ["2d", "3d", "4d"];
    expect(vistas).toHaveLength(3);
  });

  it("permite crear un edificio válido", () => {
    const edificio: Edificio = {
      id: "edf-1",
      nombre: "Mi Edificio",
      descripcion: "Descripción de prueba",
      dueno: "usuario-123",
      ambito: "metagenesis",
      pisos: [],
      vinculos: [],
      creadoEn: Date.now(),
      actualizadoEn: Date.now(),
    };
    expect(edificio.id).toBe("edf-1");
    expect(edificio.ambito).toBe("metagenesis");
  });

  it("permite crear un piso con todas sus propiedades", () => {
    const piso: Piso = {
      id: "piso-1",
      edificioId: "edf-1",
      nombre: "Dirección",
      funcion: "operaciones",
      descripcion: "Piso de dirección",
      carpetas: [],
      archivos: [],
      piezas: [],
      permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
      asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
      vista: "3d",
      creadoEn: Date.now(),
      actualizadoEn: Date.now(),
    };
    expect(piso.funcion).toBe("operaciones");
    expect(piso.vista).toBe("3d");
    expect(piso.permisos.ver).toBe("privado");
  });

  it("permite crear un vínculo entre dos pisos", () => {
    const vinculo: Vinculo = {
      id: "vinc-1",
      tipo: "contiene",
      origen: { tipo: "piso", id: "piso-1" },
      destino: { tipo: "piso", id: "piso-2" },
      creadoEn: Date.now(),
    };
    expect(vinculo.tipo).toBe("contiene");
    expect(vinculo.origen.tipo).toBe("piso");
    expect(vinculo.destino.tipo).toBe("piso");
  });

  it("permite vincular pisos con cerebros, carpetas, archivos y otros edificios", () => {
    const vinculoCerebro: Vinculo = {
      id: "vinc-2",
      tipo: "sincroniza",
      origen: { tipo: "piso", id: "piso-1" },
      destino: { tipo: "cerebro", id: "cer-1" },
      creadoEn: Date.now(),
    };
    expect(vinculoCerebro.destino.tipo).toBe("cerebro");

    const vinculoEdificio: Vinculo = {
      id: "vinc-3",
      tipo: "refleja",
      origen: { tipo: "piso", id: "piso-1" },
      destino: { tipo: "edificio", id: "edf-2" },
      creadoEn: Date.now(),
    };
    expect(vinculoEdificio.destino.tipo).toBe("edificio");
  });

  it("define permisos por defecto como privado", () => {
    const permisos: PermisoPiso = { ver: "privado", editar: "privado", ejecutar: "privado" };
    expect(permisos.ver).toBe("privado");
    expect(permisos.editar).toBe("privado");
    expect(permisos.ejecutar).toBe("privado");
  });

  it("permite piezas ejecutables con su propio permiso", () => {
    const pieza: PiezaEjecutable = {
      id: "pieza-1",
      pisoId: "piso-1",
      nombre: "Bot de sincronización",
      tipo: "bot",
      comando: "sync --all",
      permiso: "privado",
      creadoEn: Date.now(),
    };
    expect(pieza.tipo).toBe("bot");
    expect(pieza.permiso).toBe("privado");
  });

  it("define carpetas y archivos dinámicos con fuente y formato", () => {
    const carpeta: CarpetaDinamica = {
      id: "carp-1",
      pisoId: "piso-1",
      nombre: "Canales",
      fuente: "mando",
      formato: "lista",
      creadoEn: Date.now(),
    };
    expect(carpeta.fuente).toBe("mando");
    expect(carpeta.formato).toBe("lista");

    const archivo: ArchivoDinamico = {
      id: "arch-1",
      carpetaId: "carp-1",
      nombre: "canal-general",
      fuente: "mando",
      formato: "detalle",
      creadoEn: Date.now(),
    };
    expect(archivo.fuente).toBe("mando");
    expect(archivo.formato).toBe("detalle");
  });
});
