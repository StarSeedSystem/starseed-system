import { describe, expect, it } from "vitest";
import {
  plantillasPiso,
  crearPisoDesdePlantilla,
  edificioMetaGenesis,
  edificioGenesis,
  edificioPoliGenesis,
  type PlantillaPiso,
} from "../plantillas";
import type { FuncionPiso, VistaPiso } from "../tipos";
import { crearEdificio } from "../modelo";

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

  it("hash de edificio: ids de entidad distintos dan ids de edificio distintos", () => {
    const idsEntidad: string[] = [];
    const idsEdificio: string[] = [];
    for (let i = 0; i < 5000; i++) {
      const identificador = `entidad-${i}`;
      const edf = crearEdificio({ nombre: `Edificio-${i}`, dueno: identificador, ambito: "metagenesis" }, 1_750_000_000_000);
      idsEntidad.push(identificador);
      idsEdificio.push(edf.id);
    }
    const idsUnicos = new Set(idsEdificio);
    expect(idsUnicos.size).toBe(5000);
  });

  it("hash de edificio: el mismo id y nombre de entidad da siempre el mismo edificio", () => {
    const identificador = "entidad-test";
    const edf1 = crearEdificio({ nombre: "Edificio-Padrao", dueno: identificador, ambito: "metagenesis" }, 1_750_000_000_000);
    const edf2 = crearEdificio({ nombre: "Edificio-Padrao", dueno: identificador, ambito: "metagenesis" }, 1_750_000_000_001);
    expect(edf1.id).toBe(edf2.id);
  });
});


// (SUP1222E) Edificios por entidad (fase E5) con ids completos.
import { edificioDeEntidad, idEdificioDeEntidad } from "../plantillas";
import { AMBITOS_ENTIDAD } from "../tipos";
import { validarEdificio } from "../modelo";
import { serializarEdificio, deserializarEdificio } from "../guardado";

describe("edificioDeEntidad (fase E5)", () => {
  it("cada ámbito de entidad da un edificio válido con tres pisos", () => {
    for (const ambito of AMBITOS_ENTIDAD) {
      const e = edificioDeEntidad(ambito, "x1", "Mi " + ambito, "dueno-1", 1000);
      expect(validarEdificio(e)).toEqual([]);
      expect(e.pisos.map((p) => p.nombre)).toEqual(["Lo público", "Quienes participan", "Lo interno"]);
    }
  });

  it("los ids son deterministas y no chocan entre entidades distintas", () => {
    const a = edificioDeEntidad("grupo", "abc", "A", "d", 1);
    const b = edificioDeEntidad("grupo", "abc", "A", "d", 999);
    expect(a.id).toBe(b.id);
    expect(a.id).toBe(idEdificioDeEntidad("grupo", "abc"));
    const ids = new Set<string>();
    for (const ambito of AMBITOS_ENTIDAD) for (let i = 0; i < 2000; i++) ids.add(edificioDeEntidad(ambito, "e" + i, "n", "d", 1).id);
    expect(ids.size).toBe(AMBITOS_ENTIDAD.length * 2000);
    const pisos = new Set(a.pisos.map((p) => p.id));
    expect(pisos.size).toBe(3);
  });

  it("ida y vuelta por el guardado conserva el ámbito", () => {
    const e = edificioDeEntidad("evento", "ev-9", "Fiesta", "d", 1);
    const r = deserializarEdificio(serializarEdificio(e));
    expect(r?.ambito).toBe("evento");
    expect(r?.id).toBe(e.id);
  });

  it("un ámbito que no es de entidad lanza", () => {
    expect(() => edificioDeEntidad("libre" as never, "x", "n", "d", 1)).toThrow();
  });
});
