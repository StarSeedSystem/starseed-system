import { describe, it, expect } from "vitest";
import type { Edificio, Piso, PiezaEjecutable } from "../tipos";
import { fusionarEdificios } from "../sincronia";
import { validarEdificio } from "../modelo";

function edificioBase(id: string, nombre: string, ahora: number): Edificio {
  return {
    id,
    nombre,
    descripcion: "",
    dueno: "test",
    ambito: "libre",
    pisos: [],
    vinculos: [],
    creadoEn: ahora,
    actualizadoEn: ahora,
  };
}

function pisoBase(id: string, edificioId: string, nombre: string, ahora: number, actualizadoEn?: number): Piso {
  return {
    id,
    edificioId,
    nombre,
    funcion: "libre",
    descripcion: "",
    carpetas: [],
    archivos: [],
    piezas: [],
    permisos: { ver: "privado", editar: "privado", ejecutar: "privado" },
    asignacion: { nodosIds: [], neuronasIds: [], capaTransmision: "organos" },
    vista: "3d",
    creadoEn: ahora,
    actualizadoEn: actualizadoEn ?? ahora,
  };
}

function piezaBase(id: string, pisoId: string, nombre: string, ahora: number): PiezaEjecutable {
  return {
    id,
    pisoId,
    nombre,
    tipo: "comando",
    comando: "echo test",
    permiso: "privado",
    creadoEn: ahora,
  };
}

describe("fusionarEdificios", () => {
  const AHORA = 1_000_000_000_000;

  it("lanza Error si los edificios tienen ids distintos", () => {
    const local = edificioBase("edf-1", "Local", AHORA);
    const remoto = edificioBase("edf-2", "Remoto", AHORA);
    expect(() => fusionarEdificios(local, remoto)).toThrow("No son el mismo edificio.");
  });

  it("fusionar un edificio consigo mismo devuelve lo mismo y 0 conflictos", () => {
    const local = edificioBase("edf-1", "Test", AHORA);
    const resultado = fusionarEdificios(local, local);
    expect(resultado.edificio).toEqual(local);
    expect(resultado.conflictos).toHaveLength(0);
  });

  it("unión simple sin conflictos: pisos solo en un lado se conservan", () => {
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso Local", AHORA)],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-2", "edf-1", "Piso Remoto", AHORA)],
    };
    const resultado = fusionarEdificios(local, remoto);
    expect(resultado.edificio.pisos.map((p) => p.id).sort()).toEqual(["piso-1", "piso-2"]);
    expect(resultado.conflictos).toHaveLength(0);
  });

  it("conflicto de piso editado en ambos lados: gana el más reciente (actualizadoEn)", () => {
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso Local", AHORA, AHORA + 100)],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso Remoto", AHORA, AHORA + 200)],
    };
    const resultado = fusionarEdificios(local, remoto);
    expect(resultado.edificio.pisos).toHaveLength(1);
    expect(resultado.edificio.pisos[0].nombre).toBe("Piso Remoto");
    expect(resultado.conflictos).toHaveLength(1);
    expect(resultado.conflictos[0]).toEqual({
      id: "piso-1",
      tipo: "piso",
      eligio: "remoto",
    });
  });

  it("empate en fecha de piso: gana local", () => {
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso Local", AHORA, AHORA + 100)],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso Remoto", AHORA, AHORA + 100)],
    };
    const resultado = fusionarEdificios(local, remoto);
    expect(resultado.edificio.pisos[0].nombre).toBe("Piso Local");
    expect(resultado.conflictos).toHaveLength(1);
    expect(resultado.conflictos[0].eligio).toBe("local");
  });

  it("conflicto solo si difieren en contenido (comparación estructural)", () => {
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Mismo Nombre", AHORA, AHORA + 100)],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Mismo Nombre", AHORA, AHORA + 200)],
    };
    const resultado = fusionarEdificios(local, remoto);
    expect(resultado.conflictos).toHaveLength(0);
  });

  it("fusiona piezas por id dentro de cada piso; gana la más reciente (creadoEn para piezas)", () => {
    const piezaLocal = piezaBase("pieza-1", "piso-1", "Pieza Local", AHORA + 100);
    const piezaRemota = piezaBase("pieza-1", "piso-1", "Pieza Remota", AHORA + 200);
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [{ ...pisoBase("piso-1", "edf-1", "Piso", AHORA), piezas: [piezaLocal] }],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [{ ...pisoBase("piso-1", "edf-1", "Piso", AHORA), piezas: [piezaRemota] }],
    };
    const resultado = fusionarEdificios(local, remoto);
    expect(resultado.edificio.pisos[0].piezas).toHaveLength(1);
    expect(resultado.edificio.pisos[0].piezas[0].nombre).toBe("Pieza Remota");
    expect(resultado.conflictos.some((c) => c.id === "pieza-1" && c.tipo === "pieza" && c.eligio === "remoto")).toBe(true);
  });

  it("piezas cuyo piso no exista tras fusionar se descartan", () => {
    const piezaHuérfana = piezaBase("pieza-huerfana", "piso-inexistente", "Huérfana", AHORA);
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [{ ...pisoBase("piso-1", "edf-1", "Piso", AHORA), piezas: [piezaHuérfana] }],
    };
    const remoto = edificioBase("edf-1", "Test", AHORA);
    const resultado = fusionarEdificios(local, remoto);
    expect(resultado.edificio.pisos[0].piezas).toHaveLength(0);
  });

  it("orden determinista de pisos y piezas por id", () => {
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [
        pisoBase("piso-c", "edf-1", "C", AHORA),
        pisoBase("piso-a", "edf-1", "A", AHORA),
      ],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-b", "edf-1", "B", AHORA)],
    };
    const resultado = fusionarEdificios(local, remoto);
    expect(resultado.edificio.pisos.map((p) => p.id)).toEqual(["piso-a", "piso-b", "piso-c"]);
  });

  it("el resultado pasa validarEdificio", async () => {
    const { validarEdificio } = await import("../modelo");
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso", AHORA)],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-2", "edf-1", "Piso 2", AHORA)],
    };
    const resultado = fusionarEdificios(local, remoto);
    expect(validarEdificio(resultado.edificio)).toHaveLength(0);
  });

  it("no muta los argumentos originales", () => {
    const local = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso Local", AHORA)],
    };
    const remoto = {
      ...edificioBase("edf-1", "Test", AHORA),
      pisos: [pisoBase("piso-1", "edf-1", "Piso Remoto", AHORA, AHORA + 100)],
    };
    const localOriginal = JSON.parse(JSON.stringify(local));
    const remotoOriginal = JSON.parse(JSON.stringify(remoto));
    fusionarEdificios(local, remoto);
    expect(local).toEqual(localOriginal);
    expect(remoto).toEqual(remotoOriginal);
  });
});