import { describe, it, expect } from "vitest";
import {
  PUNTERO_PRODUCCION_STARSEED,
  calcularInsignia,
  fusionarCapas,
  fusionarFuentes,
  normalizarManifiesto,
  normalizarRegistro,
  registroSemilla,
  validarManifiesto,
  type ArchivoCapa,
  type CapaPuntero,
  type FuentesCapa,
  type ManifiestoCapa,
} from "../capas-cuenta";

const CAPA: CapaPuntero = { ...PUNTERO_PRODUCCION_STARSEED };

function archivo(nombre: string, extra: Partial<ArchivoCapa> = {}): ArchivoCapa {
  return { nombre, ruta: `peliculas/${nombre}`, ...extra };
}

function manifiesto(archivos: ArchivoCapa[], nombreCapa = "produccion-starseed"): ManifiestoCapa {
  return {
    version: 1,
    capaId: nombreCapa,
    generado: "2026-12-06T00:00:00.000Z",
    categorias: [
      {
        nombre: "Películas",
        proyectos: [
          {
            nombre: "Proyecto uno",
            etapas: [{ nombre: "01-guion", archivos }],
          },
        ],
      },
    ],
  };
}

function fuentes(extra: Partial<FuentesCapa> = {}): FuentesCapa {
  return { nodoEnLinea: true, driveConectado: true, manifiestoNodo: null, manifiestoDrive: null, ...extra };
}

describe("registro de capas", () => {
  it("siembra Producción StarSeed con su carpeta de Drive y su canal", () => {
    const registro = registroSemilla("2026-12-06T00:00:00.000Z");
    expect(registro.version).toBe(1);
    expect(registro.capas).toHaveLength(1);
    expect(registro.capas[0]).toMatchObject({
      id: "produccion-starseed",
      nodo: "maggabox",
      ruta: "capas_privadas/maggasukha/produccion-starseed",
      driveCarpetaId: "1VdO_wGAMjJM4bGoIRIF_WovlZyYMuwqY",
    });
    expect(registro.actualizado).toBe("2026-12-06T00:00:00.000Z");
  });

  it("garantiza la semilla aunque lo guardado venga vacío o roto", () => {
    expect(normalizarRegistro(null).capas.map((c) => c.id)).toEqual(["produccion-starseed"]);
    expect(normalizarRegistro({ capas: "no-es-lista" }).capas).toHaveLength(1);
  });

  it("deduplica por id y conserva solo punteros (nada privado)", () => {
    const registro = normalizarRegistro({
      actualizado: "2026-12-01T10:00:00.000Z",
      capas: [
        {
          id: "produccion-starseed",
          nombre: "Producción StarSeed (actualizada)",
          nodo: "maggabox",
          ruta: "capas_privadas/maggasukha/produccion-starseed",
          driveCarpetaId: "otra-carpeta",
          canal: "Producción audiovisual",
          contenidoPrivado: "no debe viajar a Supabase",
          token: "secreto",
        },
        { id: "sin-nombre" },
      ],
    });
    expect(registro.capas).toHaveLength(1);
    const capa = registro.capas[0];
    expect(capa.nombre).toBe("Producción StarSeed (actualizada)");
    expect(capa.driveCarpetaId).toBe("otra-carpeta");
    expect(capa).not.toHaveProperty("contenidoPrivado");
    expect(capa).not.toHaveProperty("token");
  });
});

describe("manifiesto de capa", () => {
  it("valida solo objetos con categorías", () => {
    expect(validarManifiesto({ categorias: [] })).toBe(true);
    expect(validarManifiesto({})).toBe(false);
    expect(validarManifiesto(null)).toBe(false);
    expect(validarManifiesto([])).toBe(false);
  });

  it("normaliza nombres tolerantes y descarta filas sin nombre", () => {
    const normalizado = normalizarManifiesto({
      actualizado: "2026-12-06T00:00:00.000Z",
      categorias: [
        {
          titulo: "Películas",
          proyectos: [
            {
              titulo: "Proyecto uno",
              etapas: [
                {
                  titulo: "01-guion",
                  archivos: [
                    { titulo: "guion.md", bytes: 120, sha: "ABC123", driveId: "d-1" },
                    { ruta: "sin-titulo.md" },
                  ],
                },
              ],
            },
          ],
        },
        { proyectos: [] },
      ],
    });
    expect(normalizado).not.toBeNull();
    expect(normalizado?.categorias).toHaveLength(1);
    const etapa = normalizado?.categorias[0].proyectos[0].etapas[0];
    expect(etapa?.archivos).toHaveLength(1);
    expect(etapa?.archivos[0]).toMatchObject({
      nombre: "guion.md",
      ruta: "guion.md",
      tamano: 120,
      sha256: "abc123",
      idDrive: "d-1",
    });
  });
});

describe("insignias por archivo", () => {
  const base = archivo("guion.md", { sha256: "aaa" });

  it("marca Drive cuando solo existe en Drive", () => {
    expect(calcularInsignia(null, base, true)).toBe("drive");
  });

  it("marca Maggabox cuando solo existe en el nodo y está en línea", () => {
    expect(calcularInsignia(base, null, true)).toBe("maggabox");
  });

  it("marca fuera de línea si solo está en el nodo y el nodo no responde", () => {
    expect(calcularInsignia(base, null, false)).toBe("fuera-de-linea");
  });

  it("marca en ambos cuando el hash coincide", () => {
    expect(calcularInsignia(base, archivo("guion.md", { sha256: "aaa" }), true)).toBe("ambos");
  });

  it("marca difiere cuando los hashes no coinciden", () => {
    expect(calcularInsignia(base, archivo("guion.md", { sha256: "bbb" }), true)).toBe("difiere");
  });

  it("marca difiere por tamaño cuando no hay hashes", () => {
    expect(calcularInsignia(archivo("a", { tamano: 1 }), archivo("a", { tamano: 2 }), true)).toBe("difiere");
  });

  it("compara el tamaño cuando solo un lado trae hash", () => {
    expect(calcularInsignia(archivo("a", { sha256: "x", tamano: 1 }), archivo("a", { tamano: 2 }), true)).toBe("difiere");
    expect(calcularInsignia(archivo("a", { sha256: "x", tamano: 2 }), archivo("a", { tamano: 2 }), true)).toBe("ambos");
  });

  it("no inventa insignia si no hay copia en ningún lado", () => {
    expect(calcularInsignia(null, null, true)).toBeNull();
  });
});

describe("fusión nodo ↔ Drive", () => {
  it("junta los archivos de ambos lados con su insignia", () => {
    const nodo = manifiesto([archivo("ambos.md", { sha256: "x" }), archivo("solo-nodo.md", { sha256: "n" })]);
    const drive = manifiesto([archivo("ambos.md", { sha256: "x", idDrive: "d-1" }), archivo("solo-drive.md", { idDrive: "d-2" })]);
    const vista = fusionarFuentes(CAPA, fuentes({ manifiestoNodo: nodo, manifiestoDrive: drive }));

    expect(vista.vacia).toBe(false);
    expect(vista.insignias).toMatchObject({ ambos: 1, maggabox: 1, drive: 1 });
    const archivos = vista.categorias[0].proyectos[0].etapas[0].archivos;
    expect(archivos.map((a) => a.nombre).sort()).toEqual(["ambos.md", "solo-drive.md", "solo-nodo.md"]);
    expect(archivos.find((a) => a.nombre === "ambos.md")?.idDrive).toBe("d-1");
  });

  it("avisa cuando el nodo está fuera de línea y se lee de Drive", () => {
    const vista = fusionarFuentes(CAPA, fuentes({
      nodoEnLinea: false,
      manifiestoNodo: manifiesto([archivo("solo-nodo.md")]),
      manifiestoDrive: manifiesto([archivo("solo-drive.md", { idDrive: "d" })]),
    }));
    expect(vista.avisos.some((a) => a.includes("Maggabox está fuera de línea"))).toBe(true);
    expect(vista.insignias["fuera-de-linea"]).toBe(1);
  });

  it("avisa sin nodo y sin Drive, sin fingir una lista vacía", () => {
    const vista = fusionarFuentes(CAPA, fuentes({ nodoEnLinea: false, driveConectado: false }));
    expect(vista.vacia).toBe(true);
    expect(vista.avisos).toHaveLength(2);
    expect(vista.avisos.some((a) => a.includes("ni Google Drive"))).toBe(true);
    expect(vista.avisos.some((a) => a.includes("manifiesto.json"))).toBe(true);
  });

  it("dice que el manifiesto no tiene archivos cuando existe pero está vacío", () => {
    const vista = fusionarFuentes(CAPA, fuentes({ manifiestoNodo: manifiesto([]) }));
    expect(vista.vacia).toBe(true);
    expect(vista.avisos.some((a) => a.includes("no tiene archivos"))).toBe(true);
  });

  it("fusionarCapas conserva una capa sin fuentes con su aviso honesto", () => {
    const resultado = fusionarCapas([CAPA], {});
    expect(resultado.capas).toHaveLength(1);
    expect(resultado.capas[0].vacia).toBe(true);
    expect(resultado.capas[0].avisos.length).toBeGreaterThan(0);
  });

  it("fusionarCapas avisa cuando no hay ninguna capa registrada", () => {
    const resultado = fusionarCapas([], {});
    expect(resultado.capas).toHaveLength(0);
    expect(resultado.avisos).toEqual(["Tu cuenta no tiene capas registradas todavía."]);
  });
});

