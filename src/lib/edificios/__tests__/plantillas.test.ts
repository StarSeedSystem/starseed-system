import { describe, expect, it } from "vitest";
import {
  plantillasPiso,
  crearPisoDesdePlantilla,
  edificioMetaGenesis,
  edificioGenesis,
  edificioPoliGenesis,
  edificioDeEntidad,
  type PlantillaPiso,
} from "../plantillas";
import type { FuncionPiso, VistaPiso, AmbitoEdificio } from "../tipos";

describe("plantillas de pisos y edificios por defecto", () => {
  const ahora = 1_750_000_000_000;

  it("define plantillas para las 8 funciones de piso", () => {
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
    for (const f of funciones) {
      expect(plantillasPiso[f]).toBeDefined();
      expect(plantillasPiso[f].funcion).toBe(f);
    }
  });

  it("cada plantilla tiene nombre, descripción, vista por defecto y carpetas sugeridas", () => {
    const plantilla = plantillasPiso.contenidos;
    expect(plantilla.nombre).toBeTruthy();
    expect(plantilla.descripcion).toBeTruthy();
    expect(["2d", "3d", "4d"]).toContain(plantilla.vistaPorDefecto);
    expect(Array.isArray(plantilla.carpetasSugeridas)).toBe(true);
    expect(plantilla.carpetasSugeridas.length).toBeGreaterThan(0);
  });

  it("crea un piso desde una plantilla", () => {
    const piso = crearPisoDesdePlantilla("contenidos", "edf-1", { nombre: "Mis Contenidos" }, ahora);
    expect(piso.id).toMatch(/^piso-/);
    expect(piso.edificioId).toBe("edf-1");
    expect(piso.funcion).toBe("contenidos");
    expect(piso.nombre).toBe("Mis Contenidos");
    expect(piso.vista).toBe(plantillasPiso.contenidos.vistaPorDefecto);
    expect(piso.carpetas.length).toBe(plantillasPiso.contenidos.carpetasSugeridas.length);
  });

  it("permite sobrescribir propiedades al crear desde plantilla", () => {
    const piso = crearPisoDesdePlantilla("operaciones", "edf-1", { nombre: "Dir", vista: "2d" }, ahora);
    expect(piso.nombre).toBe("Dir");
    expect(piso.vista).toBe("2d");
  });

  it("edificio MetaGenesis tiene 6 pisos según el contrato §6", () => {
    const edf = edificioMetaGenesis("dueno-test", ahora);
    expect(edf.nombre).toBe("MetaGenesis");
    expect(edf.ambito).toBe("metagenesis");
    expect(edf.pisos).toHaveLength(6);
    const nombres = edf.pisos.map((p) => p.nombre).sort();
    expect(nombres).toEqual(["Biblioteca", "Dirección", "Enjambre", "Nodos", "Pruebas", "Publicación"].sort());
  });

  it("pisos de MetaGenesis tienen funciones correctas", () => {
    const edf = edificioMetaGenesis("dueno-test", ahora);
    const porFuncion = new Map(edf.pisos.map((p) => [p.funcion, p.nombre]));
    expect(porFuncion.get("operaciones")).toBe("Dirección");
    expect(porFuncion.get("contenidos")).toBe("Biblioteca");
    expect(porFuncion.get("desarrollo")).toBe("Enjambre");
    expect(porFuncion.get("nodos")).toBe("Nodos");
    expect(porFuncion.get("recursos")).toBe("Pruebas");
    expect(porFuncion.get("servidores")).toBe("Publicación");
  });

  it("edificio Genesis existe y tiene ámbito genesis", () => {
    const edf = edificioGenesis("dueno-test", ahora);
    expect(edf.nombre).toBe("Genesis");
    expect(edf.ambito).toBe("genesis");
    expect(edf.pisos.length).toBeGreaterThan(0);
  });

  it("edificio PoliGenesis existe y tiene ámbito poligenesis", () => {
    const edf = edificioPoliGenesis("dueno-test", ahora);
    expect(edf.nombre).toBe("PoliGenesis");
    expect(edf.ambito).toBe("poligenesis");
    expect(edf.pisos.length).toBeGreaterThan(0);
  });

  it("las carpetas dinámicas de MetaGenesis leen del mando", () => {
    const edf = edificioMetaGenesis("dueno-test", ahora);
    const pisoDireccion = edf.pisos.find((p) => p.nombre === "Dirección");
    expect(pisoDireccion).toBeDefined();
    const carpetasMando = pisoDireccion!.carpetas.filter((c) => c.fuente === "mando");
    expect(carpetasMando.length).toBeGreaterThan(0);
  });
});

describe("edificioDeEntidad", () => {
  const ahora = 1_750_000_000_000;

  it("crea un edificio con 3 pisos para cada ambito de entidad", () => {
    const ambitos: AmbitoEdificio[] = [
      "pagina",
      "grupo",
      "comunidad",
      "entidad",
      "organizacion",
      "proyecto",
      "evento",
      "publicacion",
    ] as AmbitoEdificio[];
    for (const ambito of ambitos) {
      const edf = edificioDeEntidad(ambito, "id-1", "Nombre Test", "dueno-1", ahora);
      expect(edf).toBeDefined();
      expect(edf.nombre).toBe("Nombre Test");
      expect(edf.ambito).toBe(ambito);
      expect(edf.pisos).toHaveLength(3);
    }
  });

  it("los 3 pisos tienen nombres correctos: Lo público, Quienes participan, Lo interno", () => {
    const ambito: AmbitoEdificio = "pagina";
    const edf = edificioDeEntidad(ambito, "id-1", "Test", "dueno-1", ahora);
    const nombres = edf.pisos.map((p: { nombre: string }) => p.nombre).sort();
    expect(nombres).toEqual(["Lo interno", "Lo público", "Quienes participan"].sort());
  });

  it("los pisos tienen las funciones correctas", () => {
    const edf = edificioDeEntidad("pagina", "id-1", "Test", "dueno-1", ahora);
    const porFuncion = new Map(edf.pisos.map((p: { funcion: string; nombre: string }) => [p.funcion, p.nombre]));
    expect(porFuncion.get("contenidos")).toBe("Lo público");
    expect(porFuncion.get("comunidad")).toBe("Quienes participan");
    expect(porFuncion.get("recursos")).toBe("Lo interno");
  });

  it("conserva el ámbito en serializar/deserializar", () => {
    const edfOriginal = edificioDeEntidad("evento", "id-1", "Test", "dueno-1", ahora);
    const edfSerializado = JSON.parse(JSON.stringify(edfOriginal));
    const edfDeserializado = JSON.parse(JSON.stringify(edfSerializado));
    expect(edfDeserializado.ambito).toBe("evento");
    expect(edfDeserializado.pisos).toHaveLength(3);
  });

  it("lánzError para ámbitos fuera de AMBITOS_ENTIDAD", () => {
    expect(() =>
      edificioDeEntidad("invalido" as any, "id-1", "Test", "dueno-1", ahora)
    ).toThrow(`Ámbito "invalido" no es un ámbito de entidad válido`);
  });

  it("lánzError para el ámbito libre ya que no es de entidad", () => {
    expect(() =>
      edificioDeEntidad("libre", "id-1", "Test", "dueno-1", ahora)
    ).toThrow(`Ámbito "libre" no es un ámbito de entidad válido`);
  });

  it("ids son deterministas a partir de ámbito+id", () => {
    const edf1 = edificioDeEntidad("proyecto", "my-id", "Test", "dueno-1", ahora);
    const edf2 = edificioDeEntidad("proyecto", "my-id", "Test", "dueno-1", ahora);
    expect(edf1.id).toBe(edf2.id);
  });
});
