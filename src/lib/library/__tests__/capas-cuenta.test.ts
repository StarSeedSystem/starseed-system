import { describe, it, expect } from "vitest";
import {
  CAPA_PRODUCCION_STARSEED,
  agregarCapa,
  avisosDeFuentes,
  cargarCapasCuenta,
  fusionarManifiestos,
  insigniaDe,
  normalizarRegistro,
  parsearManifiesto,
  registroSemilla,
  validarManifiesto,
  type FuentesCapas,
  type ManifiestoCapa,
} from "../capas-cuenta";

const RUTA = "peliculas/caso-uno/01-guion/guion.md";

function plano(archivos: unknown[]): unknown {
  return { version: 2, actualizado: "2026-12-01T10:00:00Z", archivos };
}

function manifiesto(archivos: Array<Record<string, unknown>>): ManifiestoCapa {
  const m = parsearManifiesto(plano(archivos));
  if (!m) throw new Error("manifiesto de prueba inválido");
  return m;
}

function archivo(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return { nombre: "guion.md", ruta: RUTA, sha256: "aaa", bytes: 10, ...extra };
}

function primerosArchivos(m: ReturnType<typeof fusionarManifiestos>) {
  return m.categorias[0].proyectos[0].etapas[0].archivos;
}

describe("capas-cuenta · registro por cuenta", () => {
  it("la semilla es Producción StarSeed con nodo y Drive", () => {
    const r = registroSemilla();
    expect(r.capas).toHaveLength(1);
    expect(r.capas[0]).toMatchObject({
      id: "produccion-starseed",
      nodo: "maggabox",
      driveId: CAPA_PRODUCCION_STARSEED.driveId,
    });
  });

  it("normaliza vacío, ignora punteros inválidos y conserva la semilla", () => {
    expect(normalizarRegistro(null).capas.map((c) => c.id)).toEqual(["produccion-starseed"]);
    expect(normalizarRegistro({ capas: [{ id: "roto" }] }).capas).toHaveLength(1);
  });

  it("suma capas guardadas sin duplicar y la semilla manda sobre su id", () => {
    const guardado = {
      capas: [
        { id: "area-fundacion", nombre: "Fundación", nodo: "maggabox", rutaRelativa: "capas_privadas/maggasukha/fundacion", driveId: "drive-2", canal: "Fundación", manifiesto: "fundacion/manifiesto.json" },
        { ...CAPA_PRODUCCION_STARSEED, nombre: "Nombre viejo" },
      ],
    };
    const r = normalizarRegistro(guardado);
    expect(r.capas).toHaveLength(2);
    expect(r.capas.find((c) => c.id === "produccion-starseed")?.nombre).toBe("Producción StarSeed");
    expect(agregarCapa(r, guardado.capas[0]).capas).toHaveLength(2);
  });
});

describe("capas-cuenta · manifiesto y árbol", () => {
  it("valida y parsea el manifiesto plano en categorías → proyectos → etapas → archivos", () => {
    expect(validarManifiesto(plano([archivo()]))).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);

    const m = parsearManifiesto(plano([archivo()]));
    expect(m?.version).toBe("2");
    expect(m?.categorias[0].nombre).toBe("peliculas");
    expect(m?.categorias[0].proyectos[0].nombre).toBe("caso-uno");
    expect(m?.categorias[0].proyectos[0].etapas[0].nombre).toBe("01-guion");
    expect(m?.categorias[0].proyectos[0].etapas[0].archivos[0].ruta).toBe(RUTA);
  });

  it("parsea el manifiesto anidado y compone la ruta del archivo", () => {
    const m = parsearManifiesto({
      version: "3",
      categorias: [{
        nombre: "Cine",
        proyectos: [{ nombre: "Caso", etapas: [{ nombre: "Guion", archivos: [{ nombre: "guion.md" }] }] }],
      }],
    });
    expect(m?.categorias[0].proyectos[0].etapas[0].archivos[0].ruta).toBe("Cine/Caso/Guion/guion.md");
  });
});

describe("capas-cuenta · fusión e insignias", () => {
  it("marca Maggabox, Drive, ambos y difiere", () => {
    const soloNodo = fusionarManifiestos(manifiesto([archivo()]), null, true);
    expect(primerosArchivos(soloNodo)[0].insignia).toBe("maggabox");

    const soloDrive = fusionarManifiestos(null, manifiesto([archivo()]), true);
    expect(primerosArchivos(soloDrive)[0].insignia).toBe("drive");

    const iguales = fusionarManifiestos(manifiesto([archivo()]), manifiesto([archivo()]), true);
    expect(primerosArchivos(iguales)[0].insignia).toBe("ambos");

    const distintos = fusionarManifiestos(
      manifiesto([archivo({ sha256: "aaa" })]),
      manifiesto([archivo({ sha256: "bbb" })]),
      true,
    );
    expect(primerosArchivos(distintos)[0]).toMatchObject({ insignia: "difiere", difiere: true });
  });

  it("sin nodo, un archivo que solo vive en la Maggabox queda fuera de línea", () => {
    const m = fusionarManifiestos(manifiesto([archivo()]), null, false);
    expect(primerosArchivos(m)[0].insignia).toBe("fuera-de-linea");
  });

  it("un archivo que solo está en Drive sigue disponible sin nodo", () => {
    const m = fusionarManifiestos(null, manifiesto([archivo()]), false);
    expect(primerosArchivos(m)[0].insignia).toBe("drive");
  });

  it("insigniaDe nunca devuelve una insignia vacía", () => {
    expect(insigniaDe({ enMaggabox: false, enDrive: false, difiere: false }, true)).toBe("fuera-de-linea");
  });
});

describe("capas-cuenta · avisos honestos de fuentes", () => {
  it("dice qué falta cuando el nodo está fuera de línea", () => {
    expect(avisosDeFuentes({ nodoEnLinea: false, drive: "conectado" })[0]).toMatch(/Maggabox/);
  });

  it("distingue sesión de Drive caducada de Drive sin conectar", () => {
    expect(avisosDeFuentes({ nodoEnLinea: true, drive: "sesion-caducada" })[0]).toMatch(/sesión de Drive/i);
    expect(avisosDeFuentes({ nodoEnLinea: true, drive: "sin-cuenta" })[0]).toMatch(/Drive no está conectado/i);
  });

  it("sin fuentes vivas no finge que no hay nada", () => {
    expect(avisosDeFuentes({ nodoEnLinea: false, drive: "error" })).toHaveLength(2);
    expect(avisosDeFuentes({ nodoEnLinea: true, drive: "conectado" })).toEqual([]);
  });
});

describe("capas-cuenta · carga con fuentes inyectadas", () => {
  const registro = {
    capas: [CAPA_PRODUCCION_STARSEED, {
      id: "area-fundacion", nombre: "Fundación", nodo: "maggabox", rutaRelativa: "capas_privadas/maggasukha/fundacion",
      driveId: "drive-2", canal: "Fundación", manifiesto: "fundacion/manifiesto.json",
    }],
  };

  function fuentes(extra: Partial<FuentesCapas> = {}): FuentesCapas {
    return {
      leerRegistro: async () => registro,
      leerManifiestoNodo: async () => plano([archivo()]),
      leerManifiestoDrive: async () => plano([archivo({ sha256: "bbb" })]),
      nodoEnLinea: true,
      drive: "conectado",
      ...extra,
    };
  }

  it("usa el nodo en línea y fusiona con Drive", async () => {
    const r = await cargarCapasCuenta(fuentes());
    expect(r.arboles).toHaveLength(2);
    expect(r.arboles[0].manifiesto?.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("difiere");
  });

  it("cae a Drive cuando la Maggabox está fuera de línea", async () => {
    const r = await cargarCapasCuenta(fuentes({ nodoEnLinea: false, leerManifiestoNodo: async () => { throw new Error("sin nodo"); } }));
    expect(r.arboles[0].manifiesto?.categorias[0].proyectos[0].etapas[0].archivos[0].insignia).toBe("drive");
    expect(r.avisos[0]).toMatch(/Maggabox/);
  });

  it("sin fuentes vivas deja aviso y error, no una lista vacía fingida", async () => {
    const r = await cargarCapasCuenta(fuentes({
      nodoEnLinea: false, drive: "sin-cuenta",
      leerManifiestoDrive: async () => { throw new Error("sin Drive"); },
    }));
    expect(r.arboles[0].manifiesto).toBeNull();
    expect(r.arboles[0].error).toMatch(/Sin fuentes vivas/);
    expect(r.avisos.length).toBeGreaterThan(0);
  });

  it("si el registro falla, la semilla sigue apareciendo", async () => {
    const r = await cargarCapasCuenta(fuentes({ leerRegistro: async () => { throw new Error("offline"); } }));
    expect(r.registro.capas.some((c) => c.id === "produccion-starseed")).toBe(true);
  });
});
